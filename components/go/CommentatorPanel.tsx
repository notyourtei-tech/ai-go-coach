'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Mic, MicOff, RotateCcw, ArrowUp, ArrowDown,
  CheckCircle2, AlertTriangle, Radio,
} from 'lucide-react'
import {
  buildCommentary, type CommentaryMove, type CommentaryAnalysis,
} from '@/lib/game/commentary'

interface CommentatorPanelProps {
  move: CommentaryMove | null
  analysis: CommentaryAnalysis | null
  boardSize: number
  totalMoves: number
  isLive: boolean
  speak: boolean
  onToggleSpeak: () => void
}

const TYPE_SPEED = 26 // ms / 字符，营造“边说边出字”的直播感

export default function CommentatorPanel({
  move,
  analysis,
  boardSize,
  totalMoves,
  isLive,
  speak,
  onToggleSpeak,
}: CommentatorPanelProps) {
  const ended = move === null && totalMoves > 0
  const [display, setDisplay] = useState('')
  const [typing, setTyping] = useState(false)
  const fullTextRef = useRef('')
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const commentary = buildCommentary(move, analysis, boardSize, { ended, totalMoves })

  // 逐字打字效果：仅在「手数」或分析数据变化时重新生成。
  // 依赖用 move?.moveNumber 原始值，避免对象引用变化导致每帧重打。
  const moveNumber = move?.moveNumber ?? 0
  useEffect(() => {
    const text = buildCommentary(move, analysis, boardSize, { ended, totalMoves }).text
    fullTextRef.current = text
    // 切换一手时重置并重新开始打字（有意行为）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDisplay('')
    setTyping(true)
    if (timerRef.current) clearInterval(timerRef.current)
    let i = 0
    timerRef.current = setInterval(() => {
      i += 1
      setDisplay(fullTextRef.current.slice(0, i))
      if (i >= fullTextRef.current.length) {
        if (timerRef.current) clearInterval(timerRef.current)
        setTyping(false)
      }
    }, TYPE_SPEED)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveNumber, analysis, boardSize, ended, totalMoves])

  // 语音讲解：开启时，每到达一手朗读该手文案。
  const speakCurrent = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return
    const text = fullTextRef.current || commentary.text
    if (!text) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'zh-CN'
    u.rate = 1.05
    window.speechSynthesis.speak(u)
  }

  useEffect(() => {
    if (!speak) {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
      return
    }
    if (!move) return
    speakCurrent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speak, moveNumber, analysis, boardSize, ended, totalMoves])

  const wr = analysis?.winrate ?? null
  const change = analysis?.winrateChange ?? null
  const colorLabel = move?.color === 'black' ? '黑' : move?.color === 'white' ? '白' : ''

  const toneBadge =
    commentary.tone === 'good' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-full font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
        <CheckCircle2 className="w-3 h-3" />好棋
      </span>
    ) : commentary.tone === 'bad' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-full font-medium bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">
        <AlertTriangle className="w-3 h-3" />失误
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-full font-medium bg-muted text-muted-foreground">
        平稳
      </span>
    )

  return (
    <div className="flex flex-col h-full">
      {/* 解说员头部 */}
      <div className="flex items-center gap-3 p-4 border-b border-border/50">
        <div className="relative">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white text-lg shadow-md">
            🎙
          </div>
          {isLive && (
            <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold leading-tight">AI 解说员</div>
          <div className="text-[11px] text-muted-foreground flex items-center gap-1">
            {isLive ? (
              <><Radio className="w-3 h-3 text-red-500" />直播解说中</>
            ) : (
              '同屏复盘解说'
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleSpeak}
          title={speak ? '关闭语音' : '开启语音'}
          className={`rounded-lg p-2 transition-colors ${
            speak
              ? 'bg-sky-600 text-white'
              : 'bg-muted text-muted-foreground hover:bg-sky-100 dark:hover:bg-sky-900/30'
          }`}
        >
          {speak ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
        </button>
      </div>

      {/* 当前形势 */}
      <div className="px-4 py-3 border-b border-border/50">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{commentary.title}</span>
          {toneBadge}
        </div>
        {wr != null && (
          <div className="mt-2 flex items-center gap-2 text-sm">
            <span className="text-muted-foreground text-xs">
              {colorLabel}方胜率
            </span>
            <span className={`font-bold tabular-nums ${(change ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {(wr * 100).toFixed(0)}%
            </span>
            {change != null && Math.abs(change) >= 0.005 && (
              <span className={`inline-flex items-center gap-0.5 text-xs ${(change ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {(change ?? 0) >= 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                {(Math.abs(change) * 100).toFixed(1)}%
              </span>
            )}
          </div>
        )}
      </div>

      {/* 口播气泡（打字机效果） */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="rounded-2xl bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-slate-800/60 dark:to-slate-900/60 p-4 shadow-sm border border-sky-100 dark:border-slate-700">
          <p className="text-sm leading-relaxed text-gray-800 dark:text-gray-100 whitespace-pre-wrap">
            {display}
            {typing && <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-sky-500 animate-pulse" />}
          </p>
        </div>
        <button
          type="button"
          onClick={speakCurrent}
          disabled={!display}
          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-muted text-muted-foreground hover:bg-sky-100 dark:hover:bg-sky-900/30 disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" />重读本手
        </button>
      </div>

      <div className="px-4 py-2 border-t border-border/50 text-[11px] text-muted-foreground">
        解说依据：本盘 AI 逐手诊断（胜率 / 失误 / 推荐着法），非真人语音。
      </div>
    </div>
  )
}
