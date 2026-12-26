/**
 * Zero-dependency password hashing (scrypt), bearer token generation, and credential validation.
 */
import { randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_KEY_LEN = 64;

function scryptAsync(password: string, salt: string, keyLen: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLen, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

export function generateUuid(): string {
  return randomUUID();
}

export function generateAuthToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEY_LEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, SCRYPT_KEY_LEN)).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = scryptSync(password, salt, SCRYPT_KEY_LEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function verifyPasswordAsync(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = await scryptAsync(password, salt, SCRYPT_KEY_LEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function validateUsername(raw: unknown): { ok: true; username: string; lower: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'INVALID_USERNAME' };
  }
  const cleaned = raw.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length > 24) {
    return { ok: false, error: 'INVALID_USERNAME_LENGTH' };
  }
  return { ok: true, username: cleaned, lower: cleaned.toLowerCase() };
}

export function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'INVALID_PASSWORD' };
  }
  if (raw.length < 4 || raw.length > 64) {
    return { ok: false, error: 'INVALID_PASSWORD_LENGTH' };
  }
  return { ok: true, password: raw };
}
