export type Player = 'black' | 'white'
export type CellValue = 0 | 1 | 2 // 0=empty, 1=black, 2=white
export type GameMode = 'pvp' | 'pve-black' | 'pve-white'
export type GameStatus = 'idle' | 'playing' | 'ended'

export interface Point {
  x: number
  y: number
}

export interface Move {
  x: number
  y: number
  color: Player
  timestamp?: number
}

export interface CaptureResult {
  captured: Point[]
  koPoint: Point | null
}

export interface GameState {
  board: CellValue[][]
  currentPlayer: Player
  moveHistory: Move[]
  capturedStones: { black: number; white: number }
  koPoint: Point | null
  boardSize: number
  komi: number
  rules: 'chinese' | 'japanese'
  gameMode: GameMode
  gameStatus: GameStatus
  consecutivePasses: number
  blackScore: number
  whiteScore: number
  winner: Player | 'draw' | null
  aiThinking: boolean
}

export interface GameInfo {
  id?: string
  opponent: string
  boardSize: number
  komi: number
  rules: 'chinese' | 'japanese'
  result?: string
  winner?: Player | 'draw'
  duration?: number
}

