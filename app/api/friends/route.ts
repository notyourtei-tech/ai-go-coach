import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'
import { evaluateFriendRequest } from '@/lib/social/relations'

export async function GET() {
  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  const [friends, incoming, outgoing] = await Promise.all([
    // Accepted friendships (either direction).
    prisma.friendship.findMany({
      where: {
        status: 'accepted',
        OR: [{ userId: me.id }, { friendId: me.id }],
      },
      include: {
        user: { select: { id: true, name: true, username: true, avatar: true, level: true } },
        friend: { select: { id: true, name: true, username: true, avatar: true, level: true } },
      },
    }),
    // Pending requests I received.
    prisma.friendship.findMany({
      where: { friendId: me.id, status: 'pending' },
      include: {
        user: { select: { id: true, name: true, username: true, avatar: true, level: true } },
      },
    }),
    // Pending requests I sent.
    prisma.friendship.findMany({
      where: { userId: me.id, status: 'pending' },
      include: {
        friend: { select: { id: true, name: true, username: true, avatar: true, level: true } },
      },
    }),
  ])

  const toPeer = (f: typeof friends[number]) =>
    f.userId === me.id ? f.friend : f.user

  return apiJson({
    friends: friends.map((f) => toPeer(f)),
    incoming: incoming.map((f) => ({ id: f.id, user: f.user })),
    outgoing: outgoing.map((f) => ({ id: f.id, user: f.friend })),
  })
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`friend-add:${ip}`, 20, 10 * 60 * 1000)
  if (limited) return limited

  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  try {
    const body = await request.json()
    const friendId = typeof body.friendId === 'string' ? body.friendId.slice(0, 40) : ''
    if (!friendId) return apiError(400, 'Missing friendId')
    if (friendId === me.id) return apiError(400, 'Cannot friend yourself')

    const target = await prisma.user.findUnique({ where: { id: friendId } })
    if (!target) return apiError(404, 'User not found')

    // Already a relationship?
    const existing = await prisma.friendship.findFirst({
      where: { OR: [{ userId: me.id, friendId }, { userId: friendId, friendId: me.id }] },
    })

    const decision = evaluateFriendRequest(
      me.id,
      friendId,
      existing ? [existing] : [],
    )
    switch (decision.kind) {
      case 'self':
        return apiError(400, 'Cannot friend yourself')
      case 'already_friends':
        return apiError(409, 'Already friends')
      case 'already_sent':
        return apiError(409, 'Request already sent')
      case 'accept_existing': {
        const updated = await prisma.friendship.update({
          where: { id: existing!.id },
          data: { status: 'accepted' },
        })
        return apiJson({ status: 'accepted', id: updated.id })
      }
      case 'create_pending':
      case 'not_found':
        break
    }

    const created = await prisma.friendship.create({
      data: { userId: me.id, friendId, status: 'pending' },
    })
    return apiJson({ status: 'pending', id: created.id }, { status: 201 })
  } catch (error) {
    reportError(error, { route: 'api/friends POST' })
    return apiError(500, 'Internal server error')
  }
}
