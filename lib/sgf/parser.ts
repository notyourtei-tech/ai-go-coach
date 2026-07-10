import { Move } from '@/types/game'

export interface SGFGameInfo {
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

interface SGFNode {
  properties: Record<string, string[]>
  children?: SGFNode[]
}

/**
 * 解析SGF文件内容
 */
export function parseSGF(sgfContent: string): {
  moves: ParsedMove[]
  gameInfo: SGFGameInfo
} {
  try {
    const tree = parseSGFString(sgfContent)
    if (!tree) {
      throw new Error('Failed to parse SGF')
    }
    const moves: ParsedMove[] = []
    
    // 提取游戏信息
    const rootProperties = tree.properties
    const gameInfo: SGFGameInfo = {
      boardSize: parseInt(rootProperties.SZ?.[0] || '19'),
      komi: parseFloat(rootProperties.KM?.[0] || '7.5'),
      rules: rootProperties.RU?.[0] || 'chinese',
      blackPlayer: rootProperties.PB?.[0],
      whitePlayer: rootProperties.PW?.[0],
      result: rootProperties.RE?.[0],
      date: rootProperties.DT?.[0]
    }

    // 遍历节点提取落子 (follow main line, skip variations)
    let currentNode: SGFNode | null = tree
    let moveNumber = 1

    while (currentNode) {
      const properties = currentNode.properties
      
      if (properties.B && properties.B[0]) {
        const coord = properties.B[0]
        if (coord !== '') {
          const point = sgfCoordinateToPoint(coord, gameInfo.boardSize)
          moves.push({
            x: point.x,
            y: point.y,
            color: 'black',
            moveNumber,
            timestamp: Date.now()
          })
          moveNumber++
        }
      } else if (properties.W && properties.W[0]) {
        const coord = properties.W[0]
        if (coord !== '') {
          const point = sgfCoordinateToPoint(coord, gameInfo.boardSize)
          moves.push({
            x: point.x,
            y: point.y,
            color: 'white',
            moveNumber,
            timestamp: Date.now()
          })
          moveNumber++
        }
      }

      // Follow main line (first child) — skip variations
      currentNode = currentNode.children && currentNode.children.length > 0 
        ? currentNode.children[0] 
        : null
    }

    return { moves, gameInfo }
  } catch (error) {
    console.error('SGF解析错误:', error)
    throw new Error('SGF文件格式错误')
  }
}

/**
 * Lightweight SGF parser (avoids @sabaki/sgf which requires Node.js fs)
 */
function parseSGFString(content: string): SGFNode | null {
  content = content.trim()
  if (!content.startsWith('(')) return null

  let pos = 1

  function parseNode(): SGFNode {
    const node: SGFNode = { properties: {} }
    
    while (pos < content.length && content[pos] !== '(' && content[pos] !== ';') {
      pos++
    }
    
    if (pos < content.length && content[pos] === ';') {
      pos++
      
      while (pos < content.length && content[pos] !== ';' && content[pos] !== '(' && content[pos] !== ')') {
        const propMatch = content.slice(pos).match(/^([A-Z]+)\[/)
        if (!propMatch) break
        
        const propName = propMatch[1]
        pos += propName.length
        
        const values: string[] = []
        while (pos < content.length && content[pos] === '[') {
          pos++
          let value = ''
          while (pos < content.length && content[pos] !== ']') {
            if (content[pos] === '\\') {
              pos++
              if (pos < content.length) {
                value += content[pos]
              }
            } else {
              value += content[pos]
            }
            pos++
          }
          if (pos < content.length) pos++
          values.push(value)
        }
        
        node.properties[propName] = values
      }
    }
    
    node.children = []
    while (pos < content.length && content[pos] === '(') {
      pos++
      const child = parseNode()
      node.children.push(child)
    }
    
    if (pos < content.length && content[pos] === ')') {
      pos++
    }
    
    return node
  }

  const root = parseNode()
  return root.children && root.children.length > 0 ? root.children[0] : root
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
  gameInfo: {
    boardSize: number
    komi: number
    rules: string
    blackPlayer?: string
    whitePlayer?: string
    result?: string
  }
): string {
  let sgf = '(;GM[1]FF[4]' // Go game, SGF version 4
  
  // 添加游戏信息
  sgf += `SZ[${gameInfo.boardSize}]`
  sgf += `KM[${gameInfo.komi}]`
  sgf += `RU[${gameInfo.rules}]`
  
  if (gameInfo.blackPlayer) {
    sgf += `PB[${gameInfo.blackPlayer}]`
  }
  if (gameInfo.whitePlayer) {
    sgf += `PW[${gameInfo.whitePlayer}]`
  }
  if (gameInfo.result) {
    sgf += `RE[${gameInfo.result}]`
  }
  
  sgf += `DT[${new Date().toISOString().split('T')[0]}]`
  sgf += 'AP[Go Sensei AI:1.0]'
  
  // 添加落子
  moves.forEach((move) => {
    const coord = pointToSGFCoordinate(move.x, move.y)
    if (move.color === 'black') {
      sgf += `;B[${coord}]`
    } else {
      sgf += `;W[${coord}]`
    }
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
