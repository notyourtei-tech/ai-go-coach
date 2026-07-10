import type { AIDifficulty } from '@/stores/useGameStore'

/**
 * 段位体系（本地可行版）
 * - 每个 AI 难度对应一个 ELO 基础分；玩家初始 18 级（1000 分）。
 * - 每盘人机对局按 ELO 公式更新玩家分数，并映射回 级/段 显示。
 * - 分数完全由已保存的人机对局（含对手难度与胜负）推导，无需服务端账号。
 */

export const DIFFICULTY_ORDER: AIDifficulty[] = [
  '18k', '17k', '16k', '15k', '14k', '13k', '12k', '11k', '10k',
  '9k', '8k', '7k', '6k', '5k', '4k', '3k', '2k', '1k',
  '1d', '2d', '3d', '4d', '5d', '6d', '7d', '8d', '9d',
]

const BASE_RATING = 1000
const STEP = 100
const K = 32

export function difficultyToRating(d: AIDifficulty): number {
  const i = DIFFICULTY_ORDER.indexOf(d)
  if (i < 0) return BASE_RATING
  return BASE_RATING + i * STEP
}

export function formatRank(d: AIDifficulty): string {
  return d.endsWith('k') ? d.replace('k', '级') : d.replace('d', '段')
}

export function rankIndex(d: AIDifficulty): number {
  const i = DIFFICULTY_ORDER.indexOf(d)
  return i < 0 ? 0 : i
}

/** ELO 期望胜率：玩家对指定对手的预期得分（0–1）。 */
export function expectedScore(myRating: number, oppRating: number): number {
  return 1 / (1 + Math.pow(10, (oppRating - myRating) / 400))
}

export interface RankTierStat {
  difficulty: AIDifficulty
  label: string
  played: number
  wins: number
  losses: number
}

export interface RankingResult {
  rating: number
  rank: AIDifficulty
  rankLabel: string
  gamesPlayed: number
  wins: number
  losses: number
  draws: number
  winRate: number
  progressToNext: number // 0..1 当前段位区间内进度
  nextRank: AIDifficulty | null
  nextRankLabel: string | null
  tiers: RankTierStat[]
}

export interface GameForRank {
  createdAt: string
  winner: string | null
  playerColor: string | null
  aiDifficulty: string | null
}

export function computeRanking(games: GameForRank[]): RankingResult {
  const sorted = [...games].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  )
  let rating = BASE_RATING
  let wins = 0
  let losses = 0
  let draws = 0
  let played = 0
  const tierMap = new Map<string, RankTierStat>()

  for (const g of sorted) {
    if (!g.playerColor) continue
    if (g.winner !== 'black' && g.winner !== 'white') {
      if (g.winner === 'draw') draws++
      continue
    }
    if (!g.aiDifficulty || !DIFFICULTY_ORDER.includes(g.aiDifficulty as AIDifficulty)) continue
    const diff = g.aiDifficulty as AIDifficulty
    const playerWon = g.winner === g.playerColor
    const opp = difficultyToRating(diff)
    const exp = expectedScore(rating, opp)
    const score = playerWon ? 1 : 0
    rating += K * (score - exp)
    played++
    if (playerWon) wins++
    else losses++
    const t =
      tierMap.get(diff) ||
      { difficulty: diff, label: formatRank(diff), played: 0, wins: 0, losses: 0 }
    t.played++
    if (playerWon) t.wins++
    else t.losses++
    tierMap.set(diff, t)
  }

  const idx = rankIndexFromRating(rating)
  const lower = BASE_RATING + idx * STEP
  const isTop = idx >= DIFFICULTY_ORDER.length - 1
  const progressToNext = isTop ? 1 : Math.max(0, Math.min(1, (rating - lower) / STEP))
  const nextRank = isTop ? null : DIFFICULTY_ORDER[idx + 1]

  return {
    rating: Math.round(rating),
    rank: DIFFICULTY_ORDER[idx],
    rankLabel: formatRank(DIFFICULTY_ORDER[idx]),
    gamesPlayed: played,
    wins,
    losses,
    draws,
    winRate: played > 0 ? Math.round(((wins + draws * 0.5) / played) * 100) : 0,
    progressToNext,
    nextRank,
    nextRankLabel: nextRank ? formatRank(nextRank) : null,
    tiers: [...tierMap.values()].sort(
      (a, b) => rankIndex(b.difficulty) - rankIndex(a.difficulty),
    ),
  }
}

function rankIndexFromRating(rating: number): number {
  return Math.max(
    0,
    Math.min(DIFFICULTY_ORDER.length - 1, Math.round((rating - BASE_RATING) / STEP)),
  )
}

// ---------- localStorage 缓存（供导航栏即时显示） ----------

const RANK_CACHE_KEY = 'go-rank-cache'

export interface RankCache {
  rating: number
  rank: AIDifficulty
  updatedAt: number
}

export function loadRankCache(): RankCache | null {
  if (typeof window === 'undefined') return null
  try {
    const s = window.localStorage.getItem(RANK_CACHE_KEY)
    return s ? (JSON.parse(s) as RankCache) : null
  } catch {
    return null
  }
}

export function saveRankCache(rating: number, rank: AIDifficulty): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      RANK_CACHE_KEY,
      JSON.stringify({ rating, rank, updatedAt: Date.now() }),
    )
  } catch {
    /* ignore */
  }
}

/** 从已保存对局重新计算段位并写入缓存，返回结果（失败返回 null）。 */
export async function refreshRankCache(limit = 200): Promise<RankingResult | null> {
  if (typeof window === 'undefined') return null
  try {
    const res = await fetch(`/api/games?limit=${limit}`)
    if (!res.ok) return null
    const data = (await res.json()) as { games?: GameForRank[] }
    const games = (data.games ?? []) as GameForRank[]
    const r = computeRanking(games)
    saveRankCache(r.rating, r.rank)
    return r
  } catch {
    return null
  }
}
