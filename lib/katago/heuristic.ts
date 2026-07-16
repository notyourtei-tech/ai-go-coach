import { GoRules } from '@/lib/game/rules'
import type { CellValue, Player } from '@/types/game'
import type { MoveRec } from '@/lib/katago/engines'

/**
 * Instant heuristic move generator (no neural search).
 *
 * This is the safe default on CPU-only deployments where a real KataGo
 * search would block a request for minutes.  It is intentionally fast
 * but now includes *real* Go opening / tactics knowledge so it no longer
 * plays Gomoku-style symmetric star-point openings.
 */
export function genmoveHeuristic(
  boardSize: number,
  moves: MoveRec[],
  color: 'black' | 'white',
): { x: number; y: number } | 'pass' {
  const rules = new GoRules(boardSize)
  const board: CellValue[][] = Array.from({ length: boardSize }, () =>
    Array<CellValue>(boardSize).fill(0),
  )
  for (const m of moves) {
    if (m.x < 0) continue
    if (m.y >= 0 && m.y < boardSize && m.x >= 0 && m.x < boardSize) {
      board[m.y][m.x] = m.color === 'black' ? 1 : 2
    }
  }
  rules.loadState(board, null)

  const player: Player = color === 'black' ? 'black' : 'white'
  const colorNum: CellValue = color === 'black' ? 1 : 2
  const oppNum: CellValue = color === 'black' ? 2 : 1
  const stoneCount = moves.filter((m) => m.x >= 0).length
  const isOpening = stoneCount < 20
  const isMidgame = stoneCount < 120
  const center = (boardSize - 1) / 2

  // 记录每个象限是否已有子（避免四角对称星位）
  const quadrantHasStone = [false, false, false, false] // 左上,右上,左下,右下
  for (const m of moves) {
    if (m.x < 0) continue
    const qx = m.x < boardSize / 2 ? 0 : 1
    const qy = m.y >= boardSize / 2 ? 0 : 1 // y=size-1 是顶部
    quadrantHasStone[qx + qy * 2] = true
  }

  let best: { x: number; y: number; score: number } | null = null

  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) {
      if (board[y][x] !== 0) continue
      if (!rules.isValidMove(x, y, player)) continue

      let score = 0

      // ===== 1. 战术优先级（最高）=====
      const tempRules = new GoRules(boardSize)
      tempRules.loadState(board.map((r) => [...r]), null)
      const result = tempRules.placeStone(x, y, player)

      // 1a. 能提子 → 极高
      if (result.captured.length > 0) {
        score += result.captured.length * 300
      }

      // 1b. 打吃对方
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
      let atariOpp = 0
      for (const [dx, dy] of dirs) {
        const nx = x + dx
        const ny = y + dy
        if (
          nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize &&
          board[ny][nx] === oppNum
        ) {
          const libs = countLiberties(board, nx, ny, oppNum, boardSize)
          if (libs === 1) atariOpp++
        }
      }
      score += atariOpp * 150

      // 1c. 救自己的1气串
      let savedAtari = 0
      for (const [dx, dy] of dirs) {
        const nx = x + dx
        const ny = y + dy
        if (
          nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize &&
          board[ny][nx] === colorNum
        ) {
          const libsBefore = countLiberties(board, nx, ny, colorNum, boardSize)
          if (libsBefore === 1) {
            const afterBoard = board.map((r) => [...r])
            afterBoard[y][x] = colorNum
            for (const cap of result.captured) {
              afterBoard[cap.y][cap.x] = 0
            }
            const libsAfter = countLiberties(afterBoard, nx, ny, colorNum, boardSize)
            if (libsAfter > 1) savedAtari++
          }
        }
      }
      score += savedAtari * 200

      // ===== 2. 开局评估（围棋真实布局知识）=====
      if (isOpening) {
        const distEdge = Math.min(x, y, boardSize - 1 - x, boardSize - 1 - y)

        // 2a. 真实角上开局点（按19路坐标映射，小目/星位/三三/高目/目外）
        const openingScore = openingPointScore(x, y, boardSize)
        if (openingScore > 0) {
          score += openingScore * 2.5
        }

        // 2b. 空角优先——已有人落子的象限降低新角子价值（避免四角对称）
        const qx = x < boardSize / 2 ? 0 : 1
        const qy = y >= boardSize / 2 ? 0 : 1
        if (quadrantHasStone[qx + qy * 2]) {
          score -= 45
        }

        // 2c. 前10子不要天元（过早）
        const distCenter = Math.abs(x - center) + Math.abs(y - center)
        if (distCenter <= 2 && stoneCount < 10) {
          score -= 90
        }
        // 5-5 也偏早
        if (distCenter <= 4 && stoneCount < 6) {
          score -= 20
        }

        // 2d. 1线/2线在开局极低价值（除非战术需要已被上面覆盖）
        if (distEdge === 0) score -= 120
        if (distEdge === 1) score -= 60
      }

      // ===== 3. 中盘 / 收官 =====
      if (!isOpening) {
        // 3a. 连接己方（跳/拆也鼓励）
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue
            const nx = x + dx
            const ny = y + dy
            if (
              nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize &&
              board[ny][nx] === colorNum
            ) {
              const dist = Math.abs(dx) + Math.abs(dy)
              score += dist <= 2 ? 12 : 4
            }
          }
        }

        // 3b. 攻击对方弱子（气少）
        for (const [dx, dy] of dirs) {
          const nx = x + dx
          const ny = y + dy
          if (
            nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize &&
            board[ny][nx] === oppNum
          ) {
            const libs = countLiberties(board, nx, ny, oppNum, boardSize)
            if (libs <= 3) score += 40 / libs
          }
        }

        // 3c. 大场——空旷区域（简单领地潜力）
        let emptyNearby = 0
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (
              nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize &&
              board[ny][nx] === 0
            ) {
              emptyNearby++
            }
          }
        }
        score += emptyNearby * 0.4

        // 3d. 收官：1-2线价值提升（但只在残局）
        if (!isMidgame) {
          const distEdge = Math.min(x, y, boardSize - 1 - x, boardSize - 1 - y)
          if (distEdge <= 1) score += 30
          else if (distEdge === 2) score += 18
        }
      }

      // ===== 4. 全局惩罚 =====
      // 4a. 避免填自己的眼（4邻域全被自己包围或3邻+边界）
      let ownNeighbors = 0
      let boundaryNeighbors = 0
      for (const [dx, dy] of dirs) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || nx >= boardSize || ny < 0 || ny >= boardSize) {
          boundaryNeighbors++
        } else if (board[ny][nx] === colorNum) {
          ownNeighbors++
        }
      }
      if (ownNeighbors + boundaryNeighbors >= 4) {
        score -= 120
      }

      // 4b. 避免和同色子过密（开局>3颗在5x5范围内）
      if (isOpening) {
        let crowded = 0
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue
            const nx = x + dx
            const ny = y + dy
            if (
              nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize &&
              board[ny][nx] === colorNum
            ) {
              crowded++
            }
          }
        }
        if (crowded >= 3) score -= 35
      }

      // 4c. 小抖动打破确定性
      score += ((x * 31 + y * 17 + stoneCount * 7) % 13) * 0.3

      if (!best || score > best.score) {
        best = { x, y, score }
      }
    }
  }

  return best ? { x: best.x, y: best.y } : 'pass'
}

/* ---------- 辅助函数 ---------- */

/** 真实围棋角上开局点评分（19路映射到任意尺寸）。 */
function openingPointScore(x: number, y: number, size: number): number {
  // 以左上角为原型，其余三角镜像对称
  const mx = x < size / 2 ? x : size - 1 - x
  const my = y >= size / 2 ? size - 1 - y : y // 左下角镜像到左上角
  // 注意：y 坐标是从底部0到顶部size-1，所以"左上角"的棋子在 x小、y大
  // 但 my 已经把 y 映射到"离底边/顶边较近"的坐标
  const key = `${mx},${my}`
  const scoreMap: Record<string, number> = {
    '2,2': 90,   // 3-3
    '2,3': 100,  // 3-4 小目
    '3,2': 100,  // 4-3 小目
    '3,3': 85,   // 4-4 星位
    '2,4': 70,   // 3-5 目外
    '4,2': 70,   // 5-3 目外
    '3,4': 65,   // 4-5 高目
    '4,3': 65,   // 5-4 高目
    '4,4': 50,   // 5-5
    '1,2': 40,   // 2-3
    '2,1': 40,   // 3-2
  }
  return scoreMap[key] || 0
}

/** 数指定棋串的气（ liberties ）。 */
function countLiberties(
  board: CellValue[][],
  x: number,
  y: number,
  color: CellValue,
  size: number,
): number {
  const visited = new Set<string>()
  const liberties = new Set<string>()
  const stack = [[x, y]]
  while (stack.length) {
    const [cx, cy] = stack.pop()!
    const key = `${cx},${cy}`
    if (visited.has(key)) continue
    visited.add(key)
    for (const [dx, dy] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (board[ny][nx] === 0) {
        liberties.add(`${nx},${ny}`)
      } else if (board[ny][nx] === color) {
        stack.push([nx, ny])
      }
    }
  }
  return liberties.size
}
