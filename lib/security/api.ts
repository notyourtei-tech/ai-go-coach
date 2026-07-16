import { NextResponse } from 'next/server'
import { applySecurityHeaders } from './headers'
import { rateLimiter } from './rate-limit'

export interface ApiError {
  error: string
}

/** Standard JSON error with hardened headers. */
export function apiError(status: number, error: string): NextResponse {
  const res = NextResponse.json({ error } satisfies ApiError, { status })
  return applySecurityHeaders(res)
}

/** Standard JSON success with hardened headers + optional CSP. */
export function apiJson(body: unknown, init?: ResponseInit): NextResponse {
  const res = NextResponse.json(body, init)
  return applySecurityHeaders(res)
}

/**
 * Apply a rate limit (sliding window). Returns a 429 response when exceeded,
 * or null when the request may proceed. Adds RateLimit-* headers.
 */
export async function enforceRateLimit(
  key: string,
  max: number,
  windowMs: number,
): Promise<NextResponse | null> {
  const r = await rateLimiter.limit(key, max, windowMs)
  if (r.success) return null
  const retryAfter = Math.max(1, Math.ceil((r.resetAt - Date.now()) / 1000))
  const res = NextResponse.json(
    { error: 'Too many requests, please slow down.' } satisfies ApiError,
    { status: 429, headers: { 'Retry-After': String(retryAfter) } },
  )
  res.headers.set('X-RateLimit-Limit', String(max))
  res.headers.set('X-RateLimit-Remaining', String(r.remaining))
  res.headers.set('X-RateLimit-Reset', String(Math.ceil(r.resetAt / 1000)))
  return applySecurityHeaders(res)
}
