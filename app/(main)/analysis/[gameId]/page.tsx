'use client'

import { useEffect, useState, useMemo } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import BackButton from '@/components/BackButton'
import { AlertCircle, CheckCircle, TrendingUp, Brain, Zap, GitBranch, Volume2, Radio } from 'lucide-react'
import Link from 'next/link'
import WinrateChart from '@/components/go/WinrateChart'
import GameReplay from '@/components/go/GameReplay'
import PVTree, { type PVCandidate } from '@/components/go/PVTree'
import VariationBoard from '@/components/go/VariationBoard'
import ShareButton from '@/components/ShareButton'
import { GoRules } from '@/lib/game/rules'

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
  analyses: Analysis[]
}

export default function AnalysisPage() {
  const params = useParams()
  const [game, setGame] = useState<Game | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedMove, setSelectedMove] = useState<number | null>(null)
  const [pv, setPv] = useState<{ candidates: PVCandidate[]; source: string } | null>(null)
  const [pvLoading, setPvLoading] = useState(false)

  // ---- 分支试下 (try-out variation) ----
  const [tryMode, setTryMode] = useState(false)
  const [variation, setVariation] = useState<{ x: number; y: number; color: 'black' | 'white' }[]>([])
  const [varEval, setVarEval] = useState<{ winrate: number; scoreLead: number } | null>(null)
  const [aiEval, setAiEval] = useState<{ winrate: number; scoreLead: number } | null>(null)
  const [evalLoading, setEvalLoading] = useState(false)

  // ---- 一键 AI 全谱复盘 + 关键点讲解 ----
  const [autoPlay, setAutoPlay] = useState(false)
  const [speak, setSpeak] = useState(false)

  const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'
  const gtpToXY = (v: string, size: number) => {
    if (!v || v.toLowerCase() === 'pass') return null
    const col = GTP_LETTERS.indexOf(v[0].toUpperCase())
    const row = parseInt(v.slice(1), 10)
    if (col < 0 || isNaN(row)) return null
    return { x: col, y: size - row }
  }
  const movesToBoardState = (ms: { x: number; y: number; color: 'black' | 'white' }[], size: number): string => {
    const rules = new GoRules(size)
    for (const m of ms) if (m.x >= 0) rules.placeStone(m.x, m.y, m.color)
    return rules.getBoard().map((r) => r.join(',')).join(';')
  }
  const evalPosition = async (
    moves: { x: number; y: number; color: 'black' | 'white' }[],
    color: 'black' | 'white',
    size: number,
  ): Promise<{ winrate: number; scoreLead: number } | null> => {
    try {
      const boardState = movesToBoardState(moves, size)
      const r = await fetch('/api/analysis/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moves,
          boardState,
          rules: 'chinese',
          komi: 7.5,
          maxVisits: size <= 9 ? 30 : size <= 13 ? 20 : 16,
          boardSize: size,
          color,
          engine: 'katago',
          mode: 'fast',
        }),
      })
      if (!r.ok) return null
      const d = await r.json()
      if (d.analysis?.winrate != null) {
        return { winrate: d.analysis.winrate, scoreLead: d.analysis.scoreLead ?? 0 }
      }
    } catch {
      /* ignore */
    }
    return null
  }

  const searchParams = useSearchParams()

  useEffect(() => {
    if (params.gameId) {
      fetch(`/api/games/${params.gameId}`)
        .then(res => res.json())
        .then((data) => {
          setGame(data)
          const moveParam = searchParams.get('move')
          if (moveParam) {
            const n = parseInt(moveParam, 10)
            if (!isNaN(n) && n >= 1 && n <= data.moves.length) setSelectedMove(n)
          }
        })
        .catch(console.error)
        .finally(() => setLoading(false))
    }
  }, [params.gameId, searchParams])

  // Fetch the AI principal-variation tree (main line + candidate branches)
  // for the position reached after the selected move.
  useEffect(() => {
    if (selectedMove == null || !game) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPv(null)
      setVariation([])
      setVarEval(null)
      setAiEval(null)
      return
    }
    const upto = game.moves.slice(0, selectedMove).map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))
    const last = selectedMove > 0 ? game.moves[selectedMove - 1] : null
    const nextColor: 'black' | 'white' = last ? (last.color === 'black' ? 'white' : 'black') : 'black'
    const controller = new AbortController()
    setPvLoading(true)
    fetch('/api/analysis/pv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moves: upto,
        boardSize: game.boardSize,
        komi: 7.5,
        color: nextColor,
        maxVisits: game.boardSize <= 9 ? 30 : game.boardSize <= 13 ? 20 : 16,
        mode: 'fast',
      }),
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.candidates) setPv({ candidates: d.candidates, source: d.source })
        else setPv(null)
      })
      .catch(() => setPv(null))
      .finally(() => setPvLoading(false))
    return () => controller.abort()
  }, [selectedMove, game])

  // Evaluate the user's variation vs the AI main line for the 试下 comparison.
  const getNextColor = (): 'black' | 'white' => {
    if (selectedMove == null || !game) return 'black'
    const last = selectedMove > 0 ? game.moves[selectedMove - 1] : null
    return last ? (last.color === 'black' ? 'white' : 'black') : 'black'
  }
  const flipColor = (c: 'black' | 'white') => (c === 'black' ? 'white' : 'black')
  const toBlack = (wr: number, color: 'black' | 'white') => (color === 'black' ? wr : 1 - wr)

  useEffect(() => {
    if (!tryMode || selectedMove == null || !game) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVarEval(null)
      setAiEval(null)
      return
    }
    const base = game.moves.slice(0, selectedMove).map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))
    const nextColor = getNextColor()
    const pvMain = pv?.candidates?.[0]?.pv || []
    const aiMoves = pvMain
      .slice(0, 6)
      .map((v, i) => {
        const p = gtpToXY(v, game.boardSize)
        if (!p) return null
        return { x: p.x, y: p.y, color: i % 2 === 0 ? nextColor : flipColor(nextColor) }
      })
      .filter(Boolean) as { x: number; y: number; color: 'black' | 'white' }[]

    const varNext = variation.length % 2 === 0 ? nextColor : flipColor(nextColor)
    const aiNext = aiMoves.length % 2 === 0 ? nextColor : flipColor(nextColor)

    const controller = new AbortController()
    setEvalLoading(true)
    Promise.all([
      variation.length > 0
        ? evalPosition([...base, ...variation], varNext, game.boardSize)
        : Promise.resolve(null),
      aiMoves.length > 0
        ? evalPosition([...base, ...aiMoves], aiNext, game.boardSize)
        : Promise.resolve(null),
    ])
      .then(([v, a]) => { setVarEval(v); setAiEval(a) })
      .catch(() => { setVarEval(null); setAiEval(null) })
      .finally(() => setEvalLoading(false))
    return () => controller.abort()
  }, [tryMode, selectedMove, game, variation, pv, evalPosition, getNextColor])

  // Auto-generated 讲解 for the currently selected key point (mistake / good move).
  const narration = useMemo(() => {
    if (selectedMove == null || !game) return null
    const a = game.analyses.find((x) => x.moveNumber === selectedMove)
    if (!a) return null
    if (!a.isMistake && (a.winrateChange || 0) <= 0.05) return null
    const move = game.moves.find((m) => m.moveNumber === selectedMove)
    const colorLabel = move?.color === 'black' ? '黑' : '白'
    const coord = move ? `${GTP_LETTERS[move.x]}${game.boardSize - move.y}` : ''
    const wr = a.winrate != null ? `${(a.winrate * 100).toFixed(0)}%` : '未知'
    const change = a.winrateChange
      ? `${(a.winrateChange * 100).toFixed(1)}%`
      : ''
    const verdict = a.isMistake
      ? (a.mistakeSeverity === 'critical' ? '严重失误' : '一般失误')
      : '好棋'
    const text =
      `第${selectedMove}手，${colorLabel}方落子 ${coord}。${verdict}。` +
      `当前黑方胜率约 ${wr}` +
      (change ? `，较上一手${a.winrateChange! >= 0 ? '上升' : '下降'} ${change}` : '') +
      (a.recommendation ? `。AI 推荐 ${a.recommendation}。` : '') +
      (a.explanation ? ` ${a.explanation}` : '')
    return { text, verdict, isMistake: a.isMistake }
  }, [selectedMove, game])

  // 一键全谱复盘：自动逐手推进，到终局自动停止。
  useEffect(() => {
    if (!autoPlay || !game) return
    if (selectedMove == null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedMove(1)
    }
    const id = setInterval(() => {
      setSelectedMove((prev) => {
        const cur = prev ?? 0
        if (cur >= game.moves.length) {
          clearInterval(id)
          setAutoPlay(false)
          return cur
        }
        return cur + 1
      })
    }, 2200)
    return () => clearInterval(id)
  }, [autoPlay, game])

  // 语音讲解：到达关键点时朗读。
  useEffect(() => {
    if (!speak || !narration || typeof window === 'undefined' || !window.speechSynthesis) return
    const u = new SpeechSynthesisUtterance(narration.text)
    u.lang = 'zh-CN'
    u.rate = 1.05
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(u)
    return () => window.speechSynthesis.cancel()
  }, [speak, narration])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-amber-600 mx-auto mb-4" />
          <p className="text-muted-foreground">加载分析报告中...</p>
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

  // Analyses are generated in the background (real KataGo is slow on CPU).
  if (game.moves.length > 0 && game.analyses.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100 dark:from-gray-950 dark:to-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-amber-600 mx-auto mb-4" />
          <p className="text-muted-foreground">AI 正在生成复盘分析，稍后刷新即可查看…</p>
          <div className="mt-4">
            <BackButton label="返回" />
          </div>
        </div>
      </div>
    )
  }

  const mistakes = game.analyses.filter(a => a.isMistake)
  const criticalMistakes = mistakes.filter(a => a.mistakeSeverity === 'critical')
  const moderateMistakes = mistakes.filter(a => a.mistakeSeverity === 'moderate')
  const goodMoves = game.analyses.filter(a => !a.isMistake && (a.winrateChange || 0) > 0.05)
  const isNeural = game.analyses.some(a => a.source === 'neural')
  // Single cursor that links the winrate chart, the move list, and the replay board.
  const replayIndex = selectedMove ?? game.moves.length

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-7xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <BackButton label="返回" />
          <div>
            <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100">AI分析报告</h1>
            <p className="text-sm text-muted-foreground">{game.boardSize}路 · {game.moves.length}手</p>
            {isNeural ? (
              <span className="mt-1 inline-block px-2 py-0.5 text-[11px] rounded-full font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                神经网络深度分析（真实 KataGo）
              </span>
            ) : (
              <span className="mt-1 inline-block px-2 py-0.5 text-[11px] rounded-full font-medium bg-muted text-muted-foreground">
                启发式快速评估
              </span>
            )}
          </div>
          <ShareButton kind="game" refId={game.id} />
        </div>

        <WinrateChart
          analyses={game.analyses}
          moves={game.moves}
          selected={selectedMove}
          onSelect={(n) => setSelectedMove(n === selectedMove ? null : n)}
        />

        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <button
            type="button"
            onClick={() => { setTryMode(t => !t); setVariation([]) }}
            className={tryMode ? 'px-3 py-1.5 rounded-lg text-sm font-medium bg-amber-600 text-white' : 'px-3 py-1.5 rounded-lg text-sm font-medium bg-muted text-muted-foreground hover:bg-amber-100 dark:hover:bg-amber-900/30'}
          >
            {tryMode ? '退出试下' : '试下变化'}
          </button>
          <button
            type="button"
            onClick={() => setAutoPlay(p => !p)}
            className={autoPlay ? 'px-3 py-1.5 rounded-lg text-sm font-medium bg-emerald-600 text-white' : 'px-3 py-1.5 rounded-lg text-sm font-medium bg-muted text-muted-foreground hover:bg-emerald-100 dark:hover:bg-emerald-900/30'}
          >
            {autoPlay ? '暂停复盘' : '一键全谱复盘'}
          </button>
          <button
            type="button"
            onClick={() => setSpeak(s => !s)}
            className={speak ? 'px-3 py-1.5 rounded-lg text-sm font-medium bg-sky-600 text-white' : 'px-3 py-1.5 rounded-lg text-sm font-medium bg-muted text-muted-foreground hover:bg-sky-100 dark:hover:bg-sky-900/30'}
          >
            {speak ? '语音讲解：开' : '语音讲解：关'}
          </button>
          <Link href={`/commentary/${params.gameId}`}>
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg text-sm font-medium bg-sky-600 text-white hover:bg-sky-700"
            >
              <Radio className="w-4 h-4 mr-1.5 inline" />AI 同屏解说
            </button>
          </Link>
          {tryMode && (
            <span className="text-xs text-muted-foreground">
              选中一手后，在棋盘上摆出你的变化，实时对比 AI 原谱
            </span>
          )}
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            {/* Replay board — synced with the chart + move list via selectedMove */}
            <GameReplay
              moves={game.moves.map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))}
              boardSize={game.boardSize}
              currentMoveIndex={replayIndex}
              onMoveIndexChange={(i) => setSelectedMove(i === game.moves.length ? null : i)}
            />

            {/* AI 变化图 (PV tree) */}
            {selectedMove != null && (
              <Card className="animate-slide-up shadow-lg">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-amber-600" />AI 变化图
                  </CardTitle>
                  <CardDescription>
                    第 {selectedMove} 手后的推荐主线与候选分支
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {pvLoading && <div className="text-sm text-muted-foreground py-2">正在计算变化图…</div>}
                  {!pvLoading && pv && (
                    <PVTree
                      candidates={pv.candidates}
                      source={pv.source}
                      toMove={selectedMove > 0 && game.moves[selectedMove - 1]
                        ? (game.moves[selectedMove - 1].color === 'black' ? 'white' : 'black')
                        : 'black'}
                    />
                  )}
                  {!pvLoading && !pv && (
                    <div className="text-sm text-muted-foreground py-2">暂无变化图数据</div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* 分支试下 (try-out variation) */}
            {tryMode && selectedMove != null && (
              <Card className="animate-slide-up shadow-lg">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-amber-600" />分支试下
                  </CardTitle>
                  <CardDescription>
                    第 {selectedMove} 手后摆出你的变化，实时对比 AI 原谱
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-center">
                    <VariationBoard
                      size={game.boardSize}
                      base={game.moves.slice(0, selectedMove).map((m) => ({ x: m.x, y: m.y, color: m.color as 'black' | 'white' }))}
                      variation={variation}
                      nextColor={getNextColor()}
                      onPlace={(x, y) => {
                        const key = `${x},${y}`
                        const baseSet = new Set(game.moves.slice(0, selectedMove).map((m) => `${m.x},${m.y}`))
                        if (baseSet.has(key)) return
                        if (variation.some((v) => `${v.x},${v.y}` === key)) return
                        const nc = variation.length % 2 === 0 ? getNextColor() : flipColor(getNextColor())
                        setVariation((v) => [...v, { x, y, color: nc }])
                      }}
                    />
                  </div>

                  <div className="flex gap-2 justify-center">
                    <button
                      type="button"
                      onClick={() => setVariation((v) => v.slice(0, -1))}
                      disabled={variation.length === 0}
                      className="px-3 py-1 rounded-md text-xs bg-muted text-muted-foreground disabled:opacity-40 hover:bg-amber-100 dark:hover:bg-amber-900/30"
                    >
                      退一手
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariation([])}
                      disabled={variation.length === 0}
                      className="px-3 py-1 rounded-md text-xs bg-muted text-muted-foreground disabled:opacity-40 hover:bg-amber-100 dark:hover:bg-amber-900/30"
                    >
                      重置
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-muted/60 text-center">
                      <div className="text-xs text-muted-foreground">你的变化（黑方胜率）</div>
                      <div className="text-xl font-bold tabular-nums">
                        {varEval ? `${(toBlack(varEval.winrate, variation.length % 2 === 0 ? getNextColor() : flipColor(getNextColor())) * 100).toFixed(1)}%` : '—'}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        目差 {varEval ? varEval.scoreLead.toFixed(1) : '—'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/60 text-center">
                      <div className="text-xs text-muted-foreground">AI 原谱（黑方胜率）</div>
                      <div className="text-xl font-bold tabular-nums">
                        {aiEval ? `${(toBlack(aiEval.winrate, getNextColor()) * 100).toFixed(1)}%` : '—'}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        目差 {aiEval ? aiEval.scoreLead.toFixed(1) : '—'}
                      </div>
                    </div>
                  </div>

                  {varEval && aiEval && (
                    (() => {
                      const yourWR = toBlack(varEval.winrate, variation.length % 2 === 0 ? getNextColor() : flipColor(getNextColor()))
                      const aiWR = toBlack(aiEval.winrate, getNextColor())
                      const delta = yourWR - aiWR
                      return (
                        <div className={`text-center text-sm font-medium ${delta >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          相比 AI 推荐：{delta >= 0 ? '+' : ''}{(delta * 100).toFixed(1)}%
                          <span className="block text-[11px] font-normal text-muted-foreground">
                            {delta >= 0 ? '你的变化更优（黑方视角）' : '原谱更优（黑方视角）'}
                          </span>
                        </div>
                      )
                    })()
                  )}
                  {evalLoading && <div className="text-center text-xs text-muted-foreground">评估中…</div>}
                  {!evalLoading && variation.length === 0 && (
                    <div className="text-center text-xs text-muted-foreground">在棋盘上点击落子，开始你的变化</div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* 关键点讲解 (auto-generated narration) */}
            {narration && (
              <Card className={`animate-slide-up shadow-lg border-l-4 ${narration.isMistake ? 'border-red-400' : 'border-emerald-400'}`}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-amber-600" />
                    {narration.isMistake ? '失误讲解' : '好棋讲解'}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">{narration.text}</p>
                  {speak && (
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.speechSynthesis) {
                          window.speechSynthesis.cancel()
                          const u = new SpeechSynthesisUtterance(narration.text)
                          u.lang = 'zh-CN'
                          u.rate = 1.05
                          window.speechSynthesis.speak(u)
                        }
                      }}
                      className="mt-2 px-3 py-1 rounded-md text-xs bg-muted text-muted-foreground hover:bg-sky-100 dark:hover:bg-sky-900/30"
                    >
                      重新朗读
                    </button>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Overview */}
            <Card className="animate-slide-up shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-amber-600" />分析概览
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-muted rounded-lg text-center">
                  <div className="text-2xl font-bold">{game.moves.length}</div>
                  <div className="text-xs text-muted-foreground">总手数</div>
                </div>
                <div className="p-3 bg-muted rounded-lg text-center">
                  <div className="text-2xl font-bold">{mistakes.length}</div>
                  <div className="text-xs text-muted-foreground">失误数</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 text-red-600">
                    <AlertCircle className="w-4 h-4" />严重失误
                  </div>
                  <span className="font-bold">{criticalMistakes.length}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 text-orange-600">
                    <AlertCircle className="w-4 h-4" />一般失误
                  </div>
                  <span className="font-bold">{moderateMistakes.length}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 text-emerald-600">
                    <CheckCircle className="w-4 h-4" />好棋
                  </div>
                  <span className="font-bold">{goodMoves.length}</span>
                </div>
              </div>
            </CardContent>
          </Card>
          </div>

          {/* Move List */}
          <Card className="lg:col-span-2 animate-slide-up shadow-lg" style={{ animationDelay: '0.1s' }}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-600" />手数分析
              </CardTitle>
              <CardDescription>点击查看每步棋的AI分析</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-h-[500px] overflow-y-auto space-y-2 pr-1">
                {game.analyses.map((analysis) => {
                  const move = game.moves.find(m => m.moveNumber === analysis.moveNumber)
                  if (!move) return null

                  let bgColor = 'bg-card'
                  let borderColor = 'border-border'

                  if (analysis.mistakeSeverity === 'critical') {
                    bgColor = 'bg-red-50 dark:bg-red-950/30'
                    borderColor = 'border-red-200 dark:border-red-800'
                  } else if (analysis.mistakeSeverity === 'moderate') {
                    bgColor = 'bg-orange-50 dark:bg-orange-950/30'
                    borderColor = 'border-orange-200 dark:border-orange-800'
                  } else if ((analysis.winrateChange || 0) > 0.05) {
                    bgColor = 'bg-emerald-50 dark:bg-emerald-950/30'
                    borderColor = 'border-emerald-200 dark:border-emerald-800'
                  }

                  return (
                    <div key={analysis.id}
                      className={`p-3 rounded-lg border ${bgColor} ${borderColor} cursor-pointer hover:shadow-md transition-all duration-200`}
                      onClick={() => setSelectedMove(analysis.moveNumber === selectedMove ? null : analysis.moveNumber)}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">第{move.moveNumber}手</span>
                          <div className={`w-3.5 h-3.5 rounded-full ${move.color === 'black' ? 'bg-black' : 'bg-white border'}`} />
                        </div>
                        {analysis.isMistake && (
                          <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${
                            analysis.mistakeSeverity === 'critical'
                              ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                              : 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
                          }`}>
                            {analysis.mistakeSeverity === 'critical' ? '严重失误' : '一般失误'}
                          </span>
                        )}
                      </div>

                      {analysis.explanation && (
                        <p className="text-xs text-gray-700 dark:text-gray-300 mt-1 leading-relaxed">{analysis.explanation}</p>
                      )}

                      {analysis.winrateChange && Math.abs(analysis.winrateChange) > 0.03 && (
                        <div className="mt-1.5 flex items-center gap-1 text-xs">
                          <TrendingUp className={`w-3.5 h-3.5 ${analysis.winrateChange > 0 ? 'text-emerald-600' : 'text-red-600'}`} />
                          <span className={analysis.winrateChange > 0 ? 'text-emerald-600' : 'text-red-600'}>
                            胜率 {analysis.winrateChange > 0 ? '+' : ''}{(analysis.winrateChange * 100).toFixed(1)}%
                          </span>
                        </div>
                      )}

                      {analysis.recommendation && selectedMove === analysis.moveNumber && (
                        <div className="mt-2 pt-2 border-t text-xs text-blue-600 dark:text-blue-400">
                          💡 AI推荐: {analysis.recommendation}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Summary */}
        <Card className="mt-6 animate-slide-up shadow-lg" style={{ animationDelay: '0.2s' }}>
          <CardHeader>
            <CardTitle>学习建议</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {criticalMistakes.length > 0 && (
                <div className="p-4 bg-red-50 dark:bg-red-950/30 rounded-xl border border-red-200 dark:border-red-800">
                  <h3 className="font-semibold text-red-800 dark:text-red-200 mb-1">⚠️ 需要重点关注</h3>
                  <p className="text-sm text-red-700 dark:text-red-300">
                    本局有 {criticalMistakes.length} 步严重失误，建议仔细复盘这些位置。
                  </p>
                </div>
              )}
              <div className="p-4 bg-blue-50 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-800">
                <h3 className="font-semibold text-blue-800 dark:text-blue-200 mb-1">📚 学习建议</h3>
                <ul className="text-sm text-blue-700 dark:text-blue-300 space-y-1 list-disc list-inside">
                  <li>复盘所有标记为失误的手数</li>
                  <li>针对频繁失误的类型进行专项练习</li>
                  <li>继续对局，积累实战经验</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
