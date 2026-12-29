import { Player, CellValue, Point, CaptureResult } from '@/types/game'

export class GoRules {
  private board: CellValue[][]
  private koPoint: Point | null = null
  private boardSize: number

  constructor(size: number = 19) {
    this.boardSize = size
    this.board = Array(size).fill(null).map(() => Array(size).fill(0))
  }

  // Get current board state
  getBoard(): CellValue[][] {
    return this.board.map(row => [...row])
  }

  // Get current ko point (for passing search-tree state across moves)
  getKo(): Point | null {
    return this.koPoint
  }

  // Restore board state from external array
  restoreBoard(board: CellValue[][], koPoint: Point | null): void {
    this.board = board.map(row => [...row])
    this.koPoint = koPoint
  }

  // Load initial board state
  loadState(board: CellValue[][], koPoint: Point | null = null): void {
    this.board = board.map(row => [...row])
    this.koPoint = koPoint
  }

  // Check if move is valid
  isValidMove(x: number, y: number, color: Player): boolean {
    // 1. Boundary check
    if (x < 0 || x >= this.boardSize || y < 0 || y >= this.boardSize) {
      return false
    }

    // 2. Already occupied
    if (this.board[y][x] !== 0) {
      return false
    }

    // 3. Ko check
    if (this.koPoint && this.koPoint.x === x && this.koPoint.y === y) {
      return false
    }

    // A free neighbour guarantees a liberty. Only simulate the move and
    // potential captures when all four sides are occupied or off the board.
    if (this.board[y - 1]?.[x] === 0 || this.board[y + 1]?.[x] === 0 ||
        this.board[y][x - 1] === 0 || this.board[y][x + 1] === 0) return true
    return !this.isSuicide(x, y, color)
  }

  // Place a stone and handle captures
  placeStone(x: number, y: number, color: Player): CaptureResult {
    const colorNum: CellValue = color === 'black' ? 1 : 2
    this.board[y][x] = colorNum

    // Capture opponent stones
    const captured = this.captureOpponentStones(x, y, colorNum)

    // Update ko point
    this.koPoint = this.calculateKoPoint(x, y, captured)

    return {
      captured,
      koPoint: this.koPoint
    }
  }

  // Undo a move
  undoMove(board: CellValue[][], koPoint: Point | null): void {
    this.board = board.map(row => [...row])
    this.koPoint = koPoint
  }

  // Check for suicide (with board state protection)
  private isSuicide(x: number, y: number, color: Player): boolean {
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const opponentColor: CellValue = colorNum === 1 ? 2 : 1

    // Save board state before modification
    const savedBoard = this.board.map(row => [...row])
    const savedKoPoint = this.koPoint

    try {
      // Temporarily place the stone
      this.board[y][x] = colorNum

      // Remove captured opponent groups first
      const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]
      for (const [dx, dy] of directions) {
        const nx = x + dx
        const ny = y + dy
        if (this.isValidPosition(nx, ny) && this.board[ny][nx] === opponentColor) {
          if (this.countLiberties(nx, ny) === 0) {
            this.removeGroup(nx, ny, opponentColor, [])
          }
        }
      }

      // After captures, check if placed stone has liberties
      const hasLiberties = this.countLiberties(x, y) > 0

      return !hasLiberties
    } finally {
      // Always restore board state
      this.board = savedBoard
      this.koPoint = savedKoPoint
    }
  }

  // Count liberties of a group using iterative BFS (safe for large boards)
  private countLiberties(x: number, y: number): number {
    const color = this.board[y][x]
    if (color === 0) return 0

    const visited = new Set<string>()
    const liberties = new Set<string>()
    const queue: [number, number][] = [[x, y]]
    visited.add(`${x},${y}`)
    const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!
      for (const [dx, dy] of directions) {
        const nx = cx + dx
        const ny = cy + dy
        if (!this.isValidPosition(nx, ny)) continue

        if (this.board[ny][nx] === 0) {
          liberties.add(`${nx},${ny}`)
        } else if (this.board[ny][nx] === color) {
          const key = `${nx},${ny}`
          if (!visited.has(key)) {
            visited.add(key)
            queue.push([nx, ny])
          }
        }
      }
    }

    return liberties.size
  }

  // Capture opponent stones adjacent to the placed stone
  private captureOpponentStones(x: number, y: number, color: CellValue): Point[] {
    const opponentColor: CellValue = color === 1 ? 2 : 1
    const captured: Point[] = []
    const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    // Collect all groups to capture first (before removing any stones)
    const groupsToCapture: Array<{ x: number; y: number }> = []
    const visitedGroups = new Set<string>()

    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy

      if (this.isValidPosition(nx, ny) && this.board[ny][nx] === opponentColor) {
        const groupKey = `${nx},${ny}`
        if (!visitedGroups.has(groupKey)) {
          // Check liberties on current board state (before any removals)
          if (this.countLiberties(nx, ny) === 0) {
            // Mark all stones in this group as visited to avoid double-processing
            this.getGroupMembers(nx, ny, opponentColor, visitedGroups)
            groupsToCapture.push({ x: nx, y: ny })
          }
        }
      }
    }

    // Now remove all captured groups
    for (const group of groupsToCapture) {
      this.removeGroup(group.x, group.y, opponentColor, captured)
    }

    return captured
  }

  // Get all members of a group (for marking as visited)
  private getGroupMembers(x: number, y: number, color: CellValue, visited: Set<string>): void {
    const stack: Array<{ x: number; y: number }> = [{ x, y }]
    const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    while (stack.length > 0) {
      const { x: cx, y: cy } = stack.pop()!
      const key = `${cx},${cy}`
      if (visited.has(key)) continue
      if (!this.isValidPosition(cx, cy)) continue
      if (this.board[cy][cx] !== color) continue

      visited.add(key)

      for (const [dx, dy] of directions) {
        const nx = cx + dx
        const ny = cy + dy
        if (!visited.has(`${nx},${ny}`)) {
          stack.push({ x: nx, y: ny })
        }
      }
    }
  }

  // Remove a group of stones
  private removeGroup(x: number, y: number, color: CellValue, captured: Point[]): void {
    const visited = new Set<string>()
    const queue: [number, number][] = [[x, y]]
    visited.add(`${x},${y}`)
    const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!

      if (this.board[cy][cx] !== color) continue

      // Remove stone
      this.board[cy][cx] = 0
      captured.push({ x: cx, y: cy })

      for (const [dx, dy] of directions) {
        const nx = cx + dx
        const ny = cy + dy
        if (this.isValidPosition(nx, ny)) {
          const key = `${nx},${ny}`
          if (!visited.has(key)) {
            visited.add(key)
            queue.push([nx, ny])
          }
        }
      }
    }
  }

  // Calculate ko point
  private calculateKoPoint(x: number, y: number, captured: Point[]): Point | null {
    // A ko (single-stone recapture) exists iff exactly one stone was captured AND
    // the capturing stone ends up with exactly one liberty — which, in that case,
    // is the captured point itself.
    if (captured.length !== 1) return null

    const liberties = this.countLiberties(x, y)
    return liberties === 1 ? captured[0] : null
  }

  // Check if position is valid
  private isValidPosition(x: number, y: number): boolean {
    return x >= 0 && x < this.boardSize && y >= 0 && y < this.boardSize
  }

  // Convert (x, y) to Go display coordinate (e.g., "Q16" for x=16, y=3 on 19x19)
  static toDisplayCoordinate(x: number, y: number, boardSize: number = 19): string {
    const letters = 'ABCDEFGHJKLMNOPQRST'
    return `${letters[x]}${boardSize - y}`
  }

  // Convert Go display coordinate to (x, y) (e.g., "Q16" -> {x: 16, y: 3} on 19x19)
  static fromDisplayCoordinate(display: string, boardSize: number = 19): Point {
    const letters = 'ABCDEFGHJKLMNOPQRST'
    const x = letters.indexOf(display[0].toUpperCase())
    const y = boardSize - parseInt(display.substring(1))
    return { x, y }
  }
}
