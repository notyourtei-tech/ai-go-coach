'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  Link, Shuffle, TrendingUp, Play, Loader2,
} from 'lucide-react'
import type { PracticeProblem } from '@/lib/game/problem-generator'
import PracticeMode from '@/components/go/PracticeMode'
import BackButton from '@/components/BackButton'
import ShareButton from '@/components/ShareButton'
import { TRAINING_CURRICULUM } from '@/lib/game/training-curriculum'
import { playCorrect, playWrong } from '@/lib/audio'

interface PracticeStats {
  total: number
  correct: number
  streak: number
}

function getSearchParam(key: string): string | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  return params.get(key)
}

export default function PracticePage() {
  const router = useRouter()
  const [problems, setProblems] = useState<PracticeProblem[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null)
  const [stats, setStats] = useState<PracticeStats>(() => {
    if (typeof window === 'undefined') return { total: 0, correct: 0, streak: 0 }
    try {
      const saved = localStorage.getItem('practice-stats')
      return saved ? (JSON.parse(saved) as PracticeStats) : { total: 0, correct: 0, streak: 0 }
    } catch {
      return { total: 0, correct: 0, streak: 0 }
    }
  })
  const [isFromGame, setIsFromGame] = useState(false)
  const [gameState] = useState<{ boardSize: number; moveCount: number } | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      const interrupted = localStorage.getItem('interrupted-game')
      return interrupted ? (JSON.parse(interrupted) as { boardSize: number; moveCount: number }) : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const loadProblems = useCallback(async (type?: string, n = 5, fromGame = false, label?: string) => {
    setLoading(true)
    setLoadError(null)
    try {
      const qs = new URLSearchParams()
      qs.set('count', String(n))
      if (type) qs.set('type', type)
      const res = await fetch(`/api/problems?${qs.toString()}`)
      if (!res.ok) throw new Error('load failed')
      const data = (await res.json()) as PracticeProblem[]
      if (!data.length) {
        setLoadError('该分类暂无题目，换一个试试')
        return
      }
      setProblems(data)
      setCurrentIndex(0)
      setSelectedCategory(type || null)
      setSelectedLabel(label || type || null)
      setIsFromGame(fromGame)
    } catch {
      setLoadError('加载题目失败，请检查网络后重试')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const fromPlay = getSearchParam('from') === 'play'
    const targetCategory = getSearchParam('category')

    if (fromPlay && targetCategory) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- kicks off async fetch; state updates are asynchronous
      loadProblems(targetCategory, 5, true)
    }
  }, [loadProblems])

  const updateStats = (correct: boolean) => {
    setStats(prev => {
      const next = {
        total: prev.total + 1,
        correct: prev.correct + (correct ? 1 : 0),
        streak: correct ? prev.streak + 1 : 0,
      }
      localStorage.setItem('practice-stats', JSON.stringify(next))
      return next
    })
    if (correct) playCorrect()
    else playWrong()
  }

  const startPractice = (category?: string, label?: string) => {
    loadProblems(category, 5, false, label)
  }

  const handleReturnToGame = () => {
    router.push('/play')
  }

  const handleBack = () => {
    if (isFromGame) {
      router.push('/play')
    } else {
      setProblems([])
      setSelectedCategory(null)
      setSelectedLabel(null)
    }
  }

  // Get module info for header when in progress
  const categoryInfo = useMemo(() => {
    if (!selectedLabel) return null
    return { label: selectedLabel }
  }, [selectedLabel])

  if (problems.length === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 glow-amber p-4">
        <div className="max-w-6xl mx-auto page-enter">
          <div className="mb-8 flex items-center gap-4">
            <BackButton label="返回首页" />
            <div>
              <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100">练习中心</h1>
              <p className="text-sm text-muted-foreground mt-1">系统化的围棋训练课程体系</p>
            </div>
          </div>

          {/* Return to game banner */}
          {isFromGame && (
            <div className="mb-6 glass-card rounded-xl border-amber-300/60 overflow-hidden animate-slide-up">
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Play className="w-5 h-5 text-amber-600" />
                  <div>
                    <div className="font-medium text-amber-900 dark:text-amber-100">你有一局进行中的对局</div>
                    <div className="text-sm text-muted-foreground">
                      {gameState ? `${gameState.boardSize}路棋盘 · 已下${gameState.moveCount}手` : '可随时返回继续'}
                    </div>
                  </div>
                </div>
                <Button onClick={handleReturnToGame} variant="default" size="sm" className="shrink-0">
                  返回对局
                </Button>
              </div>
            </div>
          )}

          {/* Stats Card */}
          <div className="mb-6 glass-card rounded-xl animate-slide-up">
            <div className="p-4">
              <div className="flex items-center justify-around text-center">
                <div>
                  <div className="text-2xl font-bold tabular-nums">{stats.total}</div>
                  <div className="text-xs text-muted-foreground">总做题数</div>
                </div>
                <div className="w-px h-10 bg-border" />
                <div>
                  <div className="text-2xl font-bold text-green-600 tabular-nums">{stats.correct}</div>
                  <div className="text-xs text-muted-foreground">正确数</div>
                </div>
                <div className="w-px h-10 bg-border" />
                <div>
                  <div className="text-2xl font-bold tabular-nums">
                    {stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0}%
                  </div>
                  <div className="text-xs text-muted-foreground">正确率</div>
                </div>
                <div className="w-px h-10 bg-border" />
                <div>
                  <div className="text-2xl font-bold text-amber-600 flex items-center justify-center gap-1 tabular-nums">
                    {stats.streak}<TrendingUp className="w-4 h-4" />
                  </div>
                  <div className="text-xs text-muted-foreground">连续正确</div>
                </div>
              </div>
            </div>
          </div>

          {/* Loading / error */}
          {loading && (
            <div className="mb-6 glass-card rounded-xl p-8 flex flex-col items-center gap-3 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
              <span>正在载入真实习题…</span>
            </div>
          )}
          {loadError && !loading && (
            <div className="mb-6 glass-card rounded-xl p-6 text-center text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800">
              {loadError}
            </div>
          )}

          {/* 综合练习 */}
          {!loading && (
            <button onClick={() => startPractice()}
              disabled={loading}
              className="mb-6 w-full p-5 glass-card rounded-xl text-left group hover-lift border-amber-300/50 dark:border-amber-700/40 disabled:opacity-60">
              <div className="flex items-center gap-3 mb-1.5">
                <div className="p-2.5 rounded-lg bg-amber-100 dark:bg-amber-900/30 group-hover:scale-110 transition-transform">
                  <Shuffle className="w-6 h-6 text-amber-600" />
                </div>
                <h3 className="font-semibold text-lg">综合练习</h3>
              </div>
              <p className="text-sm text-muted-foreground">随机抽取各类型真实题目，全面检验水平</p>
            </button>
          )}

          {/* 训练课程体系 */}
          {!loading && (
            <div className="space-y-6">
              {TRAINING_CURRICULUM.map((mod) => {
                const Icon = mod.icon
                return (
                  <section key={mod.id} className="glass-card rounded-xl overflow-hidden">
                    <div className={`px-5 py-4 flex items-center gap-3 border-b border-border/60`}>
                      <div className={`p-2.5 rounded-lg ${mod.bg}`}>
                        <Icon className={`w-6 h-6 ${mod.color}`} />
                      </div>
                      <div>
                        <h2 className="font-bold text-lg text-foreground">{mod.title}</h2>
                        <p className="text-xs text-muted-foreground">{mod.desc}</p>
                      </div>
                    </div>
                    <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {mod.subCategories.map((sub) => (
                        <button
                          key={sub.id}
                          disabled={loading}
                          onClick={() => {
                            if (sub.action.type === 'practice') {
                              startPractice(sub.action.category, `${mod.title}·${sub.name}`)
                            } else {
                              router.push(sub.action.href)
                            }
                          }}
                          className="p-4 rounded-lg border border-border/70 bg-card hover:border-primary/40 hover:bg-accent/60 transition-all duration-200 text-left group disabled:opacity-60 hover-lift"
                        >
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            {sub.name}
                            {sub.action.type === 'link' && (
                              <Link className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary" />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-snug">{sub.desc}</p>
                        </button>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── Practice in progress ──
  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 glow-amber p-4">
      <div className="max-w-4xl mx-auto page-enter">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4">
            <BackButton
              onClick={handleBack}
              label={isFromGame ? '返回对局' : '返回选题'}
            />
            <div>
              <h1 className="text-2xl font-bold text-amber-900 dark:text-amber-100">
                {categoryInfo ? (
                  <span className="flex items-center gap-2">
                    {categoryInfo.label}练习
                    {isFromGame && (
                      <span className="text-xs font-normal px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                        来自对局分析
                      </span>
                    )}
                  </span>
                ) : (
                  selectedCategory || '综合练习'
                )}
              </h1>
              {isFromGame && gameState && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  做完题后可以返回继续下棋
                </p>
              )}
            </div>
          </div>

          {isFromGame && (
            <Button onClick={handleReturnToGame} variant="default" size="sm" className="gap-2 hover-lift">
              <Play className="w-4 h-4" />
              返回继续对局
            </Button>
          )}

          {!isFromGame && problems[currentIndex] && (
            <ShareButton kind="problem" refId={problems[currentIndex].id} label="分享此题" />
          )}
        </div>

        <PracticeMode
          problems={problems}
          currentIndex={currentIndex}
          onAnswer={updateStats}
          onNext={() => setCurrentIndex(prev => Math.min(prev + 1, problems.length - 1))}
          onBack={handleBack}
        />
      </div>
    </div>
  )
}
