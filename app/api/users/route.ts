import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'

export async function GET(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`user-search:${ip}`, 30, 60 * 1000)
  if (limited) return limited

  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  const { searchParams } = new URL(request.url)
  const q = (searchParams.get('q') || '').trim().slice(0, 40)
  const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '10', 10), 1), 20)

  if (q.length < 1) return apiJson({ users: [] })

  // Case-insensitive prefix match on name/email. Exclude self.
  const users = await prisma.user.findMany({
    where: {
      AND: [
        { id: { not: me.id } },
        {
          OR: [
            { name: { contains: q } },
            { email: { contains: q } },
            { username: { contains: q } },
          ],
        },
      ],
    },
    select: {
      id: true,
      name: true,
      username: true,
      avatar: true,
      level: true,
      bio: true,
    },
    take: limit,
  })

  // Normalize for SQLite case-insensitive (Prisma SQLite is case-sensitive by default).
  const lower = q.toLowerCase()
  const filtered = users
    .filter((u) => {
      const n = (u.name || '').toLowerCase()
      const u2 = (u.username || '').toLowerCase()
      return n.startsWith(lower) || u2.startsWith(lower)
    })
    .slice(0, limit)

  return apiJson({ users: filtered })
}
