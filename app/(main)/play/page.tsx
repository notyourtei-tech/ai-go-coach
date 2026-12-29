'use client'

import { useState, useRef, useMemo, useCallback, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import GoBoard from '@/components/go/GoBoard'
import { Button } from '@/components/ui/button'
import { useGameStore } from '@/stores/useGameStore'
import type { AIDifficulty } from '@/stores/useGameStore'
import {
  Undo2, SkipForward, RotateCcw, Save, Upload, Brain, Zap,
  User, Bot, Trophy, Stethoscope, Swords, Play, ChevronDown, Radio
} from 'lucide-react'
import { parseSGF, generateSGF, readSGFFromFile } from '@/lib/sgf/parser'
import type { GameMode, CellValue } from '@/types/game'
import type { KataGoAnalysisResult } from '@/lib/katago/wasm-client'
import { LiveAnalyzer, type LiveDiagnosis, type LiveIssue } from '@/lib/game/live-analyzer'
import { getHandicapStones, HANDICAP_KOMI } from '@/lib/game/handicap'
import { refreshRankCache } from '@/lib/game/ranking'
import { getRankLevel } from '@/lib/game/rank-curriculum'

import LiveDiagnosisPanel from '@/components/go/LiveDiagnosisPanel'
import GameDiagnosis from '@/components/go/GameDiagnosis'
import GameReplay from '@/components/go/GameReplay'
import WinrateSparkline from '@/components/go/WinrateSparkline'
import WinrateBar from '@/components/go/WinrateBar'
import StrengthCurve from '@/components/go/StrengthCurve'
import Link from 'next/link'
import { Suspense } from 'react'

const DIFFICULTY_LABELS: Record<AIDifficulty, string> = {
  '18k': '18级', '17k': '17级', '16k': '16级', '15k': '15级', '14k': '14级',
  '13k': '13级', '12k': '12级', '11k': '11级', '10k': '10级',
  '9k': '9级', '8k': '8级', '7k': '7级', '6k': '6级', '5k': '5级',
  '4k': '4级', '3k': '3级', '2k': '2级', '1k': '1级',
  '1d': '1段', '2d': '2段', '3d': '3段', '4d': '4段', '5d': '5段',
  '6d': '6段', '7d': '7段', '8d': '8段', '9d': '9段',
}

const DIFFICULTY_CYCLE: AIDifficulty[] = [
  '18k','17k','16k','15k','14k','13k','12k','11k','10k',
  '9k','8k','7k','6k','5k','4k','3k','2k','1k',
  '1d','2d','3d','4d','5d','6d','7d','8d','9d'
]

/** Normalize a difficulty to 0–1 (18k → 0, 9d → 1) for the 强度曲线. */
const difficultyToLevel = (d: AIDifficulty): number => {
  const i = DIFFICULTY_CYCLE.indexOf(d)
  return (i < 0 ? 0 : i) / (DIFFICULTY_CYCLE.length - 1)
}

/** Step a difficulty up (+) or down (−) by one notch, clamped to the range. */
const difficultyStep = (d: AIDifficulty, delta: number): AIDifficulty => {
  const i = DIFFICULTY_CYCLE.indexOf(d)
  const ni = Math.max(0, Math.min(DIFFICULTY_CYCLE.length - 1, i + delta))
  return DIFFICULTY_CYCLE[ni]
}

function PlayPageInner() {
  const router = useRouter()
  const [boardSize, setBoardSize] = useState(19)
  const [gameMode, setGameMode] = useState<GameMode>('pve-black')
  const [scoringRules, setScoringRules] = useState<'chinese' | 'japanese'>('chinese')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [showAnalysis, setShowAnalysis] = useState(false)
  type AnalysisPanelResult = KataGoAnalysisResult & {
    engine?: string
    source?: 'neural' | 'heuristic'
  }
  const [currentAnalysis, setCurrentAnalysis] = useState<AnalysisPanelResult | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [deepAnalyzing, setDeepAnalyzing] = useState(false)
  const [deepAvailable, setDeepAvailable] = useState(false)
  const [leelaAvailable, setLeelaAvailable] = useState(false)
  const [gpu, setGpu] = useState(false)
  const [deepEnabled, setDeepEnabled] = useState(false)
  const [deepEngine, setDeepEngine] = useState<'katago' | 'leela'>('katago')
  const [deepProgress, setDeepProgress] = useState<{ visits: number; rootVisits: number; bestMove: string; winrate: number } | null>(null)
  // ===== 让子 / 倒贴目 =====
  const [handicap, setHandicap] = useState(0)
  const [komi, setKomi] = useState(7.5)
  const [autoStrength, setAutoStrength] = useState(false)
  // AI 强度曲线数据（auto-strength 开启时记录每手 AI 强度）
  const [strengthHistory, setStrengthHistory] = useState<{ move: number; level: number }[]>([])
  const strengthHistoryRef = useRef<{ move: number; level: number }[]>([])
  const lastStrengthMoveRef = useRef(-1)
  // Live per-move winrate history for the 野狐-style realtime ribbon.
  const [winrateHistory, setWinrateHistory] = useState<{ move: number; wr: number; scoreLead?: number }[]>([])
  const winrateHistoryRef = useRef<{ move: number; wr: number; scoreLead?: number }[]>([])
  const recordWinrate = useCallback((wr: number, move: number, scoreLead?: number) => {
    const hist = winrateHistoryRef.current
    const last = hist[hist.length - 1]
    if (last && last.move === move) {
      last.wr = wr
      if (scoreLead != null) last.scoreLead = scoreLead
    } else if (last && last.move > move) {
      // Undo: trim back to the earlier move count, then overwrite.
      const idx = hist.findIndex((h) => h.move > move)
      hist.splice(idx === -1 ? hist.length : idx)
      const prev = hist[hist.length - 1]
      if (prev && prev.move === move) {
        prev.wr = wr
        if (scoreLead != null) prev.scoreLead = scoreLead
      } else {
        hist.push({ move, wr, scoreLead })
      }
    } else {
      hist.push({ move, wr, scoreLead })
    }
    setWinrateHistory([...hist])
  }, [])
  // Refs mirror the in-flight flags so the auto-refresh effect can read them
  // without listing them as dependencies (avoids an endless re-trigger loop).
  const analyzingRef = useRef(false)
  const deepAnalyzingRef = useRef(false)
  useEffect(() => { analyzingRef.current = analyzing }, [analyzing])
  useEffect(() => { deepAnalyzingRef.current = deepAnalyzing }, [deepAnalyzing])
  const [showReplay, setShowReplay] = useState(false)
  const [replayMoveIndex, setReplayMoveIndex] = useState(0)

  // Live diagnosis state
  const [liveDiagnosis, setLiveDiagnosis] = useState<LiveDiagnosis | null>(null)
  const [recentIssues, setRecentIssues] = useState<LiveIssue[]>([])
  const liveAnalyzerRef = useRef<LiveAnalyzer | null>(null)
  const prevBoardRef = useRef<CellValue[][] | null>(null)
  const diagnosisIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [diagnosisVisible, setDiagnosisVisible] = useState(true)

  // Responsive window width for adaptive cell size
  const [windowWidth, setWindowWidth] = useState(() => typeof window !== 'undefined' ? window.innerWidth : 1200)
  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Discover whether the real neural engine (KataGo) is usable + its default
  // state (REAL_ANALYSIS=1 makes deep the default). Powers the two-stage panel.
  useEffect(() => {
    fetch('/api/engine-status')
      .then((r) => r.json())
      .then((d) => {
        setDeepAvailable(!!d.deepAvailable)
        setLeelaAvailable(!!d.leelaAvailable)
        setGpu(!!d.gpu)
        setDeepEnabled(!!d.defaultDeep)
      })
      .catch(() => {/* keep defaults: heuristic only */})
  }, [])

  const {
    board, currentPlayer, moveHistory, capturedStones,
    gameMode: currentGameMode, gameStatus, consecutivePasses,
    blackScore, whiteScore, winner, aiThinking, rules: currentRules,
    gameAnalysis, practiceProblems,
    showDiagnosis, selectedPlayerStyle, aiDifficulty,
    aiStrength, setAIStrength,
    initializeGame, undo, pass, resetGame,
    analyzeCurrentGame, setShowDiagnosis, setPlayerStyle, setAIDifficulty,
  } = useGameStore()

  const playerColor = currentGameMode === 'pve-black' ? 'black' : 'white'

  // Adaptive cell size (uses windowWidth from top-level hook)
  const cellSize = useMemo(() => {
    const isMobile = windowWidth < 768
    if (!isMobile) return boardSize === 19 ? 28 : boardSize === 13 ? 38 : 48
    // Aggressive screen usage: container px-1 (8px) + board-frame 8px*2 (16px) + margin = 28px overhead
    const overhead = 28
    const raw = Math.floor((windowWidth - overhead) / (boardSize + 1))
    // 19路: 16-22, 13路: 22-32, 9路: 28-44
    const clampMax = boardSize === 19 ? 22 : boardSize === 13 ? 32 : 44
    return Math.max(16, Math.min(raw, clampMax))
  }, [boardSize, windowWidth])

  // Initialize live analyzer when game starts
  useEffect(() => {
    if (gameStatus === 'playing') {
      liveAnalyzerRef.current = new LiveAnalyzer(boardSize, playerColor)
      prevBoardRef.current = board.map(r => [...r])

      // Periodic diagnosis update
      diagnosisIntervalRef.current = setInterval(() => {
        if (liveAnalyzerRef.current) {
          const diag = liveAnalyzerRef.current.getDiagnosis()
          setLiveDiagnosis(diag)
          setRecentIssues(liveAnalyzerRef.current.getRecentIssues(5))
        }
      }, 2000)

      return () => {
        if (diagnosisIntervalRef.current) {
          clearInterval(diagnosisIntervalRef.current)
        }
      }
    } else {
      if (diagnosisIntervalRef.current) {
        clearInterval(diagnosisIntervalRef.current)
      }
    }
  }, [gameStatus, boardSize, playerColor])

  // Analyze each player move
  useEffect(() => {
    if (gameStatus !== 'playing') return
    if (!liveAnalyzerRef.current) return
    if (moveHistory.length === 0) return

    const lastMove = moveHistory[moveHistory.length - 1]
    const prevBoard = prevBoardRef.current
    if (!prevBoard) return

    const currentBoard = board.map(r => [...r])

    // Only analyze the player's own moves, but ALWAYS advance the baseline board
    // so a player move is compared against the position that includes the AI's
    // reply (otherwise missed-capture / self-atari checks use a stale board).
    if (lastMove && lastMove.color === playerColor && lastMove.x >= 0) {
      const newIssues = liveAnalyzerRef.current.analyzeMove(
        lastMove,
        prevBoard,
        currentBoard,
        moveHistory
      )

      if (newIssues.length > 0) {
        setRecentIssues(liveAnalyzerRef.current.getRecentIssues(5))
        setLiveDiagnosis(liveAnalyzerRef.current.getDiagnosis())
      }
    }

    prevBoardRef.current = currentBoard
  }, [moveHistory.length])

  const startGame = (overrides?: { boardSize?: number; mode?: GameMode }) => {
    const sz = overrides?.boardSize ?? boardSize
    const md = overrides?.mode ?? gameMode
    setPlayerStyle(null)
    setLiveDiagnosis(null)
    setRecentIssues([])
    setShowReplay(false)
    setReplayMoveIndex(0)
    winrateHistoryRef.current = []
    setWinrateHistory([])
    strengthHistoryRef.current = []
    setStrengthHistory([])
    lastStrengthMoveRef.current = -1
    const stones = handicap > 1 ? getHandicapStones(sz, handicap) : []
    initializeGame(sz, komi, scoringRules, md, stones.length ? stones : undefined)
    prevBoardRef.current = null
  }

  const saveGame = async (): Promise<string | null> => {
    try {
      const moves = moveHistory
      if (moves.length < 2) throw new Error('手数太少，无法保存')
      const result = winner === 'black' ? 'B+R' : winner === 'white' ? 'W+R' : (winner === 'draw' ? 'Draw' : undefined)
      const sgfContent = generateSGF(moves, {
        boardSize, komi, rules: currentRules, result,
        blackPlayer: currentGameMode === 'pve-white' ? 'AI' : 'Human',
        whitePlayer: currentGameMode === 'pve-black' ? 'AI' : 'Human'
      })

      const playerColor = currentGameMode === 'pve-white' ? 'white' : 'black'

      const response = await fetch('/api/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boardSize, komi, rules: currentRules, moves, sgfContent,
          duration: Math.floor((Date.now() - (moveHistory[0]?.timestamp || Date.now())) / 1000),
          aiDifficulty,
          playerColor: currentGameMode === 'pvp' ? null : playerColor,
          winner: winner ?? undefined,
          result
        })
      })

      if (!response.ok) throw new Error('保存失败')
      const data = await response.json()
      void refreshRankCache()
      return data.gameId
    } catch (error) {
      throw error
    }
  }

  const handleSave = async () => {
    try {
      const id = await saveGame()
      if (id) alert(`对局已保存! ID: ${id}`)
    } catch (error) {
      alert('保存失败: ' + (error as Error).message)
    }
  }

  // 保存并进入「AI 同屏解说」：逐手复盘在后台生成，解说页会自动等待。
  const handleCommentate = async () => {
    try {
      const id = await saveGame()
      if (!id) return
      router.push(`/commentary/${id}`)
    } catch (error) {
      alert('进入解说失败: ' + (error as Error).message)
    }
  }

  const handleLoadSGF = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const content = await readSGFFromFile(file)
      const { moves, gameInfo } = parseSGF(content)
      if (!moves.length) throw new Error('SGF 中未找到有效着法')
      if (![9, 13, 19].includes(gameInfo.boardSize)) throw new Error('仅支持 9、13 或 19 路棋盘')
      if (moves.length > 1000) throw new Error('棋谱超过 1000 手')
      const rules = gameInfo.rules === 'japanese' ? 'japanese' : 'chinese'
      const previous = useGameStore.getState()
      try {
        initializeGame(gameInfo.boardSize, gameInfo.komi, rules, 'pvp')
        for (const move of moves) {
          const state = useGameStore.getState()
          if (state.gameStatus !== 'playing') throw new Error('终局后仍有着法')
          state.setCurrentPlayer(move.color)
          if (move.x === -1) state.pass()
          else if (!state.placeStone(move.x, move.y)) throw new Error(`第 ${move.moveNumber} 手无法落子`)
        }
      } catch (error) {
        useGameStore.setState(previous)
        throw error
      }
      setBoardSize(gameInfo.boardSize)
      setKomi(gameInfo.komi)
      setScoringRules(rules)
      setGameMode('pvp')
      setShowReplay(false)
      alert(`成功加载 ${moves.length} 手棋`)
    } catch (error) {
      alert('SGF文件解析失败: ' + (error as Error).message)
    }
  }

  // Shared evaluator: fast heuristic always runs; optionally opens the panel
  // and records the (black-perspective) winrate into the live ribbon history.
  const evaluateCurrent = useCallback(async (openPanel: boolean, record: boolean) => {
    const realMoves = moveHistory.filter((m) => m.x >= 0)
    const moveNum = realMoves.length
    try {
      setAnalyzing(true)
      const moves = realMoves.map((m) => ({ x: m.x, y: m.y, color: m.color }))
      const boardState = board.map((row) => row.join(',')).join(';')
      const response = await fetch('/api/analysis/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moves,
          boardState,
          rules: currentRules,
          komi,
          maxVisits: boardSize <= 9 ? 30 : boardSize <= 13 ? 20 : 16,
          boardSize,
          color: currentPlayer,
          engine: 'katago',
          mode: 'fast',
        })
      })
      if (response.ok) {
        const data = await response.json()
        if (data.analysis) {
          if (record && data.analysis.winrate != null) {
            // Fast heuristic returns black perspective; neural returns the
            // side-to-move's perspective, so normalize to black here.
            const wr = data.analysis.source === 'neural'
              ? (currentPlayer === 'black' ? data.analysis.winrate : 1 - data.analysis.winrate)
              : data.analysis.winrate
            recordWinrate(wr, moveNum, data.analysis.scoreLead ?? undefined)
          }
          if (openPanel) {
            setCurrentAnalysis(data.analysis)
            setShowAnalysis(true)
          }
        }
      }
    } catch (error) {
      console.error('Analysis error:', error)
    } finally {
      setAnalyzing(false)
    }
  }, [board, moveHistory, boardSize, komi, currentRules, currentPlayer, recordWinrate])

  const triggerQuickAnalysis = useCallback(() => {
    evaluateCurrent(true, true)
  }, [evaluateCurrent])

  // Stage 2: optional real neural deep analysis, streamed live (野狐-style
  // progress). Reads the SSE-like NDJSON body as the engine searches.
  const triggerDeepAnalysis = useCallback(async () => {
    const engine = deepEngine
    if (engine === 'katago' && !deepAvailable) return
    if (engine === 'leela' && !leelaAvailable) return
    try {
      setDeepAnalyzing(true)
      setDeepProgress(null)
      const moves = moveHistory
        .filter(m => m.x >= 0)
        .map(m => ({ x: m.x, y: m.y, color: m.color }))
      const boardState = board.map(row => row.join(',')).join(';')
      const response = await fetch('/api/analysis/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moves,
          boardState,
          rules: currentRules,
          komi,
          maxVisits: boardSize <= 9 ? 30 : boardSize <= 13 ? 20 : 16,
          boardSize,
          color: currentPlayer,
          engine,
          strength: aiStrength,
        })
      })
      if (!response.ok || !response.body) {
        console.warn('Deep stream unavailable')
        return
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() || ''
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const msg = JSON.parse(line)
            if (msg.type === 'progress') {
              setDeepProgress({
                visits: msg.visits,
                rootVisits: msg.rootVisits,
                bestMove: msg.bestMove,
                winrate: msg.winrate,
              })
            } else if (msg.type === 'done' && msg.analysis) {
              setCurrentAnalysis({ ...msg.analysis, engine: msg.analysis.engine, source: 'neural' })
              setShowAnalysis(true)
              if (msg.analysis.winrate != null) {
                // Neural winrate is the side-to-move's perspective → normalize to black.
                const wr = currentPlayer === 'black' ? msg.analysis.winrate : 1 - msg.analysis.winrate
                recordWinrate(wr, moveHistory.filter((m) => m.x >= 0).length, msg.analysis.scoreLead ?? undefined)
              }
            } else if (msg.type === 'error') {
              console.warn('Deep stream error:', msg.message)
            }
          } catch {
            /* ignore partial line */
          }
        }
      }
    } catch (error) {
      console.error('Deep analysis error:', error)
    } finally {
      setDeepAnalyzing(false)
    }
  }, [board, moveHistory, boardSize, komi, currentRules, currentPlayer, deepAvailable, leelaAvailable, deepEngine, aiStrength, recordWinrate])

  // Two-stage entry: deep if the toggle is on (and engine present), else fast.
  const runAnalysis = useCallback(() => {
    if (deepEnabled && deepAvailable) triggerDeepAnalysis()
    else triggerQuickAnalysis()
  }, [deepEnabled, deepAvailable, triggerDeepAnalysis, triggerQuickAnalysis])

  const searchParams = useSearchParams()
  const focusParam = searchParams.get('focus')

  // 通过 ?focus=analysis / ?focus=replay 进入时，自动开局并应用对应功能
  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current) return
    if (focusParam === 'analysis' || focusParam === 'replay') {
      startedRef.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 由 URL 参数触发开局属有意行为
      if (gameStatus === 'idle') startGame()
    }
  }, [focusParam, gameStatus, startGame])

  // 人机匹配入口：从 /match 带参进入，预置设置并可直接开局
  const matchHandledRef = useRef(false)
  useEffect(() => {
    if (matchHandledRef.current) return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('match') !== '1') return
    matchHandledRef.current = true
    const diff = sp.get('difficulty') as AIDifficulty | null
    const modeParam = sp.get('mode') as GameMode | null
    const sizeParam = parseInt(sp.get('boardSize') || '', 10)
    if (!diff || !DIFFICULTY_CYCLE.includes(diff)) return
    const mode: GameMode = modeParam === 'pve-white' ? 'pve-white'
      : modeParam === 'pvp' ? 'pvp' : 'pve-black'
    const size = [9, 13, 19].includes(sizeParam) ? sizeParam : 19
    setAIDifficulty(diff)
    if (sp.get('autostart') === '1') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 由 /match 带参进入，预置并开局属有意行为
      startGame({ boardSize: size, mode })
    } else {
      setGameMode(mode)
      setBoardSize(size)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live fast-eval + winrate ribbon: after every move, refresh the evaluation
  // (fast heuristic is instant) and record the winrate into the live ribbon.
  // The panel only opens if it was already open. Deep NN stays opt-in.
  useEffect(() => {
    if (gameStatus === 'playing' && !analyzingRef.current && !deepAnalyzingRef.current) {
      evaluateCurrent(showAnalysis, true)
    }
  }, [showAnalysis, gameStatus, moveHistory.length, evaluateCurrent])

  // 强度曲线：按胜率自动调节 AI 强度（玩家大幅领先→AI 升档；大幅落后→AI 降档）
  useEffect(() => {
    if (!autoStrength) return
    if (gameStatus !== 'playing') return
    if (currentGameMode === 'pvp') return
    if (winrateHistory.length === 0) return

    const last = winrateHistory[winrateHistory.length - 1]
    const playerColor = currentGameMode === 'pve-black' ? 'black' : 'white'
    const playerWR = playerColor === 'black' ? last.wr : 1 - last.wr
    const moveNow = moveHistory.filter((m) => m.x >= 0).length
    if (moveNow === lastStrengthMoveRef.current) return

    let next = aiDifficulty
    if (playerWR > 0.7) next = difficultyStep(aiDifficulty, 1)
    else if (playerWR < 0.3) next = difficultyStep(aiDifficulty, -1)
    if (next !== aiDifficulty) setAIDifficulty(next)

    const hist = strengthHistoryRef.current
    hist.push({ move: moveNow, level: difficultyToLevel(next) })
    setStrengthHistory([...hist])
    lastStrengthMoveRef.current = moveNow
  }, [autoStrength, gameStatus, currentGameMode, winrateHistory, moveHistory.length, aiDifficulty, setAIDifficulty])

  useEffect(() => {
    if (focusParam === 'analysis' && gameStatus === 'playing' && !analyzing && !currentAnalysis) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 由 URL 参数触发分析属有意行为
      triggerQuickAnalysis()
    }
    if (focusParam === 'replay' && gameStatus === 'playing') {
      setShowReplay(true)
      setReplayMoveIndex(moveHistory.length)
    }
  }, [focusParam, gameStatus, analyzing, currentAnalysis, triggerQuickAnalysis, moveHistory.length, setShowReplay, setReplayMoveIndex])

  const isAITurnActive = currentGameMode !== 'pvp' &&
    ((currentGameMode === 'pve-black' && currentPlayer === 'white') ||
     (currentGameMode === 'pve-white' && currentPlayer === 'black'))

  const handleDiagnose = () => {
    const playerColor = currentGameMode === 'pve-black' ? 'black' : 'white'
    analyzeCurrentGame(playerColor)
  }

  // Handle practice jump during game
  const handlePracticeCategory = useCallback((category: string) => {
    if (category === 'interrupt') {
      // Save game state to localStorage for recovery
      const gameState = {
        boardSize,
        gameMode: currentGameMode,
        difficulty: aiDifficulty,
        rules: currentRules,
        moveCount: moveHistory.length
      }
      localStorage.setItem('interrupted-game', JSON.stringify(gameState))
      router.push('/practice?from=play')
    } else {
      // 跳转到对应分类的练习（题目由 /api/problems 从数据库/内置真实题加载）
      const gameState = {
        boardSize,
        gameMode: currentGameMode,
        difficulty: aiDifficulty,
        rules: currentRules,
        moveCount: moveHistory.length,
      }
      localStorage.setItem('interrupted-game', JSON.stringify(gameState))
      router.push(`/practice?from=play&category=${category}`)
    }
  }, [boardSize, currentGameMode, aiDifficulty, currentRules, moveHistory.length, liveDiagnosis, router])

  const handleSwitchDifficulty = () => {
    const currentIdx = DIFFICULTY_CYCLE.indexOf(aiDifficulty)
    const next = DIFFICULTY_CYCLE[(currentIdx + 1) % DIFFICULTY_CYCLE.length]
    setAIDifficulty(next)
  }

  const pageBg = 'min-h-screen bg-white dark:bg-gray-950'

  // ====== IDLE SCREEN ======
  if (gameStatus === 'idle') {
    return (
      <div className={pageBg}>
        <div className="max-w-4xl mx-auto px-4 py-12 page-enter">
          {/* Hero */}
          <div className="text-center mb-10">
            <div className="relative inline-flex items-center justify-center mb-4">
              <div className="absolute inset-0 rounded-full bg-amber-400/30 blur-2xl animate-pulse" />
              <div className="relative flex items-center gap-2 px-5 py-3 rounded-2xl bg-card border border-amber-200/60 dark:border-amber-800/40 shadow-lg">
                <span className="text-4xl">⚫</span>
                <span className="text-4xl">⚪</span>
              </div>
            </div>
            <h1 className="text-5xl font-extrabold shimmer-text mb-3">
              Go Sensei AI
            </h1>
            <p className="text-lg text-muted-foreground max-w-md mx-auto">
              与 AI 对弈，实时分析弱点，按需跳入专项练习，系统提升棋力
            </p>
          </div>

          <div className="max-w-lg mx-auto glass-card rounded-2xl animate-slide-up">
            <div className="px-6 pt-6 pb-2 text-center">
              <h2 className="text-xl font-bold">开始新对局</h2>
              <p className="text-xs text-muted-foreground mt-1">选择设置，开启你的围棋进阶之旅</p>
            </div>
            <div className="p-6 space-y-5">
              {/* Board size */}
              <div>
                <label className="block text-sm font-medium mb-2">棋盘大小</label>
                <div className="flex gap-3 sm:gap-4">
                  {[9, 13, 19].map((size) => (
                    <button
                      key={size}
                      onClick={() => setBoardSize(size)}
                      className={`flex-1 py-3 rounded-xl font-bold text-lg transition-all duration-200 active:scale-95 ${
                        boardSize === size
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background scale-105'
                          : 'border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary/50 hover:text-foreground bg-transparent'
                      }`}
                    >
                      {size}路
                    </button>
                  ))}
                </div>
              </div>

              {/* AI Difficulty */}
              <div>
                <label className="block text-sm font-medium mb-2">AI 难度</label>
                <div className="grid grid-cols-9 gap-1.5">
                  {([
                    '18k','17k','16k','15k','14k','13k','12k','11k','10k',
                    '9k','8k','7k','6k','5k','4k','3k','2k','1k',
                    '1d','2d','3d','4d','5d','6d','7d','8d','9d'
                  ] as AIDifficulty[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => setAIDifficulty(d)}
                      className={`text-[11px] font-semibold py-2 rounded-lg transition-all duration-200 border ${
                        aiDifficulty === d
                          ? 'bg-amber-600 text-white border-amber-500 shadow-md shadow-amber-500/20'
                          : 'bg-card/80 text-foreground border-border hover:border-amber-400/50 hover:bg-amber-50/50 dark:bg-gray-900/80 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-100'
                      }`}
                    >
                      {d.endsWith('k') ? d.replace('k','级') : d.replace('d','段')}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between text-[10px] text-muted-foreground mt-1.5 px-1">
                  <span>入门</span>
                  <span>级位</span>
                  <span>段位</span>
                  <span>职业</span>
                </div>
                {(() => {
                  const lv = getRankLevel(aiDifficulty)
                  if (!lv) return null
                  return (
                    <div className="mt-3 p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-800/30">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-600 text-white">{lv.label}</span>
                        <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">{lv.tierLabel}水平</span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed mb-2">{lv.summary}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {lv.skills.map((s, i) => (
                          <span key={i} className="text-[10px] px-2 py-0.5 rounded-md bg-muted/60 text-foreground/80">{s}</span>
                        ))}
                      </div>
                    </div>
                  )
                })()}
              </div>

              {/* AI Engine: all ranks rely on KataGo + human-SL model */}
              <div>
                <label className="block text-sm font-medium mb-2">AI 引擎</label>
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-primary/10 border border-primary/30 text-sm text-foreground">
                  <Brain className="w-4 h-4 text-primary" />
                  <span>KataGo 人类风格模型 · 按段位模仿真实棋手</span>
                </div>
                <div className="mt-2">
                  <div className="flex gap-3">
                    {(['fast', 'strong'] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setAIStrength(s)}
                        className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all duration-200 border ${
                          aiStrength === s
                            ? 'bg-amber-600 text-white border-amber-500 shadow-md shadow-amber-500/20'
                            : 'bg-card/80 text-foreground border-border hover:border-amber-400/50'
                        }`}
                      >
                        {s === 'fast' ? '快速(小模型·CPU 友好)' : '强力(大模型·CPU 较慢)'}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                    所有段位都由 KataGo 的「人类风格模型」按你选择的段位落子——
                    9段即最强、会基于自身判断主动脱离定式；18级则是会送吃的初学者。
                    需在 GPU 上运行最快，并下载 human 模型文件；模型缺失时自动降级为普通 KataGo / 启发式（仍可正常对弈）。
                    也可在「AI 分析」查看真实胜率与选点。
                  </p>
                </div>
              </div>

              {/* Game mode */}
              <div>
                <label className="block text-sm font-medium mb-2">对弈模式</label>
                <div className="space-y-3">
                  {[
                    { key: 'pve-black' as GameMode, icon: User, label: '执黑先行', desc: '你先走', iconColor: 'text-gray-900 dark:text-gray-100' },
                    { key: 'pve-white' as GameMode, icon: Bot, label: '执白后行', desc: 'AI先走', iconColor: 'text-gray-700 dark:text-gray-300' },
                    { key: 'pvp' as GameMode, icon: User, icon2: Bot, label: '双人对弈', desc: '本地双人', iconColor: 'text-gray-900 dark:text-gray-100' },
                  ].map(({ key, icon: Icon, icon2: Icon2, label, desc, iconColor }) => {
                    const isSelected = gameMode === key
                    return (
                      <button
                        key={key}
                        onClick={() => setGameMode(key)}
                        className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-left transition-all duration-200 active:scale-[0.98] ${
                          isSelected
                            ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background font-bold'
                            : 'border-2 border-dashed border-muted-foreground/25 text-muted-foreground hover:border-primary/50 hover:text-foreground bg-transparent'
                        }`}
                      >
                        <div className={`flex items-center gap-0 ${iconColor}`}>
                          <Icon className={`w-5 h-5 ${isSelected ? '' : 'opacity-60'}`} />
                          {Icon2 && <Icon2 className={`w-5 h-5 -ml-1 ${isSelected ? '' : 'opacity-60'}`} />}
                        </div>
                        <span className="flex-1">{label}</span>
                        <span className={`text-xs ${isSelected ? 'text-primary-foreground/70' : 'text-muted-foreground/50'}`}>{desc}</span>
                        {isSelected && <span className="w-5 h-5 rounded-full bg-primary-foreground/20 flex items-center justify-center"><svg className="w-3 h-3 text-primary-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg></span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Scoring rules */}
              <div>
                <label className="block text-sm font-medium mb-2">计分规则</label>
                <div className="flex gap-3 sm:gap-4">
                  {[
                    { key: 'chinese' as const, label: '中国规则', sub: '数子法' },
                    { key: 'japanese' as const, label: '日本规则', sub: '数目法' },
                  ].map(({ key, label, sub }) => (
                    <button
                      key={key}
                      onClick={() => setScoringRules(key)}
                      className={`flex-1 py-3 rounded-xl font-bold text-base transition-all duration-200 active:scale-95 ${
                        scoringRules === key
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-primary/40 ring-offset-2 ring-offset-background scale-105'
                          : 'border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary/50 hover:text-foreground bg-transparent'
                      }`}
                    >
                      <div>{label}</div>
                      <div className={`text-[11px] mt-0.5 ${scoringRules === key ? 'text-primary-foreground/70' : 'text-muted-foreground/40'}`}>{sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 让子（handicap） */}
              <div>
                <label className="block text-sm font-medium mb-2">让子</label>
                <div className="flex gap-1.5 flex-wrap">
                  {[0, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => (
                    <button
                      key={h}
                      onClick={() => { setHandicap(h); if (h > 1) setKomi(HANDICAP_KOMI) }}
                      className={`px-3 py-2 rounded-lg text-sm font-semibold transition-all duration-200 border ${
                        handicap === h
                          ? 'bg-amber-600 text-white border-amber-500 shadow-md shadow-amber-500/20'
                          : 'bg-card/80 text-foreground border-border hover:border-amber-400/50'
                      }`}
                    >
                      {h === 0 ? '无' : `${h}子`}
                    </button>
                  ))}
                </div>
                {handicap > 1 && (
                  <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                    黑方先摆 {handicap} 子，白方先行；贴目已自动设为 {HANDICAP_KOMI} 目，可手动调整（见下）。
                  </p>
                )}
              </div>

              {/* 贴目 / 倒贴目 */}
              <div>
                <label className="block text-sm font-medium mb-2">贴目 / 倒贴目</label>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setKomi(Math.max(-20, +(komi - 0.5).toFixed(1)))}
                    className="w-9 h-9 rounded-lg border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-amber-400/50 hover:text-foreground transition-colors text-lg font-bold"
                  >−</button>
                  <div className="flex-1 text-center py-2 rounded-lg bg-muted/50 tabular-nums">
                    <span className="text-lg font-bold">{komi > 0 ? `白贴 ${komi} 目` : komi < 0 ? `黑倒贴 ${Math.abs(komi)} 目` : '无贴目'}</span>
                  </div>
                  <button
                    onClick={() => setKomi(Math.min(20, +(komi + 0.5).toFixed(1)))}
                    className="w-9 h-9 rounded-lg border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-amber-400/50 hover:text-foreground transition-colors text-lg font-bold"
                  >+</button>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                  贴目：白方因后行获得的补偿；倒贴目：让子方把部分优势还给对手（负数）。
                </p>
              </div>

              {/* 强度曲线：按胜率自动调节 AI 强度 */}
              <div>
                <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                  <span>
                    <span className="block text-sm font-medium">自动调节 AI 强度</span>
                    <span className="block text-[11px] text-muted-foreground mt-0.5">按胜率自动升降档，生成强度曲线</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoStrength(!autoStrength)}
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${autoStrength ? 'bg-fuchsia-600' : 'bg-muted-foreground/30'}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${autoStrength ? 'translate-x-5' : ''}`} />
                  </button>
                </label>
              </div>

              <div className="space-y-2 pt-2">
                <Button onClick={() => startGame()} className="w-full hover-lift" size="lg">
                  <Play className="w-5 h-5 mr-2" />
                  开始对局
                </Button>

                <Link href="/players" className="block">
                  <Button variant="outline" className="w-full hover-lift dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100" size="lg">
                    <Swords className="w-5 h-5 mr-2" />
                    与历史棋手对弈
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ====== DIAGNOSIS SCREEN ======
  if (gameStatus === 'ended' && showDiagnosis && gameAnalysis) {
    return (
      <div className={pageBg}>
        <div className="max-w-2xl mx-auto p-4 pt-8 page-enter">
          <h1 className="text-4xl font-bold text-center mb-8 text-amber-900 dark:text-amber-100">
            Go Sensei AI
          </h1>
              <GameDiagnosis
                analysis={gameAnalysis}
                problems={practiceProblems}
                onBackToGame={() => { setShowDiagnosis(false); resetGame() }}
                difficulty={aiDifficulty}
              />
        </div>
      </div>
    )
  }

  // ====== GAME ENDED SCREEN ======
  if (gameStatus === 'ended') {
    const resultText = winner === 'black' ? '黑方胜' : winner === 'white' ? '白方胜' : '平局'
    const scoreDiff = Math.abs(blackScore - whiteScore).toFixed(1)

    let playerResult = ''
    if (currentGameMode === 'pvp') {
      playerResult = resultText
    } else if (currentGameMode === 'pve-black') {
      playerResult = winner === 'black' ? '你赢了! 🎉' : winner === 'white' ? 'AI赢了' : '平局'
    } else {
      playerResult = winner === 'white' ? '你赢了! 🎉' : winner === 'black' ? 'AI赢了' : '平局'
    }

    const playerWon = (currentGameMode === 'pve-black' && winner === 'black') ||
      (currentGameMode === 'pve-white' && winner === 'white')

    return (
      <div className={pageBg}>
        <div className="max-w-4xl mx-auto p-4 pt-8 page-enter">
          <div className="max-w-lg mx-auto glass-card rounded-2xl animate-scale-in overflow-hidden">
            {/* Result header */}
            <div className={`relative px-6 py-8 text-center ${
              playerWon ? 'bg-gradient-to-br from-amber-100/60 to-orange-100/40 dark:from-amber-900/20 dark:to-orange-900/10'
              : ''
            }`}>
              <div className="relative inline-flex items-center justify-center mb-3">
                {playerWon && <div className="absolute inset-0 rounded-full bg-amber-400/40 blur-2xl animate-pulse" />}
                <Trophy className={`relative w-16 h-16 text-amber-500 ${playerWon ? 'animate-bounce-gentle' : ''}`} />
              </div>
              <h2 className="text-3xl font-extrabold">{playerResult}</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {resultText} · 胜 {scoreDiff} 目
              </p>
            </div>

            <div className="p-6 space-y-4">
              {/* Score grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-muted/60 text-center">
                  <div className="text-sm text-muted-foreground mb-1">⚫ 黑方</div>
                  <div className="text-3xl font-bold tabular-nums">{blackScore.toFixed(1)}</div>
                </div>
                <div className="p-4 rounded-xl bg-muted/60 text-center">
                  <div className="text-sm text-muted-foreground mb-1">⚪ 白方 (+贴目)</div>
                  <div className="text-3xl font-bold tabular-nums">{whiteScore.toFixed(1)}</div>
                </div>
              </div>

              <div className="text-center text-muted-foreground text-sm">
                共 {moveHistory.filter(m => m.x >= 0).length} 手 · {currentRules === 'chinese' ? '中国规则' : '日本规则'}
              </div>

              <div className="flex gap-3">
                {currentGameMode !== 'pvp' && (
                  <Button onClick={handleDiagnose} className="flex-1 hover-lift">
                    <Stethoscope className="w-4 h-4 mr-2" />
                    AI 诊断
                  </Button>
                )}
                <Button onClick={handleSave} className="flex-1" variant="outline">
                  <Save className="w-4 h-4 mr-2" />
                  保存对局
                </Button>
                <Button onClick={handleCommentate} className="flex-1" variant="outline">
                  <Radio className="w-4 h-4 mr-2" />
                  AI 解说
                </Button>
              </div>

              {/* Replay toggle */}
              <Button
                onClick={() => {
                  const next = !showReplay
                  setShowReplay(next)
                  if (next) setReplayMoveIndex(moveHistory.length)
                }}
                variant="ghost"
                className="w-full"
              >
                <Play className="w-4 h-4 mr-2" />
                {showReplay ? '隐藏回放' : '查看棋谱回放'}
                <ChevronDown className={`w-4 h-4 ml-1 transition-transform ${showReplay ? 'rotate-180' : ''}`} />
              </Button>

              {showReplay && (
                <GameReplay
                  moves={moveHistory}
                  boardSize={boardSize}
                  currentMoveIndex={replayMoveIndex}
                  onMoveIndexChange={setReplayMoveIndex}
                />
              )}

              <Button onClick={() => { setShowReplay(false); resetGame() }} className="w-full" variant="outline">
                <RotateCcw className="w-4 h-4 mr-2" />
                再来一局
              </Button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ====== PLAYING SCREEN ======
  const aiName = selectedPlayerStyle ? selectedPlayerStyle.name : 'AI'
  const modeLabel = currentGameMode === 'pve-black' ? `你 ⚫ vs ${aiName}`
    : currentGameMode === 'pve-white' ? `你 ⚪ vs ${aiName}`
    : '双人对弈'

  // 直接从对局历史派生玩家手数（避免渲染期读取 ref.current）
  const playerColorNow = currentGameMode === 'pve-black' ? 'black' : 'white'
  const playerMoveCount = moveHistory.filter((m) => m.x >= 0 && m.color === playerColorNow).length
  const phase = liveDiagnosis?.phase || 'opening'

  const moveCount = moveHistory.filter(m => m.x >= 0).length

  return (
    <div className={pageBg}>
      <div className="container mx-auto px-1 sm:px-4 py-2 sm:py-3 page-enter">
        {/* Status bar */}
        <div className="glass-card rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 mb-2 sm:mb-4 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`relative w-7 h-7 rounded-full border-2 shadow-sm transition-colors shrink-0 ${
              currentPlayer === 'black' ? 'bg-black border-gray-500' : 'bg-white border-gray-300'
            }`}>
              {aiThinking && <span className="absolute inset-0 rounded-full pulse-ring" />}
            </div>
            <div className="min-w-0">
              <span className="font-semibold text-base block leading-tight">
                {aiThinking ? (
                  <span className="flex items-center gap-2">
                    AI 思考中
                    <span className="flex gap-1">
                      <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                  </span>
                ) : currentPlayer === 'black' ? '黑方行棋' : '白方行棋'}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {modeLabel} · {boardSize}路 · {DIFFICULTY_LABELS[aiDifficulty]}
              </span>
            </div>
            {consecutivePasses > 0 && (
              <span className="chip shrink-0">连续停手 {consecutivePasses} 次</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={() => setDiagnosisVisible(!diagnosisVisible)}
              variant={diagnosisVisible ? 'default' : 'outline'}
              size="sm"
              className="h-7 text-xs gap-1"
            >
              <Brain className="w-3 h-3" />
              {diagnosisVisible ? '诊断' : '显示诊断'}
            </Button>
          </div>
        </div>

        {/* Live winrate HUD (野狐-style persistent dual-color bar) */}
        {winrateHistory.length > 0 && (() => {
          const last = winrateHistory[winrateHistory.length - 1]
          return (
            <div className="glass-card rounded-xl px-3 py-2 mb-2 sm:mb-4 space-y-2">
              <WinrateBar blackWR={last.wr} scoreLead={last.scoreLead} />
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground shrink-0 hidden sm:inline">实时趋势</span>
                <div className="flex-1 min-w-0">
                  <WinrateSparkline data={winrateHistory} height={28} />
                </div>
              </div>
              {autoStrength && strengthHistory.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-fuchsia-600 dark:text-fuchsia-400 shrink-0 hidden sm:inline">强度曲线</span>
                  <div className="flex-1 min-w-0">
                    <StrengthCurve data={strengthHistory} height={28} />
                  </div>
                </div>
              )}
            </div>
          )
        })()}

        <div className="flex flex-col lg:flex-row gap-3 lg:gap-6 justify-center items-start">
          {/* Left sidebar - hidden on mobile, show compact info bar instead */}
          <div className="hidden lg:block glass-card rounded-xl lg:w-52 shrink-0 order-2 lg:order-1 w-full animate-slide-up" style={{ animationDelay: '0.1s' }}>
            <div className="px-4 py-3 border-b border-border/50">
              <h3 className="text-sm font-semibold">对局信息</h3>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <div className="text-xs text-muted-foreground mb-0.5">手数</div>
                <div className="text-3xl font-extrabold tabular-nums">{moveCount}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">提子数</div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 text-sm">
                    <div className="w-3.5 h-3.5 rounded-full bg-black" />
                    <span className="tabular-nums">{capturedStones.black}</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 text-sm">
                    <div className="w-3.5 h-3.5 rounded-full bg-white border" />
                    <span className="tabular-nums">{capturedStones.white}</span>
                  </div>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">形势估计</div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full bg-black" />
                    <div className="flex-1 progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: blackScore > 0 || whiteScore > 0
                            ? `${(blackScore / (blackScore + whiteScore) * 100).toFixed(0)}%`
                            : '50%',
                          background: 'linear-gradient(90deg,#374151,#111827)'
                        }}
                      />
                    </div>
                    <span className="text-xs tabular-nums w-10 text-right">{blackScore > 0 ? blackScore.toFixed(1) : '—'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full bg-white border" />
                    <div className="flex-1 progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: blackScore > 0 || whiteScore > 0
                            ? `${(whiteScore / (blackScore + whiteScore) * 100).toFixed(0)}%`
                            : '50%',
                          background: 'linear-gradient(90deg,#e5e7eb,#9ca3af)'
                        }}
                      />
                    </div>
                    <span className="text-xs tabular-nums w-10 text-right">{whiteScore > 0 ? whiteScore.toFixed(1) : '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile compact info bar */}
          <div className="lg:hidden flex items-center gap-3 px-2 py-1.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{moveCount}</span>手
            </div>
            <div className="h-3 w-px bg-border" />
            <div className="flex items-center gap-1.5 text-xs">
              <div className="w-2.5 h-2.5 rounded-full bg-black" />
              <span className="tabular-nums">{capturedStones.black}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <div className="w-2.5 h-2.5 rounded-full bg-white border border-gray-400" />
              <span className="tabular-nums">{capturedStones.white}</span>
            </div>
          </div>

          {/* Center - Go Board */}
          <div className="flex-1 flex justify-center items-start order-1 lg:order-2 animate-scale-in w-full" style={{ animationDelay: '0.15s' }}>
            <GoBoard
              size={boardSize}
              cellSize={cellSize}
              disabled={isAITurnActive || aiThinking}
            />
          </div>

          {/* Right sidebar - Controls + Live Diagnosis */}
          <div className="space-y-2 sm:space-y-3 lg:w-72 shrink-0 order-3 w-full animate-slide-up" style={{ animationDelay: '0.2s' }}>
            {/* Mobile bottom toolbar */}
            <div className="lg:hidden glass-card rounded-xl overflow-hidden">
              <div className="p-1.5 sm:p-2 flex items-center gap-1 sm:gap-1.5 overflow-x-auto justify-center">
                <Button onClick={undo} variant="outline" size="sm"
                  disabled={aiThinking || moveHistory.length === 0} className="shrink-0 h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                  <Undo2 className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">悔棋</span>
                </Button>
                <Button onClick={pass} variant="outline" size="sm"
                  disabled={aiThinking} className="shrink-0 h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                  <SkipForward className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">停手</span>
                </Button>
                <Button onClick={() => { if (confirm('确定要重新开始吗?')) resetGame() }}
                  variant="outline" size="sm" className="shrink-0 h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                  <RotateCcw className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">重开</span>
                </Button>
                <Button onClick={handleSave} variant="outline" size="sm" className="shrink-0 h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                  <Save className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">保存</span>
                </Button>
                <Button onClick={() => fileInputRef.current?.click()} variant="outline" size="sm" className="shrink-0 h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                  <Upload className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">导入</span>
                </Button>
                <Button onClick={runAnalysis} variant="outline" size="sm"
                  disabled={analyzing || deepAnalyzing || aiThinking} className="shrink-0 h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                  <Brain className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">{deepAnalyzing ? '深度分析' : analyzing ? '分析中' : '分析'}</span>
                </Button>
                <input ref={fileInputRef} type="file" accept=".sgf"
                  onChange={handleLoadSGF} className="hidden" />
              </div>
            </div>

            {/* Desktop controls */}
            <div className="hidden lg:block glass-card rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border/50">
                <h3 className="text-sm font-semibold">对局控制</h3>
              </div>
              <div className="p-3 grid grid-cols-2 gap-2">
                <Button onClick={undo} variant="outline" size="sm"
                  disabled={aiThinking || moveHistory.length === 0} className="justify-start dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <Undo2 className="w-4 h-4 mr-1.5" />悔棋
                </Button>
                <Button onClick={pass} variant="outline" size="sm"
                  disabled={aiThinking} className="justify-start dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <SkipForward className="w-4 h-4 mr-1.5" />停一手
                </Button>
                <Button onClick={() => { if (confirm('确定要重新开始吗?')) resetGame() }}
                  variant="outline" size="sm" className="justify-start dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <RotateCcw className="w-4 h-4 mr-1.5" />重开
                </Button>
                <Button onClick={handleSave} variant="outline" size="sm" className="justify-start dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <Save className="w-4 h-4 mr-1.5" />保存
                </Button>
                <Button onClick={() => fileInputRef.current?.click()} variant="outline" size="sm" className="justify-start dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <Upload className="w-4 h-4 mr-1.5" />导入
                </Button>
                <Button onClick={runAnalysis} variant="outline" size="sm"
                  disabled={analyzing || deepAnalyzing || aiThinking} className="justify-start dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <Brain className="w-4 h-4 mr-1.5" />
                  {deepAnalyzing ? '深度分析中' : analyzing ? '分析中' : 'AI分析'}
                </Button>
                <input ref={fileInputRef} type="file" accept=".sgf"
                  onChange={handleLoadSGF} className="hidden" />
              </div>
            </div>

            {/* Live Diagnosis Panel */}
            {diagnosisVisible && (
              <LiveDiagnosisPanel
                diagnosis={liveDiagnosis}
                recentIssues={recentIssues}
                isAnalyzing={aiThinking}
                onPracticeCategory={handlePracticeCategory}
                onSwitchDifficulty={handleSwitchDifficulty}
                currentDifficulty={DIFFICULTY_LABELS[aiDifficulty]}
                currentPhase={phase}
                playerMoveCount={playerMoveCount}
              />
            )}

            {/* AI Analysis Panel (two-stage: fast eval + optional deep NN) */}
            {(showAnalysis || analyzing || deepAnalyzing) && (
              <div className="glass-card rounded-xl overflow-hidden animate-slide-down">
                <div className="px-4 py-2.5 border-b border-border/50">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Brain className="w-4 h-4 text-blue-600" />AI 分析
                    </h3>
                    {currentAnalysis?.source === 'neural' ? (
                      <span className="px-2 py-0.5 text-[10px] rounded-full font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                        神经网络真实分析
                      </span>
                    ) : currentAnalysis ? (
                      <span className="px-2 py-0.5 text-[10px] rounded-full font-medium bg-muted text-muted-foreground">
                        快速评估(启发式)
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="p-4 space-y-3">
                  {/* Engine selector: KataGo vs Leela Zero (AlphaGo lineage) */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setDeepEngine('katago')}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 border ${
                        deepEngine === 'katago'
                          ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                          : 'bg-card/80 text-foreground border-border hover:border-blue-400/50'
                      }`}
                    >
                      KataGo
                    </button>
                    <button
                      onClick={() => leelaAvailable && setDeepEngine('leela')}
                      disabled={!leelaAvailable}
                      title={leelaAvailable ? 'AlphaGo/AlphaZero 同源开源引擎' : '未检测到 Leela Zero 权重文件'}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 border disabled:opacity-40 disabled:cursor-not-allowed ${
                        deepEngine === 'leela'
                          ? 'bg-purple-600 text-white border-purple-500 shadow-sm'
                          : 'bg-card/80 text-foreground border-border hover:border-purple-400/50'
                      }`}
                    >
                      Leela Zero
                    </button>
                  </div>

                  {/* Two-stage buttons */}
                  <div className="flex items-center gap-2">
                    <Button onClick={triggerQuickAnalysis} variant="outline" size="sm" disabled={analyzing || aiThinking} className="flex-1 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200">
                      <Zap className="w-3.5 h-3.5 mr-1" />快速评估
                    </Button>
                    <Button
                      onClick={triggerDeepAnalysis}
                      variant={deepEnabled ? 'default' : 'outline'}
                      size="sm"
                      disabled={
                        deepAnalyzing ||
                        aiThinking ||
                        (deepEngine === 'katago' ? !deepAvailable : !leelaAvailable)
                      }
                      title={
                        deepEngine === 'katago'
                          ? (deepAvailable ? '调用真实 KataGo 神经网络（纯 CPU 较慢）' : '未检测到 KataGo 引擎')
                          : (leelaAvailable ? '调用 Leela Zero 开源引擎' : '未检测到 Leela Zero 权重文件')
                      }
                      className={`flex-1 dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 ${
                        deepEngine === 'leela' ? 'border-purple-500/60' : ''
                      }`}
                    >
                      <Brain className="w-3.5 h-3.5 mr-1" />
                      {deepAnalyzing ? '深度分析中…' : `深度(${deepEngine === 'leela' ? 'Leela' : 'KataGo'})`}
                    </Button>
                  </div>
                  {deepAvailable && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                      <input type="checkbox" checked={deepEnabled} onChange={(e) => setDeepEnabled(e.target.checked)} className="accent-blue-600" />
                      默认用深度神经网络（开启后“快速评估”也会走引擎）
                    </label>
                  )}
                  {gpu && (
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400">已检测到 GPU，深度分析将很快 ⚡</p>
                  )}

                  {deepAnalyzing ? (
                    <div className="text-center py-3">
                      <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-emerald-600 mx-auto" />
                      <p className="text-xs text-muted-foreground mt-2">深度神经网络搜索中…</p>
                      {deepProgress ? (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-1 font-medium tabular-nums">
                          已搜索 {deepProgress.rootVisits} visits · 当前最佳 {deepProgress.bestMove}
                          {deepProgress.winrate != null ? ` · 胜率 ${(deepProgress.winrate * 100).toFixed(1)}%` : ''}
                        </p>
                      ) : (
                        <p className="text-[11px] text-muted-foreground mt-1">正在加载模型…</p>
                      )}
                    </div>
                  ) : analyzing ? (
                    <div className="text-center py-4">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" />
                      <p className="text-xs text-muted-foreground mt-2">快速评估中...</p>
                    </div>
                  ) : currentAnalysis ? (
                    <div className="space-y-3">
                      <div>
                        <div className="text-xs text-muted-foreground mb-1">胜率</div>
                        <div className="text-2xl font-bold text-blue-600">
                          {currentAnalysis.winrate != null ? `${(currentAnalysis.winrate * 100).toFixed(1)}%` : 'N/A'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground mb-1">形势</div>
                        <div className={`text-lg font-semibold ${
                          (currentAnalysis.scoreLead ?? 0) > 0 ? 'text-green-600' : 'text-red-600'
                        }`}>
                          {(currentAnalysis.scoreLead ?? 0) > 0 ? '+' : ''}{(currentAnalysis.scoreLead ?? 0).toFixed(1)}目
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground mb-2">推荐着法</div>
                        <div className="space-y-1">
                          {(currentAnalysis.topMoves ?? []).slice(0, 3).map((move: { move: string; winrate: number | null }, i: number) => (
                            <div key={i} className="flex items-center justify-between text-xs p-2 bg-muted rounded">
                              <span className="font-medium">{i + 1}. {move.move}</span>
                              <span className="text-muted-foreground">
                                {move.winrate != null ? `${(move.winrate * 100).toFixed(0)}%` : 'N/A'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <Button onClick={() => setShowAnalysis(false)} variant="outline" size="sm" className="w-full dark:bg-gray-900/80 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                        关闭
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function PlayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-white dark:bg-gray-950"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-600" /></div>}>
      <PlayPageInner />
    </Suspense>
  )
}
