'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import BackButton from '@/components/BackButton'
import ShareDialog from '@/components/go/ShareDialog'
import { History, Play, ChevronRight, Brain, Search, Upload, Share2, FileDown, Radio } from 'lucide-react'
import { parseSGF, generateSGF, readSGFFromFile, downloadSGF } from '@/lib/sgf/parser'
import type { Move } from '@/types/game'

interface GameMove {
  moveNumber: number
  x: number
  y: number
  color: string
}
interface GameItem {
  id: string
  boardSize: number
  komi: number
  rules: string
  result: string | null
  winner: string | null
  playerColor: string | null
  sgfContent: string | null
  createdAt: string
  moves: GameMove[]
  _count: { analyses: number }
}

export default function GamesPage() {
  const router = useRouter()
  const [games, setGames] = useState<GameItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [shareTitle, setShareTitle] = useState<string>('')
  const fileRef = useRef<HTMLInputElement>(null)

  const load = () => {
    fetch('/api/games?limit=100')
      .then((res) => res.json())
      .then((data) => setGames(data.games || []))
      .catch((e) => setError('加载失败: ' + e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleString('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    })

  const resultLabel = (g: GameItem) => {
    if (g.result) return g.result
    if (g.winner === 'black') return '黑胜'
    if (g.winner === 'white') return '白胜'
    if (g.winner === 'draw') return '和棋'
    return '未结束'
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return games
    return games.filter((g) => {
      const label = resultLabel(g).toLowerCase()
      return (
        label.includes(q) ||
        String(g.boardSize).includes(q) ||
        g.rules.includes(q) ||
        fmtDate(g.createdAt).toLowerCase().includes(q)
      )
    })
  }, [games, query])

  const openShare = (g: GameItem) => {
    const url = `${window.location.origin}/analysis/${g.id}`
    setShareTitle(`对局 · ${g.boardSize}路 · ${resultLabel(g)}`)
    setShareUrl(url)
  }

  const exportSGF = (g: GameItem) => {
    const moves: Move[] = g.moves.map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))
    // A reconstructed main line would lose imported variations and comments.
    const sgf = g.sgfContent || generateSGF(moves, {
      boardSize: g.boardSize,
      komi: g.komi,
      rules: g.rules,
      result: g.result ?? undefined,
    })
    downloadSGF(sgf, `game-${g.id.slice(0, 8)}.sgf`)
  }

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setImporting(true)
    setImportMsg(null)
    try {
      const content = await readSGFFromFile(file)
      const { moves, gameInfo } = parseSGF(content)
      if (!moves.length && !gameInfo.setup?.some(node => node.points.length)) {
        throw new Error('SGF 中未找到有效着法或摆子')
      }
      const res = await fetch('/api/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sgfContent: content,
          boardSize: gameInfo.boardSize,
          komi: gameInfo.komi,
          rules: gameInfo.rules === 'japanese' ? 'japanese' : 'chinese',
          result: gameInfo.result,
          moves: moves.map((m) => ({ x: m.x, y: m.y, color: m.color })),
        }),
      })
      if (!res.ok) throw new Error(`保存失败 (${res.status})`)
      setImportMsg(moves.length ? `已导入 ${moves.length} 手的棋谱` : '已导入摆子局面')
      load()
    } catch (err) {
      setImportMsg('导入失败: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-3xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <BackButton label="返回首页" />
          <div className="flex-1">
            <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100">棋谱库</h1>
            <p className="text-sm text-muted-foreground">导入、导出与分享你的对局棋谱</p>
          </div>
          <Link href="/play">
            <Button className="shrink-0">
              <Play className="w-4 h-4 mr-2" />新对局
            </Button>
          </Link>
        </div>

        {/* toolbar */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索结果 / 路数 / 规则"
              className="w-full rounded-lg border border-amber-200 bg-white/80 py-2 pl-9 pr-3 text-sm text-gray-700 placeholder:text-gray-400 focus:border-amber-400 focus:outline-none dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-200"
            />
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".sgf,application/x-go-sgf"
            className="hidden"
            onChange={onImportFile}
          />
          <Button
            variant="outline"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="shrink-0"
          >
            <Upload className="w-4 h-4 mr-2" />{importing ? '导入中…' : '导入 SGF'}
          </Button>
        </div>

        {importMsg && (
          <div className="mb-3 rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
            {importMsg}
          </div>
        )}

        {loading && (
          <div className="text-center py-16 text-muted-foreground">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-600 mx-auto mb-3" />
            加载中...
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {!loading && !error && games.length === 0 && (
          <div className="text-center py-16">
            <History className="w-12 h-12 mx-auto text-amber-400 mb-3" />
            <p className="text-muted-foreground">还没有保存过对局。</p>
            <Link href="/play" className="inline-block mt-3">
              <Button variant="outline"><Play className="w-4 h-4 mr-2" />去下一盘</Button>
            </Link>
          </div>
        )}

        {!loading && !error && games.length > 0 && filtered.length === 0 && (
          <div className="text-center py-12 text-sm text-muted-foreground">
            没有匹配「{query}」的对局。
          </div>
        )}

        <div className="space-y-3">
          {filtered.map((g) => {
            const analyzed = g._count.analyses > 0
            return (
              <div
                key={g.id}
                onClick={() => router.push(`/analysis/${g.id}`)}
                className="group w-full text-left glass-card rounded-2xl p-4 flex items-center gap-4 hover:shadow-lg transition-all duration-200 active:scale-[0.99] cursor-pointer"
              >
                <div className="shrink-0 w-14 h-14 rounded-xl bg-amber-100 dark:bg-amber-900/40 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold text-amber-800 dark:text-amber-200">{g.boardSize}</span>
                  <span className="text-[10px] text-amber-700 dark:text-amber-300">路</span>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{resultLabel(g)}</span>
                    {analyzed ? (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300">
                        <Brain className="w-3 h-3" />AI 复盘
                      </span>
                    ) : (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {g.moves.length ? '待分析' : '摆子局面'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1 flex items-center gap-3">
                    <span>{fmtDate(g.createdAt)}</span>
                    <span>·</span>
                    <span>{g.moves.length} 手</span>
                    <span>·</span>
                    <span>{g.rules === 'japanese' ? '日本规则' : '中国规则'}</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    title="AI 同屏解说"
                    onClick={() => router.push(`/commentary/${g.id}`)}
                    className="rounded-lg p-2 text-gray-500 hover:bg-sky-100 hover:text-sky-700 dark:hover:bg-gray-800"
                  >
                    <Radio className="w-4 h-4" />
                  </button>
                  <button
                    title="分享"
                    onClick={() => openShare(g)}
                    className="rounded-lg p-2 text-gray-500 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-gray-800"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  <button
                    title="导出 SGF"
                    onClick={() => exportSGF(g)}
                    className="rounded-lg p-2 text-gray-500 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-gray-800"
                  >
                    <FileDown className="w-4 h-4" />
                  </button>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <ShareDialog open={!!shareUrl} url={shareUrl ?? ''} title={shareTitle} onClose={() => setShareUrl(null)} />
    </div>
  )
}
