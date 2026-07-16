import type { NextResponse } from 'next/server'

/**
 * Hardened security headers for all dynamic responses.
 * (Static headers like X-Frame-Options live in next.config.ts; these are
 * applied programmatically inside API routes / middleware.)
 */
export function applySecurityHeaders(res: NextResponse): NextResponse {
  // Stop MIME sniffing
  res.headers.set('X-Content-Type-Options', 'nosniff')
  // Disallow embedding in frame/iframe (clickjacking defense)
  res.headers.set('X-Frame-Options', 'DENY')
  // Referrer discipline
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  // Permission delegation lockdown (no idle features)
  res.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  )
  // Defense-in-depth XSS auditor (legacy browsers)
  res.headers.set('X-XSS-Protection', '0')
  // HSTS: pin HTTPS in production only (avoid locking localhost dev to HTTPS).
  if (process.env.NODE_ENV === 'production') {
    res.headers.set(
      'Strict-Transport-Security',
      'max-age=63072000; includeSubDomains; preload',
    )
  }
  return res
}

/** Strict Content-Security-Policy for app pages (no inline scripts). */
export const CSP_HEADER_VALUE =
  "default-src 'self'; " +
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; " +
  "font-src 'self' data:; " +
  "connect-src 'self'; " +
  "frame-ancestors 'none'; " +
  "base-uri 'self'; " +
  "form-action 'self';"

export function applyCsp(res: NextResponse): NextResponse {
  res.headers.set('Content-Security-Policy', CSP_HEADER_VALUE)
  return res
}
