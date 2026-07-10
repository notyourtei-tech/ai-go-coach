import { getPrisma } from '@/lib/prisma'
import { SESSION_COOKIE } from '@/lib/security/session'
import { apiJson } from '@/lib/security/api'

export async function POST(request: Request) {
  const token = request.headers.get('cookie')?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1]
  if (token) {
    const id = token.startsWith('gs_')
      ? (await import('node:crypto')).createHash('sha256').update(token).digest('hex')
      : token
    await getPrisma().session.deleteMany({ where: { id } }).catch(() => {})
  }
  const res = apiJson({ ok: true })
  res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 })
  return res
}
