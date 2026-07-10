import { Player, CellValue, Point } from '@/types/game'
import { GoRules } from './rules'
import { GoAI } from './ai'
import { StyleBasedAI } from './player-styles'

/**
 * MCTS (Monte Carlo Tree Search) Go AI.
 * Much stronger than the simple heuristic GoAI by performing random playouts.
 * 
 * Difficulty scaling via simulation count:
 * - 1d-3d: 50 simulations
 * - 4d-6d: 150 simulations  
 * - 7d-9d: 300 simulations
 * 
 * Note: For true pro-level AI, use backend KataGo integration.
 */
export class MCTSGoAI {
  private boardSize: number
  private simulations: number
  private maxCandidates: number

  constructor(boardSize: number, simulations: number = 100, maxCandidates: number = 40) {
    this.boardSize = boardSize
    this.simulations = simulations
    this.maxCandidates = maxCandidates
  }

  pickMove(board: CellValue[][], color: Player, koPoint: Point | null): Point | null {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board.map(r => [...r]), koPoint)

    // 1. Collect all legal moves and score them with a quick heuristic
    const candidates: { x: number; y: number; heuristicScore: number }[] = []
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (rules.isValidMove(x, y, color)) {
          const score = this.quickHeuristic(board, x, y, color, koPoint)
          candidates.push({ x, y, heuristicScore: score })
        }
      }
    }

    if (candidates.length === 0) return null

    // 2. Sort by heuristic score and take top N
    candidates.sort((a, b) => b.heuristicScore - a.heuristicScore)
    const topCandidates = candidates.slice(0, Math.min(this.maxCandidates, candidates.length))

    // 3. Run MCTS simulations for each top candidate
    const results: { x: number; y: number; wins: number; total: number }[] = []
    for (const candidate of topCandidates) {
      const simResult = this.simulateMove(board, candidate.x, candidate.y, color, koPoint)
      results.push({ x: candidate.x, y: candidate.y, wins: simResult.wins, total: simResult.total })
    }

    // 4. Sort by win rate
    results.sort((a, b) => {
      const aRate = a.total > 0 ? a.wins / a.total : 0
      const bRate = b.total > 0 ? b.wins / b.total : 0
      return bRate - aRate
    })

    // 5. Weighted random selection from top 3 (adds variety)
    const topN = Math.min(3, results.length)
    const topMoves = results.slice(0, topN)
    const weights = topMoves.map((_, i) => Math.pow(0.65, i))
    const totalWeight = weights.reduce((a, b) => a + b, 0)
    let rand = Math.random() * totalWeight

    for (let i = 0; i < topMoves.length; i++) {
      rand -= weights[i]
      if (rand <= 0) {
        return { x: topMoves[i].x, y: topMoves[i].y }
      }
    }

    return { x: topMoves[0].x, y: topMoves[0].y }
  }

  /**
   * Quick heuristic to pre-filter candidates (faster than full MCTS for all moves).
   */
  private quickHeuristic(board: CellValue[][], x: number, y: number, color: Player, koPoint: Point | null): number {
    let score = 0
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const opponentNum: CellValue = color === 'black' ? 2 : 1

    const tempRules = new GoRules(this.boardSize)
    tempRules.restoreBoard(board.map(r => [...r]), koPoint)
    const result = tempRules.placeStone(x, y, color)

    // Capture is very good
    if (result.captured.length > 0) {
      score += result.captured.length * 100
    }

    // Save own groups
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === colorNum) {
          // Check liberties after move
          const savedBoard = board.map(r => [...r])
          savedBoard[y][x] = colorNum
          const libsAfter = this.countGroupLiberties(savedBoard, nx, ny, colorNum)
          const libsBefore = this.countGroupLiberties(board, nx, ny, colorNum)
          if (libsBefore === 1 && libsAfter > 1) score += 60
        }
        if (board[ny][nx] === opponentNum) {
          const atariBoard = board.map(r => [...r])
          atariBoard[y][x] = colorNum
          const libs = this.countGroupLiberties(atariBoard, nx, ny, opponentNum)
          if (libs === 1) score += 40
        }
      }
    }

    // Corner/edge in opening
    const stoneCount = board.flat().filter(c => c !== 0).length
    const gamePhase = stoneCount / (this.boardSize * this.boardSize)
    const distFromEdge = Math.min(x, y, this.boardSize - 1 - x, this.boardSize - 1 - y)
    const distFromCorner = Math.min(
      Math.sqrt(x * x + y * y),
      Math.sqrt(x * x + (this.boardSize - 1 - y) ** 2),
      Math.sqrt((this.boardSize - 1 - x) ** 2 + y * y),
      Math.sqrt((this.boardSize - 1 - x) ** 2 + (this.boardSize - 1 - y) ** 2)
    )

    if (gamePhase < 0.1) {
      if (distFromCorner <= 4) score += 20
      else if (distFromCorner <= 7) score += 12
      else if (distFromEdge <= 2) score += 8
    } else if (gamePhase < 0.4) {
      if (distFromEdge <= 2) score += 8
    } else {
      if (distFromEdge <= 2) score += 12
    }

    // Center influence
    const center = (this.boardSize - 1) / 2
    const dist = Math.sqrt((x - center) ** 2 + (y - center) ** 2)
    const maxDist = Math.sqrt(2) * center
    score += (1 - dist / maxDist) * 5

    // Connection bonus
    let adjacentOwn = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize && board[ny][nx] === colorNum) {
        adjacentOwn++
      }
    }
    score += adjacentOwn * 4

    return score
  }

  private simulateMove(
    board: CellValue[][],
    moveX: number, moveY: number,
    moveColor: Player,
    koPoint: Point | null
  ): { wins: number; total: number } {
    let wins = 0
    const total = this.simulations

    for (let i = 0; i < total; i++) {
      const result = this.playout(board, moveX, moveY, moveColor, koPoint)
      if (result === 'win') wins++
      else if (result === 'draw') wins += 0.5
    }

    return { wins, total }
  }

  private playout(
    originalBoard: CellValue[][],
    moveX: number, moveY: number,
    moveColor: Player,
    koPoint: Point | null
  ): 'win' | 'loss' | 'draw' {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(originalBoard.map(r => [...r]), koPoint)

    // Apply the candidate move
    const firstResult = rules.placeStone(moveX, moveY, moveColor)
    let currentPlayer: Player = moveColor === 'black' ? 'white' : 'black'
    let passCount = 0
    let currentKo = firstResult.koPoint

    // Random playout - max 150 moves or 2 consecutive passes
    for (let step = 0; step < 150; step++) {
      const legalMoves: { x: number; y: number }[] = []
      for (let y = 0; y < this.boardSize; y++) {
        for (let x = 0; x < this.boardSize; x++) {
          if (rules.isValidMove(x, y, currentPlayer)) {
            legalMoves.push({ x, y })
          }
        }
      }

      if (legalMoves.length === 0) {
        passCount++
        if (passCount >= 2) break
        currentPlayer = currentPlayer === 'black' ? 'white' : 'black'
        continue
      }

      passCount = 0

      // Pick random move (with slight bias toward center and edges in different phases)
      const move = this.pickRandomMove(legalMoves, step, currentPlayer, rules)
      const result = rules.placeStone(move.x, move.y, currentPlayer)
      currentKo = result.koPoint
      currentPlayer = currentPlayer === 'black' ? 'white' : 'black'
    }

    // Evaluate final position
    const finalBoard = rules.getBoard()
    let blackStones = 0, whiteStones = 0
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (finalBoard[y][x] === 1) blackStones++
        else if (finalBoard[y][x] === 2) whiteStones++
      }
    }

    const blackWins = blackStones > whiteStones
    const draw = blackStones === whiteStones

    if (moveColor === 'black') {
      if (blackWins) return 'win'
      if (draw) return 'draw'
      return 'loss'
    } else {
      if (!blackWins && !draw) return 'win'
      if (draw) return 'draw'
      return 'loss'
    }
  }

  private pickRandomMove(
    legalMoves: { x: number; y: number }[],
    step: number,
    color: Player,
    rules: GoRules
  ): { x: number; y: number } {
    // Simple random for now; could add heuristics for smarter playouts
    return legalMoves[Math.floor(Math.random() * legalMoves.length)]
  }

  private countGroupLiberties(board: CellValue[][], x: number, y: number, color: CellValue): number {
    const visited = new Set<string>()
    const liberties = new Set<string>()
    const size = this.boardSize
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    const dfs = (cx: number, cy: number) => {
      const key = `${cx},${cy}`
      if (visited.has(key)) return
      visited.add(key)
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        if (board[ny][nx] === 0) {
          liberties.add(`${nx},${ny}`)
        } else if (board[ny][nx] === color) {
          dfs(nx, ny)
        }
      }
    }

    dfs(x, y)
    return liberties.size
  }
}

/**
 * Difficulty-based AI factory.
 * Returns appropriate AI engine based on difficulty level.
 */
export function createAIEngine(
  boardSize: number,
  difficulty: string,
  selectedStyle: { style: { aggression: number; influence: number; reading: number; flexibility: number; endgame: number; opening: number } } | null
) {
  // If a specific player style is selected, use StyleBasedAI (already implemented)
  if (selectedStyle) {
    return new StyleBasedAI(boardSize, selectedStyle.style)
  }

  // Parse difficulty
  const kMatch = difficulty.match(/^(\d+)k$/)
  const dMatch = difficulty.match(/^(\d+)d$/)
  const kyu = kMatch ? parseInt(kMatch[1]) : null
  const dan = dMatch ? parseInt(dMatch[1]) : null

  if (kyu !== null) {
    // Kyu levels: use heuristic AI with varying randomness
    // Higher kyu = weaker AI = more random
    const randomness = kyu / 20  // 0.9 for 18k, 0.05 for 1k
    return { type: 'heuristic', randomness, boardSize } as const
  }

  if (dan !== null) {
    // Dan levels: use MCTS with increasing simulations
    const simulations = dan <= 3 ? 50 : dan <= 6 ? 150 : 300
    const candidates = dan <= 3 ? 30 : dan <= 6 ? 40 : 50
    return new MCTSGoAI(boardSize, simulations, candidates)
  }

  // Default fallback
  return { type: 'heuristic', randomness: 0.3, boardSize } as const
}

/**
 * Helper for heuristic AI with controlled randomness.
 * This is a wrapper around GoAI that injects extra randomness for weak levels.
 */
export class HeuristicAI {
  private boardSize: number
  private randomness: number

  constructor(boardSize: number, randomness: number = 0.3) {
    this.boardSize = boardSize
    this.randomness = randomness
  }

  pickMove(board: CellValue[][], color: Player, koPoint: Point | null): Point | null {
    const baseAI = new GoAI(this.boardSize)
    const move = baseAI.pickMove(board, color, koPoint)

    if (!move || this.randomness <= 0.05) return move

    // With randomness probability, pick a random legal move instead
    if (Math.random() < this.randomness) {
      const rules = new GoRules(this.boardSize)
      rules.restoreBoard(board.map(r => [...r]), koPoint)
      const legalMoves: { x: number; y: number }[] = []
      for (let y = 0; y < this.boardSize; y++) {
        for (let x = 0; x < this.boardSize; x++) {
          if (rules.isValidMove(x, y, color)) {
            legalMoves.push({ x, y })
          }
        }
      }
      if (legalMoves.length > 0) {
        return legalMoves[Math.floor(Math.random() * legalMoves.length)]
      }
    }

    return move
  }
}
