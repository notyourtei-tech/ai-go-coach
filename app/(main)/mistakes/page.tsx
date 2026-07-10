'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { AlertTriangle, AlertCircle, ArrowRight, BookOpen } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'

interface MistakeItem {
  gameId: string
  moveNumber: number
  coord: string
  color: string
  severity: string | null
  phase: string
  explanation: string | null
  recommendation: string | null
  winrateChange: number | null
}

const PHASE_LABEL: Record<string, string> = { opening: '布局', middle: '中盘', endgame: '收官' }

export default function MistakesPage() {
  const [items, setItems] = useState<MistakeItem[]>([])
  const [summary, setSummary] = useState<{
    byPhase: { key: string; label: string; count: number }[]
    bySeverity: { critical: number; moderate: number }
  } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/mistakes')
      .then((r) => r.json())
      .then((d) => {
        setItems(d.items || [])
        setSummary(d.summary || null)
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const grouped = useMemo(() => {
    const map = new Map<string, MistakeItem[]>()
    for (const it of items) {
      const arr = map.get(it.phase) || []
      arr.push(it)
      map.set(it.phase, arr)
    }
    return map
  }, [items])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-amber-600 mx-auto mb-4" />
          <p className="text-muted-foreground">加载错题本…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-5xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <Link href="/play" className="px-3 py-1.5 rounded-lg bg-muted text-muted-foreground text-sm hover:bg-amber-100 dark:hover:bg-amber-900/30">
            返回
          </Link>
          <div>
            <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
              <BookOpen className="w-7 h-7 text-amber-600" />错题本
            </h1>
            <p className="text-sm text-muted-foreground">跨对局累积的失误，按阶段归类，逐个攻克</p>
          </div>
        </div>

        {items.length === 0 ? (
          <Card className="shadow-lg">
            <CardContent className="py-12 text-center text-muted-foreground">
              暂无错题，去下一盘吧！
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
              <div className="p-4 bg-muted rounded-xl text-center">
                <div className="text-2xl font-bold">{items.length}</div>
                <div className="text-xs text-muted-foreground">错题总数</div>
              </div>
              <div className="p-4 bg-red-50 dark:bg-red-950/30 rounded-xl text-center">
                <div className="text-2xl font-bold text-red-600">{summary?.bySeverity.critical ?? 0}</div>
                <div className="text-xs text-muted-foreground">严重失误</div>
              </div>
              <div className="p-4 bg-orange-50 dark:bg-orange-950/30 rounded-xl text-center">
                <div className="text-2xl font-bold text-orange-600">{summary?.bySeverity.moderate ?? 0}</div>
                <div className="text-xs text-muted-foreground">一般失误</div>
              </div>
              <Link href="/practice" className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl text-center flex flex-col items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-900/30 transition-colors">
                <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">生成专项练习</div>
                <div className="text-[11px] text-muted-foreground">前往练习</div>
              </Link>
            </div>

            {Array.from(grouped.entries()).map(([phase, list]) => (
              <div key={phase} className="mb-6">
                <h2 className="text-lg font-semibold text-amber-800 dark:text-amber-200 mb-2 flex items-center gap-2">
                  {PHASE_LABEL[phase] || phase}
                  <span className="text-xs text-muted-foreground">（{list.length}）</span>
                </h2>
                <div className="space-y-2">
                  {list.map((it, i) => (
                    <Link
                      key={`${it.gameId}-${it.moveNumber}-${i}`}
                      href={`/analysis/${it.gameId}?move=${it.moveNumber}`}
                      className="block p-3 rounded-lg border border-border bg-card hover:shadow-md transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`w-3.5 h-3.5 rounded-full ${it.color === 'black' ? 'bg-black' : 'bg-white border'}`} />
                          <span className="font-semibold text-sm">第 {it.moveNumber} 手 · {it.coord}</span>
                          {it.severity === 'critical' ? (
                            <span className="px-2 py-0.5 text-xs rounded-full bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">严重</span>
                          ) : (
                            <span className="px-2 py-0.5 text-xs rounded-full bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">一般</span>
                          )}
                        </div>
                        <ArrowRight className="w-4 h-4 text-muted-foreground" />
                      </div>
                      {it.explanation && (
                        <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 line-clamp-2">{it.explanation}</p>
                      )}
                      {it.winrateChange != null && (
                        <div className="mt-1 text-xs text-red-600">
                          胜率 {(it.winrateChange * 100).toFixed(1)}%
                        </div>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
