/**
 * Rate limiter with pluggable backend.
 *
 * - In a single-instance / local dev environment the in-memory sliding window
 *   is sufficient.
 * - In a multi-instance / serverless production deployment you MUST use a
 *   shared store. Set the env vars below and the Upstash Redis REST backend is
 *   used automatically (no extra dependency — plain fetch):
 *
 *     UPSTASH_REDIS_REST_URL=https://xxxx.upstash.io
 *     UPSTASH_REDIS_REST_TOKEN=xxxxxxxx
 *
 * The public API is intentionally async so either backend fits behind it.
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
  limit(key: string, max: number, windowMs: number): Promise<RateLimitResult>
}

/** Sliding-ish fixed-window limiter kept in process memory. */
class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, Bucket>()
  private sweepAt = 0

  async limit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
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

/**
 * Distributed limiter backed by Upstash Redis REST.
 * Uses an atomic INCR + first-hit EXPIRE (fixed window). If Redis is briefly
 * unavailable it fails OPEN (allows the request) to avoid taking the whole app
 * down — availability over strictness for a rate limiter.
 */
class UpstashRateLimiter implements RateLimiter {
  constructor(
    private url: string,
    private token: string,
  ) {}

  private async pipeline(commands: string[][]): Promise<unknown[]> {
    const res = await fetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      // Never let a slow store hang a request path forever.
      signal: AbortSignal.timeout(1500),
    })
    if (!res.ok) throw new Error(`upstash ${res.status}`)
    const data = (await res.json()) as Array<{ result?: unknown; error?: string }>
    return data.map((d) => d.result)
  }

  async limit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
    const windowSec = Math.max(1, Math.ceil(windowMs / 1000))
    const redisKey = `rl:${key}`
    try {
      const [countRaw, ttlRaw] = await this.pipeline([
        ['INCR', redisKey],
        ['TTL', redisKey],
      ])
      const count = Number(countRaw) || 0
      let ttl = Number(ttlRaw)
      // First hit in a fresh window → set expiry.
      if (ttl < 0) {
        await this.pipeline([['EXPIRE', redisKey, String(windowSec)]])
        ttl = windowSec
      }
      const resetAt = Date.now() + ttl * 1000
      const success = count <= max
      return { success, remaining: Math.max(0, max - count), resetAt }
    } catch {
      // Fail open: don't block traffic if the limiter store is down.
      return { success: true, remaining: max, resetAt: Date.now() + windowMs }
    }
  }
}

function createLimiter(): RateLimiter {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (url && token) {
    return new UpstashRateLimiter(url, token)
  }
  return new MemoryRateLimiter()
}

const globalForRl = globalThis as unknown as { __rl?: RateLimiter }
export const rateLimiter: RateLimiter =
  globalForRl.__rl ?? (globalForRl.__rl = createLimiter())
