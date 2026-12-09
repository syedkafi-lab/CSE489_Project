import crypto from "crypto";
import http from "http";
import { Socket } from "net";
import { URL } from "url";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import { AppConfig } from "../config";
import { sha256, verifyAccessToken, verifyWebRtcMagicToken } from "../security/crypto";
import { SlidingWindowRateLimiter } from "../security/rateLimiter";
import { NexaOpsStore } from "../store/dataStore";

const ROOM_PATH_REGEX = /^\/ws\/signaling\/([a-zA-Z0-9_-]{4,64})$/;

const signalingFrameSchema = z
  .object({
    type: z.enum(["offer", "answer", "ice-candidate", "chat", "ping"]),
    payload: z.string().max(12_000).default(""),
  })
  .strict();

interface RoomPeer {
  socket: WebSocket;
  peerId: string;
  role: "GUEST_CANDIDATE" | "INTERVIEWER";
  displayName: string;
}

/**
 * Vector #19 (Cross-Site WebSocket Hijacking / CSWSH) Defense:
 * 1. Strictly validates the HTTP `Origin` header against `config.allowedOrigins` on upgrade.
 * 2. Never authenticates via ambient browser cookies — requires an explicit per-room ephemeral
 *    WebRTC handshake token (or RS256 bearer token for onboarded interviewers).
 * 3. Enforces per-room isolation, single-use guest token binding, 16 KB max frame size, and rate limits.
 */
export function attachSignalingServer(params: {
  server: http.Server;
  config: AppConfig;
  store: NexaOpsStore;
  rateLimiter: SlidingWindowRateLimiter;
}): { wss: WebSocketServer; close: () => Promise<void> } {
  const { server, config, store, rateLimiter } = params;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024, // 16 KB frame cap preventing memory exhaustion
  });

  const rooms = new Map<string, Set<RoomPeer>>();

  function rejectUpgrade(socket: Socket, statusCode: number, reason: string): void {
    socket.write(
      `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${reason}`
    );
    socket.destroy();
  }

  server.on("upgrade", async (req, socket: Socket, head) => {
    const rawUrl = req.url ?? "/";
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, "http://localhost");
    } catch {
      rejectUpgrade(socket, 400, "Bad Request");
      return;
    }

    const pathMatch = ROOM_PATH_REGEX.exec(parsedUrl.pathname);
    if (!pathMatch) {
      rejectUpgrade(socket, 404, "Not Found");
      return;
    }
    const roomId = pathMatch[1];

    // 1. Strict CSWSH Origin Allowlist Verification
    const originHeader = req.headers.origin?.trim();
    if (!originHeader || !config.allowedOrigins.includes(originHeader)) {
      rejectUpgrade(socket, 403, "Forbidden Origin");
      return;
    }

    // 2. Sliding-Window Rate Limit per socket remote address
    const ip = req.socket.remoteAddress ?? "unknown";
    const rl = await rateLimiter.consume(`ws-upgrade:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      rejectUpgrade(socket, 429, "Too Many Requests");
      return;
    }

    // 3. Explicit Per-Room Ephemeral Handshake Token Required (NEVER trust ambient Cookie header!)
    const token =
      parsedUrl.searchParams.get("token")?.trim() ??
      (typeof req.headers["x-webrtc-token"] === "string"
        ? req.headers["x-webrtc-token"].trim()
        : undefined);
    if (!token) {
      rejectUpgrade(socket, 401, "Missing Handshake Token");
      return;
    }

    let peerRole: "GUEST_CANDIDATE" | "INTERVIEWER";
    let displayName: string;

    // Try single-use WebRTC guest magic token first (bound strictly to roomId)
    let authenticated = false;
    try {
      const guestClaims = verifyWebRtcMagicToken(token, config.webrtcTokenSecret);
      if (guestClaims.roomId === roomId) {
        const interview = [...store.interviews.values()].find((i) => i.roomId === roomId);
        const now = Date.now();
        if (
          interview &&
          interview.revokedAt === null &&
          now >= interview.tokenValidFrom &&
          now <= interview.tokenExpiresAt &&
          crypto.timingSafeEqual(
            Buffer.from(sha256(token), "hex"),
            Buffer.from(interview.magicTokenHash, "hex")
          )
        ) {
          peerRole = "GUEST_CANDIDATE";
          displayName = guestClaims.candidateName;
          authenticated = true;
        }
      }
    } catch {
      // Fall through to RS256 interviewer access-token verification
    }

    if (!authenticated) {
      try {
        const claims = verifyAccessToken(token, config.jwtPublicKeyPem);
        if (store.revokedJtis.has(claims.jti)) {
          rejectUpgrade(socket, 401, "Revoked Token");
          return;
        }
        const user = store.users.get(claims.sub);
        if (!user || user.status !== "ACTIVE" || (!user.isOnboarded && user.systemRole !== "ADMIN")) {
          rejectUpgrade(socket, 403, "Forbidden Principal");
          return;
        }
        peerRole = "INTERVIEWER";
        displayName = user.fullName;
        authenticated = true;
      } catch {
        rejectUpgrade(socket, 401, "Invalid Handshake Token");
        return;
      }
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const peer: RoomPeer = {
        socket: ws,
        peerId: crypto.randomUUID(),
        role: peerRole!,
        displayName: displayName!,
      };
      const members = rooms.get(roomId) ?? new Set<RoomPeer>();
      members.add(peer);
      rooms.set(roomId, members);

      ws.send(
        JSON.stringify({
          type: "joined",
          roomId,
          peerId: peer.peerId,
          role: peer.role,
          participantCount: members.size,
        })
      );

      ws.on("message", (raw) => {
        try {
          const parsedJson = JSON.parse(raw.toString("utf8"));
          const frame = signalingFrameSchema.safeParse(parsedJson);
          if (!frame.success) {
            ws.send(JSON.stringify({ type: "error", error: "INVALID_SIGNALING_FRAME" }));
            return;
          }
          if (frame.data.type === "ping") {
            ws.send(JSON.stringify({ type: "pong" }));
            return;
          }
          const outbound = JSON.stringify({
            type: frame.data.type,
            fromPeerId: peer.peerId,
            fromRole: peer.role,
            payload: frame.data.payload,
          });
          for (const target of members) {
            if (target !== peer && target.socket.readyState === WebSocket.OPEN) {
              target.socket.send(outbound);
            }
          }
        } catch {
          ws.send(JSON.stringify({ type: "error", error: "MALFORMED_JSON" }));
        }
      });

      ws.on("close", () => {
        members.delete(peer);
        if (members.size === 0) {
          rooms.delete(roomId);
        }
      });
    });
  });

  return {
    wss,
    close: () =>
      new Promise<void>((resolve) => {
        wss.close(() => resolve());
      }),
  };
}
