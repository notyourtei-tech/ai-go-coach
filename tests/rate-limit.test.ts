import { describe, it, expect, beforeEach, vi } from 'vitest'
import { rateLimiter } from '@/lib/security/rate-limit'

// These tests target the in-memory backend (no UPSTASH_* env in test env).

describe('rate limiter (memory backend)', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  it('allows requests up to the limit then blocks', async () => {
    const key = `test:${Math.random()}`
    const max = 3
    const win = 60_000
    const results = []
    for (let i = 0; i < 5; i++) {
      results.push(await rateLimiter.limit(key, max, win))
    }
    expect(results.slice(0, 3).every((r) => r.success)).toBe(true)
    expect(results[3].success).toBe(false)
    expect(results[4].success).toBe(false)
  })

  it('reports decreasing remaining counts', async () => {
    const key = `rem:${Math.random()}`
    const r1 = await rateLimiter.limit(key, 5, 60_000)
    const r2 = await rateLimiter.limit(key, 5, 60_000)
    expect(r1.remaining).toBe(4)
    expect(r2.remaining).toBe(3)
  })

  it('isolates different keys', async () => {
    const a = `a:${Math.random()}`
    const b = `b:${Math.random()}`
    await rateLimiter.limit(a, 1, 60_000) // exhaust a
    const aSecond = await rateLimiter.limit(a, 1, 60_000)
    const bFirst = await rateLimiter.limit(b, 1, 60_000)
    expect(aSecond.success).toBe(false)
    expect(bFirst.success).toBe(true)
  })

  it('resets after the window elapses', async () => {
    vi.useFakeTimers()
    const key = `reset:${Math.random()}`
    const win = 1000
    expect((await rateLimiter.limit(key, 1, win)).success).toBe(true)
    expect((await rateLimiter.limit(key, 1, win)).success).toBe(false)
    // advance beyond the window
    vi.advanceTimersByTime(1500)
    expect((await rateLimiter.limit(key, 1, win)).success).toBe(true)
    vi.useRealTimers()
  })

  it('sets a future resetAt timestamp', async () => {
    const key = `ts:${Math.random()}`
    const now = Date.now()
    const r = await rateLimiter.limit(key, 2, 5000)
    expect(r.resetAt).toBeGreaterThan(now)
    expect(r.resetAt).toBeLessThanOrEqual(now + 5000 + 50)
  })
})
