import { getPrisma } from '@/lib/prisma'
import { verifyPassword } from '@/lib/security/password'
import { createSession, SESSION_COOKIE } from '@/lib/security/session'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'

export async function POST(request: Request) {
  // 20 login attempts per IP per 10 minutes (brute-force defense)
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`login:${ip}`, 20, 10 * 60 * 1000)
  if (limited) return limited

  let body: { email?: string; password?: string }
  try {
    body = await request.json()
  } catch {
    return apiError(400, 'Invalid JSON body')
  }

  const email = (body.email ?? '').trim().toLowerCase()
  const password = body.password ?? ''
  if (!email || !password) return apiError(400, 'Email and password required')

  const prisma = getPrisma()
  const user = await prisma.user.findUnique({ where: { email } })
  // Constant-time-ish: still run verify to avoid user-enumeration timing leak.
  const ok = user ? await verifyPassword(password, user.passwordHash) : await verifyPassword(password, 'scrypt$0000000000000000$0000000000000000')
  if (!user || !ok) return apiError(401, 'Invalid credentials')

  // Rotate: drop expired sessions for hygiene (cheap, prevents table bloat).
  await prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } }).catch(() => {})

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
