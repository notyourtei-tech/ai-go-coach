import { Move, Player, CellValue } from '@/types/game'
import { GoRules } from './rules'
import type { Weakness, GameAnalysisResult } from './game-analyzer'

export interface LiveDiagnosis {
  /** Overall assessment of current play */
  overallAssessment: string
  /** Recent issues detected (last few moves) */
  recentIssues: LiveIssue[]
  /** Accumulated weaknesses so far */
  accumulatedWeaknesses: WeaknessSummary[]
  /** Suggested focus areas */
  suggestedPractice: PracticeSuggestion[]
  /** Current grade estimate */
  currentGrade: string
  /** Number of player moves analyzed */
  movesAnalyzed: number
  /** Phase of the game */
  phase: 'opening' | 'midgame' | 'endgame'
}

export interface LiveIssue {
  id: string
  type: 'warning' | 'mistake' | 'suggestion'
  moveNumber: number
  message: string
  category: string
  categoryLabel: string
  severity: 'high' | 'medium' | 'low'
}

export interface WeaknessSummary {
  category: string
  categoryLabel: string
  count: number
  severity: 'high' | 'medium' | 'low'
  latestExample: string
}

export interface PracticeSuggestion {
  category: string
  categoryLabel: string
  icon: string
  description: string
  problemCount: number
}

const CATEGORY_MAP: Record<string, { label: string; icon: string }> = {
  opening: { label: '布局定式', icon: '🏯' },
  influence: { label: '大局观', icon: '🌍' },
  capture: { label: '计算力', icon: '🧮' },
  life_death: { label: '死活', icon: '👁️' },
  endgame: { label: '收官', icon: '🏁' },
  connection: { label: '连接棋形', icon: '🔗' },
  overplay: { label: '过分着法', icon: '⚡' },
  tenuki: { label: '脱先判断', icon: '👣' },
  territory: { label: '实地意识', icon: '🏠' },
  direction: { label: '行棋方向', icon: '🧭' },
}

/**
 * Real-time analyzer that incrementally evaluates the player's moves
 * during a live game against AI.
 */
export class LiveAnalyzer {
  private boardSize: number
  private playerColor: Player
  private rules: GoRules
  private playerMoveCount: number = 0
  private totalMoveCount: number = 0
  private issues: LiveIssue[] = []
  private categoryCounts: Map<string, { count: number; examples: string[] }> = new Map()
  private issueIdCounter: number = 0

  constructor(boardSize: number, playerColor: Player) {
    this.boardSize = boardSize
    this.playerColor = playerColor
    this.rules = new GoRules(boardSize)
  }

  /** Call this after the player makes a move to analyze it */
  analyzeMove(
    move: Move,
    boardBefore: CellValue[][],
    boardAfter: CellValue[][],
    allMoves: Move[]
  ): LiveIssue[] {
    if (move.x < 0) return [] // pass
    if (move.color !== this.playerColor) return []

    this.playerMoveCount++
    const newIssues: LiveIssue[] = []

    // Apply the move to internal rules state
    this.rules.restoreBoard(boardAfter, null)

    const totalMoves = allMoves.filter(m => m.x >= 0).length
    this.totalMoveCount = totalMoves
    const phase = this.getPhase(totalMoves)

    // 1. Opening analysis (first 30 moves)
    if (totalMoves <= 30) {
      const openingIssue = this.checkOpening(move, boardBefore, totalMoves)
      if (openingIssue) newIssues.push(openingIssue)
    }

    // 2. Territory/Direction analysis
    if (totalMoves > 6) {
      const directionIssue = this.checkDirection(move, boardBefore, boardAfter, totalMoves)
      if (directionIssue) newIssues.push(directionIssue)
    }

    // 3. Missed capture opportunities
    if (totalMoves > 4) {
      const captureIssue = this.checkMissedCapture(move, boardBefore, boardAfter, totalMoves)
      if (captureIssue) newIssues.push(captureIssue)
    }

    // 4. Connection/Shape issues
    if (totalMoves > 2) {
      const connectionIssue = this.checkConnection(move, boardBefore, totalMoves)
      if (connectionIssue) newIssues.push(connectionIssue)
    }

    // 5. Self-atari / bad shape
    const shapeIssue = this.checkSelfAtari(move, boardBefore, boardAfter, totalMoves)
    if (shapeIssue) newIssues.push(shapeIssue)

    // 6. Endgame efficiency (last 30% of moves on large board)
    if (phase === 'endgame' && this.boardSize >= 13) {
      const endgameIssue = this.checkEndgameEfficiency(move, boardBefore, totalMoves)
      if (endgameIssue) newIssues.push(endgameIssue)
    }

    // Track category counts
    for (const issue of newIssues) {
      const existing = this.categoryCounts.get(issue.category)
      if (existing) {
        existing.count++
        if (existing.examples.length < 2) {
          existing.examples.push(`第${issue.moveNumber}手：${issue.message}`)
        }
      } else {
        this.categoryCounts.set(issue.category, {
          count: 1,
          examples: [`第${issue.moveNumber}手：${issue.message}`]
        })
      }
    }

    this.issues.push(...newIssues)
    return newIssues
  }

  /** Generate full diagnosis from accumulated data */
  getDiagnosis(): LiveDiagnosis {
    const totalMoves = this.totalMoveCount
    const phase = this.getPhase(totalMoves)

    // Build weakness summaries
    const weaknesses: WeaknessSummary[] = []
    for (const [category, data] of this.categoryCounts) {
      const catInfo = CATEGORY_MAP[category] || { label: category, icon: '📌' }
      const severity: 'high' | 'medium' | 'low' = 
        data.count >= 3 ? 'high' : data.count >= 2 ? 'medium' : 'low'

      weaknesses.push({
        category,
        categoryLabel: catInfo.label,
        count: data.count,
        severity,
        latestExample: data.examples[data.examples.length - 1] || ''
      })
    }

    weaknesses.sort((a, b) => b.count - a.count)

    // Build practice suggestions (top 3 weaknesses → practice)
    const suggestedPractice: PracticeSuggestion[] = weaknesses
      .slice(0, 3)
      .map(w => {
        const catInfo = CATEGORY_MAP[w.category] || { label: w.category, icon: '📌' }
        return {
          category: w.category,
          categoryLabel: catInfo.label,
          icon: catInfo.icon,
          description: `已发现 ${w.count} 个${catInfo.label}相关问题`,
          problemCount: Math.min(5, w.count + 1)
        }
      })

    // If no weaknesses found, suggest some default practice
    if (suggestedPractice.length === 0) {
      const phaseDefaults: Record<string, PracticeSuggestion[]> = {
        opening: [
          { category: 'opening', categoryLabel: '布局定式', icon: '🏯', description: '开局是基础，多练习布局定式', problemCount: 3 }
        ],
        midgame: [
          { category: 'influence', categoryLabel: '大局观', icon: '🌍', description: '中盘需要全局视野', problemCount: 3 },
          { category: 'capture', categoryLabel: '计算力', icon: '🧮', description: '加强计算能力', problemCount: 3 }
        ],
        endgame: [
          { category: 'endgame', categoryLabel: '收官', icon: '🏁', description: '收官决定胜负', problemCount: 3 }
        ]
      }
      suggestedPractice.push(...(phaseDefaults[phase] || phaseDefaults.opening))
    }

    // Generate assessment text
    const assessment = this.generateAssessment(weaknesses, phase)

    // Calculate grade
    const grade = this.calculateGrade(weaknesses)

    return {
      overallAssessment: assessment,
      recentIssues: this.issues.slice(-5),
      accumulatedWeaknesses: weaknesses,
      suggestedPractice,
      currentGrade: grade,
      movesAnalyzed: this.playerMoveCount,
      phase
    }
  }

  /** Get the last N recent issues */
  getRecentIssues(count: number = 5): LiveIssue[] {
    return this.issues.slice(-count)
  }

  /** Get current player move count */
  getPlayerMoveCount(): number {
    return this.playerMoveCount
  }

  private getPhase(totalMoves: number): 'opening' | 'midgame' | 'endgame' {
    const totalIntersections = this.boardSize * this.boardSize
    const ratio = totalMoves / totalIntersections
    if (ratio < 0.15) return 'opening'
    if (ratio < 0.7) return 'midgame'
    return 'endgame'
  }

  private addIssue(issue: LiveIssue) {
    this.issueIdCounter++
    issue.id = `issue-${this.issueIdCounter}`
    return issue
  }

  // ── Analysis checks ──

  private checkOpening(move: Move, boardBefore: CellValue[][], totalMoves: number): LiveIssue | null {
    const distFromCorner = Math.min(
      move.x, move.y,
      this.boardSize - 1 - move.x, this.boardSize - 1 - move.y
    )

    // First 4 moves should be near corners
    if (totalMoves <= 6 && distFromCorner > 5 && this.boardSize >= 13) {
      return this.addIssue({
        id: '', type: 'warning', moveNumber: totalMoves,
        message: '开局阶段应优先占据角部，这手棋离角部较远',
        category: 'opening', categoryLabel: '布局定式',
        severity: 'medium'
      })
    }

    // Check if player is engaging in early fight (too close to opponent)
    if (totalMoves <= 10) {
      const opponentNum: CellValue = this.playerColor === 'black' ? 2 : 1
      let adjacentOpponent = 0
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
      for (const [dx, dy] of dirs) {
        const nx = move.x + dx, ny = move.y + dy
        if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
          if (boardBefore[ny][nx] === opponentNum) adjacentOpponent++
        }
      }
      if (adjacentOpponent >= 2 && totalMoves <= 6) {
        return this.addIssue({
          id: '', type: 'suggestion', moveNumber: totalMoves,
          message: '开局阶段过早接触战，建议先占角拆边建立基础',
          category: 'opening', categoryLabel: '布局定式',
          severity: 'low'
        })
      }
    }

    return null
  }

  private checkDirection(
    move: Move, boardBefore: CellValue[][], boardAfter: CellValue[][], totalMoves: number
  ): LiveIssue | null {
    const center = (this.boardSize - 1) / 2
    const distFromCenter = Math.sqrt((move.x - center) ** 2 + (move.y - center) ** 2)

    // In opening/midgame, check if moving to center too early while sides are open
    if (distFromCenter < this.boardSize * 0.25 && totalMoves < this.boardSize * 1.5) {
      // Check if edges are empty
      const edges = [
        { check: (x: number, _y: number) => x < 3, label: '左边' },
        { check: (x: number, _y: number) => x > this.boardSize - 4, label: '右边' },
        { check: (_x: number, y: number) => y < 3, label: '上边' },
        { check: (_x: number, y: number) => y > this.boardSize - 4, label: '下边' },
      ]
      for (const edge of edges) {
        let emptyNearEdge = 0
        for (let y = 0; y < this.boardSize; y++) {
          for (let x = 0; x < this.boardSize; x++) {
            if (boardBefore[y][x] === 0 && edge.check(x, y)) emptyNearEdge++
          }
        }
        if (emptyNearEdge > this.boardSize * 2) {
          return this.addIssue({
            id: '', type: 'suggestion', moveNumber: totalMoves,
            message: `${edge.label}仍有大场未占，不急于走中腹`,
            category: 'direction', categoryLabel: '行棋方向',
            severity: 'medium'
          })
        }
      }
    }

    // Check if player is playing too defensively (all moves on edges)
    if (totalMoves > 10) {
      const playerMoves = this.playerMoveCount
      if (playerMoves > 5) {
        const distFromEdge = Math.min(
          move.x, move.y,
          this.boardSize - 1 - move.x, this.boardSize - 1 - move.y
        )
        if (distFromEdge <= 1 && totalMoves > this.boardSize * 1.2) {
          return this.addIssue({
            id: '', type: 'suggestion', moveNumber: totalMoves,
            message: '中盘阶段可以考虑向中腹发展，不要只走边角',
            category: 'influence', categoryLabel: '大局观',
            severity: 'low'
          })
        }
      }
    }

    return null
  }

  private checkMissedCapture(
    move: Move, boardBefore: CellValue[][], boardAfter: CellValue[][], totalMoves: number
  ): LiveIssue | null {
    const opponentNum: CellValue = this.playerColor === 'black' ? 2 : 1
    const playerNum: CellValue = this.playerColor === 'black' ? 1 : 2

    // Check if opponent has a group with 1 liberty (in atari) that player missed
    const visited = new Set<string>()
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (boardBefore[y][x] === opponentNum && !visited.has(`${x},${y}`)) {
          const group: [number, number][] = []
          const queue: [number, number][] = [[x, y]]
          visited.add(`${x},${y}`)
          while (queue.length > 0) {
            const [cx, cy] = queue.shift()!
            group.push([cx, cy])
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
              const nx = cx + dx, ny = cy + dy
              const key = `${nx},${ny}`
              if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize
                && boardBefore[ny][nx] === opponentNum && !visited.has(key)) {
                visited.add(key)
                queue.push([nx, ny])
              }
            }
          }

          const libSet = new Set<string>()
          for (const [gx, gy] of group) {
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
              const nx = gx + dx, ny = gy + dy
              if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize && boardBefore[ny][nx] === 0) {
                libSet.add(`${nx},${ny}`)
              }
            }
          }

          if (libSet.size === 1 && group.length >= 2) {
            const libPoint = Array.from(libSet)[0].split(',').map(Number)
            if (!(move.x === libPoint[0] && move.y === libPoint[1])) {
              return this.addIssue({
                id: '', type: 'mistake', moveNumber: totalMoves,
                message: `对手有一个${group.length}子的棋组处于打吃状态，可以提子`,
                category: 'capture', categoryLabel: '计算力',
                severity: 'high'
              })
            }
          }
        }
      }
    }

    return null
  }

  private checkConnection(move: Move, boardBefore: CellValue[][], totalMoves: number): LiveIssue | null {
    const playerNum: CellValue = this.playerColor === 'black' ? 1 : 2
    let friendlyAdjacent = 0

    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    for (const [dx, dy] of dirs) {
      const nx = move.x + dx, ny = move.y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (boardBefore[ny][nx] === playerNum) friendlyAdjacent++
      }
    }

    // If the stone has no friendly neighbors and is far from edge
    const distFromEdge = Math.min(move.x, move.y, this.boardSize - 1 - move.x, this.boardSize - 1 - move.y)
    if (friendlyAdjacent === 0 && distFromEdge > this.boardSize * 0.25) {
      return this.addIssue({
        id: '', type: 'warning', moveNumber: totalMoves,
        message: '此子孤立无援，容易被对方分割攻击',
        category: 'connection', categoryLabel: '连接棋形',
        severity: 'medium'
      })
    }

    return null
  }

  private checkSelfAtari(
    move: Move, boardBefore: CellValue[][], boardAfter: CellValue[][], totalMoves: number
  ): LiveIssue | null {
    const playerNum: CellValue = this.playerColor === 'black' ? 1 : 2

    // Check if after placing, the player's own group has only 1 liberty
    const liberties = this.countGroupLiberties(boardAfter, move.x, move.y, playerNum)
    if (liberties === 1) {
      // Check if it captured something (capturing into atari is sometimes ok)
      let captured = false
      const opponentNum: CellValue = playerNum === 1 ? 2 : 1
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = move.x + dx, ny = move.y + dy
        if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
          if (boardBefore[ny][nx] === opponentNum && boardAfter[ny][nx] === 0) {
            captured = true
            break
          }
        }
      }

      if (!captured) {
        return this.addIssue({
          id: '', type: 'mistake', moveNumber: totalMoves,
          message: '这一手让自己的棋只剩一口气（自填一气），可能导致被提',
          category: 'life_death', categoryLabel: '死活',
          severity: 'high'
        })
      }
    }

    return null
  }

  private checkEndgameEfficiency(move: Move, boardBefore: CellValue[][], totalMoves: number): LiveIssue | null {
    const distFromEdge = Math.min(move.x, move.y, this.boardSize - 1 - move.x, this.boardSize - 1 - move.y)

    if (distFromEdge > this.boardSize * 0.3) {
      return this.addIssue({
          id: '', type: 'suggestion', moveNumber: totalMoves,
          message: '收官阶段在边界行棋价值更大，中腹着法目数较小',
        category: 'endgame', categoryLabel: '收官',
        severity: 'medium'
      })
    }

    return null
  }

  private countGroupLiberties(board: CellValue[][], x: number, y: number, color: CellValue): number {
    const visited = new Set<string>()
    const liberties = new Set<string>()
    const size = this.boardSize

    const dfs = (cx: number, cy: number) => {
      const key = `${cx},${cy}`
      if (visited.has(key)) return
      visited.add(key)
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = cx + dx, ny = cy + dy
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

  private generateAssessment(weaknesses: WeaknessSummary[], phase: string): string {
    if (this.playerMoveCount < 3) {
      return '对局刚刚开始，继续下几手后AI将给出分析。'
    }

    const phaseLabel = phase === 'opening' ? '布局' : phase === 'midgame' ? '中盘' : '收官'

    if (weaknesses.length === 0) {
      return `${phaseLabel}阶段表现不错，暂无发现明显问题。继续加油！`
    }

    const topWeak = weaknesses[0]
    if (weaknesses.length === 1) {
      return `${phaseLabel}阶段需要注意「${topWeak.categoryLabel}」，已发现 ${topWeak.count} 个相关问题。`
    }

    const top3 = weaknesses.slice(0, 3).map(w => w.categoryLabel).join('、')
    return `${phaseLabel}阶段主要需要注意：${top3}。点击下方按钮可以针对性地练习。`
  }

  private calculateGrade(weaknesses: WeaknessSummary[]): string {
    if (this.playerMoveCount < 5) return '—'

    const totalIssues = weaknesses.reduce((sum, w) => sum + w.count, 0)
    const ratio = totalIssues / this.playerMoveCount

    if (ratio < 0.15) return 'A'
    if (ratio < 0.3) return 'B'
    if (ratio < 0.5) return 'C'
    return 'D'
  }
}

export function getCategoryLabel(category: string): string {
  return CATEGORY_MAP[category]?.label || category
}

export function getCategoryIcon(category: string): string {
  return CATEGORY_MAP[category]?.icon || '📌'
}
