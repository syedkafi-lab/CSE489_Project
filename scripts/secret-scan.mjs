#!/usr/bin/env node
/**
 * Control #9 & #10: Automated Source & Built APK Secret Scanner.
 * Scans Android sources, backend sources, and compiled debug APK bytes for leaked provider keys or secrets.
 */
import fs from "fs";
import path from "path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

const SECRET_PATTERNS = [
  { name: "AWS Access Key", regex: /AKIA[0-9A-Z]{16}/g },
  { name: "Resend API Key", regex: /re_[A-Za-z0-9_]{24,}/g },
  { name: "SendGrid API Key", regex: /SG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g },
  { name: "Private Key Header", regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: "Hardcoded Bearer Secret", regex: /JWT_SECRET\s*=\s*["']?[A-Za-z0-9_-]{24,}["']?/g },
  { name: "Hardcoded Stripe/Live Secret", regex: /sk_live_[0-9a-zA-Z]{20,}/g },
  { name: "Supabase Service Role Key", regex: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g },
];

const IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  ".gradle",
  ".kotlin",
  ".idea",
  "build",
  "dist",
  "uploads_isolated",
  ".agents",
]);

const TEXT_EXTENSIONS = new Set([
  ".kt",
  ".kts",
  ".xml",
  ".properties",
  ".ts",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".yml",
  ".yaml",
  ".sql",
  ".md",
]);

const findings = [];

function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext) && !entry.name.startsWith(".env")) continue;
      if (entry.name.endsWith(".env.example")) continue;
      const content = fs.readFileSync(full, "utf8");
      for (const pat of SECRET_PATTERNS) {
        pat.regex.lastIndex = 0;
        if (pat.regex.test(content)) {
          findings.push({ file: path.relative(ROOT, full), rule: pat.name });
        }
      }
    }
  }
}

scanDir(ROOT);

// Also inspect compiled debug APK if present
const apkPath = path.join(ROOT, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
if (fs.existsSync(apkPath)) {
  const apkText = fs.readFileSync(apkPath).toString("latin1");
  const apkForbidden = [
    { name: "RESEND_API_KEY in APK", regex: /RESEND_API_KEY/g },
    { name: "JWT_SECRET in APK", regex: /JWT_SECRET/g },
    { name: "WEBHOOK_SECRET in APK", regex: /WEBHOOK_SECRET/g },
    { name: "DATABASE_URL in APK", regex: /DATABASE_URL/g },
    { name: "AWS Key in APK", regex: /AKIA[0-9A-Z]{16}/g },
  ];
  for (const pat of apkForbidden) {
    pat.regex.lastIndex = 0;
    if (pat.regex.test(apkText)) {
      findings.push({ file: "app/build/outputs/apk/debug/app-debug.apk", rule: pat.name });
    }
  }
}

if (findings.length > 0) {
  console.error("SECRET SCAN FAILED:", JSON.stringify(findings, null, 2));
  process.exit(1);
}

console.log("SECRET SCAN PASSED: 0 leaked secrets found in source files and APK.");
