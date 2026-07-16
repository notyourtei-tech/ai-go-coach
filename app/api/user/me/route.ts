import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'

// Clamp helper for safe string parsing.
function clampStr(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (s.length === 0) return null
  return s.slice(0, max)
}

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return apiError(401, 'Not authenticated')

  // Strip sensitive fields.
  return apiJson({
    id: user.id,
    email: user.email,
    name: user.name,
    username: user.username,
    avatar: user.avatar,
    level: user.level,
    totalGames: user.totalGames,
    winRate: user.winRate,
    bio: user.bio,
    location: user.location,
    website: user.website,
    createdAt: user.createdAt,
  })
}

export async function PATCH(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`profile-edit:${ip}`, 20, 10 * 60 * 1000)
  if (limited) return limited

  const user = await getCurrentUser()
  if (!user) return apiError(401, 'Not authenticated')

  try {
    const body = await request.json()
    const data: Record<string, unknown> = {}

    // name
    const name = clampStr(body.name, 40)
    if (body.name !== undefined) {
      if (name && !/^[\p{L}\p{N}_.\- ]+$/u.test(name)) {
        return apiError(400, '昵称包含非法字符')
      }
      data.name = name
    }
    // avatar (URL, uploaded path, or emoji)
    if (body.avatar !== undefined) {
      const avatar = clampStr(body.avatar, 300)
      if (avatar && !/^(https?:\/\/|\/|[\p{Emoji}\p{S}])/u.test(avatar)) {
        return apiError(400, '头像格式无效')
      }
      data.avatar = avatar
    }
    // username (public handle, unique, case-insensitive)
    if (body.username !== undefined) {
      const username = clampStr(body.username, 20)
      if (username && !/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        return apiError(400, '棋手ID需为3-20位字母、数字或下划线')
      }
      if (username) {
        const others = await prisma.user.findMany({
          where: { NOT: { id: user.id }, username: { not: null } },
          select: { username: true },
        })
        if (others.some((o) => (o.username || '').toLowerCase() === username.toLowerCase())) {
          return apiError(409, '该棋手ID已被占用')
        }
      }
      data.username = username
    }
    // bio
    if (body.bio !== undefined) data.bio = clampStr(body.bio, 200)
    // location
    if (body.location !== undefined) data.location = clampStr(body.location, 60)
    // website
    if (body.website !== undefined) {
      const site = clampStr(body.website, 200)
      if (site && !/^https?:\/\//i.test(site)) {
        return apiError(400, '个人链接须以 http(s):// 开头')
      }
      data.website = site
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data,
    })

    return apiJson({
      id: updated.id,
      name: updated.name,
      username: updated.username,
      avatar: updated.avatar,
      bio: updated.bio,
      location: updated.location,
      website: updated.website,
    })
  } catch (error) {
    reportError(error, { route: 'api/user/me' })
    return apiError(500, 'Internal server error')
  }
}
