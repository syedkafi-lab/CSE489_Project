import crypto from "crypto";
import path from "path";

export interface AppConfig {
  port: number;
  nodeEnv: string;
  databaseUrl?: string;
  redisUrl?: string;
  /** Asymmetric RS256 keypair preventing alg:none and RS256->HS256 algorithm confusion (Vector #8). */
  jwtPrivateKeyPem: string;
  jwtPublicKeyPem: string;
  /** 256-bit AEAD encryption key for AES-256-GCM (Vector #15). */
  aeadKeyHex: string;
  webrtcTokenSecret: string;
  webhookSecret: string;
  adminEmailDomain: string;
  adminAllowlistEmails: string[];
  appPublicBaseUrl: string;
  /** Explicit origin allowlist for CORS & WebSocket CSWSH Origin checks (Vector #19). */
  allowedOrigins: string[];
  /** Strict reverse-proxy hop count (Vector #11: never trust proxy = true). */
  trustProxyHops: number;
  resendApiKey?: string;
  emailFrom: string;
  resumeStorageDir: string;
}

// Cache ephemeral dev/test RSA keypair per process so unit tests start rapidly while remaining RS256
let cachedEphemeralRsa: { privateKey: string; publicKey: string } | null = null;

function getEphemeralRsaKeypair(): { privateKey: string; publicKey: string } {
  if (!cachedEphemeralRsa) {
    const pair = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    cachedEphemeralRsa = pair;
  }
  return cachedEphemeralRsa;
}

function resolveSecretHex(envName: string, nodeEnv: string, bytes = 32): string {
  const value = process.env[envName]?.trim();
  if (value && value.length >= bytes * 2) {
    return value;
  }
  if (nodeEnv === "production") {
    throw new Error(`Missing or weak required secret environment variable: ${envName} (min ${bytes * 2} hex chars).`);
  }
  return crypto.randomBytes(bytes).toString("hex");
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const allowlistRaw = process.env.ADMIN_ALLOWLIST_EMAILS?.trim();

  let adminAllowlistEmails: string[];
  if (overrides.adminAllowlistEmails) {
    adminAllowlistEmails = overrides.adminAllowlistEmails.map((e) => e.trim().toLowerCase()).filter(Boolean);
  } else if (allowlistRaw) {
    adminAllowlistEmails = allowlistRaw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  } else if (nodeEnv === "production") {
    throw new Error("ADMIN_ALLOWLIST_EMAILS must be explicitly configured in production.");
  } else {
    adminAllowlistEmails = ["alex@admin.nexaops.ai", "cto@admin.nexaops.ai"];
  }

  let jwtPrivateKeyPem = overrides.jwtPrivateKeyPem ?? process.env.JWT_PRIVATE_KEY_PEM?.replace(/\\n/g, "\n");
  let jwtPublicKeyPem = overrides.jwtPublicKeyPem ?? process.env.JWT_PUBLIC_KEY_PEM?.replace(/\\n/g, "\n");

  if (!jwtPrivateKeyPem || !jwtPublicKeyPem) {
    if (nodeEnv === "production") {
      throw new Error("JWT_PRIVATE_KEY_PEM and JWT_PUBLIC_KEY_PEM (RS256) must be configured in production.");
    }
    const pair = getEphemeralRsaKeypair();
    jwtPrivateKeyPem = pair.privateKey;
    jwtPublicKeyPem = pair.publicKey;
  }

  const appPublicBaseUrl =
    overrides.appPublicBaseUrl ?? process.env.APP_PUBLIC_BASE_URL ?? "https://nexaops.ai";

  const allowedOriginsEnv = process.env.ALLOWED_ORIGINS?.trim();
  const allowedOrigins =
    overrides.allowedOrigins ??
    (allowedOriginsEnv
      ? allowedOriginsEnv.split(",").map((o) => o.trim()).filter(Boolean)
      : [appPublicBaseUrl, "https://app.nexaops.ai"]);

  const trustProxyRaw = Number(process.env.TRUST_PROXY_HOPS ?? 1);
  const trustProxyHops =
    overrides.trustProxyHops ??
    (Number.isInteger(trustProxyRaw) && trustProxyRaw >= 0 && trustProxyRaw <= 3 ? trustProxyRaw : 1);

  return {
    port: overrides.port ?? Number(process.env.PORT ?? 8080),
    nodeEnv,
    databaseUrl: overrides.databaseUrl ?? process.env.DATABASE_URL,
    redisUrl: overrides.redisUrl ?? process.env.REDIS_URL,
    jwtPrivateKeyPem,
    jwtPublicKeyPem,
    aeadKeyHex: overrides.aeadKeyHex ?? resolveSecretHex("AEAD_ENCRYPTION_KEY_HEX", nodeEnv, 32),
    webrtcTokenSecret:
      overrides.webrtcTokenSecret ?? resolveSecretHex("WEBRTC_TOKEN_SECRET", nodeEnv, 32),
    webhookSecret: overrides.webhookSecret ?? resolveSecretHex("WEBHOOK_SECRET", nodeEnv, 32),
    adminEmailDomain:
      (overrides.adminEmailDomain ?? process.env.ADMIN_EMAIL_DOMAIN ?? "@admin.nexaops.ai")
        .trim()
        .toLowerCase(),
    adminAllowlistEmails,
    appPublicBaseUrl,
    allowedOrigins,
    trustProxyHops,
    resendApiKey: overrides.resendApiKey ?? process.env.RESEND_API_KEY,
    emailFrom: overrides.emailFrom ?? process.env.EMAIL_FROM ?? "hiring@nexaops.ai",
    resumeStorageDir:
      overrides.resumeStorageDir ??
      path.resolve(process.env.RESUME_STORAGE_DIR ?? path.join(__dirname, "..", "uploads_isolated")),
  };
}
