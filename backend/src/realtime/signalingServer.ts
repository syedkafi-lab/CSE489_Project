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
    payload: z.string().max(48_000).default(""),
  })
  .strict();

interface RoomPeer {
  socket: WebSocket;
  peerId: string;
  role: "GUEST_CANDIDATE" | "INTERVIEWER";
  displayName: string;
}

export interface SignalingServerHandle {
  wss: WebSocketServer;
  evictGuest: (roomId: string) => void;
  close: () => Promise<void>;
}

/**
 * Vector #19 (Cross-Site WebSocket Hijacking / CSWSH) Defense:
 * 1. Strictly validates the HTTP `Origin` header against `config.allowedOrigins` on upgrade.
 * 2. Never authenticates via ambient browser cookies — requires an explicit per-room ephemeral
 *    WebRTC handshake token (or RS256 bearer token for onboarded interviewers).
 * 3. Enforces per-room isolation, single active guest per room, 64 KB max frame size (sized for
 *    multi-codec SDP offers/answers), safe error handling, and rate limits.
 */
export function attachSignalingServer(params: {
  server: http.Server;
  config: AppConfig;
  store: NexaOpsStore;
  rateLimiter: SlidingWindowRateLimiter;
}): SignalingServerHandle {
  const { server, config, store, rateLimiter } = params;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024, // 64 KB frame cap preventing memory exhaustion while fitting full SDP
  });

  const rooms = new Map<string, Set<RoomPeer>>();

  function rejectUpgrade(socket: Socket, statusCode: number, reason: string): void {
    try {
      socket.write(
        `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${reason}`
      );
    } catch {
      // Ignore write errors on already-closed sockets
    }
    socket.destroy();
  }

  function evictGuest(roomId: string): void {
    const members = rooms.get(roomId);
    if (!members) return;
    for (const member of [...members]) {
      if (member.role === "GUEST_CANDIDATE") {
        try {
          member.socket.close(4001, "Interview session revoked");
        } catch {
          member.socket.terminate();
        }
      }
    }
  }

  server.on("upgrade", async (req, socket: Socket, head) => {
    socket.on("error", () => {
      // Prevent unhandled socket errors during HTTP upgrade from crashing the server
    });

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
    const rl = await rateLimiter.consume(`ws-upgrade:${ip}`, 30, 60_000);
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
          // Enforce single active guest connection per interview room
          const existingMembers = rooms.get(roomId);
          if (existingMembers && [...existingMembers].some((m) => m.role === "GUEST_CANDIDATE")) {
            rejectUpgrade(socket, 409, "Guest Already Connected");
            return;
          }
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
      const existingPeers = [...members].map((m) => ({
        peerId: m.peerId,
        role: m.role,
        displayName: m.displayName,
      }));
      members.add(peer);
      rooms.set(roomId, members);

      const cleanup = () => {
        if (!members.delete(peer)) return;
        const leftMsg = JSON.stringify({
          type: "peer-left",
          roomId,
          peerId: peer.peerId,
          role: peer.role,
          displayName: peer.displayName,
          participantCount: members.size,
        });
        for (const target of members) {
          if (target.socket.readyState === WebSocket.OPEN) {
            target.socket.send(leftMsg);
          }
        }
        if (members.size === 0) {
          rooms.delete(roomId);
        }
      };

      // Prevent unhandled WebSocket errors (e.g., WS_ERR_UNSUPPORTED_MESSAGE_LENGTH > 64 KB) from crashing Node
      ws.on("error", () => {
        try {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CLOSING) {
            ws.close(1009, "Frame error");
          }
        } catch {
          ws.terminate();
        }
        cleanup();
      });

      ws.send(
        JSON.stringify({
          type: "joined",
          roomId,
          peerId: peer.peerId,
          role: peer.role,
          displayName: peer.displayName,
          participantCount: members.size,
          peers: existingPeers,
        })
      );

      // Notify existing peers in the room that a new peer joined
      const joinedBroadcast = JSON.stringify({
        type: "peer-joined",
        roomId,
        peerId: peer.peerId,
        role: peer.role,
        displayName: peer.displayName,
        participantCount: members.size,
      });
      for (const target of members) {
        if (target !== peer && target.socket.readyState === WebSocket.OPEN) {
          target.socket.send(joinedBroadcast);
        }
      }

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
            fromDisplayName: peer.displayName,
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

      ws.on("close", cleanup);
    });
  });

  return {
    wss,
    evictGuest,
    close: () =>
      new Promise<void>((resolve) => {
        wss.close(() => resolve());
      }),
  };
}
