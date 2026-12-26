/**
 * Small in-memory fixed-window rate limiter with an injectable clock (deterministic tests).
 * One instance guards one kind of action (e.g. login attempts per IP).
 */
export interface RateLimitRule {
  /** Maximum number of counted hits per window before the key is blocked. */
  readonly max: number;
  readonly windowMs: number;
}

export interface RateLimitStatus {
  readonly allowed: boolean;
  readonly retryAfterSec: number;
}

interface Bucket {
  count: number;
  resetAtMs: number;
}

const MAX_TRACKED_KEYS = 20_000;

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly rule: RateLimitRule,
    private readonly now: () => number = Date.now,
  ) {}

  /** Reads the status without counting a hit. */
  peek(key: string): RateLimitStatus {
    const bucket = this.live(key);
    if (!bucket || bucket.count < this.rule.max) return { allowed: true, retryAfterSec: 0 };
    return { allowed: false, retryAfterSec: this.retryAfter(bucket) };
  }

  /** Counts one hit; returns `allowed: false` once the window budget is exhausted. */
  hit(key: string): RateLimitStatus {
    const t = this.now();
    let bucket = this.live(key);
    if (!bucket) {
      this.prune(t);
      bucket = { count: 0, resetAtMs: t + this.rule.windowMs };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= this.rule.max) return { allowed: false, retryAfterSec: this.retryAfter(bucket) };
    bucket.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  private live(key: string): Bucket | undefined {
    const bucket = this.buckets.get(key);
    if (!bucket) return undefined;
    if (bucket.resetAtMs <= this.now()) {
      this.buckets.delete(key);
      return undefined;
    }
    return bucket;
  }

  private retryAfter(bucket: Bucket): number {
    return Math.max(1, Math.ceil((bucket.resetAtMs - this.now()) / 1000));
  }

  private prune(t: number): void {
    if (this.buckets.size < MAX_TRACKED_KEYS) return;
    for (const [k, b] of this.buckets) {
      if (b.resetAtMs <= t) this.buckets.delete(k);
    }
    // Still full (sustained flood from many IPs): drop the oldest entries.
    if (this.buckets.size >= MAX_TRACKED_KEYS) {
      let toDrop = Math.ceil(MAX_TRACKED_KEYS / 10);
      for (const k of this.buckets.keys()) {
        this.buckets.delete(k);
        if (--toDrop <= 0) break;
      }
    }
  }
}
