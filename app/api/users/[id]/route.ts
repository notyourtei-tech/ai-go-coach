import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`user-profile:${ip}`, 60, 60 * 1000)
  if (limited) return limited

  const { id } = await params
  if (typeof id !== 'string' || id.length > 40) {
    return apiError(400, 'Invalid id')
  }

  const me = await getCurrentUser()

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      username: true,
      avatar: true,
      level: true,
      totalGames: true,
      winRate: true,
      bio: true,
      location: true,
      website: true,
      createdAt: true,
      // Whether the viewer is already friends / has a pending request.
      receivedFriends: {
        where: me ? { friendId: me.id, status: 'accepted' } : { id: '__none__' },
        select: { id: true },
      },
      sentFriends: {
        where: me ? { userId: me.id } : { id: '__none__' },
        select: { id: true, status: true },
      },
    },
  })

  if (!user) return apiError(404, 'User not found')

  // Recent games (public stats only).
  const games = await prisma.game.findMany({
    where: { userId: id },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      boardSize: true,
      komi: true,
      rules: true,
      result: true,
      winner: true,
      mode: true,
      createdAt: true,
      _count: { select: { moves: true } },
    },
  })

  // Solved problems count.
  const solved = await prisma.userProgress.count({
    where: { userId: id, status: 'solved' },
  })

  const received = user.receivedFriends as { id: string }[]
  const sent = user.sentFriends as { id: string; status: string }[]

  return apiJson({
    user: {
      id: user.id,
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
      friendship: {
        isFriend: received.length > 0,
        outgoing: sent[0] || null,
      },
    },
    recentGames: games,
    solvedProblems: solved,
  })
}
