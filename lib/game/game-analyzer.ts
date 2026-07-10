import { Move, Player, CellValue, Point } from '@/types/game'
import { GoRules } from './rules'

export interface Weakness {
  category: string
  label: string
  description: string
  severity: 'high' | 'medium' | 'low'
  occurrences: number
  examples: Array<{ moveNumber: number; x: number; y: number; explanation: string }>
}

export interface GameAnalysisResult {
  weaknesses: Weakness[]
  strengths: string[]
  overallGrade: string
  summary: string
  recommendedFocus: string[]
}

const CATEGORY_LABELS: Record<string, { label: string; description: string }> = {
  opening: { label: '布局', description: '开局定式和方向感' },
  influence: { label: '大局观', description: '势力判断和全局平衡' },
  capture: { label: '计算力', description: '对杀和吃子计算' },
  life_death: { label: '死活', description: '眼位和死活判断' },
  endgame: { label: '收官', description: '官子次序和目数计算' },
  connection: { label: '连接', description: '棋形和连接断点' },
  overplay: { label: '过分', description: '过于激进的着法' },
  tenuki: { label: '脱先', description: '该走的地方没走' },
}

/**
 * Analyze a completed game and identify player weaknesses.
 */
export function analyzeGame(
  moves: Move[],
  boardSize: number,
  playerColor: Player
): GameAnalysisResult {
  const weaknesses: Weakness[] = []
  const strengthCategories = new Set<string>()

  // Replay game to track state
  const rules = new GoRules(boardSize)
  const boardHistory: CellValue[][][] = []
  const capturedHistory: number[] = []

  // Track patterns
  let openingMoves = 0
  const overplays = 0
  const missedCaptures = 0
  let badEndgame = 0
  let connectionIssues = 0
  const badLifeDeath = 0
  let goodMoves = 0

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i]
    boardHistory.push(rules.getBoard().map(r => [...r]))

    if (move.x < 0) continue // pass

    const isPlayerMove = move.color === playerColor
    const moveNumber = i + 1
    const gamePhase = moveNumber / (boardSize * boardSize)

    // Analyze opening (first 30 moves on 19x19)
    if (moveNumber <= 30 && isPlayerMove) {
      openingMoves++
      const analysis = analyzeOpeningMove(move, boardSize, boardHistory, i)
      if (!analysis.good) {
        if (!weaknesses.find(w => w.category === 'opening')) {
          weaknesses.push({
            category: 'opening',
            label: CATEGORY_LABELS.opening.label,
            description: CATEGORY_LABELS.opening.description,
            severity: 'medium',
            occurrences: 0,
            examples: []
          })
        }
        const w = weaknesses.find(w => w.category === 'opening')!
        w.occurrences++
        if (w.examples.length < 3) {
          w.examples.push({ moveNumber, x: move.x, y: move.y, explanation: analysis.reason })
        }
      } else {
        goodMoves++
      }
    }

    // Analyze influence/territory (middle game)
    if (gamePhase > 0.1 && gamePhase < 0.6 && isPlayerMove) {
      const analysis = analyzeInfluenceMove(move, boardSize, boardHistory, i, moves)
      if (!analysis.good) {
        if (!weaknesses.find(w => w.category === 'influence')) {
          weaknesses.push({
            category: 'influence',
            label: CATEGORY_LABELS.influence.label,
            description: CATEGORY_LABELS.influence.description,
            severity: 'medium',
            occurrences: 0,
            examples: []
          })
        }
        const w = weaknesses.find(w => w.category === 'influence')!
        w.occurrences++
        if (w.examples.length < 3) {
          w.examples.push({ moveNumber, x: move.x, y: move.y, explanation: analysis.reason })
        }
      } else {
        goodMoves++
      }
    }

    // Analyze capture/capturing race
    if (isPlayerMove) {
      const analysis = analyzeCapture(move, boardSize, boardHistory, i, moves)
      if (analysis.missed) {
        if (!weaknesses.find(w => w.category === 'capture')) {
          weaknesses.push({
            category: 'capture',
            label: CATEGORY_LABELS.capture.label,
            description: CATEGORY_LABELS.capture.description,
            severity: 'high',
            occurrences: 0,
            examples: []
          })
        }
        const w = weaknesses.find(w => w.category === 'capture')!
        w.occurrences++
        if (w.examples.length < 3) {
          w.examples.push({ moveNumber, x: move.x, y: move.y, explanation: analysis.reason })
        }
      }
    }

    // Analyze connection
    if (isPlayerMove) {
      const analysis = analyzeConnection(move, boardSize, boardHistory, i)
      if (!analysis.good) {
        connectionIssues++
        if (!weaknesses.find(w => w.category === 'connection')) {
          weaknesses.push({
            category: 'connection',
            label: CATEGORY_LABELS.connection.label,
            description: CATEGORY_LABELS.connection.description,
            severity: 'medium',
            occurrences: 0,
            examples: []
          })
        }
        const w = weaknesses.find(w => w.category === 'connection')!
        w.occurrences++
        if (w.examples.length < 3) {
          w.examples.push({ moveNumber, x: move.x, y: move.y, explanation: analysis.reason })
        }
      }
    }

    // Apply move to track state
    if (move.x >= 0) {
      rules.placeStone(move.x, move.y, move.color)
    }
  }

  // Analyze endgame (last 30% of moves)
  const endgameStart = Math.floor(moves.length * 0.7)
  for (let i = endgameStart; i < moves.length; i++) {
    const move = moves[i]
    if (move.x < 0 || move.color !== playerColor) continue

    const analysis = analyzeEndgameMove(move, boardSize, boardHistory, i, moves)
    if (!analysis.good) {
      badEndgame++
      if (!weaknesses.find(w => w.category === 'endgame')) {
        weaknesses.push({
          category: 'endgame',
          label: CATEGORY_LABELS.endgame.label,
          description: CATEGORY_LABELS.endgame.description,
          severity: 'medium',
          occurrences: 0,
          examples: []
        })
      }
      const w = weaknesses.find(w => w.category === 'endgame')!
      w.occurrences++
      if (w.examples.length < 3) {
        w.examples.push({ moveNumber: i + 1, x: move.x, y: move.y, explanation: analysis.reason })
      }
    }
  }

  // Sort weaknesses by severity
  const severityOrder = { high: 0, medium: 1, low: 2 }
  weaknesses.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity])

  // Determine strengths
  if (goodMoves > moves.filter(m => m.color === playerColor && m.x >= 0).length * 0.6) {
    strengthCategories.add('整体判断力不错')
  }
  if (connectionIssues < 2) {
    strengthCategories.add('棋形连接较好')
  }
  if (badEndgame < 3) {
    strengthCategories.add('收官能力尚可')
  }

  // Overall grade
  const playerMoves = moves.filter(m => m.color === playerColor && m.x >= 0).length
  const weakCount = weaknesses.reduce((sum, w) => sum + w.occurrences, 0)
  const weakRatio = playerMoves > 0 ? weakCount / playerMoves : 0

  let overallGrade: string
  if (weakRatio < 0.1) overallGrade = 'A'
  else if (weakRatio < 0.2) overallGrade = 'B'
  else if (weakRatio < 0.35) overallGrade = 'C'
  else overallGrade = 'D'

  // Generate summary
  const summary = generateSummary(weaknesses, strengthCategories, overallGrade, playerColor)

  // Recommended focus
  const recommendedFocus = weaknesses.slice(0, 3).map(w => w.category)

  return {
    weaknesses,
    strengths: Array.from(strengthCategories),
    overallGrade,
    summary,
    recommendedFocus
  }
}

function analyzeOpeningMove(
  move: Move, boardSize: number,
  history: CellValue[][][], index: number
): { good: boolean; reason: string } {
  const distFromCorner = Math.min(move.x, move.y, boardSize - 1 - move.x, boardSize - 1 - move.y)
  const distFromEdge = Math.min(move.x, move.y, boardSize - 1 - move.x, boardSize - 1 - move.y)

  // First few moves should be in corners/edges
  if (index < 4 && distFromCorner > 5) {
    return { good: false, reason: '开局前几手应优先占据角部，这手棋远离角部' }
  }

  // Check if move is very close to opponent stone in opening (overplay)
  if (index < 10 && history.length > 0) {
    const prevBoard = history[history.length - 1]
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    let adjacentOpponent = 0
    for (const [dx, dy] of dirs) {
      const nx = move.x + dx
      const ny = move.y + dy
      if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize) {
        if (prevBoard[ny][nx] !== 0 && prevBoard[ny][nx] !== (move.color === 'black' ? 1 : 2)) {
          adjacentOpponent++
        }
      }
    }
    if (adjacentOpponent >= 2 && index < 6) {
      return { good: false, reason: '开局阶段过早接触战，应先占角拆边' }
    }
  }

  return { good: true, reason: '' }
}

function analyzeInfluenceMove(
  move: Move, boardSize: number,
  history: CellValue[][][], index: number,
  allMoves: Move[]
): { good: boolean; reason: string } {
  if (history.length === 0) return { good: true, reason: '' }

  const prevBoard = history[history.length - 1]
  const colorNum = move.color === 'black' ? 1 : 2

  // Check if move is in center when there are important edge/corner areas
  const center = boardSize / 2
  const distFromCenter = Math.sqrt((move.x - center) ** 2 + (move.y - center) ** 2)
  const totalMoves = allMoves.filter(m => m.x >= 0).length

  if (distFromCenter < boardSize * 0.2 && totalMoves < boardSize * 0.5) {
    // Check if there are large open areas on the sides
    let hasOpenSide = false
    const sides = [
      { check: (x: number) => x < boardSize * 0.3, name: '左边' },
      { check: (x: number) => x > boardSize * 0.7, name: '右边' },
      { check: (y: number) => y < boardSize * 0.3, name: '上边' },
      { check: (y: number) => y > boardSize * 0.7, name: '下边' },
    ]

    for (const side of sides) {
      let emptyCount = 0
      for (let y = 0; y < boardSize; y++) {
        for (let x = 0; x < boardSize; x++) {
          if (prevBoard[y][x] === 0 && side.check(x)) emptyCount++
        }
      }
      if (emptyCount > boardSize * 2) {
        hasOpenSide = true
        break
      }
    }

    if (hasOpenSide) {
      return { good: false, reason: '边上仍有大场，不应急于走中腹' }
    }
  }

  return { good: true, reason: '' }
}

function analyzeCapture(
  move: Move, boardSize: number,
  history: CellValue[][][], index: number,
  allMoves: Move[]
): { missed: boolean; reason: string } {
  if (history.length === 0) return { missed: false, reason: '' }

  const prevBoard = history[history.length - 1]
  const colorNum = move.color === 'black' ? 1 : 2
  const opponentNum = colorNum === 1 ? 2 : 1

  // Check if opponent has a group in atari that the player missed
  const visited = new Set<string>()
  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) {
      if (prevBoard[y][x] === opponentNum && !visited.has(`${x},${y}`)) {
        // Find group
        const group: [number, number][] = []
        const queue: [number, number][] = [[x, y]]
        visited.add(`${x},${y}`)
        while (queue.length > 0) {
          const [cx, cy] = queue.shift()!
          group.push([cx, cy])
          for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const nx = cx + dx
            const ny = cy + dy
            const key = `${nx},${ny}`
            if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize
              && prevBoard[ny][nx] === opponentNum && !visited.has(key)) {
              visited.add(key)
              queue.push([nx, ny])
            }
          }
        }

        // Count liberties
        const libSet = new Set<string>()
        for (const [gx, gy] of group) {
          for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const nx = gx + dx
            const ny = gy + dy
            if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize && prevBoard[ny][nx] === 0) {
              libSet.add(`${nx},${ny}`)
            }
          }
        }

        // If opponent group has 1 liberty (atari), and player didn't capture it
        if (libSet.size === 1 && group.length >= 2) {
          const libPoint = Array.from(libSet)[0].split(',').map(Number)
          // Player's move wasn't the capture
          if (!(move.x === libPoint[0] && move.y === libPoint[1])) {
            return { missed: true, reason: `对手有一个${group.length}子的棋组处于打吃状态，可以提子但错过了` }
          }
        }
      }
    }
  }

  return { missed: false, reason: '' }
}

function analyzeConnection(
  move: Move, boardSize: number,
  history: CellValue[][][], index: number
): { good: boolean; reason: string } {
  if (history.length === 0) return { good: true, reason: '' }

  const prevBoard = history[history.length - 1]
  const colorNum = move.color === 'black' ? 1 : 2

  // Check if the move leaves a cutting point
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
  let friendlyAdjacent = 0
  let emptyAdjacent = 0

  for (const [dx, dy] of dirs) {
    const nx = move.x + dx
    const ny = move.y + dy
    if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize) {
      if (prevBoard[ny][nx] === colorNum) friendlyAdjacent++
      if (prevBoard[ny][nx] === 0) emptyAdjacent++
    }
  }

  // If placed stone has no friendly neighbors and not in corner area, might be floating
  if (friendlyAdjacent === 0) {
    const distFromEdge = Math.min(move.x, move.y, boardSize - 1 - move.x, boardSize - 1 - move.y)
    if (distFromEdge > boardSize * 0.3) {
      return { good: false, reason: '此子无友方棋子相邻，容易被分割攻击' }
    }
  }

  return { good: true, reason: '' }
}

function analyzeEndgameMove(
  move: Move, boardSize: number,
  history: CellValue[][][], index: number,
  allMoves: Move[]
): { good: boolean; reason: string } {
  // Simple heuristic: endgame moves should be on the edge/territory boundary
  const distFromEdge = Math.min(move.x, move.y, boardSize - 1 - move.x, boardSize - 1 - move.y)

  // Moving in the center during endgame is usually wrong
  if (distFromEdge > boardSize * 0.35) {
    return { good: false, reason: '收官阶段应在边界行棋，走中腹价值较小' }
  }

  return { good: true, reason: '' }
}

function generateSummary(
  weaknesses: Weakness[],
  strengths: Set<string>,
  grade: string,
  playerColor: Player
): string {
  const colorLabel = playerColor === 'black' ? '黑' : '白'
  const parts: string[] = []

  parts.push(`本局你执${colorLabel}，整体评价为 ${grade} 级。`)

  if (weaknesses.length === 0) {
    parts.push('没有发现明显的弱点，表现不错！')
  } else {
    const topWeaknesses = weaknesses.slice(0, 3)
    parts.push(`主要弱点集中在：${topWeaknesses.map(w => w.label).join('、')}。`)

    if (weaknesses.find(w => w.category === 'opening')) {
      parts.push('建议多学习常见布局定式。')
    }
    if (weaknesses.find(w => w.category === 'capture')) {
      parts.push('计算力需要加强，多做手筋和对杀题。')
    }
    if (weaknesses.find(w => w.category === 'influence')) {
      parts.push('大局观需要提升，注意全局平衡。')
    }
    if (weaknesses.find(w => w.category === 'endgame')) {
      parts.push('收官计算需要练习，注意官子大小的判断。')
    }
  }

  if (strengths.size > 0) {
    parts.push(`你的优势：${Array.from(strengths).join('、')}。`)
  }

  return parts.join('')
}
