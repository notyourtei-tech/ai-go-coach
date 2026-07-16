import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'
import { canShare } from '@/lib/social/relations'

export async function GET(request: Request) {
  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  const { searchParams } = new URL(request.url)
  const kind = searchParams.get('kind') // optional filter

  const where: Record<string, unknown> = { toId: me.id }
  if (kind === 'game' || kind === 'problem') where.kind = kind

  const shares = await prisma.share.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      from: { select: { id: true, name: true, avatar: true } },
      // Light include of the referenced entity for display.
      // Prisma requires relation fields; we fetch them separately for flexibility.
    },
  })

  // Resolve refs (game / problem) individually for display.
  const resolved = await Promise.all(
    shares.map(async (s) => {
      let ref: Record<string, unknown> | null = null
      if (s.kind === 'game') {
        const g = await prisma.game.findUnique({
          where: { id: s.refId },
          select: { id: true, boardSize: true, result: true, mode: true, createdAt: true, _count: { select: { moves: true } } },
        })
        ref = g as unknown as Record<string, unknown>
      } else {
        const p = await prisma.problem.findUnique({
          where: { id: s.refId },
          select: { id: true, type: true, difficulty: true, question: true, boardSize: true },
        })
        ref = p as unknown as Record<string, unknown>
      }
      return {
        id: s.id, kind: s.kind, refId: s.refId, note: s.note, createdAt: s.createdAt,
        from: s.from, ref,
      }
    }),
  )

  return apiJson({ shares: resolved })
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`share-send:${ip}`, 30, 60 * 1000)
  if (limited) return limited

  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  try {
    const body = await request.json()
    const toId = typeof body.toId === 'string' ? body.toId.slice(0, 40) : ''
    const kind = body.kind === 'problem' ? 'problem' : 'game'
    const refId = typeof body.refId === 'string' ? body.refId.slice(0, 40) : ''
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : null

    if (!toId || !refId) return apiError(400, 'Missing toId or refId')
    if (toId === me.id) return apiError(400, 'Cannot share to yourself')

    // Must be friends.
    const rels = await prisma.friendship.findMany({
      where: {
        status: 'accepted',
        OR: [{ userId: me.id }, { friendId: me.id }],
      },
      select: { userId: true, friendId: true, status: true },
    })
    if (!canShare(me.id, toId, rels)) return apiError(403, 'You can only share with friends')

    // Verify the ref exists.
    if (kind === 'game') {
      const g = await prisma.game.findUnique({ where: { id: refId }, select: { id: true, userId: true } })
      if (!g) return apiError(404, 'Game not found')
      // Can only share your own game.
      if (g.userId !== me.id) return apiError(403, 'Cannot share others game')
    } else {
      const p = await prisma.problem.findUnique({ where: { id: refId }, select: { id: true } })
      if (!p) return apiError(404, 'Problem not found')
    }

    const share = await prisma.share.create({
      data: { fromId: me.id, toId, kind, refId, note },
    })
    return apiJson({ id: share.id }, { status: 201 })
  } catch (error) {
    reportError(error, { route: 'api/share POST' })
    return apiError(500, 'Internal server error')
  }
}
