import { NextResponse } from 'next/server'
import {
  analyzeWithKataGo,
  analyzeWithLeela,
  type MoveRec,
  type AnalyzeResult,
} from '@/lib/katago/engines'
import { kataGoPool } from '@/lib/katago/pool'
import { reportError, reportWarning } from '@/lib/observability/report'

interface AnalyzeBody {
  boardState?: string
  moves?: { x: number; y: number; color: 'black' | 'white' }[]
  boardSize?: number
  komi?: number
  color?: 'black' | 'white'
  engine?: 'katago' | 'leela'
  strength?: 'fast' | 'strong'
  maxVisits?: number
  /** Two-stage control: 'fast' = instant heuristic; 'deep' = real neural. */
  mode?: 'fast' | 'deep'
}

/**
 * In-memory cache for position analyses. KataGo is slow on CPU, so caching
 * repeated positions (e.g. re-analyzing the same move) avoids re-running the
 * engine. Capped by time; keyed by size/komi/color/move-sequence.
 */
const analysisCache = new Map<string, { ts: number; payload: unknown }>()
const CACHE_TTL_MS = 10 * 60 * 1000 // 10 min

function cacheKey(boardSize: number, komi: number, color: string, moves: MoveRec[], tag: string): string {
  const seq = moves.map((m) => `${m.color}${m.x},${m.y}`).join('|')
  return `${boardSize}:${komi}:${color}:${seq}:${tag}`
}

function cacheGet(key: string): unknown | null {
  const hit = analysisCache.get(key)
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.payload
  if (hit) analysisCache.delete(key)
  return null
}

function cacheSet(key: string, payload: unknown): void {
  analysisCache.set(key, { ts: Date.now(), payload })
  // crude bound on memory
  if (analysisCache.size > 500) {
    const oldest = analysisCache.keys().next().value
    if (oldest) analysisCache.delete(oldest)
  }
}

/** Heuristic fallback (used when the neural engine is unavailable). */
function simulateAnalysis(config: {
  boardState: string
  rules?: string
  komi?: number
  maxVisits?: number
  boardSize?: number
}) {
  const boardSize = config.boardSize || 19
  const letters = 'ABCDEFGHJKLMNOPQRST'

  const board: number[][] = Array(boardSize).fill(null).map(() => Array(boardSize).fill(0))
  try {
    const rows = config.boardState.split(';')
    rows.forEach((row: string, y: number) => {
      if (y < boardSize) {
        const cells = row.split(',').map(Number)
        cells.forEach((cell: number, x: number) => {
          if (x < boardSize) board[y][x] = cell
        })
      }
    })
  } catch {
    /* ignore */
  }

  let blackCount = 0
  let whiteCount = 0
  const influence: number[][] = Array(boardSize).fill(null).map(() => Array(boardSize).fill(0))

  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) {
      if (board[y][x] === 1) {
        blackCount++
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize) {
              const dist = Math.sqrt(dx * dx + dy * dy)
              if (dist <= 2) influence[ny][nx] += 1 - dist / 3
            }
          }
        }
      } else if (board[y][x] === 2) {
        whiteCount++
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize) {
              const dist = Math.sqrt(dx * dx + dy * dy)
              if (dist <= 2) influence[ny][nx] -= 1 - dist / 3
            }
          }
        }
      }
    }
  }

  const candidates: Array<{ x: number; y: number; score: number }> = []
  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) {
      if (board[y][x] === 0) candidates.push({ x, y, score: Math.abs(influence[y][x]) })
    }
  }
  candidates.sort((a, b) => b.score - a.score)

  const topMoves = candidates.slice(0, 5).map((c, i) => ({
    move: `${letters[c.x]}${boardSize - c.y}`,
    winrate: 0.5 + (c.score > 0 ? 0.05 : -0.05) - i * 0.02,
    visits: Math.floor(c.score * 100) || 100,
    order: i + 1,
  }))

  const scoreDiff = blackCount - whiteCount
  const winrate = Math.max(0.1, Math.min(0.9, 0.5 + scoreDiff / 40))

  return {
    winrate,
    scoreLead: scoreDiff,
    topMoves: topMoves.length > 0 ? topMoves : [
      { move: `${letters[Math.floor(boardSize / 2)]}${boardSize - Math.floor(boardSize / 2)}`, winrate: 0.5, visits: 100, order: 1 },
    ],
    engine: 'heuristic' as const,
  }
}

function visitsForBoard(boardSize: number, override?: number): number {
  if (override && override > 0) return Math.min(override, 60)
  if (boardSize <= 9) return 30
  if (boardSize <= 13) return 20
  return 16
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AnalyzeBody
    const boardSize = body.boardSize || 19
    const komi = body.komi ?? 7.5
    const color = body.color || 'black'
    const visits = visitsForBoard(boardSize, body.maxVisits)
    const mode: 'fast' | 'deep' = body.mode === 'deep' ? 'deep' : 'fast'

    // Prefer a full move list (reconstructs the position exactly, incl. captures/ko).
    const moves: MoveRec[] =
      body.moves && body.moves.length > 0
        ? body.moves.map((m) => ({ x: m.x, y: m.y, color: m.color }))
        : []

    // The same moves may start from different SGF setups.
    if (body.boardState && body.boardState.length > 4096) {
      return NextResponse.json({ error: 'Board state too large' }, { status: 400 })
    }
    const key = cacheKey(boardSize, komi, color, moves, mode) + ':' + (body.boardState ?? '')
    const cached = cacheGet(key)
    if (cached) {
      return NextResponse.json({ success: true, cached: true, ...(cached as object) })
    }

    /** Build the unified response payload from an AnalyzeResult. */
    const realToPayload = (real: AnalyzeResult, source: 'neural' | 'heuristic') => ({
      success: true,
      analysis: {
        winrate: real.winrate,
        scoreLead: real.scoreLead,
        topMoves: real.topMoves.map((m) => ({
          move: m.move,
          winrate: m.winrate,
          visits: m.visits,
          order: 0,
        })),
        engine: source === 'neural' ? 'katago' : 'heuristic',
        source,
      },
      timestamp: Date.now(),
    })

    // ---- Stage 1: fast heuristic (always instant) ----
    if (mode === 'fast') {
      if (!body.boardState) {
        return NextResponse.json({ error: 'Board state or moves are required' }, { status: 400 })
      }
      const analysisResult = simulateAnalysis({ boardState: body.boardState, komi, maxVisits: body.maxVisits, boardSize })
      const payload = {
        success: true,
        analysis: { ...analysisResult, source: 'heuristic' as const },
        timestamp: Date.now(),
      }
      cacheSet(key, payload)
      return NextResponse.json(payload)
    }

    // ---- Stage 2: deep neural (real KataGo) ----
    let real: AnalyzeResult | null = null
    if (moves.length > 0) {
      try {
        if (body.engine === 'leela') {
          real = await analyzeWithLeela({ boardSize, komi, moves, color, visits })
        } else {
          // Persistent pool: no per-call spawn (~2-3s saved). Fall back to the
          // cold-spawn path only if the pool is unavailable.
          real = await kataGoPool.analyze({ boardSize, komi, moves, color, visits, strength: body.strength })
          if (!real) real = await analyzeWithKataGo({ boardSize, komi, moves, color, visits, strength: body.strength })
        }
      } catch (e) {
        reportWarning('Neural deep analysis failed, falling back to heuristic', { route: 'api/analysis/quick', detail: (e as Error).message })
      }
    }
    if (real) {
      const payload = realToPayload(real, 'neural')
      cacheSet(key, payload)
      return NextResponse.json(payload)
    }
    // Deep unavailable/timeout -> fall back to fast heuristic (clearly labeled).
    if (!body.boardState) {
      return NextResponse.json({ error: 'Board state or moves are required' }, { status: 400 })
    }
    const analysisResult = simulateAnalysis({ boardState: body.boardState, komi, maxVisits: body.maxVisits, boardSize })
    const payload = {
      success: true,
      analysis: { ...analysisResult, source: 'heuristic' as const },
      timestamp: Date.now(),
    }
    return NextResponse.json(payload)
  } catch (error) {
    reportError(error, { route: 'api/analysis/quick' })
    return NextResponse.json({ error: 'Analysis failed' }, { status: 500 })
  }
}
