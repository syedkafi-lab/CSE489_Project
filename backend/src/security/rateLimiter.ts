import crypto from "crypto";
import Redis from "ioredis";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local max_req = tonumber(ARGV[3])
local member = ARGV[4]
local window_start = now - window_ms
redis.call('ZREMRANGEBYSCORE', key, 0, window_start)
local current = redis.call('ZCARD', key)
if current >= max_req then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_ms = window_ms
  if oldest[2] then
    retry_ms = math.max(1000, tonumber(oldest[2]) + window_ms - now)
  end
  return {0, 0, math.ceil(retry_ms / 1000)}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window_ms)
return {1, max_req - current - 1, 0}
`;

const MAX_MEMORY_BUCKETS = 10_000;

/**
 * [B-07] / Control #4: Atomic Redis Lua sliding-window rate limiter with eager connection
 * and bounded, auto-pruned in-memory fallback preventing OOM leaks.
 */
export class SlidingWindowRateLimiter {
  private readonly memoryBuckets = new Map<string, { timestamps: number[]; expiresAt: number }>();
  private readonly redis: Redis | null;

  constructor(redisUrl?: string) {
    if (redisUrl && process.env.NODE_ENV !== "test") {
      this.redis = new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      this.redis.on("error", () => {
        // Gracefully fall back to bounded in-memory bucket if Redis is temporarily unavailable.
      });
    } else {
      this.redis = null;
    }
  }

  async consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs = Date.now()
  ): Promise<RateLimitResult> {
    if (this.redis && this.redis.status === "ready") {
      try {
        const member = `${nowMs}-${crypto.randomUUID()}`;
        const raw = (await this.redis.eval(
          SLIDING_WINDOW_LUA,
          1,
          `rl:${key}`,
          String(nowMs),
          String(windowMs),
          String(maxRequests),
          member
        )) as [number, number, number];
        return {
          allowed: Number(raw[0]) === 1,
          remaining: Number(raw[1]),
          retryAfterSeconds: Number(raw[2]),
        };
      } catch {
        // Fall through to bounded memory limiter
      }
    }

    this.pruneExpired(nowMs);
    const windowStart = nowMs - windowMs;
    const existing = this.memoryBuckets.get(key);
    const timestamps = (existing?.timestamps ?? []).filter((ts) => ts > windowStart);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.memoryBuckets.set(key, { timestamps, expiresAt: nowMs + windowMs });
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    timestamps.push(nowMs);
    if (this.memoryBuckets.size >= MAX_MEMORY_BUCKETS && !this.memoryBuckets.has(key)) {
      const oldestKey = this.memoryBuckets.keys().next().value;
      if (oldestKey) this.memoryBuckets.delete(oldestKey);
    }
    this.memoryBuckets.set(key, { timestamps, expiresAt: nowMs + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  private pruneExpired(nowMs: number): void {
    if (this.memoryBuckets.size < 250) return;
    for (const [k, entry] of this.memoryBuckets.entries()) {
      if (entry.expiresAt <= nowMs) {
        this.memoryBuckets.delete(k);
      }
    }
  }

  resetAll(): void {
    this.memoryBuckets.clear();
  }

  async close(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => {});
    }
  }
}
