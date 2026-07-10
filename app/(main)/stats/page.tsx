'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ArrowLeft, Trophy, Target, Clock, Activity, Award, BarChart3, PieChart, Zap, Crown } from 'lucide-react'
import RankBadge from '@/components/RankBadge'
import { computeRanking, saveRankCache, type RankingResult } from '@/lib/game/ranking'

interface GameSummary {
  id: string
  boardSize: number
  result: string | null
  winner: string | null
  playerColor: string | null
  aiDifficulty: string | null
  duration: number
  createdAt: string
  _count: { moves: number; analyses: number }
}

interface StatsData {
  totalGames: number
  wins: number
  losses: number
  draws: number
  winRate: number
  totalMoves: number
  avgMovesPerGame: number
  avgDuration: number
  recentGames: GameSummary[]
  ranking: RankingResult | null
}

export default function StatsPage() {
  const router = useRouter()
  const [stats, setStats] = useState<StatsData | null>(null)
  const [loading, setLoading] = useState(true)

  async function fetchStats() {
    try {
      const res = await fetch('/api/games?limit=50')
      if (!res.ok) throw new Error('Failed')
      const data = await res.json()
      const games: GameSummary[] = data.games || []

      const wins = games.filter(g => {
        if (g.playerColor) return g.winner === g.playerColor
        return g.winner === 'black'
      }).length
      const losses = games.filter(g => {
        if (g.playerColor) return g.winner !== null && g.winner !== 'draw' && g.winner !== g.playerColor
        return g.winner === 'white'
      }).length
      const totalMoves = games.reduce((s, g) => s + (g._count?.moves || 0), 0)

      const ranking = computeRanking(
        games.map((g) => ({
          createdAt: g.createdAt,
          winner: g.winner,
          playerColor: g.playerColor,
          aiDifficulty: g.aiDifficulty,
        })),
      )
      if (ranking.gamesPlayed > 0) saveRankCache(ranking.rating, ranking.rank)

      setStats({
        totalGames: games.length,
        wins,
        losses,
        draws: games.filter(g => g.winner === 'draw').length,
        winRate: games.length > 0 ? Math.round((wins / games.length) * 100) : 0,
        totalMoves,
        avgMovesPerGame: games.length > 0 ? Math.round(totalMoves / games.length) : 0,
        avgDuration: games.length > 0 ? Math.round(games.reduce((s, g) => s + (g.duration || 0), 0) / games.length) : 0,
        recentGames: games.slice(0, 10),
        ranking: ranking.gamesPlayed > 0 ? ranking : null,
      })
    } catch (e) {
      console.error('Stats fetch error:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch is async; state updates occur after await
    fetchStats()
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
        <div className="max-w-6xl mx-auto">
          <div className="mb-8 flex items-center gap-4">
            <Button onClick={() => router.back()} variant="outline" size="sm"><ArrowLeft className="w-4 h-4 mr-2" />返回</Button>
            <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100">数据统计</h1>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[1,2,3,4].map(i => (
              <Card key={i}><CardContent className="py-8"><div className="shimmer-bg h-16 rounded" /></CardContent></Card>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (!stats || stats.totalGames === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
        <div className="max-w-2xl mx-auto pt-20 text-center page-enter">
          <BarChart3 className="w-20 h-20 mx-auto mb-4 text-muted-foreground opacity-30" />
          <h2 className="text-2xl font-bold mb-2">暂无数据</h2>
          <p className="text-muted-foreground mb-6">还没有保存过对局记录，开始下棋吧！</p>
          <Button onClick={() => router.push('/play')} size="lg">
            开始对局
          </Button>
        </div>
      </div>
    )
  }

  const winRateColor = stats.winRate >= 60 ? 'text-emerald-500' : stats.winRate >= 40 ? 'text-amber-500' : 'text-red-500'

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-6xl mx-auto page-enter">
        {/* Header */}
        <div className="mb-8 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100">数据统计</h1>
            <p className="text-sm text-muted-foreground mt-1">你的对局数据分析</p>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card className="animate-slide-up">
            <CardContent className="py-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-blue-100 dark:bg-blue-900/30">
                  <Activity className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold">{stats.totalGames}</div>
                  <div className="text-xs text-muted-foreground">总局数</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="animate-slide-up" style={{ animationDelay: '0.05s' }}>
            <CardContent className="py-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/30">
                  <Trophy className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <div className={`text-2xl font-bold ${winRateColor}`}>{stats.winRate}%</div>
                  <div className="text-xs text-muted-foreground">胜率</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="animate-slide-up" style={{ animationDelay: '0.1s' }}>
            <CardContent className="py-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-purple-100 dark:bg-purple-900/30">
                  <Target className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold">{stats.avgMovesPerGame}</div>
                  <div className="text-xs text-muted-foreground">平均手数</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="animate-slide-up" style={{ animationDelay: '0.15s' }}>
            <CardContent className="py-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-orange-100 dark:bg-orange-900/30">
                  <Clock className="w-5 h-5 text-orange-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold">{Math.floor(stats.avgDuration / 60)}分</div>
                  <div className="text-xs text-muted-foreground">平均用时</div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 段位体系 */}
        {stats.ranking && (
          <div className="grid md:grid-cols-2 gap-6 mb-8">
            <Card className="animate-slide-up" style={{ animationDelay: '0.2s' }}>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Crown className="w-5 h-5 text-amber-600" />我的段位
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-4">
                  <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 shadow-md">
                    <Crown className="h-7 w-7 text-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl font-extrabold text-amber-700 dark:text-amber-300">
                        {stats.ranking.rankLabel}
                      </span>
                      <RankBadge />
                    </div>
                    <div className="text-xs text-muted-foreground mt-1 tabular-nums">
                      ELO {stats.ranking.rating} · 人机 {stats.ranking.gamesPlayed} 局
                    </div>
                  </div>
                </div>
                {stats.ranking.nextRank && (
                  <div className="mt-4">
                    <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
                      <span>距离 {stats.ranking.nextRankLabel}</span>
                      <span className="tabular-nums">{Math.round(stats.ranking.progressToNext * 100)}%</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-700 transition-all"
                        style={{ width: `${Math.max(4, stats.ranking.progressToNext * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {stats.ranking.tiers.length > 0 && (
              <Card className="animate-slide-up" style={{ animationDelay: '0.25s' }}>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Award className="w-5 h-5 text-amber-600" />分段战绩
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {stats.ranking.tiers.slice(0, 6).map((t) => (
                      <div key={t.difficulty} className="flex items-center gap-3">
                        <span className="w-12 text-sm font-semibold shrink-0">{t.label}</span>
                        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-500 to-emerald-600"
                            style={{ width: `${t.played > 0 ? (t.wins / t.played) * 100 : 0}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground tabular-nums shrink-0 w-20 text-right">
                          {t.wins}胜{t.losses}负
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Win/Loss Breakdown */}
        <div className="grid md:grid-cols-2 gap-6 mb-8">
          <Card className="animate-slide-up" style={{ animationDelay: '0.2s' }}>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <PieChart className="w-5 h-5 text-amber-600" />胜负分布
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-6 justify-center py-4">
                <div className="text-center">
                  <div className="text-3xl font-bold text-emerald-500">{stats.wins}</div>
                  <div className="text-sm text-muted-foreground mt-1">胜</div>
                  <div className="mt-2 w-16 h-24 bg-emerald-100 dark:bg-emerald-900/30 rounded-t-lg relative overflow-hidden"
                    style={{ height: `${Math.max(10, (stats.wins / Math.max(1, stats.totalGames)) * 120)}px` }}>
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-red-500">{stats.losses}</div>
                  <div className="text-sm text-muted-foreground mt-1">负</div>
                  <div className="mt-2 w-16 h-24 bg-red-100 dark:bg-red-900/30 rounded-t-lg relative overflow-hidden"
                    style={{ height: `${Math.max(10, (stats.losses / Math.max(1, stats.totalGames)) * 120)}px` }}>
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-gray-500">{stats.draws}</div>
                  <div className="text-sm text-muted-foreground mt-1">平</div>
                  <div className="mt-2 w-16 h-24 bg-gray-100 dark:bg-gray-800 rounded-t-lg relative overflow-hidden"
                    style={{ height: `${Math.max(10, (stats.draws / Math.max(1, stats.totalGames)) * 120)}px` }}>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="animate-slide-up" style={{ animationDelay: '0.25s' }}>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-600" />学习建议
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {stats.winRate < 40 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-900/25 rounded-lg border border-amber-200 dark:border-amber-700/60 text-sm">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">📚 建议多练习基础</p>
                  <p className="text-amber-800 dark:text-amber-200 text-xs mt-1 leading-relaxed">胜率偏低，建议多做一些死活题和手筋练习来提升基本功。</p>
                </div>
              )}
              {stats.avgMovesPerGame < 50 && stats.totalGames > 0 && (
                <div className="p-3 bg-blue-50 dark:bg-blue-900/25 rounded-lg border border-blue-200 dark:border-blue-700/60 text-sm">
                  <p className="font-semibold text-blue-900 dark:text-blue-200">⚡ 对局偏短</p>
                  <p className="text-blue-800 dark:text-blue-200 text-xs mt-1 leading-relaxed">平均手数较少，建议下完完整的棋局以获得更多练习机会。</p>
                </div>
              )}
              <div className="p-3 bg-emerald-50 dark:bg-emerald-900/25 rounded-lg border border-emerald-200 dark:border-emerald-700/60 text-sm">
                <p className="font-semibold text-emerald-900 dark:text-emerald-200">🎯 推荐训练</p>
                  <p className="text-emerald-800 dark:text-emerald-200 text-xs mt-1 leading-relaxed">
                  去<Button variant="link" size="sm" className="h-auto p-0 text-xs text-emerald-800 dark:text-emerald-300" onClick={() => router.push('/practice')}>练习中心</Button>
                  进行专项训练，或者与不同风格的历史棋手对弈来丰富经验。
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Recent Games */}
        <Card className="animate-slide-up" style={{ animationDelay: '0.3s' }}>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-600" />最近对局
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.recentGames.map((game) => (
                <div key={game.id}
                  className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors cursor-pointer"
                  onClick={() => router.push(`/analysis/${game.id}`)}>
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      game.winner === 'black' ? 'bg-black text-white' :
                      game.winner === 'white' ? 'bg-white border-2 text-black' :
                      'bg-gray-300 text-gray-600'
                    }`}>
                      {game.winner === 'black' ? '黑' : game.winner === 'white' ? '白' : '平'}
                    </div>
                    <div>
                      <div className="font-medium text-sm">{game.boardSize}路 · {game._count?.moves || 0}手</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(game.createdAt).toLocaleDateString('zh-CN')}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {game._count?.analyses || 0} 条分析
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
