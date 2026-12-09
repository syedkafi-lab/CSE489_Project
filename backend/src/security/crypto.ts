import crypto from "crypto";
import { promisify } from "util";
import jwt from "jsonwebtoken";
import { AuthPrincipal, WebRtcMagicPayload } from "../types";

const scryptAsync = promisify(crypto.scrypt);
const ARGON2_MEMORY_KIB = 19_456; // OWASP Argon2id baseline (19 MiB)
const ARGON2_PASSES = 2;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LEN = 32;

// Type-safe access to Node 24 native crypto.argon2 / crypto.argon2Sync
type Argon2Options = {
  message: string | Buffer;
  nonce: Buffer;
  parallelism: number;
  tagLength: number;
  memory: number;
  passes: number;
};

const nativeArgon2Sync = (
  crypto as unknown as { argon2Sync?: (alg: "argon2id", opts: Argon2Options) => Buffer }
).argon2Sync;

const nativeArgon2 = (
  crypto as unknown as {
    argon2?: (
      alg: "argon2id",
      opts: Argon2Options,
      cb: (err: Error | null, derivedKey: Buffer) => void
    ) => void;
  }
).argon2;

function argon2idAsync(plain: string, salt: Buffer): Promise<Buffer> {
  if (nativeArgon2) {
    return new Promise((resolve, reject) => {
      nativeArgon2(
        "argon2id",
        {
          message: plain,
          nonce: salt,
          parallelism: ARGON2_PARALLELISM,
          tagLength: ARGON2_TAG_LEN,
          memory: ARGON2_MEMORY_KIB,
          passes: ARGON2_PASSES,
        },
        (err, derived) => (err ? reject(err) : resolve(derived))
      );
    });
  }
  return scryptAsync(plain, salt.toString("hex"), 64) as Promise<Buffer>;
}

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

/** Vector #2: Argon2id password KDF (no 72-byte bcrypt silent truncation). */
export function hashPasswordSync(plain: string): string {
  const salt = crypto.randomBytes(16);
  if (nativeArgon2Sync) {
    const derived = nativeArgon2Sync("argon2id", {
      message: plain,
      nonce: salt,
      parallelism: ARGON2_PARALLELISM,
      tagLength: ARGON2_TAG_LEN,
      memory: ARGON2_MEMORY_KIB,
      passes: ARGON2_PASSES,
    });
    return `argon2id$${salt.toString("hex")}$${derived.toString("hex")}`;
  }
  const saltHex = salt.toString("hex");
  const derived = crypto.scryptSync(plain, saltHex, 64).toString("hex");
  return `scrypt$${saltHex}$${derived}`;
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await argon2idAsync(plain, salt);
  const scheme = nativeArgon2 ? "argon2id" : "scrypt";
  return `${scheme}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

/** Vector #14: Constant-time password digest verification supporting Argon2id and legacy scrypt. */
export async function verifyPassword(plain: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3) return false;
  const [scheme, saltHex, expectedHex] = parts;
  if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(expectedHex)) return false;

  if (scheme === "argon2id" && expectedHex.length === ARGON2_TAG_LEN * 2) {
    const actualBuf = await argon2idAsync(plain, Buffer.from(saltHex, "hex"));
    const expectedBuf = Buffer.from(expectedHex, "hex");
    return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
  if (scheme === "scrypt" && expectedHex.length === 128) {
    const actualBuf = (await scryptAsync(plain, saltHex, 64)) as Buffer;
    const expectedBuf = Buffer.from(expectedHex, "hex");
    return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
  return false;
}

/**
 * Vector #15: AES-256-GCM AEAD encryption preventing Padding Oracle attacks.
 * Uses random 12-byte IV, mandatory AAD binding, and uniform failure semantics.
 */
export function encryptAead(plainText: string, keyHex: string, aad: string): string {
  const key = Buffer.from(keyHex.slice(0, 64), "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptAead(token: string, keyHex: string, aad: string): string {
  try {
    const key = Buffer.from(keyHex.slice(0, 64), "hex");
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 28) throw new Error("AEAD_DECRYPT_FAILED");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    // Uniform opaque error prevents padding/authentication oracle leaks
    throw new Error("AEAD_DECRYPT_FAILED");
  }
}

/** Vector #13: Exclusively cryptographically secure randomness (zero Math.random). */
export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function generateOfferCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function generateOpaqueRoomSecret(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Vector #8: Asymmetric RS256 JWT signing & verification.
 * Hardcodes `algorithms: ["RS256"]` and explicitly inspects JWT header to block `alg: none`
 * and `RS256 -> HS256` public-key confusion attacks.
 */
export function signAccessToken(
  principal: Omit<AuthPrincipal, "jti">,
  privateKeyPem: string,
  expiresInSeconds = 3600
): string {
  const payload: AuthPrincipal = {
    ...principal,
    jti: crypto.randomUUID(),
  };
  return jwt.sign(payload, privateKeyPem, {
    algorithm: "RS256",
    expiresIn: expiresInSeconds,
    issuer: "nexaops-api",
    audience: "nexaops-clients",
  });
}

export function verifyAccessToken(token: string, publicKeyPem: string): AuthPrincipal {
  // Reject non-3-segment or non-RS256 header BEFORE signature verification (blocks alg: none & HS256 confusion)
  const complete = jwt.decode(token, { complete: true });
  if (
    !complete ||
    typeof complete !== "object" ||
    !complete.header ||
    complete.header.alg !== "RS256"
  ) {
    throw new Error("Disallowed JWT algorithm");
  }
  const decoded = jwt.verify(token, publicKeyPem, {
    algorithms: ["RS256"],
    issuer: "nexaops-api",
    audience: "nexaops-clients",
  });
  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Invalid token payload");
  }
  return decoded as AuthPrincipal;
}

export function signWebRtcMagicToken(
  payload: Omit<WebRtcMagicPayload, "type" | "jti">,
  secret: string
): string {
  const ttlSeconds = Math.ceil((payload.expEpochMs - Date.now()) / 1000);
  if (ttlSeconds <= 0) {
    throw new Error("Cannot issue WebRTC magic token with an expired timestamp.");
  }
  const fullPayload: WebRtcMagicPayload = {
    type: "WEBRTC_GUEST",
    jti: crypto.randomBytes(32).toString("hex"),
    ...payload,
  };
  return jwt.sign(fullPayload, secret, {
    algorithm: "HS256",
    expiresIn: ttlSeconds,
    issuer: "nexaops-webrtc",
    audience: "nexaops-interview-room",
  });
}

export function verifyWebRtcMagicToken(token: string, secret: string): WebRtcMagicPayload {
  const complete = jwt.decode(token, { complete: true });
  if (!complete || typeof complete !== "object" || complete.header?.alg !== "HS256") {
    throw new Error("Disallowed WebRTC JWT algorithm");
  }
  const decoded = jwt.verify(token, secret, {
    algorithms: ["HS256"],
    issuer: "nexaops-webrtc",
    audience: "nexaops-interview-room",
  });
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    (decoded as WebRtcMagicPayload).type !== "WEBRTC_GUEST"
  ) {
    throw new Error("Invalid WebRTC magic token");
  }
  return decoded as WebRtcMagicPayload;
}

export function computeWebhookSignature(
  rawBody: string,
  timestampSeconds: string,
  secret: string
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestampSeconds}.${rawBody}`, "utf8")
    .digest("hex");
}

/** Vector #14: Constant-time HMAC-SHA256 webhook verification with strict replay tolerance. */
export function verifyWebhookSignature(
  rawBody: string,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined,
  secret: string,
  nowMs = Date.now(),
  maxSkewSeconds = 300
): { ok: boolean; reason?: string } {
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, reason: "Missing signature or timestamp header" };
  }
  if (!/^\d{10,12}$/.test(timestampHeader.trim())) {
    return { ok: false, reason: "Malformed timestamp header" };
  }
  const ts = Number(timestampHeader.trim());
  if (!Number.isSafeInteger(ts) || Math.abs(Math.floor(nowMs / 1000) - ts) > maxSkewSeconds) {
    return { ok: false, reason: "Timestamp outside replay tolerance window" };
  }
  const sigMatch = /^(?:sha256=)?([0-9a-f]{64})$/i.exec(signatureHeader.trim());
  if (!sigMatch) {
    return { ok: false, reason: "Malformed signature" };
  }
  const expected = computeWebhookSignature(rawBody, timestampHeader.trim(), secret);
  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(sigMatch[1].toLowerCase(), "hex");
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, reason: "Invalid signature" };
  }
  return { ok: true };
}
