/**
 * Lightweight in-memory sliding-window rate limiter.
 *
 * NOTE: In a multi-instance / serverless production deployment you MUST swap
 * this for a shared store (Upstash Redis, Vercel KV, etc.) — the interface
 * `RateLimiter` is intentionally small so the backend can be replaced
 * without touching call sites.
 */

export interface RateLimitResult {
  success: boolean
  remaining: number
  resetAt: number
}

interface Bucket {
  count: number
  resetAt: number
}

export interface RateLimiter {
  limit(key: string, max: number, windowMs: number): RateLimitResult
}

class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, Bucket>()
  private sweepAt = 0

  limit(key: string, max: number, windowMs: number): RateLimitResult {
    const now = Date.now()
    // Periodically drop expired buckets to avoid unbounded memory growth.
    if (now - this.sweepAt > 60_000) {
      this.sweepAt = now
      for (const [k, b] of this.buckets) {
        if (b.resetAt <= now) this.buckets.delete(k)
      }
    }
    let b = this.buckets.get(key)
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + windowMs }
      this.buckets.set(key, b)
    }
    b.count += 1
    const success = b.count <= max
    return {
      success,
      remaining: Math.max(0, max - b.count),
      resetAt: b.resetAt,
    }
  }
}

const globalForRl = globalThis as unknown as { __rl?: RateLimiter }
export const rateLimiter: RateLimiter =
  globalForRl.__rl ?? (globalForRl.__rl = new MemoryRateLimiter())
