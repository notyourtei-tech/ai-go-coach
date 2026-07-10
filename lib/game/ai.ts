import { Player, CellValue, Point } from '@/types/game'
import { GoRules } from './rules'

/**
 * AI Go player with basic strategic heuristics.
 * Evaluates candidate moves and picks the best one.
 */
export class GoAI {
  private boardSize: number

  constructor(boardSize: number) {
    this.boardSize = boardSize
  }

  /**
   * Pick the best move for the given color.
   * Returns null if no legal moves (should pass).
   */
  pickMove(board: CellValue[][], color: Player, koPoint: Point | null): Point | null {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board, koPoint)

    const candidates: Array<{ x: number; y: number; score: number }> = []

    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (rules.isValidMove(x, y, color)) {
          const score = this.evaluateMove(rules, x, y, color, board)
          candidates.push({ x, y, score })
        }
      }
    }

    if (candidates.length === 0) return null

    // Sort by score descending
    candidates.sort((a, b) => b.score - a.score)

    // Pick from top candidates with weighted random (add variety)
    const topN = Math.min(5, candidates.length)
    const topCandidates = candidates.slice(0, topN)

    // Weighted random: higher score = higher chance, but not deterministic
    const weights = topCandidates.map((c, i) => Math.pow(0.7, i))
    const totalWeight = weights.reduce((a, b) => a + b, 0)
    let rand = Math.random() * totalWeight

    for (let i = 0; i < topCandidates.length; i++) {
      rand -= weights[i]
      if (rand <= 0) {
        return { x: topCandidates[i].x, y: topCandidates[i].y }
      }
    }

    return { x: topCandidates[0].x, y: topCandidates[0].y }
  }

  /**
   * Score a candidate move based on multiple heuristics.
   */
  private evaluateMove(rules: GoRules, x: number, y: number, color: Player, currentBoard: CellValue[][]): number {
    let score = 0
    const board = rules.getBoard()
    const opponent: Player = color === 'black' ? 'white' : 'black'
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const opponentNum: CellValue = color === 'black' ? 2 : 1

    // 1. Capture opponent stones (very high value)
    const tempRules = new GoRules(this.boardSize)
    tempRules.restoreBoard(board, null)
    const result = tempRules.placeStone(x, y, color)
    if (result.captured.length > 0) {
      score += result.captured.length * 100
      // Capturing a group of 1 stone (not counting ko) is especially good
      if (result.captured.length === 1) score += 20
    }

    // 2. Save own groups in atari (high value)
    const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === colorNum) {
          // Check if this friendly group is in atari (1 liberty)
          const savedBoard = board.map(r => [...r])
          savedBoard[y][x] = colorNum
          // Count liberties of the friendly group after placement
          const libertiesAfter = this.countGroupLiberties(savedBoard, nx, ny, colorNum)
          if (libertiesAfter > 1) {
            // Check if it was in atari before
            const libertiesBefore = this.countGroupLiberties(board, nx, ny, colorNum)
            if (libertiesBefore === 1) {
              score += 80
            }
          }
        }
        if (board[ny][nx] === opponentNum) {
          // Check if we put opponent in atari
          const atariBoard = board.map(r => [...r])
          atariBoard[y][x] = colorNum
          const liberties = this.countGroupLiberties(atariBoard, nx, ny, opponentNum)
          if (liberties === 1) {
            score += 50
          }
        }
      }
    }

    // 3. Territory influence (moderate value)
    const centerBonus = this.centerInfluence(x, y)
    score += centerBonus * 5

    // 4. Corner/edge preference in opening (early game bonus)
    const stoneCount = this.countStones(currentBoard)
    const totalIntersections = this.boardSize * this.boardSize
    const gamePhase = stoneCount / totalIntersections

    const distFromEdge = Math.min(x, y, this.boardSize - 1 - x, this.boardSize - 1 - y)
    const distFromCorner = Math.min(
      Math.sqrt(x * x + y * y),
      Math.sqrt(x * x + (this.boardSize - 1 - y) ** 2),
      Math.sqrt((this.boardSize - 1 - x) ** 2 + y * y),
      Math.sqrt((this.boardSize - 1 - x) ** 2 + (this.boardSize - 1 - y) ** 2)
    )

    // Opening: prefer corners, then sides, then center
    if (gamePhase < 0.1) {
      if (distFromCorner <= 4) {
        score += 25
      } else if (distFromCorner <= 7) {
        score += 15
      } else if (distFromEdge <= 2) {
        score += 10
      }
    } else if (gamePhase < 0.4) {
      // Middle game: prefer edges and influence
      if (distFromEdge <= 2) {
        score += 10
      }
      score += centerBonus * 8
    } else {
      // Endgame: prefer edges for收官
      if (distFromEdge <= 2) {
        score += 15
      }
    }

    // 5. Connection: prefer moves near own stones
    let adjacentOwnStones = 0
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === colorNum) {
          adjacentOwnStones++
        }
      }
    }
    score += adjacentOwnStones * 5

    // 6. Avoid overcrowding: penalize moves too close to own stones in early game
    if (gamePhase < 0.2 && adjacentOwnStones >= 3) {
      score -= 10
    }

    // 7. Random jitter to avoid完全 deterministic play
    score += Math.random() * 10

    return score
  }

  /**
   * Count total stones on board.
   */
  private countStones(board: CellValue[][]): number {
    let count = 0
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (board[y][x] !== 0) count++
      }
    }
    return count
  }

  /**
   * Count liberties of a group containing (x, y).
   */
  private countGroupLiberties(board: CellValue[][], x: number, y: number, color: CellValue): number {
    const visited = new Set<string>()
    const liberties = new Set<string>()
    const size = this.boardSize

    const dfs = (cx: number, cy: number) => {
      const key = `${cx},${cy}`
      if (visited.has(key)) return
      visited.add(key)

      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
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

  /**
   * Simple center influence score (closer to center = higher).
   */
  private centerInfluence(x: number, y: number): number {
    const center = (this.boardSize - 1) / 2
    const dist = Math.sqrt((x - center) ** 2 + (y - center) ** 2)
    const maxDist = Math.sqrt(2) * center
    return 1 - (dist / maxDist)
  }
}
