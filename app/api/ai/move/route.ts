import { NextResponse } from 'next/server'
import {
  genmoveWithKataGo,
  genmoveWithLeela,
  gtpToXY,
  type MoveRec,
} from '@/lib/katago/engines'
import { kataGoPool } from '@/lib/katago/pool'
import { enforceRateLimit, apiError, apiJson } from '@/lib/security/api'

interface MoveBody {
  moves?: { x: number; y: number; color: 'black' | 'white' }[]
  boardSize?: number
  komi?: number
  color?: 'black' | 'white'
  maxVisits?: number
  engine?: 'katago' | 'leela'
  strength?: 'fast' | 'strong'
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
  const limited = enforceRateLimit(`ai-move:${ip}`, 6, 60 * 1000)
  if (limited) return limited

  try {
    let body: MoveBody
    try {
      body = (await request.json()) as MoveBody
    } catch {
      return apiError(400, 'Invalid JSON body')
    }
    const { moves, boardSize, komi, color, engine, strength } = body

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
    const visits = visitsForBoard(boardSize, body.maxVisits)
    const timeoutMs = 180000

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

    if (!vertex) {
      return apiError(503, 'Engine not available or failed')
    }

    if (vertex.toLowerCase() === 'pass' || vertex.toLowerCase() === 'resign') {
      return apiJson({ move: vertex.toLowerCase() })
    }

    const xy = gtpToXY(vertex, boardSize)
    if (!xy) {
      return apiError(500, 'Invalid coordinate from engine')
    }

    return apiJson({ move: { x: xy.x, y: xy.y } })
  } catch {
    return apiError(500, 'AI move failed')
    return NextResponse.json({ error: 'AI move failed', fallback: true }, { status: 500 })
  }
}
