import { describe, it, expect } from "vitest";
import { JoinRateLimiter } from "./rateLimit";

describe("JoinRateLimiter", () => {
  it("is not blocked when no failures recorded", () => {
    const limiter = new JoinRateLimiter({ maxAttempts: 3 });
    expect(limiter.isBlocked("1.2.3.4")).toBe(false);
  });

  it("blocks after maxAttempts failures", () => {
    const limiter = new JoinRateLimiter({ maxAttempts: 3 });
    const ip = "1.2.3.4";
    limiter.recordFailure(ip);
    limiter.recordFailure(ip);
    expect(limiter.isBlocked(ip)).toBe(false);
    limiter.recordFailure(ip);
    expect(limiter.isBlocked(ip)).toBe(true);
  });

  it("different IPs are tracked independently", () => {
    const limiter = new JoinRateLimiter({ maxAttempts: 2 });
    limiter.recordFailure("1.1.1.1");
    limiter.recordFailure("1.1.1.1");
    limiter.recordFailure("2.2.2.2");

    expect(limiter.isBlocked("1.1.1.1")).toBe(true);
    expect(limiter.isBlocked("2.2.2.2")).toBe(false);
  });

  it("window expires and counter resets", () => {
    let time = 1000;
    const limiter = new JoinRateLimiter({
      maxAttempts: 2,
      windowMs: 500,
      now: () => time,
    });
    const ip = "1.2.3.4";

    limiter.recordFailure(ip);
    limiter.recordFailure(ip);
    expect(limiter.isBlocked(ip)).toBe(true);

    // Advance clock past the window
    time += 600;
    expect(limiter.isBlocked(ip)).toBe(false);

    // New failure after window should start fresh
    limiter.recordFailure(ip);
    expect(limiter.isBlocked(ip)).toBe(false); // only 1 failure, max is 2
  });

  it("reset clears the bucket", () => {
    const limiter = new JoinRateLimiter({ maxAttempts: 1 });
    const ip = "1.2.3.4";
    limiter.recordFailure(ip);
    expect(limiter.isBlocked(ip)).toBe(true);
    limiter.reset(ip);
    expect(limiter.isBlocked(ip)).toBe(false);
  });
});
