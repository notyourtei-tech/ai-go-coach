'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, Swords, Zap, Target, TrendingUp, Crown, ChevronRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import RankBadge from '@/components/RankBadge'
import {
  DIFFICULTY_ORDER, formatRank, difficultyToRating, rankIndex,
  expectedScore, loadRankCache, refreshRankCache, type RankingResult,
} from '@/lib/game/ranking'
import type { AIDifficulty } from '@/stores/useGameStore'
import type { GameMode } from '@/types/game'

const BOARD_SIZES = [9, 13, 19]

export default function MatchPage() {
  const router = useRouter()
  const [ranking, setRanking] = useState<RankingResult | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      const c = loadRankCache()
      return c
        ? {
            rating: c.rating,
            rank: c.rank,
            rankLabel: formatRank(c.rank),
            gamesPlayed: 0, wins: 0, losses: 0, draws: 0, winRate: 0,
            progressToNext: 0, nextRank: null, nextRankLabel: null, tiers: [],
          }
        : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(true)

  // 对手选择
  const [opp, setOpp] = useState<AIDifficulty>('5k')
  // 快速匹配设置
  const [quickColor, setQuickColor] = useState<'black' | 'white'>('black')
  const [quickSize, setQuickSize] = useState<number>(19)
  // 手动设置
  const [manualColor, setManualColor] = useState<'black' | 'white'>('black')
  const [manualSize, setManualSize] = useState<number>(19)

  useEffect(() => {
    let active = true
    // 后台从已保存对局重新计算段位并刷新缓存
    refreshRankCache()
      .then((r) => {
        if (active && r) setRanking(r)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const myRating = ranking?.rating ?? 1000

  const oppWinChance = useMemo(() => {
    const exp = expectedScore(myRating, difficultyToRating(opp))
    return Math.round(exp * 100)
  }, [myRating, opp])

  const startMatch = (difficulty: AIDifficulty, mode: GameMode, size: number) => {
    const params = new URLSearchParams({
      match: '1',
      autostart: '1',
      difficulty,
      mode,
      boardSize: String(size),
    })
    router.push(`/play?${params.toString()}`)
  }

  const quickMatch = () => {
    const myIdx = ranking ? rankIndex(ranking.rank) : 0
    const delta = Math.floor(Math.random() * 5) - 2 // -2..+2
    const idx = Math.max(0, Math.min(DIFFICULTY_ORDER.length - 1, myIdx + delta))
    const opponent = DIFFICULTY_ORDER[idx]
    startMatch(opponent, quickColor === 'black' ? 'pve-black' : 'pve-white', quickSize)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-4xl mx-auto page-enter">
        {/* Header */}
        <div className="mb-6 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
              <Target className="w-7 h-7 text-amber-600" />人机匹配
            </h1>
            <p className="text-sm text-muted-foreground mt-1">选择对手段位，挑战对应强度的 AI 陪练</p>
          </div>
        </div>

        {/* 我的段位 */}
        <Card className="mb-6 animate-slide-up">
          <CardContent className="py-5">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-4">
                <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 shadow-md">
                  <Crown className="h-8 w-8 text-white" />
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">我的段位</div>
                  <div className="flex items-center gap-2">
                    <span className="text-3xl font-extrabold text-amber-700 dark:text-amber-300">
                      {ranking ? ranking.rankLabel : '未定级'}
                    </span>
                    <RankBadge />
                  </div>
                  <div className="text-xs text-muted-foreground mt-1 tabular-nums">
                    ELO {ranking ? ranking.rating : '—'} · 已战 {ranking ? ranking.gamesPlayed : 0} 局
                    {ranking && ranking.gamesPlayed > 0
                      ? ` · 胜率 ${ranking.winRate}%`
                      : ''}
                  </div>
                </div>
              </div>
              <Link href="/stats">
                <Button variant="ghost" size="sm">
                  详细统计 <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </Link>
            </div>
            {ranking && ranking.nextRank && (
              <div className="mt-4">
                <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
                  <span>距离 {ranking.nextRankLabel}</span>
                  <span className="tabular-nums">{Math.round(ranking.progressToNext * 100)}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-700 transition-all"
                    style={{ width: `${Math.max(4, ranking.progressToNext * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 快速匹配 */}
        <Card className="mb-6 animate-slide-up" style={{ animationDelay: '0.05s' }}>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-600" />快速匹配
            </CardTitle>
            <CardDescription>系统在你当前段位附近随机挑选一个 AI 对手</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">执子</div>
                <div className="flex gap-2">
                  {(['black', 'white'] as const).map((c) => (
                    <button
                      key={c}
                      onClick={() => setQuickColor(c)}
                      className={`px-4 py-2 rounded-xl font-bold text-sm transition-all active:scale-95 ${
                        quickColor === c
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background'
                          : 'border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {c === 'black' ? '执黑' : '执白'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">棋盘</div>
                <div className="flex gap-2">
                  {BOARD_SIZES.map((s) => (
                    <button
                      key={s}
                      onClick={() => setQuickSize(s)}
                      className={`px-4 py-2 rounded-xl font-bold text-sm transition-all active:scale-95 ${
                        quickSize === s
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background'
                          : 'border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {s}路
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <Button onClick={quickMatch} size="lg" className="w-full hover-lift">
              <Zap className="w-5 h-5 mr-2" />开始快速匹配
            </Button>
          </CardContent>
        </Card>

        {/* 手动选择对手段位 */}
        <Card className="animate-slide-up" style={{ animationDelay: '0.1s' }}>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Swords className="w-5 h-5 text-amber-600" />指定对手段位
            </CardTitle>
            <CardDescription>挑选想要挑战的 AI 段位，查看预估胜率</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="text-xs text-muted-foreground mb-2">对手段位</div>
              <div className="grid grid-cols-9 gap-1.5">
                {DIFFICULTY_ORDER.map((d) => (
                  <button
                    key={d}
                    onClick={() => setOpp(d)}
                    className={`text-[11px] font-semibold py-2 rounded-lg transition-all duration-200 border ${
                      opp === d
                        ? 'bg-amber-600 text-white border-amber-500 shadow-md shadow-amber-500/20'
                        : 'bg-card/80 text-foreground border-border hover:border-amber-400/50'
                    }`}
                  >
                    {formatRank(d)}
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground mt-1.5 px-1">
                <span>入门</span>
                <span>级位</span>
                <span>段位</span>
                <span>职业</span>
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/50">
              <div className="flex items-center gap-2 text-sm">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span className="text-muted-foreground">你的预估胜率</span>
              </div>
              <span
                className={`text-xl font-extrabold tabular-nums ${
                  oppWinChance >= 55
                    ? 'text-emerald-600'
                    : oppWinChance >= 45
                      ? 'text-amber-600'
                      : 'text-red-500'
                }`}
              >
                {oppWinChance}%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">执子</div>
                <div className="flex gap-2">
                  {(['black', 'white'] as const).map((c) => (
                    <button
                      key={c}
                      onClick={() => setManualColor(c)}
                      className={`px-4 py-2 rounded-xl font-bold text-sm transition-all active:scale-95 ${
                        manualColor === c
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background'
                          : 'border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {c === 'black' ? '执黑' : '执白'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">棋盘</div>
                <div className="flex gap-2">
                  {BOARD_SIZES.map((s) => (
                    <button
                      key={s}
                      onClick={() => setManualSize(s)}
                      className={`px-4 py-2 rounded-xl font-bold text-sm transition-all active:scale-95 ${
                        manualSize === s
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background'
                          : 'border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {s}路
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Button
              onClick={() => startMatch(opp, manualColor === 'black' ? 'pve-black' : 'pve-white', manualSize)}
              size="lg"
              className="w-full hover-lift"
            >
              <Swords className="w-5 h-5 mr-2" />
              挑战 {formatRank(opp)} AI
            </Button>
          </CardContent>
        </Card>

        {loading && (
          <p className="text-center text-xs text-muted-foreground mt-4">正在计算段位…</p>
        )}
      </div>
    </div>
  )
}
