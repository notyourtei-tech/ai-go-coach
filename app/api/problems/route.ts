import type { Problem } from '@prisma/client'
import { getPrisma } from '@/lib/prisma'
import {
  CURATED_PROBLEMS,
  getCuratedProblems,
  buildBoardCells,
  type CuratedProblem,
} from '@/lib/game/curated-problems'
import type { PracticeProblem } from '@/lib/game/problem-generator'
import type { CellValue, Point } from '@/types/game'
import { enforceRateLimit, apiJson } from '@/lib/security/api'
import { reportWarning } from '@/lib/observability/report'

const CATEGORY_LABELS: Record<string, string> = {
  life_death: '死活题',
  capture: '计算力',
  endgame: '收官',
  opening: '布局定式',
  connection: '连接棋形',
  influence: '大局观',
  tesuji: '手筋',
  joseki: '定式',
  moyo: '模样',
  middle_game: '中盘',
  race: '对杀',
}

const VALID_TYPES = Object.keys(CATEGORY_LABELS)

function clampInt(v: string | null, min: number, max: number, fallback: number): number {
  const n = parseInt(v ?? '', 10)
  if (Number.isNaN(n)) return fallback
  return Math.min(Math.max(n, min), max)
}

// 数据库 Problem 记录 -> PracticeProblem
function mapDbProblem(row: Problem): PracticeProblem {
  const size = row.boardSize
  let board: CellValue[][] = Array.from({ length: size }, () => Array<CellValue>(size).fill(0))
  try {
    const parsed = typeof row.boardState === 'string' ? JSON.parse(row.boardState) : row.boardState
    if (parsed && Array.isArray(parsed.stones)) {
      board = buildBoardCells(size, parsed.stones) as CellValue[][]
    }
  } catch {
    /* 忽略坏数据，使用空棋盘 */
  }
  return {
    id: row.id,
    category: row.type,
    categoryLabel: CATEGORY_LABELS[row.type] ?? row.type,
    difficulty: row.difficulty,
    boardSize: size,
    boardState: board,
    question: row.question,
    correctMoves: (row.correctMoves ?? []) as unknown as Point[],
    hints: (row.hints ?? []) as string[],
    explanation: row.explanation,
    aiTip: row.aiTip ?? '',
    tags: (row.tags as string[] | undefined) ?? [],
  }
}

// 内置真实题 -> PracticeProblem
function mapCurated(p: CuratedProblem): PracticeProblem {
  return {
    id: p.id,
    category: p.type,
    categoryLabel: p.label,
    difficulty: p.difficulty,
    boardSize: p.boardSize,
    boardState: buildBoardCells(p.boardSize, p.stones) as CellValue[][],
    question: p.question,
    correctMoves: p.correctMoves,
    hints: p.hints,
    explanation: p.explanation,
    aiTip: p.aiTip,
    tags: p.tags ?? [],
  }
}

export async function GET(request: Request) {
  // Rate limit: 120 problem fetches per IP per minute.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`problems:${ip}`, 120, 60 * 1000)
  if (limited) return limited

  const { searchParams } = new URL(request.url)
  const count = clampInt(searchParams.get('count'), 1, 50, 10)
  const type = searchParams.get('type')
  const difficulty = searchParams.get('difficulty')

  const where: Record<string, unknown> = {}
  if (type && VALID_TYPES.includes(type)) where.type = type
  const diff = clampInt(difficulty, 1, 10, 0)
  if (diff > 0) where.difficulty = diff

  try {
    const prisma = getPrisma()
    const rows = await prisma.problem.findMany({
      where,
      orderBy: { usageCount: 'asc' },
      take: count,
    })
    if (rows.length > 0) {
      return apiJson(rows.map(mapDbProblem))
    }
    // 数据库为空（尚未 seed）→ 回退到内置真实经典题
    return apiJson(getCuratedProblems({ type: type ?? undefined, difficulty: diff || undefined, count }).map(mapCurated))
  } catch (error) {
    // 数据库不可达（如本地未运行 Postgres）→ 用同一份真实题兜底，保证练习可用
    reportWarning('数据库不可达，回退到内置真实习题', { route: 'api/problems', detail: (error as Error).message })
    return apiJson(getCuratedProblems({ type: type ?? undefined, difficulty: diff || undefined, count }).map(mapCurated))
  }
}

// 方便测试 / 校验：直接返回内置题（不依赖数据库）
export const CURATED_PROBLEM_COUNT = CURATED_PROBLEMS.length
