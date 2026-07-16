import {
  genmoveWithKataGo,
  genmoveWithLeela,
  gtpToXY,
  resolveHumanModel,
  type MoveRec,
} from '@/lib/katago/engines'
import { kataGoPool } from '@/lib/katago/pool'
import { enforceRateLimit, apiError, apiJson } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'
import { getEnginePolicy } from '@/lib/katago/engine-config'
import { genmoveHeuristic } from '@/lib/katago/heuristic'

interface MoveBody {
  moves?: { x: number; y: number; color: 'black' | 'white' }[]
  boardSize?: number
  komi?: number
  color?: 'black' | 'white'
  maxVisits?: number
  engine?: 'katago' | 'leela'
  strength?: 'fast' | 'strong'
  /** KataGo human-SL profile (e.g. 'preaz_9d') for true rank-based play. */
  humanProfile?: string
  /** humanSLChosenMovePickLambda: smaller → stronger & more off-joseki. */
  pickLambda?: number
}

function visitsForBoard(boardSize: number, override?: number): number {
  if (override && override > 0) return Math.min(override, 80)
  if (boardSize <= 9) return 40
  if (boardSize <= 13) return 30
  return 20
}

export async function POST(request: Request) {
  // CPU-heavy: max 6 AI-move requests per IP per minute (KataGo spawns/search).
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`ai-move:${ip}`, 30, 60 * 1000)
  if (limited) return limited

  try {
    let body: MoveBody
    try {
      body = (await request.json()) as MoveBody
    } catch {
      return apiError(400, 'Invalid JSON body')
    }
    const { moves, boardSize, komi, color, engine, strength, humanProfile, pickLambda } = body

    if (!moves || !boardSize || !color) {
      return apiError(400, 'Missing required fields: moves, boardSize, color')
    }
    if (!Array.isArray(moves) || moves.length > 1000) {
      return apiError(400, 'Moves must be an array (max 1000)')
    }


    const validColors = new Set(['black', 'white'])
    const moveRecs: MoveRec[] = moves
      .filter((m) => typeof m.x === 'number' && typeof m.y === 'number' && validColors.has(m.color))
      .map((m) => ({ x: m.x, y: m.y, color: m.color }))

    // --- Engine policy: never block a request for minutes on CPU boxes. ---
    const policy = getEnginePolicy()
    const humanModel = humanProfile ? resolveHumanModel() : null

    // ── Human-SL mode (true rank-based play, incl. 9d that will deviate
    // from joseki on its own judgment) ──
    // Only runs when a REAL neural engine is allowed (i.e. a GPU is signalled,
    // via AI_ENGINE_MODE=katago/leela or AI_HAS_GPU=1). On CPU-only boxes this
    // branch is SKIPPED entirely — KataGo CPU inference takes minutes per move
    // and would stall gameplay. The human-SL net supplies the move distribution,
    // so low visits suffice on GPU; on timeout/failure it falls through to the
    // heuristic fallback below. Needs the human-SL model file + a rank profile.
    // Runs as a cold-spawn (with -human-model + GTP `param humanSLProfile`)
    // rather than through the normal analysis pool, so it never pollutes the
    // human-model-free process used for winrate analysis.
    if (humanProfile && humanModel && policy.neuralAllowed) {
      const v = Math.min(visitsForBoard(boardSize, body.maxVisits), 60)
      const hVertex = await genmoveWithKataGo({
        boardSize,
        komi: komi ?? 7.5,
        moves: moveRecs,
        color,
        visits: v,
        strength,
        timeoutMs: policy.maxGenmoveMs,
        humanProfile,
        pickLambda: pickLambda ?? 2000,
      })
      if (hVertex) {
        if (hVertex.toLowerCase() === 'pass' || hVertex.toLowerCase() === 'resign') {
          return apiJson({ move: hVertex.toLowerCase(), human: true })
        }
        const xy = gtpToXY(hVertex, boardSize)
        if (!xy) return apiError(500, 'Invalid coordinate from engine')
        return apiJson({ move: { x: xy.x, y: xy.y }, engine: 'katago-human', human: true })
      }
      // otherwise fall through to heuristic fallback
    }

    // ── Normal neural search (only when allowed: real GPU / explicit katago
    // mode). On CPU-only boxes this branch is skipped entirely to avoid the
    // multi-minute full-strength search. ──
    if (policy.neuralAllowed) {
      const visits = Math.min(visitsForBoard(boardSize, body.maxVisits), policy.maxVisits)
      const timeoutMs = policy.maxGenmoveMs

      let vertex: string | null = null

      if (engine === 'leela') {
        vertex = await genmoveWithLeela({ boardSize, komi: komi ?? 7.5, moves: moveRecs, color, visits, timeoutMs })
      } else {
        // Persistent pool (no per-call spawn); fall back to cold-spawn if needed.
        vertex = await kataGoPool.genmove({
          boardSize,
          komi: komi ?? 7.5,
          moves: moveRecs,
          color,
          visits,
          strength,
          timeoutMs,
        })
        if (!vertex) {
          vertex = await genmoveWithKataGo({
            boardSize,
            komi: komi ?? 7.5,
            moves: moveRecs,
            color,
            visits,
            strength,
            timeoutMs,
          })
        }
      }

      if (vertex) {
        if (vertex.toLowerCase() === 'pass' || vertex.toLowerCase() === 'resign') {
          return apiJson({ move: vertex.toLowerCase() })
        }
        const xy = gtpToXY(vertex, boardSize)
        if (!xy) return apiError(500, 'Invalid coordinate from engine')
        return apiJson({ move: { x: xy.x, y: xy.y } })
      }
    }

    // Neural engine unavailable / disallowed / timed out → graceful heuristic
    // fallback instead of a hard 503, so gameplay never stalls.
    const hm = genmoveHeuristic(boardSize, moveRecs, color)
    if (hm === 'pass') return apiJson({ move: 'pass', engine: 'heuristic', fallback: true })
    return apiJson({ move: { x: hm.x, y: hm.y }, engine: 'heuristic', fallback: true })
  } catch (error) {
    reportError(error, { route: 'api/ai/move' })
    return apiError(500, 'AI move failed')
  }
}
