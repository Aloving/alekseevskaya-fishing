/**
 * Async static file server with bounded in-memory LRU cache and pre-computed gzip buffers.
 * Eliminates blocking fs.*Sync and zlib.gzipSync calls from the Node.js event loop.
 */
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { gzip } from 'node:zlib';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
const HASHED_ASSET_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(js|css)$/;
const GZIP_MIN_BYTES = 1024;
const MAX_CACHE_BYTES = 24 * 1024 * 1024;
const MAX_SINGLE_CACHED_FILE = 4 * 1024 * 1024;

interface CachedStaticEntry {
  readonly mtimeMs: number;
  readonly size: number;
  readonly etag: string;
  readonly mime: string;
  readonly raw: Buffer;
  readonly gz: Buffer | null;
  readonly immutable: boolean;
  readonly byteCost: number;
}

export function gzipAsync(raw: Buffer, level = 4): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    gzip(raw, { level }, (err, out) => {
      if (err) reject(err);
      else resolve(out);
    });
  });
}

export function acceptsGzip(req: IncomingMessage): boolean {
  const enc = req.headers['accept-encoding'];
  return typeof enc === 'string' && /\bgzip\b/i.test(enc);
}

export class StaticFileCache {
  private readonly cache = new Map<string, CachedStaticEntry>();
  private totalBytes = 0;

  private put(key: string, entry: CachedStaticEntry): void {
    const prev = this.cache.get(key);
    if (prev) {
      this.totalBytes -= prev.byteCost;
      this.cache.delete(key);
    }
    if (entry.byteCost > MAX_SINGLE_CACHED_FILE) return;
    while (this.totalBytes + entry.byteCost > MAX_CACHE_BYTES && this.cache.size > 0) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldest) this.totalBytes -= oldest.byteCost;
    }
    this.cache.set(key, entry);
    this.totalBytes += entry.byteCost;
  }

  private get(key: string): CachedStaticEntry | undefined {
    const hit = this.cache.get(key);
    if (!hit) return undefined;
    // Touch LRU order
    this.cache.delete(key);
    this.cache.set(key, hit);
    return hit;
  }

  async serve(
    req: IncomingMessage,
    res: ServerResponse,
    staticDir: string,
    pathname: string,
    isHead = false,
  ): Promise<boolean> {
    const normalizedRoot = normalize(staticDir);
    const rootPrefix = normalizedRoot.endsWith(sep) ? normalizedRoot : `${normalizedRoot}${sep}`;
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = normalize(join(normalizedRoot, rel));
    if (candidate !== normalizedRoot && !candidate.startsWith(rootPrefix)) return false;

    const immutable = HASHED_ASSET_RE.test(pathname);
    let filePath = candidate;
    let entry = this.get(filePath);

    if (!entry || !entry.immutable) {
      let st = await stat(filePath).catch(() => null);
      if (!st || !st.isFile()) {
        // Missing asset files with an explicit extension should return 404 rather than index.html
        if (pathname !== '/' && extname(pathname)) return false;
        filePath = join(normalizedRoot, 'index.html');
        entry = this.get(filePath);
        st = await stat(filePath).catch(() => null);
        if (!st || !st.isFile()) return false;
      }

      if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
        const ext = extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
        const etag = `W/"${st.size.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`;
        const isNoCache = pathname === '/sw.js' || ext === '.html';

        // Fast 304 check before reading file from disk if client already has matching ETag
        if (!isNoCache && req.headers['if-none-match'] === etag) {
          res.writeHead(304, {
            'Content-Type': mime,
            ETag: etag,
            'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=604800',
          });
          res.end();
          return true;
        }

        const raw = await readFile(filePath);
        const gz = COMPRESSIBLE_EXTS.has(ext) && raw.length >= GZIP_MIN_BYTES ? await gzipAsync(raw, 6) : null;
        entry = {
          mtimeMs: st.mtimeMs,
          size: st.size,
          etag,
          mime,
          raw,
          gz,
          immutable,
          byteCost: raw.length + (gz ? gz.length : 0),
        };
        this.put(filePath, entry);
      }
    }

    const ext = extname(filePath).toLowerCase();
    const isNoCache = pathname === '/sw.js' || ext === '.html';
    const headers: Record<string, string> = {
      'Content-Type': entry.mime,
      ETag: entry.etag,
      'Cache-Control': isNoCache
        ? 'no-cache, no-store, must-revalidate'
        : entry.immutable
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=604800',
    };

    if (!isNoCache && req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    const useGzip = entry.gz !== null && acceptsGzip(req);
    const body = useGzip ? entry.gz! : entry.raw;
    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    headers['Content-Length'] = String(body.length);
    res.writeHead(200, headers);
    res.end(isHead ? undefined : body);
    return true;
  }
}
