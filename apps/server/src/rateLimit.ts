/**
 * In-memory rate limiter that counts FAILED join attempts per IP.
 *
 * Only failures increment the counter; successful joins do not.
 * State is in-process, so it resets on server restart.  That is acceptable –
 * a brief restart doesn't meaningfully help an attacker brute-forcing 8-char
 * codes (30^8 ≈ 656 billion combinations).
 *
 * The clock is injectable so tests can freeze time and test window expiry
 * without real delays.
 */

type Clock = () => number;

interface Bucket {
  count: number;
  windowStart: number;
}

export class JoinRateLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly now: Clock;
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    opts: { maxAttempts?: number; windowMs?: number; now?: Clock } = {}
  ) {
    this.maxAttempts = opts.maxAttempts ?? 10;
    this.windowMs = opts.windowMs ?? 15 * 60 * 1000; // 15 min
    this.now = opts.now ?? (() => Date.now());
  }

  isBlocked(ip: string): boolean {
    const bucket = this.buckets.get(ip);
    if (!bucket) return false;
    if (this.now() - bucket.windowStart > this.windowMs) {
      this.buckets.delete(ip);
      return false;
    }
    return bucket.count >= this.maxAttempts;
  }

  recordFailure(ip: string): void {
    const now = this.now();
    const existing = this.buckets.get(ip);
    if (!existing || now - existing.windowStart > this.windowMs) {
      this.buckets.set(ip, { count: 1, windowStart: now });
    } else {
      existing.count += 1;
    }
  }

  /** Exposed for tests that want to reset a specific IP. */
  reset(ip: string): void {
    this.buckets.delete(ip);
  }
}
