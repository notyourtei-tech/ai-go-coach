'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Swords, Sparkles, Eraser, Eye, GitBranch, RefreshCw, Loader2 } from 'lucide-react'
import SolverBoard from '@/components/go/SolverBoard'
import { analyzeLifeDeath, suggestEndgame, gtpCoord } from '@/lib/game/solver'
import type { CellValue, Point } from '@/types/game'

type Size = 9 | 13 | 19
type SetupColor = 'black' | 'white'

interface LoadedGame {
  boardSize?: number
  moves?: { x: number; y: number; color: string }[]
}

const emptyBoard = (size: number): CellValue[][] =>
  Array.from({ length: size }, () => Array<CellValue>(size).fill(0))

export default function SolverPage() {
  const [size, setSize] = useState<Size>(9)
  const [setupColor, setSetupColor] = useState<SetupColor>('black')
  const [board, setBoard] = useState<CellValue[][]>(() => emptyBoard(9))
  const [selected, setSelected] = useState<Point | null>(null)
  const [region, setRegion] = useState<Point[] | null>(null)
  const [bestMove, setBestMove] = useState<Point | null>(null)
  const [ld, setLd] = useState<ReturnType<typeof analyzeLifeDeath> | null>(null)
  const [endgame, setEndgame] = useState<ReturnType<typeof suggestEndgame> | null>(null)
  const [busy, setBusy] = useState<boolean>(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('gameId') != null,
  )
  const [gameId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    return new URLSearchParams(window.location.search).get('gameId')
  })
  const [loadNote, setLoadNote] = useState<string | null>(null)

  const loadGame = useCallback(
    async (gid: string) => {
      setBusy(true)
      setLoadNote(null)
      try {
        const res = await fetch(`/api/games/${gid}`)
        if (!res.ok) throw new Error(`对局载入失败 (${res.status})`)
        const game = await res.json()
        const n: number = game.boardSize ?? 9
        const b = emptyBoard(n)
        for (const m of game.moves ?? []) {
          const c: CellValue = m.color === 'black' ? 1 : 2
          if (m.y >= 0 && m.y < n && m.x >= 0 && m.x < n) b[m.y][m.x] = c
        }
        setSize(n as Size)
        setBoard(b)
        setSelected(null)
        setRegion(null)
        setBestMove(null)
        setLd(null)
        setEndgame(null)
        setLoadNote(`已载入对局 ${gid}（${n} 路，共 ${(game.moves ?? []).length} 手）`)
      } catch (e: unknown) {
        setLoadNote(e instanceof Error ? e.message : '载入失败')
      } finally {
        setBusy(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!gameId) return
    let active = true
    fetch(`/api/games/${gameId}`)
      .then((res) => {
        if (!res.ok) throw new Error(`对局载入失败 (${res.status})`)
        return res.json()
      })
      .then((game: LoadedGame) => {
        if (!active) return
        const n: number = game.boardSize ?? 9
        const b = emptyBoard(n)
        for (const m of game.moves ?? []) {
          const c: CellValue = m.color === 'black' ? 1 : 2
          if (m.y >= 0 && m.y < n && m.x >= 0 && m.x < n) b[m.y][m.x] = c
        }
        setSize(n as Size)
        setBoard(b)
        setSelected(null)
        setRegion(null)
        setBestMove(null)
        setLd(null)
        setEndgame(null)
        setLoadNote(`已载入对局 ${gameId}（${n} 路，共 ${(game.moves ?? []).length} 手）`)
      })
      .catch((e: unknown) => {
        if (active) setLoadNote(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [gameId])

  const handleSize = (s: Size) => {
    setSize(s)
    setBoard(emptyBoard(s))
    setSelected(null)
    setRegion(null)
    setBestMove(null)
    setLd(null)
    setEndgame(null)
  }

  const handleCellClick = (x: number, y: number) => {
    const c = board[y][x]
    if (c !== 0) {
      // select the group anchor
      setSelected({ x, y })
      setRegion(null)
      setBestMove(null)
      setEndgame(null)
      return
    }
    // place a stone of the setup color
    const nb = board.map((r) => [...r])
    nb[y][x] = setupColor === 'black' ? 1 : 2
    setBoard(nb)
    setSelected(null)
    setRegion(null)
    setBestMove(null)
    setLd(null)
    setEndgame(null)
  }

  const runLifeDeath = () => {
    if (!selected) {
      setLd({
        verdict: 'uncertain',
        reason: '请先点击一个棋子以选定要分析的棋块',
        bestMove: null,
        pv: [],
        region: [],
        eyes: 0,
      })
      return
    }
    setBusy(true)
    // defer so UI can show a spinner
    setTimeout(() => {
      try {
        const res = analyzeLifeDeath(board, selected)
        setLd(res)
        setRegion(res.region)
        setBestMove(res.bestMove)
      } finally {
        setBusy(false)
      }
    }, 20)
  }

  const runEndgame = () => {
    setBusy(true)
    setTimeout(() => {
      try {
        const res = suggestEndgame(board, 12)
        setEndgame(res)
        setRegion(null)
        setBestMove(null)
      } finally {
        setBusy(false)
      }
    }, 20)
  }

  const clearBoard = () => {
    setBoard(emptyBoard(size))
    setSelected(null)
    setRegion(null)
    setBestMove(null)
    setLd(null)
    setEndgame(null)
  }

  const verdictBadge = useMemo(() => {
    if (!ld) return null
    const map = {
      alive: { label: '活', cls: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
      dead: { label: '死', cls: 'bg-rose-100 text-rose-700 border-rose-300' },
      uncertain: { label: '难解', cls: 'bg-amber-100 text-amber-700 border-amber-300' },
    } as const
    return map[ld.verdict]
  }, [ld])

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-5xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-3">
          <Link
            href="/"
            className="rounded-full bg-white/70 dark:bg-gray-800/70 px-3 py-1 text-sm text-gray-600 dark:text-gray-300 hover:bg-white"
          >
            ← 返回
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800 dark:text-gray-100">
            <Swords className="h-6 w-6 text-fuchsia-600" />
            <Sparkles className="h-6 w-6 text-amber-500" />
            死活 / 官子求解器
          </h1>
        </div>

        <div className="grid gap-4 md:grid-cols-[auto_1fr]">
          {/* Board */}
          <div className="flex justify-center">
            <SolverBoard
              size={size}
              board={board}
              selected={selected}
              region={region ?? undefined}
              bestMove={bestMove ?? undefined}
              onCellClick={handleCellClick}
            />
          </div>

          {/* Controls + results */}
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl border border-amber-200 bg-white/80 p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900/80">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">棋盘</span>
                {([9, 13, 19] as Size[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSize(s)}
                    className={`rounded-lg px-3 py-1 text-sm font-medium ${
                      size === s
                        ? 'bg-amber-500 text-white'
                        : 'bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-gray-800 dark:text-gray-200'
                    }`}
                  >
                    {s} 路
                  </button>
                ))}
              </div>

              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">落子方</span>
                <button
                  onClick={() => setSetupColor('black')}
                  className={`h-7 w-7 rounded-full ${
                    setupColor === 'black'
                      ? 'ring-2 ring-amber-500 ring-offset-1'
                      : 'opacity-60'
                  } bg-black`}
                  aria-label="黑棋"
                />
                <button
                  onClick={() => setSetupColor('white')}
                  className={`h-7 w-7 rounded-full border ${
                    setupColor === 'white'
                      ? 'ring-2 ring-amber-500 ring-offset-1'
                      : 'opacity-60'
                  } bg-white`}
                  aria-label="白棋"
                />
                <span className="text-xs text-gray-500">
                  点空白落子，点棋子选定该块
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={runLifeDeath}
                  disabled={busy}
                  className="flex items-center gap-1 rounded-lg bg-rose-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-600 disabled:opacity-50"
                >
                  <Eye className="h-4 w-4" /> 求解死活
                </button>
                <button
                  onClick={runEndgame}
                  disabled={busy}
                  className="flex items-center gap-1 rounded-lg bg-fuchsia-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-fuchsia-600 disabled:opacity-50"
                >
                  <GitBranch className="h-4 w-4" /> 官子建议
                </button>
                <button
                  onClick={clearBoard}
                  className="flex items-center gap-1 rounded-lg bg-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-100"
                >
                  <Eraser className="h-4 w-4" /> 清空
                </button>
              </div>

              {gameId && (
                <div className="mt-3 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                  <button
                    onClick={() => loadGame(gameId)}
                    disabled={busy}
                    className="flex items-center gap-1 rounded-lg border border-amber-300 px-2 py-1 hover:bg-amber-50 dark:hover:bg-gray-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> 重新载入
                  </button>
                  <span>{loadNote ?? '载入中…'}</span>
                </div>
              )}
            </div>

            {/* Life / death result */}
            {ld && (
              <div className="rounded-2xl border border-amber-200 bg-white/80 p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900/80">
                <div className="mb-2 flex items-center gap-2">
                  <Eye className="h-5 w-5 text-rose-500" />
                  <span className="font-semibold text-gray-800 dark:text-gray-100">死活判定</span>
                  {verdictBadge && (
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${verdictBadge.cls}`}>
                      {verdictBadge.label}
                    </span>
                  )}
                </div>
                <p className="mb-2 text-sm text-gray-600 dark:text-gray-300">{ld.reason}</p>
                {ld.bestMove && (
                  <p className="mb-1 text-sm text-gray-700 dark:text-gray-200">
                    最佳着手：<span className="font-mono font-bold text-rose-600">{gtpCoord(ld.bestMove.x, ld.bestMove.y, size)}</span>
                  </p>
                )}
                {ld.pv.length > 0 && (
                  <div className="mt-2">
                    <p className="mb-1 text-xs font-semibold text-gray-500">推荐变化（PV）：</p>
                    <div className="flex flex-wrap gap-1">
                      {ld.pv.map((p, i) => (
                        <span
                          key={i}
                          className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs dark:bg-gray-800"
                        >
                          {gtpCoord(p.x, p.y, size)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Endgame result */}
            {endgame && endgame.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-white/80 p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900/80">
                <div className="mb-2 flex items-center gap-2">
                  <GitBranch className="h-5 w-5 text-fuchsia-500" />
                  <span className="font-semibold text-gray-800 dark:text-gray-100">官子优先次序</span>
                </div>
                <ol className="space-y-1">
                  {endgame.map((m, i) => (
                    <li
                      key={i}
                      className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-1.5 text-sm dark:bg-gray-800"
                    >
                      <span className="font-mono font-bold text-fuchsia-600">{gtpCoord(m.move.x, m.move.y, size)}</span>
                      <span className="text-gray-600 dark:text-gray-300">{m.note}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {busy && (
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin" /> 求解中…
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
