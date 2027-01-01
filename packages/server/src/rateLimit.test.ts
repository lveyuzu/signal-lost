import { describe, expect, it } from "vitest";
import { TokenBucket } from "./rateLimit.js";

describe("TokenBucket", () => {
  it("allows a burst, then refills at a steady rate", () => {
    let now = 0;
    const bucket = new TokenBucket(10, 5, () => now);
    const burst = Array.from({ length: 7 }, () => bucket.take());
    expect(burst).toEqual([true, true, true, true, true, false, false]);

    now += 100; // 0.1 s at 10/s refills one token
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });

  it("never stores more than the burst size, however long it waits", () => {
    let now = 0;
    const bucket = new TokenBucket(10, 3, () => now);
    now += 60_000;
    const takes = Array.from({ length: 5 }, () => bucket.take());
    expect(takes.filter(Boolean)).toHaveLength(3);
  });
});
