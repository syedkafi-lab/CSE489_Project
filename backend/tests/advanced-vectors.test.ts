import crypto from "crypto";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import zlib from "zlib";
import jwt from "jsonwebtoken";
import request from "supertest";
import WebSocket from "ws";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createNexaOpsApp, NexaOpsAppContext } from "../src/app";
import { attachSignalingServer } from "../src/realtime/signalingServer";
import { decryptAead, encryptAead, hashPassword, verifyPassword } from "../src/security/crypto";
import { normalizeStrictAsciiEmail, sanitizeTemplateField } from "../src/security/validators";

/** Minimal valid ZIP builder for constructing authentic & XXE-injected DOCX test fixtures. */
function buildZipArchive(entries: Array<{ name: string; content: string; deflate?: boolean }>): Buffer {
  const localParts: Buffer[] = [];
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawBuf = Buffer.from(entry.content, "utf8");
    const dataBuf = entry.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0, 6);
    header.writeUInt16LE(entry.deflate ? 8 : 0, 8);
    header.writeUInt32LE(dataBuf.length, 18);
    header.writeUInt32LE(rawBuf.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);
    localParts.push(header, nameBuf, dataBuf);
  }
  return Buffer.concat(localParts);
}

describe("NexaOps Backend — 20 Advanced Exploit Vector Defenses", () => {
  let ctx: NexaOpsAppContext;
  let tmpResumeDir: string;

  beforeEach(() => {
    tmpResumeDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexaops-adv-"));
    ctx = createNexaOpsApp({
      nodeEnv: "test",
      resumeStorageDir: tmpResumeDir,
      allowedOrigins: ["https://nexaops.ai"],
    });
  });

  afterEach(async () => {
    await ctx.rateLimiter.close();
    await ctx.pgClient.close();
    fs.rmSync(tmpResumeDir, { recursive: true, force: true });
  });

  it("Vectors #2 & #20: Rejects Unicode case-folding homoglyphs (ſ, K, İ), overlong emails, and hashes >72-byte passwords via Argon2id", async () => {
    expect(normalizeStrictAsciiEmail("alex@admin.nexaop\u017F.ai")).toBeNull(); // Latin long s ſ
    expect(normalizeStrictAsciiEmail("a\u212Aex@admin.nexaops.ai")).toBeNull(); // Kelvin sign K
    expect(normalizeStrictAsciiEmail("\u0130admin@admin.nexaops.ai")).toBeNull(); // Turkish İ
    expect(normalizeStrictAsciiEmail(`${"a".repeat(250)}@nexaops.ai`)).toBeNull(); // >254 truncation
    expect(normalizeStrictAsciiEmail("  Elena@NexaOps.AI  ")).toBe("elena@nexaops.ai");

    // HTTP signup rejects Unicode spoofed email cleanly with 400
    const res = await request(ctx.app).post("/api/auth/register").send({
      fullName: "Spoof User",
      email: "alex@admin.nexaop\u017F.ai",
      password: "Password#2026",
    });
    expect(res.status).toBe(400);

    // Argon2id does NOT truncate passwords past 72 bytes (unlike bcrypt)
    const longPrefix = "A".repeat(80);
    const hashA = await hashPassword(`${longPrefix}1`);
    expect(hashA.startsWith("argon2id$")).toBe(true);
    expect(await verifyPassword(`${longPrefix}1`, hashA)).toBe(true);
    expect(await verifyPassword(`${longPrefix}2`, hashA)).toBe(false);
  });

  it("Vector #8: Blocks JWT alg:none AND RS256 -> HS256 public-key algorithm confusion attacks", async () => {
    // 1. Forged alg: none Admin token
    const headerNone = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payloadAdmin = Buffer.from(
      JSON.stringify({
        sub: "usr-admin-01",
        email: "alex@admin.nexaops.ai",
        systemRole: "ADMIN",
        activeDepartment: "AI_RESEARCH",
        isOnboarded: true,
        jti: crypto.randomUUID(),
        iss: "nexaops-api",
        aud: "nexaops-clients",
      })
    ).toString("base64url");
    const forgedNone = `${headerNone}.${payloadAdmin}.`;

    const noneRes = await request(ctx.app)
      .get("/api/admin/telemetry")
      .set("Authorization", `Bearer ${forgedNone}`);
    expect(noneRes.status).toBe(401);

    // 2. Forged RS256 -> HS256 token signed with the server's RSA PUBLIC key!
    const forgedHs256 = jwt.sign(
      {
        sub: "usr-admin-01",
        email: "alex@admin.nexaops.ai",
        systemRole: "ADMIN",
        activeDepartment: "AI_RESEARCH",
        isOnboarded: true,
        jti: crypto.randomUUID(),
      },
      ctx.config.jwtPublicKeyPem,
      { algorithm: "HS256", issuer: "nexaops-api", audience: "nexaops-clients" }
    );
    const hsRes = await request(ctx.app)
      .get("/api/admin/telemetry")
      .set("Authorization", `Bearer ${forgedHs256}`);
    expect(hsRes.status).toBe(401);
  });

  it("Vectors #9, #10, #15, #16, #17: Blocks Cache Poisoning, Prototype Pollution, SSTI, and Padding Oracle tampering", async () => {
    // Vector #10: Cache-Control: no-store, private & unkeyed X-Forwarded-Host ignored
    const overview = await request(ctx.app)
      .get("/api/public/overview")
      .set("X-Forwarded-Host", "evil.attacker.example")
      .set("X-Original-URL", "/api/admin/telemetry");
    expect(overview.status).toBe(200);
    expect(overview.headers["cache-control"]).toContain("no-store");
    expect(JSON.stringify(overview.body)).not.toContain("evil.attacker.example");

    // Vector #16: Prototype pollution payload blocked BEFORE route logic
    const protoRes = await request(ctx.app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send('{"fullName":"Mallory","email":"m@example.com","password":"Password#2026","__proto__":{"systemRole":"ADMIN"}}');
    expect(protoRes.status).toBe(400);
    expect(protoRes.body.error).toBe("PROTOTYPE_POLLUTION_BLOCKED");
    expect(({} as Record<string, unknown>).systemRole).toBeUndefined();

    // Vector #17: SSTI markers neutralized
    expect(sanitizeTemplateField("Alice {{7*7}} ${process.env} <% 1 %>")).toBe("Alice 7*7 process.env  1");

    // Vector #15: AES-256-GCM AEAD detects ciphertext & AAD tampering with uniform error
    const cipher = encryptAead("sensitive-webrtc-meta", ctx.config.aeadKeyHex, "room:123");
    expect(decryptAead(cipher, ctx.config.aeadKeyHex, "room:123")).toBe("sensitive-webrtc-meta");
    expect(() => decryptAead(cipher, ctx.config.aeadKeyHex, "room:999")).toThrow("AEAD_DECRYPT_FAILED");
    const tampered = cipher.slice(0, -2) + (cipher.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptAead(tampered, ctx.config.aeadKeyHex, "room:123")).toThrow("AEAD_DECRYPT_FAILED");
  });

  it("Vector #18 (XXE in DOCX): Blocks DOCX resumes containing <!DOCTYPE / <!ENTITY while accepting clean DOCX", async () => {
    const xxeDocx = buildZipArchive([
      { name: "[Content_Types].xml", content: "<Types/>" },
      {
        name: "word/document.xml",
        content: '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><w:document>&xxe;</w:document>',
        deflate: true,
      },
    ]);

    const xxeRes = await request(ctx.app)
      .post("/api/public/applications")
      .field("positionId", "pos-ai-01")
      .field("applicantName", "XXE Tester")
      .field("applicantEmail", "xxe@example.com")
      .attach("resume", xxeDocx, {
        filename: "evil.docx",
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
    expect(xxeRes.status).toBe(415);
    expect(xxeRes.body.message).toContain("XXE_PAYLOAD_BLOCKED");

    const cleanDocx = buildZipArchive([
      { name: "[Content_Types].xml", content: "<Types/>" },
      { name: "word/document.xml", content: "<w:document><w:body>Clean AI CV</w:body></w:document>", deflate: true },
    ]);
    const okRes = await request(ctx.app)
      .post("/api/public/applications")
      .field("positionId", "pos-ai-01")
      .field("applicantName", "Clean Candidate")
      .field("applicantEmail", "clean@example.com")
      .attach("resume", cleanDocx, {
        filename: "clean.docx",
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
    expect(okRes.status).toBe(201);
  });

  it("Vector #19 (CSWSH): WebSocket signaling rejects untrusted Origins (403), missing tokens (401), and accepts valid Origin + room token", async () => {
    const server = http.createServer(ctx.app);
    const signaling = attachSignalingServer({
      server,
      config: ctx.config,
      store: ctx.store,
      rateLimiter: ctx.rateLimiter,
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;

    try {
      // Schedule an interview to get a legitimate per-room guest token
      const hrLogin = await request(ctx.app)
        .post("/api/auth/login")
        .send({ email: "marcus@nexaops.ai", password: "Marcus#HR2026" });
      const hrToken = hrLogin.body.accessToken as string;

      const sched = await request(ctx.app)
        .post("/api/hr/applications/app-01/schedule-interview")
        .set("Authorization", `Bearer ${hrToken}`)
        .send({ scheduledAtIso: new Date(Date.now() + 5 * 60_000).toISOString() });
      expect(sched.status).toBe(201);
      const roomId = sched.body.roomId as string;
      const guestToken = new URL(sched.body.webLinkUrl as string).searchParams.get("token")!;

      // 1. Cross-site evil Origin rejected with HTTP 403 BEFORE upgrade (CSWSH blocked!)
      const evilStatus = await new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/signaling/${roomId}?token=${encodeURIComponent(guestToken)}`, {
          headers: { Origin: "https://evil-attacker.example" },
        });
        ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
        ws.on("open", () => {
          ws.close();
          resolve(200);
        });
      });
      expect(evilStatus).toBe(403);

      // 2. Cookie-only / missing token rejected with HTTP 401
      const noTokenStatus = await new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/signaling/${roomId}`, {
          headers: { Origin: "https://nexaops.ai", Cookie: "session=ambient_cookie" },
        });
        ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
        ws.on("open", () => {
          ws.close();
          resolve(200);
        });
      });
      expect(noTokenStatus).toBe(401);

      // 3. Valid allowlisted Origin + valid room-scoped guest token upgrades & receives joined confirmation
      const joinedMsg = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/signaling/${roomId}?token=${encodeURIComponent(guestToken)}`, {
          headers: { Origin: "https://nexaops.ai" },
        });
        ws.on("message", (data) => {
          const parsed = JSON.parse(data.toString("utf8"));
          ws.close();
          resolve(parsed);
        });
        ws.on("error", reject);
      });
      expect(joinedMsg.type).toBe("joined");
      expect(joinedMsg.roomId).toBe(roomId);
      expect(joinedMsg.role).toBe("GUEST_CANDIDATE");
    } finally {
      await signaling.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
