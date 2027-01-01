import type { CellValue, Move, Player, Point } from '@/types/game'

export interface SetupNode {
  afterMove: number
  points: (Point & { value: CellValue })[]
  player?: Player
}

export interface RecordSetup {
  setup?: SetupNode[]
  handicap?: number
}

export interface SGFGameInfo extends RecordSetup {
  boardSize: number
  komi: number
  rules: string
  blackPlayer?: string
  whitePlayer?: string
  result?: string
  date?: string
}

export interface ParsedMove extends Move {
  moveNumber: number
}

type NodeProperties = Record<string, string[]>

// An SGF tree is a sequence of nodes followed by zero or more variations.
// Walk it iteratively so deeply nested files cannot exhaust the call stack.
// Only the first variation at each fork belongs to the main line.
function readMainLine(input: string): NodeProperties[] {
  const nodes: NodeProperties[] = []
  let pos = 0
  const stack: { main: boolean; hasNode: boolean; branched: boolean }[] = []

  function skipSpace() {
    while (pos < input.length && /\s/.test(input[pos])) pos++
  }

  function readValue() {
    pos++ // opening bracket
    let value = ''
    while (pos < input.length) {
      const ch = input[pos++]
      if (ch === ']') return value
      if (ch !== '\\') {
        value += ch
        continue
      }
      const escaped = input[pos++]
      if (escaped === '\r' && input[pos] === '\n') pos++
      if (escaped !== '\n' && escaped !== '\r') value += escaped
    }
    throw new Error('SGF 属性缺少结束括号')
  }

  skipSpace()
  while (pos < input.length) {
    const tree = stack[stack.length - 1]
    const ch = input[pos++]
    if (ch === '(') {
      if (tree && !tree.hasNode) throw new Error('SGF 分支缺少父节点')
      const main = tree ? tree.main && !tree.branched : nodes.length === 0
      if (tree) tree.branched = true
      stack.push({ main, hasNode: false, branched: false })
    } else if (ch === ')' && tree?.hasNode) {
      stack.pop()
    } else if (ch === ';' && tree && !tree.branched) {
      tree.hasNode = true
      const props: NodeProperties = {}
      skipSpace()
      while (pos < input.length && /[A-Z]/.test(input[pos])) {
        const start = pos
        while (pos < input.length && /[A-Z]/.test(input[pos])) pos++
        const key = input.slice(start, pos)
        skipSpace()
        if (input[pos] !== '[' || props[key]) throw new Error('SGF 属性格式错误')
        const values: string[] = []
        while (input[pos] === '[') {
          values.push(readValue())
          skipSpace()
        }
        props[key] = values
      }
      if (tree.main) nodes.push(props)
    } else {
      throw new Error('SGF 节点格式错误')
    }
    skipSpace()
  }
  if (stack.length || !nodes.length) throw new Error('SGF 棋谱不完整')
  return nodes
}

const setupProperties = [['AB', 1], ['AW', 2], ['AE', 0]] as const

function readSetup(props: NodeProperties, afterMove: number, size: number): SetupNode {
  if (props.B || props.W) throw new Error('SGF 同一节点不能同时摆子和落子')
  const node: SetupNode = { afterMove, points: [] }
  if (props.PL) {
    const player = props.PL[0].trim()
    if (props.PL.length !== 1 || !['B', 'W'].includes(player)) throw new Error('SGF 行棋方无效')
    node.player = player === 'B' ? 'black' : 'white'
  }
  const seen = new Set<number>()
  for (const [key, value] of setupProperties) {
    for (const range of props[key] ?? []) {
      const coords = range.trim().split(':')
      const first = sgfCoordinateToPoint(coords[0], size)
      const last = sgfCoordinateToPoint(coords[1] ?? coords[0], size)
      if (coords.length > 2 || first.x > last.x || first.y > last.y) throw new Error('SGF 摆子范围无效')
      for (let y = first.y; y <= last.y; y++) {
        for (let x = first.x; x <= last.x; x++) {
          const id = y * size + x
          if (seen.has(id)) throw new Error('SGF 同一节点的摆子坐标重复')
          seen.add(id)
          node.points.push({ x, y, value })
        }
      }
    }
  }
  return node
}

export function parseSGF(sgfContent: string): {
  moves: ParsedMove[]
  gameInfo: SGFGameInfo
} {
  const nodes = readMainLine(sgfContent)
  const root = nodes[0]
  const boardSize = Number(root.SZ?.[0] ?? 19)
  const komi = Number(root.KM?.[0] ?? 7.5)
  if (!Number.isInteger(boardSize) || boardSize < 2 || boardSize > 26 || !Number.isFinite(komi)) {
    throw new Error('SGF 棋盘大小或贴目无效')
  }
  const gameInfo: SGFGameInfo = {
    boardSize, komi,
    rules: root.RU?.[0].trim().toLowerCase() || 'chinese',
    blackPlayer: root.PB?.[0],
    whitePlayer: root.PW?.[0],
    result: root.RE?.[0],
    date: root.DT?.[0],
  }
  if (root.HA) {
    const handicap = Number(root.HA[0])
    if (root.HA.length !== 1 || !Number.isInteger(handicap) || handicap < 0 || handicap > boardSize ** 2) {
      throw new Error('SGF 让子数无效')
    }
    gameInfo.handicap = handicap
  }
  let expandedPoints = 0
  const moves: ParsedMove[] = []
  for (const props of nodes) {
    if (props.AB || props.AW || props.AE || props.PL) {
      const node = readSetup(props, moves.length, boardSize)
      expandedPoints += node.points.length
      if (expandedPoints > 50000) throw new Error('SGF 摆子数量超出限制')
      gameInfo.setup ??= []
      gameInfo.setup.push(node)
    }
    const values = props.B ?? props.W
    if (!values) continue
    if ((props.B && props.W) || values.length !== 1) throw new Error('SGF 单个节点只能有一手棋')
    const coord = values[0].trim()
    const pass = coord === '' || (coord === 'tt' && boardSize <= 19)
    const point = pass ? { x: -1, y: -1 } : sgfCoordinateToPoint(coord, boardSize)
    moves.push({
      ...point,
      color: props.B ? 'black' : 'white',
      moveNumber: moves.length + 1,
      timestamp: Date.now(),
    })
  }
  return { moves, gameInfo }
}

function escapeValue(value: string): string {
  return value.replace(/[\\\]]/g, '\\$&')
}

/**
 * 将SGF坐标转换为x,y坐标
 * SGF使用字母表示坐标: a=0, b=1, ..., s=18 (19路棋盘)
 */
function sgfCoordinateToPoint(coord: string, boardSize: number): { x: number; y: number } {
  if (coord.length !== 2) {
    throw new Error(`无效的SGF坐标: ${coord}`)
  }

  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const x = letters.indexOf(coord[0].toLowerCase())
  const y = letters.indexOf(coord[1].toLowerCase())

  if (x < 0 || x >= boardSize || y < 0 || y >= boardSize) {
    throw new Error(`坐标超出棋盘范围: ${coord}`)
  }

  return { x, y }
}

/**
 * 将x,y坐标转换为SGF坐标
 */
function pointToSGFCoordinate(x: number, y: number): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  return letters[x] + letters[y]
}

/**
 * 从对局数据生成SGF内容
 */
export function generateSGF(
  moves: Move[],
  gameInfo: SGFGameInfo
): string {
  let sgf = '(;GM[1]FF[4]' // Go game, SGF version 4
  
  // 添加游戏信息
  sgf += `SZ[${gameInfo.boardSize}]`
  sgf += `KM[${gameInfo.komi}]`
  sgf += `RU[${escapeValue(gameInfo.rules)}]`
  
  if (gameInfo.blackPlayer) {
    sgf += `PB[${escapeValue(gameInfo.blackPlayer)}]`
  }
  if (gameInfo.whitePlayer) {
    sgf += `PW[${escapeValue(gameInfo.whitePlayer)}]`
  }
  if (gameInfo.result) {
    sgf += `RE[${escapeValue(gameInfo.result)}]`
  }
  
  sgf += `DT[${new Date().toISOString().split('T')[0]}]`
  sgf += 'AP[Go Sensei AI:1.0]'
  
  if (gameInfo.handicap != null) sgf += `HA[${gameInfo.handicap}]`
  const setup = gameInfo.setup ?? []
  let cursor = 0
  function writeSetup(afterMove: number) {
    while (setup[cursor]?.afterMove === afterMove) {
      if (afterMove || cursor) sgf += ';'
      const { points, player } = setup[cursor++]
      for (const [key, value] of setupProperties) {
        const matching = points.filter(p => p.value === value)
        if (matching.length) {
          sgf += key + matching.map(p => `[${pointToSGFCoordinate(p.x, p.y)}]`).join('')
        }
      }
      if (player) sgf += player === 'black' ? 'PL[B]' : 'PL[W]'
    }
  }

  writeSetup(0)
  moves.forEach((move, index) => {
    const coord = move.x === -1 && move.y === -1 ? '' : pointToSGFCoordinate(move.x, move.y)
    if (move.color === 'black') {
      sgf += `;B[${coord}]`
    } else {
      sgf += `;W[${coord}]`
    }
    writeSetup(index + 1)
  })
  
  sgf += ')'
  
  return sgf
}

/**
 * 从文件读取SGF
 */
export async function readSGFFromFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      resolve(content)
    }
    reader.onerror = () => reject(new Error('文件读取失败'))
    reader.readAsText(file)
  })
}

/**
 * 下载SGF文件
 */
export function downloadSGF(sgfContent: string, filename: string = 'game.sgf') {
  const blob = new Blob([sgfContent], { type: 'application/x-go-sgf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
