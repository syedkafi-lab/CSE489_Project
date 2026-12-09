import crypto from "crypto";
import fs from "fs";
import path from "path";

const SAFE_KEY_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|docx)$/i;

/**
 * Control #14: Isolated resume storage service.
 * Assigns cryptographically random UUID object keys, stores outside any static web root,
 * and blocks path traversal on every read.
 */
export class IsolatedResumeStorage {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  save(buffer: Buffer, extension: ".pdf" | ".docx"): string {
    const key = `${crypto.randomUUID()}${extension}`;
    const targetPath = this.resolveKeyPath(key);
    fs.writeFileSync(targetPath, buffer, { mode: 0o600 });
    return key;
  }

  read(key: string): Buffer | null {
    const targetPath = this.resolveKeyPath(key);
    if (!fs.existsSync(targetPath)) {
      return null;
    }
    return fs.readFileSync(targetPath);
  }

  private resolveKeyPath(key: string): string {
    const baseName = path.basename(key);
    if (!SAFE_KEY_REGEX.test(baseName) || baseName !== key) {
      throw new Error("Invalid resume storage key");
    }
    const resolved = path.resolve(this.baseDir, baseName);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error("Path traversal attempt rejected");
    }
    return resolved;
  }
}
