import { parseSGF, type RecordSetup } from '@/lib/sgf/parser'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  // Rate limit: 60 reads per IP per minute.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`game-get:${ip}`, 60, 60 * 1000)
  if (limited) return limited

  const user = await getCurrentUser()
  const { id } = await params

  // Basic id shape guard (cuid length ~25). Prevents noisy DB hits.
  if (typeof id !== 'string' || id.length > 40) {
    return apiError(400, 'Invalid id')
  }

  const game = await prisma.game.findUnique({
    where: { id },
    include: {
      moves: { orderBy: { moveNumber: 'asc' } },
      analyses: { orderBy: { moveNumber: 'asc' } },
    },
  })

  if (!game) return apiError(404, 'Game not found')
  // Authorization: a logged-in user may only fetch their own game.
  // (Guest 'default-user' games are world-readable to keep the demo usable.)
  if (user && game.userId !== user.id && game.userId !== 'default-user') {
    return apiError(403, 'Forbidden')
  }

  // Retain access to older games even if their original SGF was malformed.
  let recordSetup: RecordSetup | undefined
  if (game.sgfContent) {
    try {
      const { gameInfo } = parseSGF(game.sgfContent)
      if (gameInfo.setup && gameInfo.boardSize === game.boardSize) {
        recordSetup = { setup: gameInfo.setup, handicap: gameInfo.handicap }
      }
    } catch { /* fall back to the saved moves */ }
  }
  return apiJson({ ...game, recordSetup })
}
