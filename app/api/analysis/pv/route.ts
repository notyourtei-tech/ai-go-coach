import { NextResponse } from 'next/server'
import {
  analyzeWithKataGo,
  analyzeWithLeela,
  type MoveRec,
  type TopMove,
  engineAvailable,
} from '@/lib/katago/engines'
import { kataGoPool } from '@/lib/katago/pool'
import { GoRules } from '@/lib/game/rules'
import { reportError } from '@/lib/observability/report'

interface PVBody {
  boardState?: string
  moves?: { x: number; y: number; color: 'black' | 'white' }[]
  boardSize?: number
  komi?: number
  color?: 'black' | 'white'
  engine?: 'katago' | 'leela'
  maxVisits?: number
  mode?: 'fast' | 'deep'
}

function visitsForBoard(boardSize: number, override?: number): number {
  if (override && override > 0) return Math.min(override, 60)
  if (boardSize <= 9) return 30
  if (boardSize <= 13) return 20
  return 16
}

/** Signed influence grid (black +, white -) for the heuristic PV builder. */
function computeInfluence(board: number[][], boardSize: number): number[][] {
  const influence: number[][] = Array(boardSize).fill(null).map(() => Array(boardSize).fill(0))
  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) {
      const cell = board[y][x]
      if (cell === 0) continue
      const sign = cell === 1 ? 1 : -1
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize) {
            const dist = Math.sqrt(dx * dx + dy * dy)
            if (dist <= 2) influence[ny][nx] += sign * (1 - dist / 3)
          }
        }
      }
    }
  }
  return influence
}

const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'
function toGTP(x: number, y: number, boardSize: number): string {
  if (x < 0) return 'pass'
  return `${GTP_LETTERS[x]}${boardSize - y}`
}

/** Greedy forward PV from a starting move (no engine, used when offline). */
function buildHeuristicPV(
  board: number[][],
  boardSize: number,
  sx: number,
  sy: number,
  startColor: 'black' | 'white',
  depth: number,
): string[] {
  const b = board.map((row) => [...row])
  b[sy][sx] = startColor === 'black' ? 1 : 2
  const seq = [toGTP(sx, sy, boardSize)]
  let color: 'black' | 'white' = startColor === 'black' ? 'white' : 'black'
  for (let d = 0; d < depth; d++) {
    const inf = computeInfluence(b, boardSize)
    let best: { x: number; y: number } | null = null
    let bestScore = -Infinity
    for (let y = 0; y < boardSize; y++) {
      for (let x = 0; x < boardSize; x++) {
        if (b[y][x] !== 0) continue
        const s = Math.abs(inf[y][x])
        if (s > bestScore) { bestScore = s; best = { x, y } }
      }
    }
    if (!best || bestScore <= 0) break
    b[best.y][best.x] = color === 'black' ? 1 : 2
    seq.push(toGTP(best.x, best.y, boardSize))
    color = color === 'black' ? 'white' : 'black'
  }
  return seq
}

interface HeuristicPV {
  winrate: number
  scoreLead: number
  topMoves: TopMove[]
}

/** Heuristic fallback that also returns a (synthetic) PV per candidate. */
function simulateWithPV(boardState: string, boardSize: number, komi: number, color: 'black' | 'white'): HeuristicPV {
  void komi
  const board: number[][] = Array(boardSize).fill(null).map(() => Array(boardSize).fill(0))
  try {
    boardState.split(';').forEach((row, y) => {
      if (y < boardSize) row.split(',').map(Number).forEach((cell, x) => { if (x < boardSize) board[y][x] = cell })
    })
  } catch { /* ignore */ }

  let blackCount = 0
  let whiteCount = 0
  board.forEach((row, y) => row.forEach((cell, x) => {
    if (cell === 1) blackCount++
    else if (cell === 2) whiteCount++
  }))

  const influence = computeInfluence(board, boardSize)
  const candidates: Array<{ x: number; y: number; score: number }> = []
  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) {
      if (board[y][x] === 0) candidates.push({ x, y, score: Math.abs(influence[y][x]) })
    }
  }
  candidates.sort((a, b) => b.score - a.score)

  const topMoves: TopMove[] = candidates.slice(0, 5).map((c, i) => ({
    move: toGTP(c.x, c.y, boardSize),
    winrate: 0.5 + (c.score > 0 ? 0.05 : -0.05) - i * 0.02,
    visits: Math.floor(c.score * 100) || 100,
    pv: buildHeuristicPV(board, boardSize, c.x, c.y, color, i === 0 ? 8 : 5),
  }))

  const scoreDiff = blackCount - whiteCount
  return {
    winrate: Math.max(0.1, Math.min(0.9, 0.5 + scoreDiff / 40)),
    scoreLead: scoreDiff,
    topMoves: topMoves.length > 0 ? topMoves : [{ move: toGTP(Math.floor(boardSize / 2), Math.floor(boardSize / 2), boardSize), winrate: 0.5, visits: 100, pv: [] }],
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PVBody
    const boardSize = body.boardSize || 19
    const komi = body.komi ?? 7.5
    const color = body.color || 'black'
    const visits = visitsForBoard(boardSize, body.maxVisits)
    const mode: 'fast' | 'deep' = body.mode === 'deep' ? 'deep' : 'fast'

    const moves: MoveRec[] =
      body.moves && body.moves.length > 0
        ? body.moves.map((m) => ({ x: m.x, y: m.y, color: m.color }))
        : []

    // ---- Real neural engine (when available) → true principal variation ----
    if (mode === 'deep' && moves.length > 0) {
      let real = null as Awaited<ReturnType<typeof analyzeWithKataGo>> | null
      try {
        if (body.engine === 'leela') {
          real = await analyzeWithLeela({ boardSize, komi, moves, color, visits })
        } else {
          real = await kataGoPool.analyze({ boardSize, komi, moves, color, visits, strength: 'fast' })
          if (!real) real = await analyzeWithKataGo({ boardSize, komi, moves, color, visits })
        }
      } catch {
        real = null
      }
      if (real && real.topMoves.length > 0) {
        return NextResponse.json({
          success: true,
          source: 'neural',
          candidates: real.topMoves.map((m) => ({ move: m.move, winrate: m.winrate, visits: m.visits, pv: m.pv || [] })),
        })
      }
    }

    // ---- Heuristic fallback (instant, works offline) ----
    let boardState = body.boardState
    if (!boardState && moves.length > 0) {
      const rules = new GoRules(boardSize)
      for (const m of moves) if (m.x >= 0) rules.placeStone(m.x, m.y, m.color)
      const board = rules.getBoard()
      boardState = board.map((row) => row.join(',')).join(';')
    }
    if (!boardState) {
      return NextResponse.json({ error: 'Board state or moves are required' }, { status: 400 })
    }
    const sim = simulateWithPV(boardState, boardSize, komi, color)
    return NextResponse.json({
      success: true,
      source: 'heuristic',
      candidates: sim.topMoves.map((m) => ({ move: m.move, winrate: m.winrate, visits: m.visits, pv: m.pv || [] })),
    })
  } catch (error) {
    reportError(error, { route: 'api/analysis/pv' })
    return NextResponse.json({ error: 'PV analysis failed' }, { status: 500 })
  }
}
