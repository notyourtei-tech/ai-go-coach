import type { parseSGF, RecordSetup } from '@/lib/sgf/parser'
import { replayGame } from '@/lib/sgf/replay'
import { create } from 'zustand'
import { GoRules } from '@/lib/game/rules'
import { MCTSGoAI, HeuristicAI, MasterAI } from '@/lib/game/mcts-ai'
import { GameState, Move, Player, CellValue, Point, GameMode } from '@/types/game'
import { analyzeGame, GameAnalysisResult } from '@/lib/game/game-analyzer'
import { generateProblems, PracticeProblem } from '@/lib/game/problem-generator'
import { PlayerStyle, getArchetype, type OpeningArchetype } from '@/lib/game/player-styles'
import { humanProfileForRank, humanPickLambdaForRank, engineProfileForRank, type EngineProfile } from '@/lib/game/rank-curriculum'
import { playAIThinking, playPass, playGameOver, loadSoundSettings, setSoundEnabled, setSoundVolume } from '@/lib/audio'
import { DEFAULT_BOARD_THEME } from '@/lib/game/board-themes'

export type AIDifficulty = 
  | '18k' | '17k' | '16k' | '15k' | '14k' | '13k' | '12k' | '11k' | '10k'
  | '9k' | '8k' | '7k' | '6k' | '5k' | '4k' | '3k' | '2k' | '1k'
  | '1d' | '2d' | '3d' | '4d' | '5d' | '6d' | '7d' | '8d' | '9d'

interface GameStore extends GameState {
  boardSnapshots: CellValue[][][]
  aiTimerId: ReturnType<typeof setTimeout> | null
  gameAnalysis: GameAnalysisResult | null
  practiceProblems: PracticeProblem[]
  showDiagnosis: boolean
  selectedPlayerStyle: PlayerStyle | null
  aiDifficulty: AIDifficulty
  /** 神经网络强度：'fast' = 小模型（CPU 友好）；'strong' = 大模型 */
  aiStrength: 'fast' | 'strong'
  boardTheme: string
  soundEnabled: boolean
  soundVolume: number
  recordSetup: RecordSetup
  loadRecord: (record: ReturnType<typeof parseSGF>) => void
  // Actions
  initializeGame: (
    boardSize: number,
    komi: number,
    rules: 'chinese' | 'japanese',
    mode?: GameMode,
    handicap?: { x: number; y: number; color: 'black' | 'white' }[],
  ) => void
  placeStone: (x: number, y: number) => boolean
  undo: () => boolean
  pass: () => void
  resetGame: () => void
  setCurrentPlayer: (player: Player) => void
  triggerAI: () => void
  calculateScore: () => { black: number; white: number; winner: Player | 'draw' }
  analyzeCurrentGame: (playerColor: Player) => void
  setShowDiagnosis: (show: boolean) => void
  setPlayerStyle: (style: PlayerStyle | null) => void
  setAIDifficulty: (difficulty: AIDifficulty) => void
  setAIStrength: (strength: 'fast' | 'strong') => void
  setBoardTheme: (theme: string) => void
  setSoundEnabled: (enabled: boolean) => void
  setSoundVolume: (vol: number) => void
}

const createInitialBoard = (size: number): CellValue[][] => {
  return Array(size).fill(null).map(() => Array(size).fill(0))
}

const loadBoardTheme = (): string => {
  if (typeof window === 'undefined') return DEFAULT_BOARD_THEME
  try {
    const saved = window.localStorage.getItem('board-theme')
    return saved || DEFAULT_BOARD_THEME
  } catch {
    return DEFAULT_BOARD_THEME
  }
}

const deepCopyBoard = (board: CellValue[][]): CellValue[][] => {
  return board.map(row => [...row])
}

// ── AI move computation off the main thread ──
// MCTS (dan-level) search is CPU-heavy; running it on the main thread
// freezes the UI for seconds. We run it in a Web Worker so the board stays
// responsive. A timeout falls back to a main-thread compute if the worker
// is unavailable (SSR / privacy mode / crash).
type AIMoveResult = Point | null
interface AIWorkerRequest {
  id: number
  engine: 'heuristic' | 'mcts' | 'style'
  board: CellValue[][]
  color: Player
  koPoint: Point | null
  randomness?: number
  simulations?: number
  candidates?: number
  /** 段位时间预算（ms）：各级搜索深度不同 → 棋力分层。 */
  budgetMs?: number
  /** 段位引擎画像：树宽 / 候选 / playout 引导 / 失误注入。 */
  profile?: EngineProfile
  style?: {
    aggression: number
    influence: number
    reading: number
    flexibility: number
    endgame: number
    opening: number
  }
  /** 开局原型（参考真实棋谱）：历史棋手招牌布局 / AI 高阶实力。 */
  archetype?: OpeningArchetype
  /** 上一手坐标：供策略特征使用。 */
  lastMove?: Point | null
}

let aiWorker: Worker | null = null
let aiWorkerBroken = false
let aiWorkerSeq = 0
const aiPending = new Map<number, (m: AIMoveResult) => void>()

function getAIWorker(): Worker | null {
  if (typeof window === 'undefined') return null
  if (aiWorker || aiWorkerBroken) return aiWorker
  try {
    aiWorker = new Worker(new URL('../lib/game/ai.worker.ts', import.meta.url), {
      type: 'module',
    })
    aiWorker.onmessage = (e: MessageEvent<{ id: number; move: AIMoveResult }>) => {
      const cb = aiPending.get(e.data.id)
      if (cb) {
        aiPending.delete(e.data.id)
        cb(e.data.move)
      }
    }
    aiWorker.onerror = () => {
      aiWorkerBroken = true
    }
  } catch {
    aiWorkerBroken = true
    aiWorker = null
  }
  return aiWorker
}

function fallbackAIMove(req: Omit<AIWorkerRequest, 'id'>): AIMoveResult {
  if (req.engine === 'heuristic') {
    return new HeuristicAI(req.board.length, req.randomness ?? 0.3).pickMove(
      req.board,
      req.color,
      req.koPoint,
    )
  }
  if (req.engine === 'style' && req.style) {
    // MasterAI: strong (MCTS) play re-ranked by the master's style
    // + opening archetype (signature joseki from real game records).
    return new MasterAI(req.board.length, req.style, 'pro', req.archetype).pickMove(
      req.board,
      req.color,
      req.koPoint,
    )
  }
  return new MCTSGoAI(req.board.length, req.simulations ?? 40, req.candidates ?? 14).pickMove(
    req.board,
    req.color,
    req.koPoint,
    req.lastMove ?? null,
  )
}

function computeAIMove(req: Omit<AIWorkerRequest, 'id'>): Promise<AIMoveResult> {
  const w = getAIWorker()
  if (!w) return Promise.resolve(fallbackAIMove(req))
  return new Promise<AIMoveResult>((resolve) => {
    const id = ++aiWorkerSeq
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      aiPending.delete(id)
      resolve(fallbackAIMove(req))
    }, 3500)
    aiPending.set(id, (m) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(m)
    })
    w.postMessage({ id, ...req } as AIWorkerRequest)
  })
}

function chineseScore(board: CellValue[][], komi: number): { black: number; white: number } {
  const size = board.length
  const territory = Array(size).fill(null).map(() => Array(size).fill(0))
  const visited = Array(size).fill(null).map(() => Array(size).fill(false))

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] === 0 && !visited[y][x]) {
        const queue: [number, number][] = [[x, y]]
        visited[y][x] = true
        const region: [number, number][] = [[x, y]]
        let owner: 0 | 1 | 2 = 0

        while (queue.length > 0) {
          const [cx, cy] = queue.shift()!
          for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const nx = cx + dx
            const ny = cy + dy
            if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
            if (board[ny][nx] !== 0) {
              if (owner === 0) owner = board[ny][nx] as 1 | 2
              else if (owner !== board[ny][nx]) owner = 0
            } else if (!visited[ny][nx]) {
              visited[ny][nx] = true
              queue.push([nx, ny])
              region.push([nx, ny])
            }
          }
        }

        if (owner !== 0) {
          for (const [rx, ry] of region) territory[ry][rx] = owner
        }
      }
    }
  }

  let blackScore = 0, whiteScore = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] === 1 || territory[y][x] === 1) blackScore++
      if (board[y][x] === 2 || territory[y][x] === 2) whiteScore++
    }
  }

  whiteScore += komi
  return { black: blackScore, white: whiteScore }
}

function japaneseScore(
  board: CellValue[][], komi: number,
  capturedStones: { black: number; white: number }
): { black: number; white: number } {
  const size = board.length
  const territory = Array(size).fill(null).map(() => Array(size).fill(0))
  const visited = Array(size).fill(null).map(() => Array(size).fill(false))

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] === 0 && !visited[y][x]) {
        const queue: [number, number][] = [[x, y]]
        visited[y][x] = true
        const region: [number, number][] = [[x, y]]
        let owner: 0 | 1 | 2 = 0

        while (queue.length > 0) {
          const [cx, cy] = queue.shift()!
          for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const nx = cx + dx
            const ny = cy + dy
            if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
            if (board[ny][nx] !== 0) {
              if (owner === 0) owner = board[ny][nx] as 1 | 2
              else if (owner !== board[ny][nx]) owner = 0
            } else if (!visited[ny][nx]) {
              visited[ny][nx] = true
              queue.push([nx, ny])
              region.push([nx, ny])
            }
          }
        }

        if (owner !== 0) {
          for (const [rx, ry] of region) territory[ry][rx] = owner
        }
      }
    }
  }

  let blackTerritory = 0, whiteTerritory = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (territory[y][x] === 1) blackTerritory++
      if (territory[y][x] === 2) whiteTerritory++
    }
  }

  const blackScore = blackTerritory + capturedStones.black - capturedStones.white
  const whiteScore = whiteTerritory + capturedStones.white - capturedStones.black + komi

  return { black: blackScore, white: whiteScore }
}

function scoreForRules(
  rules: 'chinese' | 'japanese', board: CellValue[][], komi: number,
  capturedStones: { black: number; white: number }
): { black: number; white: number } {
  return rules === 'japanese'
    ? japaneseScore(board, komi, capturedStones)
    : chineseScore(board, komi)
}

function isAITurn(state: GameState): boolean {
  if (state.gameMode === 'pvp') return false
  if (state.gameMode === 'pve-black' && state.currentPlayer === 'white') return true
  if (state.gameMode === 'pve-white' && state.currentPlayer === 'black') return true
  return false
}

export const useGameStore = create<GameStore>((set, get) => ({
  board: createInitialBoard(19),
  currentPlayer: 'black',
  moveHistory: [],
  capturedStones: { black: 0, white: 0 },
  koPoint: null,
  boardSize: 19,
  komi: 7.5,
  rules: 'chinese',
  gameMode: 'pve-black',
  gameStatus: 'idle',
  consecutivePasses: 0,
  blackScore: 0,
  whiteScore: 0,
  winner: null,
  aiThinking: false,
  boardSnapshots: [],
  aiTimerId: null,
  gameAnalysis: null,
  practiceProblems: [],
  showDiagnosis: false,
  selectedPlayerStyle: null,
  aiDifficulty: '5k',
  aiStrength: 'fast',
  boardTheme: loadBoardTheme(),
  soundEnabled: (() => { loadSoundSettings(); return true })(),
  soundVolume: 0.5,

  recordSetup: {},
  loadRecord: ({ moves, gameInfo }) => {
    const { boardSize, komi, setup, handicap } = gameInfo
    if (![9, 13, 19].includes(boardSize)) throw new Error('仅支持 9、13 或 19 路棋盘')
    if (moves.length > 1000) throw new Error('棋谱超过 1000 手')
    if (!moves.length && !setup?.some(node => node.points.length)) throw new Error('SGF 中未找到有效着法或摆子')
    const rules = gameInfo.rules === 'japanese' ? 'japanese' : 'chinese'
    const recordSetup = { setup, handicap }
    // Validate the entire main line before changing the running game or cancelling its AI.
    const position = replayGame(moves, boardSize, recordSetup, true)
    const ended = position.consecutivePasses >= 2
    const scores = ended ? scoreForRules(rules, position.board, komi, position.capturedStones) : null
    const timer = get().aiTimerId
    if (timer) clearTimeout(timer)
    set({
      ...position, recordSetup, boardSize, komi, rules, moveHistory: moves,
      gameMode: 'pvp', gameStatus: ended ? 'ended' : 'playing',
      blackScore: scores?.black ?? 0, whiteScore: scores?.white ?? 0,
      winner: !scores ? null : scores.black === scores.white ? 'draw' : scores.black > scores.white ? 'black' : 'white',
      aiThinking: false, aiTimerId: null, gameAnalysis: null, practiceProblems: [], showDiagnosis: false,
      selectedPlayerStyle: null,
    })
  },

  initializeGame: (boardSize, komi, rules, mode = 'pve-black', handicap) => {
    const initialBoard = createInitialBoard(boardSize)
    // Place handicap stones directly on the board (no turn alternation).
    if (handicap && handicap.length > 0) {
      for (const h of handicap) {
        if (h.x >= 0 && h.x < boardSize && h.y >= 0 && h.y < boardSize) {
          initialBoard[h.y][h.x] = h.color === 'black' ? 1 : 2
        }
      }
    }
    const firstPlayer: Player = handicap && handicap.length > 0
      ? (handicap[0].color === 'black' ? 'white' : 'black')
      : 'black'
    set({
      recordSetup: handicap?.length ? {
        handicap: handicap.length,
        setup: [{
          afterMove: 0, player: firstPlayer,
          points: handicap.map(({ x, y, color }) => ({ x, y, value: color === 'black' ? 1 : 2 })),
        }],
      } : {},
      board: deepCopyBoard(initialBoard),
      currentPlayer: firstPlayer,
      moveHistory: [],
      capturedStones: { black: 0, white: 0 },
      koPoint: null,
      boardSize, komi, rules,
      gameMode: mode,
      gameStatus: 'playing',
      consecutivePasses: 0,
      blackScore: 0,
      whiteScore: 0,
      winner: null,
      aiThinking: false,
      boardSnapshots: [deepCopyBoard(initialBoard)],
      aiTimerId: null,
    })

    // Trigger the AI if it is the side to move first (covers pve-white and
    // the case where a black handicap makes white move first in pve-black).
    const aiStarts = (mode === 'pve-black' && firstPlayer === 'white') ||
      (mode === 'pve-white' && firstPlayer === 'black')
    if (aiStarts) {
      setTimeout(() => get().triggerAI(), 10)
    }
  },

  placeStone: (x, y) => {
    const state = get()
    if (state.gameStatus !== 'playing') return false
    if (state.aiThinking) return false

    const { board, currentPlayer, capturedStones, koPoint, boardSize } = state

    const rulesEngine = new GoRules(boardSize)
    rulesEngine.restoreBoard(deepCopyBoard(board), koPoint)

    if (!rulesEngine.isValidMove(x, y, currentPlayer)) return false

    const result = rulesEngine.placeStone(x, y, currentPlayer)

    const newCapturedStones = { ...capturedStones }
    if (currentPlayer === 'black') {
      newCapturedStones.black += result.captured.length
    } else {
      newCapturedStones.white += result.captured.length
    }

    const newMove: Move = { x, y, color: currentPlayer, timestamp: Date.now() }
    const nextPlayer: Player = currentPlayer === 'black' ? 'white' : 'black'
    const newBoard = rulesEngine.getBoard()

    set({
      board: newBoard,
      currentPlayer: nextPlayer,
      moveHistory: [...state.moveHistory, newMove],
      capturedStones: newCapturedStones,
      koPoint: result.koPoint,
      consecutivePasses: 0,
      boardSnapshots: [...state.boardSnapshots, deepCopyBoard(newBoard)],
    })

    const newState = get()
    if (newState.gameMode !== 'pvp' && isAITurn(newState)) {
      setTimeout(() => get().triggerAI(), 10)
    }

    return true
  },

  undo: () => {
    const state = get()
    const { moveHistory, boardSize, gameMode, recordSetup } = state

    if (moveHistory.length === 0 || state.gameStatus !== 'playing') return false
    if (state.aiThinking) return false

    let undoCount = 1
    if (gameMode !== 'pvp' && moveHistory.length >= 2) undoCount = 2

    const newHistory = moveHistory.slice(0, -undoCount)
    const remaining = {
      ...recordSetup, setup: recordSetup.setup?.filter(node => node.afterMove <= newHistory.length),
    }
    set({
      ...replayGame(newHistory, boardSize, remaining),
      moveHistory: newHistory, recordSetup: remaining,
    })

    return true
  },

  pass: () => {
    const state = get()
    if (state.gameStatus !== 'playing') return
    if (state.aiThinking) return

    playPass()

    const newConsecutivePasses = state.consecutivePasses + 1
    const nextPlayer: Player = state.currentPlayer === 'black' ? 'white' : 'black'

    const passMove: Move = { x: -1, y: -1, color: state.currentPlayer, timestamp: Date.now() }

    if (newConsecutivePasses >= 2) {
      const scores = scoreForRules(state.rules, state.board, state.komi, state.capturedStones)
      const winner = scores.black > scores.white ? 'black'
        : scores.white > scores.black ? 'white'
        : 'draw'

      set({
        currentPlayer: nextPlayer,
        moveHistory: [...state.moveHistory, passMove],
        koPoint: null,
        consecutivePasses: newConsecutivePasses,
        gameStatus: 'ended',
        blackScore: scores.black,
        whiteScore: scores.white,
        winner,
        boardSnapshots: [...state.boardSnapshots, deepCopyBoard(state.board)],
      })

      // Play game over sound
      if (state.gameMode !== 'pvp') {
        const playerColor = state.gameMode === 'pve-black' ? 'black' : 'white'
        const playerWon = winner === playerColor
        const isDraw = winner === 'draw'
        playGameOver(playerWon ? 'player' : isDraw ? 'draw' : 'ai')
      }
      return
    }

    set({
      currentPlayer: nextPlayer,
      moveHistory: [...state.moveHistory, passMove],
      koPoint: null,
      consecutivePasses: newConsecutivePasses,
      boardSnapshots: [...state.boardSnapshots, deepCopyBoard(state.board)],
    })

    if (state.gameMode !== 'pvp' && isAITurn({ ...state, currentPlayer: nextPlayer })) {
      setTimeout(() => get().triggerAI(), 10)
    }
  },

  resetGame: () => {
    const timerId = get().aiTimerId
    if (timerId) clearTimeout(timerId)

    set({
      recordSetup: {},
      board: createInitialBoard(get().boardSize),
      currentPlayer: 'black',
      moveHistory: [],
      capturedStones: { black: 0, white: 0 },
      koPoint: null,
      gameStatus: 'idle',
      consecutivePasses: 0,
      blackScore: 0,
      whiteScore: 0,
      winner: null,
      aiThinking: false,
      boardSnapshots: [],
      aiTimerId: null,
      gameAnalysis: null,
      practiceProblems: [],
      showDiagnosis: false,
    })
  },

  setCurrentPlayer: (player) => set({ currentPlayer: player }),

  triggerAI: () => {
    const state = get()
    if (state.gameStatus !== 'playing') return
    if (!isAITurn(state)) return
    if (state.aiThinking) return

    set({ aiThinking: true })
    playAIThinking()

    // 思考延迟仅作"拟真"动画，上限 ~200ms（极速流畅体验）。
    const delayForDifficulty: Record<AIDifficulty, number> = {
      '18k': 20, '17k': 22, '16k': 25, '15k': 28, '14k': 30,
      '13k': 32, '12k': 35, '11k': 38, '10k': 40,
      '9k': 45, '8k': 50, '7k': 55, '6k': 60, '5k': 65,
      '4k': 70, '3k': 75, '2k': 65, '1k': 55,
      '1d': 70, '2d': 80, '3d': 90, '4d': 105, '5d': 120,
      '6d': 135, '7d': 150, '8d': 170, '9d': 190,
    }
    const thinkDelay = delayForDifficulty[state.aiDifficulty] ?? 200

    const timerId = setTimeout(async () => {
      const currentState = get()
      if (currentState.aiTimerId !== timerId) return
      if (currentState.gameStatus !== 'playing') {
        set({ aiThinking: false, aiTimerId: null })
        return
      }

      const size = currentState.boardSize
      const color = currentState.currentPlayer
      const ko = currentState.koPoint
      let move: Point | null = null

      // 上一手坐标：供「监督学习策略模型」特征使用（贴近战斗 / 脱离战斗）。
      const lastHist = currentState.moveHistory
      const lastMove: Point | null = lastHist.length
        ? { x: lastHist[lastHist.length - 1].x, y: lastHist[lastHist.length - 1].y }
        : null

      if (currentState.selectedPlayerStyle) {
        // Style-based AI runs off the main thread so the board never freezes.
        // archetype 让棋手走出真实招牌布局（参考棋谱思路）。
        const arch = getArchetype(currentState.selectedPlayerStyle)
        move = await computeAIMove({
          engine: 'style',
          board: currentState.board,
          color,
          koPoint: ko,
          lastMove,
          style: currentState.selectedPlayerStyle.style,
          archetype: arch,
        })
      } else {
        const difficulty = currentState.aiDifficulty

        // 默认走本地 Web Worker 引擎（MCTS / 启发式）——快（19路 ~0.8s）且强，
        // 绝不因后端 KataGo 在 CPU 上单步数分钟而卡死。
        // 仅当用户显式开启 GPU 后端（NEXT_PUBLIC_AI_USE_BACKEND=1，配合
        // AI_HAS_GPU=1）时，才请求 KataGo 以启用「真·段位」human-SL 模仿。
        const useBackend = process.env.NEXT_PUBLIC_AI_USE_BACKEND === '1'

        if (useBackend && !currentState.recordSetup.setup?.length) {
          try {
            const moves = currentState.moveHistory.map(m => ({
              x: m.x, y: m.y, color: m.color as 'black' | 'white'
            }))
            const response = await fetch('/api/ai/move', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                moves,
                boardSize: size,
                komi: currentState.komi,
                color,
                engine: 'katago',
                strength: currentState.aiStrength,
                maxVisits: currentState.aiStrength === 'strong' ? 80 : undefined,
                humanProfile: humanProfileForRank(difficulty),
                pickLambda: humanPickLambdaForRank(difficulty),
              }),
              // 后端（KataGo）在 CPU 盒子上单步可能要几十秒：放宽
              // abort 到 150s，让它有时间跑完；超时/失败则下方自动
              // 回退到本地强引擎（已含真·死活求解）。
              signal: AbortSignal.timeout(150_000),
            })
            if (response.ok) {
              const data = await response.json()
              if (data.move === 'pass') {
                move = null
              } else if (data.move && typeof data.move.x === 'number') {
                move = { x: data.move.x, y: data.move.y }
              }
            }
          } catch (e) {
            console.warn('KataGo backend unavailable, falling back to local engine:', e)
          }
        }

        // 本地引擎（默认路径 / 后端缺失 / 超时 / 无 GPU）。
        // 段位 → 引擎画像：时间预算(搜索深度) + 树宽 + playout 引导 +
        // 失误注入，四者随段位缩放 → 各级真正拥有"该段位应有水平"，
        // 而不是同一引擎换个名字（旧版各级都跑到同一 800ms 预算，毫无区别）。
        if (!move) {
          const { budgetMs, profile } = engineProfileForRank(difficulty, size)
          move = await computeAIMove({
            engine: 'mcts',
            board: currentState.board,
            color,
            koPoint: ko,
            lastMove,
            budgetMs,
            profile,
          })
        }
      }

      // An import or restart may have replaced the game while the worker was thinking.
      if (get().aiTimerId !== timerId) return
      // Release the guard before applying the move.
      set({ aiThinking: false })

      if (move === null) {
        get().pass()
      } else {
        get().placeStone(move.x, move.y)
      }

      set({ aiTimerId: null })
    }, thinkDelay)

    set({ aiTimerId: timerId })
  },

  calculateScore: () => {
    const state = get()
    const scores = scoreForRules(state.rules, state.board, state.komi, state.capturedStones)
    const winner = scores.black > scores.white ? 'black'
      : scores.white > scores.black ? 'white'
      : 'draw'
    return { ...scores, winner }
  },

  analyzeCurrentGame: (playerColor: Player) => {
    const state = get()
    const playerMoves = state.moveHistory.filter(m => m.color === playerColor)

    if (playerMoves.length < 5) {
      set({
        gameAnalysis: {
          weaknesses: [],
          strengths: ['对局手数较少，无法进行深入分析'],
          overallGrade: 'N/A',
          summary: '对局手数较少，建议下一盘更完整的棋再来分析。',
          recommendedFocus: ['opening', 'capture']
        },
        practiceProblems: generateProblems([], 3),
        showDiagnosis: true,
      })
      return
    }

    const analysis = analyzeGame(state.moveHistory, state.boardSize, playerColor, state.boardSnapshots)
    const problems = generateProblems(analysis.weaknesses, 3)

    set({
      gameAnalysis: analysis,
      practiceProblems: problems,
      showDiagnosis: true,
    })
  },

  setShowDiagnosis: (show) => set({ showDiagnosis: show }),
  setPlayerStyle: (style) => set({ selectedPlayerStyle: style }),
  setAIDifficulty: (difficulty) => set({ aiDifficulty: difficulty }),
  setAIStrength: (strength) => set({ aiStrength: strength }),
  setBoardTheme: (theme) => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('board-theme', theme) } catch { /* ignore */ }
    }
    set({ boardTheme: theme })
  },
  setSoundEnabled: (enabled) => {
    setSoundEnabled(enabled)
    set({ soundEnabled: enabled })
  },
  setSoundVolume: (vol) => {
    setSoundVolume(vol)
    set({ soundVolume: vol })
  },
}))
