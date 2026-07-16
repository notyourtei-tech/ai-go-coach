import { getPrisma } from '@/lib/prisma'
import { hashPassword, isWeakPassword } from '@/lib/security/password'
import { createSession, SESSION_COOKIE } from '@/lib/security/session'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import type { User } from '@prisma/client'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(request: Request) {
  // 10 registrations per IP per 10 minutes
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`reg:${ip}`, 10, 10 * 60 * 1000)
  if (limited) return limited

  let body: { email?: string; password?: string; name?: string }
  try {
    body = await request.json()
  } catch {
    return apiError(400, 'Invalid JSON body')
  }

  const email = (body.email ?? '').trim().toLowerCase()
  const password = body.password ?? ''
  const name = (body.name ?? '').trim().slice(0, 40)

  if (!EMAIL_RE.test(email)) return apiError(400, 'Invalid email address')
  if (isWeakPassword(password)) {
    return apiError(400, 'Password must be at least 8 chars and mix letters, numbers & symbols')
  }

  const prisma = getPrisma()
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) return apiError(409, 'Email already registered')

  const user: User = await prisma.user.create({
    data: { email, name: name || null, passwordHash: await hashPassword(password) },
  })

  const session = createSession(user.id)
  await prisma.session.create({
    data: {
      id: session.token,
      userId: user.id,
      userAgent: request.headers.get('user-agent')?.slice(0, 200) ?? null,
      ip: ip === 'local' ? null : ip,
      expiresAt: new Date(session.expiresAt),
    },
  })

  const res = apiJson({ ok: true, userId: user.id })
  res.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
  return res
}
