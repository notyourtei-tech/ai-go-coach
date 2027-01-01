'use client'

import { useEffect, useState, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import BackButton from '@/components/BackButton'
import type { RecordSetup } from '@/lib/sgf/parser'
import GameReplay from '@/components/go/GameReplay'
import WinrateChart from '@/components/go/WinrateChart'
import CommentatorPanel from '@/components/go/CommentatorPanel'
import { Button } from '@/components/ui/button'
import {
  Play, Pause, SkipBack, SkipForward, Mic, MicOff, RefreshCw,
} from 'lucide-react'
import type { CommentaryMove, CommentaryAnalysis } from '@/lib/game/commentary'

interface Move {
  id: string
  moveNumber: number
  x: number
  y: number
  color: string
}

interface Analysis {
  id: string
  moveNumber: number | null
  winrate: number | null
  prevWinrate: number | null
  winrateChange: number | null
  explanation: string | null
  isMistake: boolean
  mistakeSeverity: string | null
  recommendation: string | null
  source: string | null
}

interface Game {
  id: string
  boardSize: number
  moves: Move[]
  recordSetup?: RecordSetup
  analyses: Analysis[]
}

const STEP_MS: Record<'slow' | 'normal' | 'fast', number> = {
  slow: 6500,
  normal: 4200,
  fast: 2600,
}

export default function CommentaryPage() {
  const params = useParams()
  const router = useRouter()
  const [game, setGame] = useState<Game | null>(null)
  const [loading, setLoading] = useState(true)
  const [cursor, setCursor] = useState(0) // 0 = 开局, len = 终局
  const [isLive, setIsLive] = useState(false)
  const [speed, setSpeed] = useState<'slow' | 'normal' | 'fast'>('normal')
  const [speak, setSpeak] = useState(false)

  const load = useCallback(() => {
    if (!params.gameId) return
    setLoading(true)
    fetch(`/api/games/${params.gameId}`)
      .then((res) => res.json())
      .then((data) => setGame(data))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [params.gameId])

  useEffect(() => {
    if (!params.gameId) return
    fetch(`/api/games/${params.gameId}`)
      .then((res) => res.json())
      .then((data) => setGame(data))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [params.gameId])

  const total = game?.moves.length ?? 0

  // 自动解说：按速度逐手推进，到终局自动停止。
  useEffect(() => {
    if (!isLive || !game) return
    if (cursor >= total) {
      // 到达终局自动停止（有意行为）
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsLive(false)
      return
    }
    const id = setTimeout(() => {
      setCursor((c) => Math.min(c + 1, total))
    }, STEP_MS[speed])
    return () => clearTimeout(id)
  }, [isLive, cursor, speed, game, total])

  const play = () => {
    if (cursor >= total) setCursor(0)
    setIsLive(true)
  }
  const pause = () => setIsLive(false)
  const stepBack = () => { setIsLive(false); setCursor((c) => Math.max(0, c - 1)) }
  const stepForward = () => { setIsLive(false); setCursor((c) => Math.min(total, c + 1)) }
  const toStart = () => { setIsLive(false); setCursor(0) }
  const toEnd = () => { setIsLive(false); setCursor(total) }

  const currentMove: CommentaryMove | null =
    cursor > 0 && cursor <= total && game
      ? (() => {
          const m = game.moves[cursor - 1]
          return {
            moveNumber: m.moveNumber,
            x: m.x,
            y: m.y,
            color: m.color as 'black' | 'white',
          }
        })()
      : null

  const currentAnalysis: CommentaryAnalysis | null =
    cursor > 0 && game
      ? (game.analyses.find((a) => a.moveNumber === cursor) as CommentaryAnalysis | undefined) ?? null
      : null

  // 加载 / 未找到
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-amber-600 mx-auto mb-4" />
          <p className="text-muted-foreground">加载解说数据…</p>
        </div>
      </div>
    )
  }

  if (!game) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <p className="text-xl mb-4">对局未找到</p>
          <BackButton label="返回" />
        </div>
      </div>
    )
  }

  // 逐手复盘仍在后台生成（与 AI 分析报告同机制）。
  if (!game.recordSetup && total >= 2 && game.moves.some(m => m.x >= 0) && game.analyses.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-amber-600 mx-auto mb-4" />
          <p className="text-muted-foreground">AI 正在生成逐手复盘，稍后刷新即可解说…</p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <Button onClick={load} variant="outline" size="sm">
              <RefreshCw className="w-4 h-4 mr-1.5" />刷新
            </Button>
            <BackButton label="返回" />
          </div>
        </div>
      </div>
    )
  }

  if (total === 0 && !game.recordSetup) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">该对局没有有效的着法记录。</p>
          <BackButton label="返回" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50 to-white dark:from-gray-950 dark:via-slate-900 dark:to-gray-950 p-4">
      <div className="max-w-7xl mx-auto page-enter">
        <div className="mb-5 flex items-center gap-4">
          <BackButton label="返回" />
          <div className="flex-1">
            <h1 className="text-3xl font-bold text-sky-900 dark:text-sky-100">AI 同屏解说</h1>
            <p className="text-sm text-muted-foreground">
              {game.boardSize}路 · {total}手 · 右侧 AI 随每手同步讲解
            </p>
          </div>
        </div>

        {game.analyses.length > 0 && (
          <div className="mb-4">
            <WinrateChart
              analyses={game.analyses}
              moves={game.moves}
              selected={cursor === 0 ? null : cursor}
              onSelect={(n) => { setIsLive(false); setCursor(n === null ? 0 : n) }}
            />
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          {/* 左：棋盘 + 解说控制 */}
          <div className="lg:col-span-2 space-y-4">
            <GameReplay
              recordSetup={game.recordSetup}
              moves={game.moves.map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))}
              boardSize={game.boardSize}
              currentMoveIndex={cursor}
              onMoveIndexChange={(i) => { setIsLive(false); setCursor(i) }}
              controls={false}
            />

            {/* 解说控制台 */}
            <div className="glass-card rounded-2xl p-3 flex flex-wrap items-center gap-2">
              <Button
                onClick={isLive ? pause : play}
                className={isLive ? 'bg-amber-600 hover:bg-amber-700' : 'bg-sky-600 hover:bg-sky-700'}
                size="sm"
              >
                {isLive ? <Pause className="w-4 h-4 mr-1.5" /> : <Play className="w-4 h-4 mr-1.5" />}
                {isLive ? '暂停解说' : '自动解说'}
              </Button>
              <Button variant="ghost" size="icon" onClick={toStart} disabled={cursor === 0} title="回到开局">
                <SkipBack className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={stepBack} disabled={cursor === 0} title="上一手">
                <SkipBack className="h-4 w-4 scale-x-[-1]" />
              </Button>
              <Button variant="ghost" size="icon" onClick={stepForward} disabled={cursor >= total} title="下一手">
                <SkipForward className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={toEnd} disabled={cursor >= total} title="跳到终局">
                <SkipForward className="h-4 w-4 scale-x-[-1]" />
              </Button>

              <div className="flex items-center gap-1 ml-1">
                <span className="text-xs text-muted-foreground mr-1">语速</span>
                {(['slow', 'normal', 'fast'] as const).map((s) => (
                  <Button
                    key={s}
                    variant={speed === s ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setSpeed(s)}
                  >
                    {s === 'slow' ? '慢' : s === 'normal' ? '中' : '快'}
                  </Button>
                ))}
              </div>

              <Button
                variant={speak ? 'default' : 'outline'}
                size="sm"
                className={`ml-auto ${speak ? 'bg-sky-600 hover:bg-sky-700' : ''}`}
                onClick={() => setSpeak((v) => !v)}
                title="语音朗读（浏览器 TTS）"
              >
                {speak ? <Mic className="w-4 h-4 mr-1.5" /> : <MicOff className="w-4 h-4 mr-1.5" />}
                {speak ? '语音：开' : '语音：关'}
              </Button>
            </div>
          </div>

          {/* 右：AI 解说员 */}
          <div className="lg:col-span-1">
            <div className="glass-card rounded-2xl overflow-hidden lg:sticky lg:top-4 h-[640px] max-h-[80vh] flex flex-col">
              <CommentatorPanel
                move={currentMove}
                analysis={currentAnalysis}
                boardSize={game.boardSize}
                totalMoves={total}
                isLive={isLive}
                speak={speak}
                onToggleSpeak={() => setSpeak((v) => !v)}
              />
            </div>
          </div>
        </div>

        <div className="mt-5 text-center">
          <Button variant="ghost" size="sm" onClick={() => router.push(`/analysis/${game.id}`)}>
            查看完整 AI 分析报告 ↗
          </Button>
        </div>
      </div>
    </div>
  )
}
