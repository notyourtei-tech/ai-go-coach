import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'
import { canMessage } from '@/lib/social/relations'

export async function GET(request: Request) {
  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  const { searchParams } = new URL(request.url)
  const peerId = searchParams.get('peerId')

  // List conversations (latest message per friend).
  if (!peerId) {
    const sent = await prisma.message.findMany({
      where: { fromId: me.id },
      select: { toId: true },
      distinct: ['toId'],
    })
    const recv = await prisma.message.findMany({
      where: { toId: me.id },
      select: { fromId: true },
      distinct: ['fromId'],
    })
    const peerIds = Array.from(new Set([...sent.map((s) => s.toId), ...recv.map((r) => r.fromId)]))
    const users = await prisma.user.findMany({
      where: { id: { in: peerIds } },
      select: { id: true, name: true, avatar: true },
    })
    const convos = await Promise.all(
      users.map(async (u) => {
        const last = await prisma.message.findFirst({
          where: {
            OR: [
              { fromId: me.id, toId: u.id },
              { fromId: u.id, toId: me.id },
            ],
          },
          orderBy: { createdAt: 'desc' },
        })
        const unread = await prisma.message.count({
          where: { fromId: u.id, toId: me.id, read: false },
        })
        return {
          peer: u,
          last: last ? { body: last.body, createdAt: last.createdAt, fromId: last.fromId } : null,
          unread,
        }
      }),
    )
    convos.sort((a, b) => {
      const ta = a.last ? new Date(a.last.createdAt).getTime() : 0
      const tb = b.last ? new Date(b.last.createdAt).getTime() : 0
      return tb - ta
    })
    return apiJson({ conversations: convos })
  }

  // Single conversation thread.
  if (peerId.length > 40) return apiError(400, 'Invalid peerId')
  // Must be friends to read the thread.
  const rels = await prisma.friendship.findMany({
    where: {
      status: 'accepted',
      OR: [{ userId: me.id }, { friendId: me.id }],
    },
    select: { userId: true, friendId: true, status: true },
  })
  if (!canMessage(me.id, peerId, rels)) return apiError(403, 'Not friends')

  const msgs = await prisma.message.findMany({
    where: {
      OR: [
        { fromId: me.id, toId: peerId },
        { fromId: peerId, toId: me.id },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: 200,
  })

  // Mark incoming as read.
  await prisma.message.updateMany({
    where: { fromId: peerId, toId: me.id, read: false },
    data: { read: true },
  })

  return apiJson({
    messages: msgs.map((m) => ({
      id: m.id, fromId: m.fromId, body: m.body, createdAt: m.createdAt, read: m.read,
    })),
  })
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`msg-send:${ip}`, 60, 60 * 1000)
  if (limited) return limited

  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  try {
    const body = await request.json()
    const toId = typeof body.toId === 'string' ? body.toId.slice(0, 40) : ''
    const text = typeof (body.body ?? body.content) === 'string'
      ? String(body.body ?? body.content).trim().slice(0, 2000)
      : ''
    if (!toId) return apiError(400, 'Missing toId')
    if (!text) return apiError(400, 'Empty message')
    if (toId === me.id) return apiError(400, 'Cannot message yourself')

    const target = await prisma.user.findUnique({ where: { id: toId } })
    if (!target) return apiError(404, 'User not found')

    // Must be friends to message.
    const rels = await prisma.friendship.findMany({
      where: {
        status: 'accepted',
        OR: [{ userId: me.id }, { friendId: me.id }],
      },
      select: { userId: true, friendId: true, status: true },
    })
    if (!canMessage(me.id, toId, rels)) return apiError(403, 'You can only message friends')

    const msg = await prisma.message.create({
      data: { fromId: me.id, toId, body: text },
    })
    return apiJson({
      message: { id: msg.id, fromId: msg.fromId, body: msg.body, createdAt: msg.createdAt, read: false },
    }, { status: 201 })
  } catch (error) {
    reportError(error, { route: 'api/messages POST' })
    return apiError(500, 'Internal server error')
  }
}
