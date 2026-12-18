import crypto from "node:crypto";

const DEFAULT_ITERATIONS = 260_000;
const KEY_LENGTH = 32;

/**
 * Hash a password using PBKDF2-HMAC-SHA256 in the exact same format as
 * legacy CampusDesk Python backend: `pbkdf2_sha256$<iterations>$<salt>$<hex>`.
 * This allows migrated SQLite password hashes to verify seamlessly without resets.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const dk = crypto.pbkdf2Sync(password, salt, DEFAULT_ITERATIONS, KEY_LENGTH, "sha256");
  return `pbkdf2_sha256$${DEFAULT_ITERATIONS}$${salt}$${dk.toString("hex")}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split("$");
    if (parts.length !== 4) return false;
    const [algo, iterStr, salt, expectedHex] = parts;
    if (algo !== "pbkdf2_sha256") return false;
    const iterations = Number.parseInt(iterStr, 10);
    if (!Number.isFinite(iterations) || iterations < 10_000) return false;
    const dk = crypto.pbkdf2Sync(password, salt, iterations, KEY_LENGTH, "sha256");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (dk.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(dk, expectedBuf);
  } catch {
    return false;
  }
}
