import { NextResponse, type NextRequest } from 'next/server'
import { CSP_HEADER_VALUE } from '@/lib/security/headers'

// Pages that don't require authentication (public).
const PUBLIC_PAGES = ['/', '/login', '/play', '/practice', '/solver', '/sharetest', '/offline']
const SESSION_COOKIE = 'gs_session'

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // API routes are NOT pages: never redirect them to /login. They enforce
  // their own auth (401) so clients/SPA fetches behave correctly.
  if (pathname.startsWith('/api/')) {
    const res = NextResponse.next()
    applyApiHeaders(res)
    return res
  }

  const res = NextResponse.next()

  // --- Global security headers (applies to every response) ---
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  )
  res.headers.set('X-XSS-Protection', '0')
  // CSP only on HTML pages, never on API / static assets.
  if (!pathname.startsWith('/_next/')) {
    res.headers.set('Content-Security-Policy', CSP_HEADER_VALUE)
  }

  // --- Auth gate for protected pages ---
  const isPublic =
    PUBLIC_PAGES.includes(pathname) ||
    PUBLIC_PAGES.some((p) => p !== '/' && pathname.startsWith(p + '/'))
  const hasSession = request.cookies.has(SESSION_COOKIE)

  if (!isPublic && !hasSession) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('from', pathname)
    return NextResponse.redirect(url)
  }

  return res
}

function applyApiHeaders(res: NextResponse) {
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.headers.set('X-XSS-Protection', '0')
}

export const config = {
  // Run on everything except static assets and image optimizer.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon-192.svg|icon-512.svg|icon-maskable-512.svg|.*\\.svg$).*)'],
}
