import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'
import { canManageFriendship } from '@/lib/social/relations'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  const { id } = await params
  if (typeof id !== 'string' || id.length > 40) return apiError(400, 'Invalid id')

  let body: { action?: string } = {}
  try { body = await request.json() } catch { /* ignore */ }
  const action = body.action

  const rel = await prisma.friendship.findUnique({ where: { id } })
  if (!rel) return apiError(404, 'Request not found')

  // Authorization: only the addressee can accept/reject; either party can remove.
  if (!canManageFriendship(me.id, rel, action === 'accept' || action === 'reject' ? action : 'remove')) {
    return apiError(403, 'Forbidden')
  }

  try {
    if (action === 'accept') {
      if (rel.status !== 'pending') return apiError(409, 'Not pending')
      await prisma.friendship.update({ where: { id }, data: { status: 'accepted' } })
      return apiJson({ status: 'accepted' })
    }
    if (action === 'reject') {
      await prisma.friendship.delete({ where: { id } })
      return apiJson({ status: 'rejected' })
    }
    return apiError(400, 'Unknown action')
  } catch (error) {
    reportError(error, { route: 'api/friends/[id] PATCH' })
    return apiError(500, 'Internal server error')
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  const { id } = await params
  if (typeof id !== 'string' || id.length > 40) return apiError(400, 'Invalid id')

  const rel = await prisma.friendship.findUnique({ where: { id } })
  if (!rel) return apiError(404, 'Relationship not found')
  if (rel.userId !== me.id && rel.friendId !== me.id) return apiError(403, 'Forbidden')

  try {
    await prisma.friendship.delete({ where: { id } })
    return apiJson({ status: 'removed' })
  } catch (error) {
    reportError(error, { route: 'api/friends/[id] DELETE' })
    return apiError(500, 'Internal server error')
  }
}
