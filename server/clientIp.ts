/**
 * Resolves the client IP for rate limiting. `X-Forwarded-For` is trusted only for the configured
 * number of reverse-proxy hops (TRUST_PROXY), so direct clients cannot spoof their address.
 */
import type { IncomingMessage } from 'node:http';

function normalizeIp(raw: string): string {
  const trimmed = raw.trim().slice(0, 64);
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

/** `true` -> 1 hop, a positive integer -> that many hops, anything else -> 0 (do not trust headers). */
export function parseTrustProxy(raw: string | undefined): number {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'true') return 1;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= 10 ? n : 0;
}

export function resolveClientIp(req: IncomingMessage, trustProxyHops: number): string {
  const socketIp = normalizeIp(req.socket?.remoteAddress ?? '');
  if (trustProxyHops > 0) {
    const raw = req.headers['x-forwarded-for'];
    const header = Array.isArray(raw) ? raw.join(',') : (raw ?? '');
    const chain = header
      .split(',')
      .map((part) => normalizeIp(part))
      .filter((part) => part.length > 0);
    if (chain.length > 0) {
      // Each trusted proxy appends the peer it saw; the entry `hops` from the end is the real client.
      return chain[Math.max(0, chain.length - trustProxyHops)] ?? socketIp ?? 'unknown';
    }
  }
  return socketIp || 'unknown';
}
