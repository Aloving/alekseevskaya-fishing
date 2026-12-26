/**
 * Security response headers (CSP, nosniff, clickjacking, referrer, permissions) and CORS resolution.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Game client: Vite bundle (external module script), inline style attributes, data/blob images. */
export const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Admin dashboards are server-rendered pages with inline script/style; they stay same-origin only. */
export const ADMIN_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

export interface SecurityHeaderOptions {
  /** Send `Strict-Transport-Security` (enable only when the public site is served over HTTPS). */
  readonly hsts: boolean;
}

export function applySecurityHeaders(res: ServerResponse, opts: SecurityHeaderOptions): void {
  res.setHeader('Content-Security-Policy', APP_CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (opts.hsts) res.setHeader('Strict-Transport-Security', HSTS_VALUE);
}

/**
 * CORS_ORIGIN accepts: `*` (any, dev only), `none`/empty (same-origin only, no CORS headers),
 * or a comma-separated allow-list of exact origins.
 * Normalizes IDN/Unicode origins (e.g. `https://алексеевская-рыбалка.рф`) to ASCII Punycode,
 * matching what browsers send in the HTTP `Origin` header.
 */
function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin && parsed.origin !== 'null') return parsed.origin;
  } catch {
    // Fall through for non-URL tokens
  }
  return trimmed;
}

export function parseCorsOrigins(raw: string | undefined): readonly string[] | '*' {
  const v = (raw ?? '').trim();
  if (v === '*') return '*';
  if (!v || v.toLowerCase() === 'none') return [];
  return v
    .split(',')
    .map(normalizeOrigin)
    .filter((o) => o.length > 0);
}

export function applyCors(req: IncomingMessage, res: ServerResponse, allowed: readonly string[] | '*'): void {
  if (allowed === '*') {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else {
    res.setHeader('Vary', 'Origin');
    const origin = req.headers['origin'];
    if (typeof origin !== 'string' || !allowed.includes(origin)) return;
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token, X-Session-Secret');
}
