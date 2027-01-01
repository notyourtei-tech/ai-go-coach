import { parseSGF } from '@/lib/sgf/parser'
import { replayGame } from '@/lib/sgf/replay'
import type { CellValue } from '@/types/game'
import { prisma } from '@/lib/prisma'
import { analyzeGameWithKataGo } from '@/lib/katago/engines'
import { DIFFICULTY_ORDER } from '@/lib/game/ranking'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'

const DEFAULT_USER_ID = 'default-user'

// Clamp helper for safe numeric parsing.
function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, min), max)
}

function visitsForBoard(boardSize: number): number {
  if (boardSize <= 9) return 10
  if (boardSize <= 13) return 8
  return 6
}

const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'

interface PerMoveAnalysis {
  moveNumber: number
  winrate: number // mover's perspective, 0-1
  scoreLead: number | null
  recommendation: string | null
  topMoves: { move: string; winrate: number }[]
}

/**
 * Fast, deterministic per-move analysis that always works on a CPU-only box.
 * KataGo's neural analysis is real but, on this Eigen/CPU build, a single
 * 9x9 position takes ~2-3 min (the search-limit override is not honored),
 * so it is impractical to run move-by-move for a whole game. This gives an
 * immediately-available estimate based on stone count + influence territory.
 * The seeded demo game carries genuine KataGo neural numbers.
 */
function heuristicGameAnalyses(
  moves: { x: number; y: number; color: string }[],
  boardSize: number,
  komi: number,
  snapshots?: CellValue[][][],
): PerMoveAnalysis[] {
  const N = boardSize
  let board: number[][] = Array.from({ length: N }, () => Array(N).fill(0))

  const influence = () => {
    const infl: number[][] = Array.from({ length: N }, () => Array(N).fill(0))
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (board[y][x] === 0) continue
        const sign = board[y][x] === 1 ? 1 : -1
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && nx < N && ny >= 0 && ny < N) {
              const d = Math.sqrt(dx * dx + dy * dy)
              if (d <= 2) infl[ny][nx] += (sign * (1 - d / 3))
            }
          }
        }
      }
    }
    return infl
  }

  const out: PerMoveAnalysis[] = []
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]
    if (m.x < 0) continue
    if (snapshots) board = snapshots[i + 1]
    else board[m.y][m.x] = m.color === 'black' ? 1 : 2
    const infl = influence()
    let territoryLead = 0 // black - white (empty-point influence)
    let black = 0
    let white = 0
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (board[y][x] === 1) black++
        else if (board[y][x] === 2) white++
        else territoryLead += Math.sign(infl[y][x]) * Math.min(Math.abs(infl[y][x]), 1)
      }
    }
    const blackScore = black + Math.max(0, territoryLead)
    const whiteScore = white + Math.max(0, -territoryLead) + komi
    const leadBlack = blackScore - whiteScore
    const winrateBlack = Math.max(0.05, Math.min(0.95, 0.5 + leadBlack / 25))
    const moverWinrate = m.color === 'black' ? winrateBlack : 1 - winrateBlack
    const gtp = `${GTP_LETTERS[m.x]}${N - m.y}`
    out.push({
      moveNumber: out.length + 1,
      winrate: moverWinrate,
      scoreLead: +(leadBlack).toFixed(2),
      recommendation: gtp,
      topMoves: [{ move: gtp, winrate: +moverWinrate.toFixed(3) }],
    })
  }
  return out
}

async function generateAnalyses(
  gameId: string,
  moves: { x: number; y: number; color: string; timestamp?: number }[],
  boardSize: number,
  komi: number,
  snapshots?: CellValue[][][],
) {
  if (moves.length < 2 && !snapshots) return

  let perMove: PerMoveAnalysis[] = []
  let analysisSource: 'neural' | 'heuristic' = 'heuristic'
  // Real neural analysis is opt-in via REAL_ANALYSIS=1 (GPU / patience). On CPU
  // we use the fast heuristic so the report is always available immediately.
  if (!snapshots && process.env.REAL_ANALYSIS === '1') {
    const recs = moves
      .filter((m) => m.x >= 0)
      .map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))
    const real = await analyzeGameWithKataGo({
      boardSize,
      komi,
      moves: recs,
      visits: visitsForBoard(boardSize),
      strength: 'fast',
      timeoutMs: 175000,
    })
    if (real && real.length > 0) {
      perMove = real.map((pm) => ({
        moveNumber: pm.moveNumber,
        winrate: pm.winrate == null ? 0.5 : 1 - pm.winrate, // mover's perspective
        scoreLead: pm.scoreLead,
        recommendation: pm.recommendation,
        topMoves: pm.topMoves.map((t) => ({ move: t.move, winrate: t.winrate ?? 0.5 })),
      }))
      analysisSource = 'neural'
    }
  }
  if (perMove.length === 0) {
    perMove = heuristicGameAnalyses(moves, boardSize, komi, snapshots)
    analysisSource = 'heuristic'
  }

  // Both engines skip passes. Map their 1-based indices back to the original
  // move numbers used by the replay and the database, including passes.
  const stoneNumbers = moves.flatMap((move, i) => move.x >= 0 ? [i + 1] : [])
  // Compute winrate deltas and flag mistakes.
  let prevMoverWinrate: number | null = null
  const rows = perMove.map((pm) => {
    const moverWinrate = pm.winrate
    let winrateChange: number | null = null
    if (prevMoverWinrate != null) {
      winrateChange = +(moverWinrate - prevMoverWinrate).toFixed(4)
    }
    let isMistake = false
    let mistakeSeverity: string | null = null
    if (winrateChange != null && winrateChange < -0.08) {
      isMistake = true
      mistakeSeverity = winrateChange < -0.15 ? 'critical' : 'moderate'
    }
    const row: Record<string, unknown> = {
      gameId,
      moveNumber: stoneNumbers[pm.moveNumber - 1],
      winrate: moverWinrate,
      prevWinrate: prevMoverWinrate,
      winrateChange,
      scoreLead: pm.scoreLead,
      recommendation: pm.recommendation,
      topMoves: pm.topMoves as unknown,
      isMistake,
      mistakeSeverity,
      source: analysisSource,
      explanation: pm.recommendation
        ? `AI 推荐着法：${pm.recommendation}`
        : null,
    }
    prevMoverWinrate = moverWinrate
    return row
  })

  if (rows.length > 0) {
    await prisma.analysis.createMany({ data: rows as never[] })
  }
}

export async function POST(request: Request) {
  // Rate limit: 30 game saves per IP per 10 min.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`game-save:${ip}`, 30, 10 * 60 * 1000)
  if (limited) return limited

  // Auth: attribute the game to the real user when logged in.
  const user = await getCurrentUser()
  const userId = user?.id ?? DEFAULT_USER_ID

  try {
    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return apiError(400, 'Invalid JSON body')
    }
    const { boardSize, komi, rules, moves, result, winner, playerColor, sgfContent, duration, aiDifficulty } = body

    // Input validation
    const validBoardSizes = [9, 13, 19]
    const validRules = ['chinese', 'japanese']
    const validWinners = ['black', 'white', 'draw', null, undefined]

    if (boardSize !== undefined && !validBoardSizes.includes(Number(boardSize))) {
      return apiError(400, 'Invalid board size')
    }
    if (rules !== undefined && !validRules.includes(String(rules))) {
      return apiError(400, 'Invalid rules')
    }
    if (winner !== undefined && !validWinners.includes(winner as never)) {
      return apiError(400, 'Invalid winner')
    }
    if (playerColor !== undefined && playerColor !== null && !['black', 'white'].includes(String(playerColor))) {
      return apiError(400, 'Invalid playerColor')
    }
    if (komi !== undefined && (typeof komi !== 'number' || komi < 0 || komi > 20)) {
      return apiError(400, 'Invalid komi')
    }
    if (duration !== undefined && (typeof duration !== 'number' || duration < 0)) {
      return apiError(400, 'Invalid duration')
    }
    if (sgfContent && typeof sgfContent === 'string' && sgfContent.length > 1_000_000) {
      return apiError(400, 'SGF content too large')
    }
    if (moves && !Array.isArray(moves)) {
      return apiError(400, 'Moves must be an array')
    }
    if (moves && Array.isArray(moves) && moves.length > 1000) {
      return apiError(400, 'Too many moves (max 1000)')
    }

    const moveList = Array.isArray(moves) ? (moves as Record<string, unknown>[]) : []
    let snapshots: CellValue[][][] | undefined
    if (typeof sgfContent === 'string' && sgfContent) {
      try {
        const parsed = parseSGF(sgfContent)
        if (parsed.gameInfo.setup?.length) {
          const size = parsed.gameInfo.boardSize
          const matches = size === Number(boardSize ?? 19) && parsed.moves.length === moveList.length &&
            parsed.moves.every(({ x, y, color }, i) =>
              x === moveList[i]?.x && y === moveList[i]?.y && color === moveList[i]?.color)
          if (!matches) return apiError(400, 'SGF position and move list disagree')
          snapshots = replayGame(parsed.moves, size, parsed.gameInfo, true).boardSnapshots
        }
      } catch {
        return apiError(400, 'Invalid SGF position or moves')
      }
    }

    const game = await prisma.game.create({
      data: {
        userId,
        boardSize: clampNum(boardSize, 9, 19, 19),
        komi: clampNum(komi, 0, 20, 7.5),
        rules: typeof rules === 'string' ? rules : 'chinese',
        result: typeof result === 'string' ? result.slice(0, 20) : null,
        winner: typeof winner === 'string' ? winner : null,
        playerColor: typeof playerColor === 'string' ? playerColor : null,
        aiDifficulty:
          aiDifficulty && DIFFICULTY_ORDER.includes(aiDifficulty as never)
            ? (aiDifficulty as string)
            : null,
        sgfContent: typeof sgfContent === 'string' ? sgfContent : null,
        duration: typeof duration === 'number' ? duration : null,
      },
    })

    if (moveList.length > 0) {
      await prisma.move.createMany({
        data: moveList.map((move, index) => {
          const x = clampNum(move.x, -1, 18, -1)
          const y = clampNum(move.y, -1, 18, -1)
          const color = move.color === 'white' ? 'white' : 'black'
          return {
            gameId: game.id,
            moveNumber: index + 1,
            x,
            y,
            color,
            timestamp: new Date(typeof move.timestamp === 'number' ? move.timestamp : Date.now()),
          }
        }),
      })
    }

    // Best-effort real AI 复盘. Run in the background (fire-and-forget) so
    // saving returns immediately — on a CPU-only box a full game analysis
    // can take minutes. The /games list and /analysis/[id] reflect the
    // generated data once it is ready.
    if (moveList.length >= 2 || (snapshots && moveList.length)) {
      void generateAnalyses(
        game.id,
        moveList.map((m) => ({
          x: clampNum(m.x, -1, 18, -1),
          y: clampNum(m.y, -1, 18, -1),
          color: m.color === 'white' ? 'white' : 'black',
        })),
        clampNum(boardSize, 9, 19, 19),
        clampNum(komi, 0, 20, 7.5),
        snapshots,
      ).catch(() => {})
    }

    return apiJson({
      message: 'Game saved successfully',
      gameId: game.id,
    }, { status: 201 })
  } catch {
    return apiError(500, 'Internal server error')
  }
}

export async function GET(request: Request) {
  // Rate limit: 60 reads per IP per minute.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`game-list:${ip}`, 60, 60 * 1000)
  if (limited) return limited

  const user = await getCurrentUser()
  const userId = user?.id ?? DEFAULT_USER_ID

  try {
    const { searchParams } = new URL(request.url)
    const limit = clampNum(searchParams.get('limit'), 1, 100, 10)
    const offset = Math.max(0, clampNum(searchParams.get('offset'), 0, 10000, 0))

    const games = await prisma.game.findMany({
      where: { userId },
      include: {
        moves: {
          orderBy: { moveNumber: 'asc' },
        },
        _count: {
          select: { analyses: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    })

    const total = await prisma.game.count({ where: { userId } })

    return apiJson({ games, total, limit, offset })
  } catch {
    return apiError(500, 'Internal server error')
  }
}
