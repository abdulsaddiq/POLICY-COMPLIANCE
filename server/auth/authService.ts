import crypto from 'node:crypto';
import type { AuthUser, AuthUserRecord } from '../types';

export const SESSION_COOKIE_NAME = 'pg_session';
export const SESSION_TTL_REMEMBER_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const SESSION_TTL_DEFAULT_SECONDS = 60 * 60 * 24; // 24 hours

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return null;
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return hasPlus ? `+${digits}` : digits;
}

export function formatPhoneSuffix(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function detectIdentifier(raw: unknown): {
  type: 'email' | 'phone' | 'invalid';
  value: string | null;
} {
  if (typeof raw !== 'string') return { type: 'invalid', value: null };
  const trimmed = raw.trim();
  if (!trimmed) return { type: 'invalid', value: null };
  if (trimmed.includes('@')) {
    const email = normalizeEmail(trimmed);
    return email ? { type: 'email', value: email } : { type: 'invalid', value: null };
  }
  const phone = normalizePhone(trimmed);
  return phone ? { type: 'phone', value: phone } : { type: 'invalid', value: null };
}

export function validateFullName(raw: unknown): { valid: boolean; value: string; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Please enter your full name.' };
  }
  const value = raw.trim().replace(/\s+/g, ' ');
  if (value.length < 2) {
    return { valid: false, value, error: 'Name must be at least 2 characters.' };
  }
  if (value.length > 80) {
    return { valid: false, value, error: 'Name must be 80 characters or fewer.' };
  }
  return { valid: true, value };
}

export function validateOrganization(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  return trimmed.slice(0, 80);
}

export function validatePassword(raw: unknown): { valid: boolean; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Please enter a password.' };
  }
  if (raw.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toPublicUser(record: AuthUserRecord): AuthUser {
  return {
    id: record.id,
    fullName: record.fullName,
    email: record.email,
    phone: record.phone,
    organization: record.organization,
    role: record.role,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastLoginAt: record.lastLoginAt,
  };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function buildSessionCookie(token: string, maxAgeSeconds: number, isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isSecure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function buildClearSessionCookie(isSecure: boolean): string {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isSecure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function createRateLimiter(options: { windowMs: number; maxAttempts: number }) {
  const hits = new Map<string, number[]>();
  return {
    check(key: string): { allowed: boolean; retryAfterSec: number } {
      const now = Date.now();
      const cutoff = now - options.windowMs;
      const recent = (hits.get(key) ?? []).filter((ts) => ts > cutoff);
      if (recent.length >= options.maxAttempts) {
        const retryAfterSec = Math.max(1, Math.ceil((recent[0] + options.windowMs - now) / 1000));
        hits.set(key, recent);
        return { allowed: false, retryAfterSec };
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 5000) {
        for (const [k, list] of hits.entries()) {
          const kept = list.filter((ts) => ts > cutoff);
          if (kept.length === 0) hits.delete(k);
          else hits.set(k, kept);
        }
      }
      return { allowed: true, retryAfterSec: 0 };
    },
    reset(key: string): void {
      hits.delete(key);
    },
  };
}
