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
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const opponentNum: CellValue = color === 'black' ? 2 : 1

    // 1. Capture opponent stones (very high value)
    const tempRules = new GoRules(this.boardSize)
    tempRules.restoreBoard(board, null)
    const result = tempRules.placeStone(x, y, color)
    if (result.captured.length > 0) {
      score += result.captured.length * 100
      if (result.captured.length === 1) score += 20
    }

    // 1b. Atari opponent (high value)
    const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === opponentNum) {
          const atariBoard = board.map(r => [...r])
          atariBoard[y][x] = colorNum
          const libs = this.countGroupLiberties(atariBoard, nx, ny, opponentNum)
          if (libs === 1) score += 55
        }
      }
    }

    // 2. Save own groups in atari (high value)
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === colorNum) {
          const savedBoard = board.map(r => [...r])
          savedBoard[y][x] = colorNum
          const libertiesAfter = this.countGroupLiberties(savedBoard, nx, ny, colorNum)
          if (libertiesAfter > 1) {
            const libertiesBefore = this.countGroupLiberties(board, nx, ny, colorNum)
            if (libertiesBefore === 1) {
              score += 80
            }
          }
        }
      }
    }

    // 3. Real Go opening knowledge (critical to avoid Gomoku-style symmetric stars)
    const stoneCount = this.countStones(currentBoard)
    const totalIntersections = this.boardSize * this.boardSize
    const gamePhase = stoneCount / totalIntersections

    const distEdge = Math.min(x, y, this.boardSize - 1 - x, this.boardSize - 1 - y)

    if (gamePhase < 0.05) {
      // Empty board: strongly prefer real corner points (3-3, 3-4, 4-3, 4-4, 3-5, 5-3)
      const openingScore = this.cornerOpeningScore(x, y, this.boardSize)
      if (openingScore > 0) score += openingScore * 3

      // Deprecate center (tianyuan) in first 10 moves
      const center = (this.boardSize - 1) / 2
      const distCenter = Math.abs(x - center) + Math.abs(y - center)
      if (distCenter <= 2 && stoneCount < 10) score -= 80

      // 1st/2nd line worthless in opening
      if (distEdge <= 1) score -= 100
      if (distEdge === 2) score -= 50
    } else if (gamePhase < 0.15) {
      // Early opening: still corners > sides > center
      const openingScore = this.cornerOpeningScore(x, y, this.boardSize)
      if (openingScore > 0) score += openingScore * 1.5

      const centerBonus = this.centerInfluence(x, y)
      score += centerBonus * 3

      if (distEdge <= 1) score -= 50
    } else if (gamePhase < 0.4) {
      // Middle game: prefer edges and influence
      if (distEdge <= 2) score += 10
      score += this.centerInfluence(x, y) * 8
    } else {
      // Endgame: prefer edges for 收官
      if (distEdge <= 2) score += 15
    }

    // 4. Avoid overcrowding: penalize moves too close to own stones in early game
    let adjacentOwnStones = 0
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === colorNum) adjacentOwnStones++
      }
    }
    score += adjacentOwnStones * 5
    if (gamePhase < 0.2 && adjacentOwnStones >= 3) score -= 10

    // 5. Random jitter to avoid completely deterministic play
    score += Math.random() * 10

    return score
  }

  /**
   * Real Go corner opening score (maps 3-3, 3-4, 4-3, 4-4, 3-5, 5-3, etc.).
   */
  private cornerOpeningScore(x: number, y: number, size: number): number {
    const mx = x < size / 2 ? x : size - 1 - x
    const my = y >= size / 2 ? size - 1 - y : y
    const key = `${mx},${my}`
    const scoreMap: Record<string, number> = {
      '2,2': 30, '2,3': 35, '3,2': 35, '3,3': 28,
      '2,4': 22, '4,2': 22, '3,4': 20, '4,3': 20, '4,4': 15,
      '1,2': 12, '2,1': 12,
    }
    return scoreMap[key] || 0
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
