import { Player, CellValue, Point } from '@/types/game'
import { GoRules } from './rules'

/**
 * 边角实利 / 势力评估（board-eval）
 * ---------------------------------------------------------------
 * 之前的"利益判断"只靠距离模板（distEdge / distFromCorner）——
 * 即在边/角上就加分，完全不看实际盘面：哪条边被对方围成大空、
 * 哪条边己方该拆边成空、哪个角还空着、对方厚势在哪。
 * 本模块用"势力影响图"根据真实棋子分布评估每个边角点的实际利益，
 * 让 AI 真正"根据实际的边角判断利益"：侵消对方大空、巩固己方边空、
 * 抢占空角、在双方势力交界（必争之点）行棋。
 */

const distEdgeOf = (x: number, y: number, size: number) =>
  Math.min(x, y, size - 1 - x, size - 1 - y)

/**
 * 势力影响图：每个空点累加"周围己方/对方棋子的衰减影响"的净值。
 * 正值 = 倾向我方；负值 = 倾向对方。是判断边角归属与利益的基础。
 * 只对空点辐射（势力 = 空点的归属倾向），O(size² · radius²)，每步一次足够快。
 */
export function influenceMap(
  board: CellValue[][],
  size: number,
  color: Player,
  radius = 4,
): number[][] {
  const my: CellValue = color === 'black' ? 1 : 2
  const opp: CellValue = my === 1 ? 2 : 1
  const map = Array.from({ length: size }, () => Array<number>(size).fill(0))

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = board[y][x]
      if (c === 0) continue
      const sign = c === my ? 1 : c === opp ? -1 : 0
      if (sign === 0) continue
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
          if (board[ny][nx] !== 0) continue // 只辐射到空点
          const d = Math.abs(dx) + Math.abs(dy)
          if (d > radius) continue
          map[ny][nx] += sign * ((radius + 1 - d) / (radius + 1))
        }
      }
    }
  }
  return map
}

/** 某空点 (x,y) 的"边角国家利益"：综合位置与势力争夺。供候选挑选（每步一次）。 */
function regionValue(
  board: CellValue[][],
  size: number,
  x: number,
  y: number,
  color: Player,
  inf: number[][],
): number {
  const de = distEdgeOf(x, y, size)
  const net = inf[y][x] // 我方为正、对方为负
  const colorNum: CellValue = color === 'black' ? 1 : 2
  const oppNum: CellValue = colorNum === 1 ? 2 : 1

  // 位置基础：三/四线（de=2/3）价值最高，一二线低效。
  let v = de <= 1 ? 4 : de === 2 ? 13 : de === 3 ? 8 : 0

  // 势力争夺：绝对值越大，此点越关键（成空 / 破空 / 定型）。
  v += Math.min(Math.abs(net), 8) * 2.0

  // 局部己方/对方子统计：判定必争点、需侵消的对方厚势、需巩固的己方边空。
  let my = 0
  let opp = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      const c = board[ny][nx]
      if (c === colorNum) my++
      else if (c === oppNum) opp++
    }
  }
  const contest = Math.min(my, opp)
  v += contest * 2.5 // 双方势力交界的边角 = 必争之点
  if (opp > my && opp >= 2) v += (opp - my) * 1.5 // 对方厚势 → 我方打入/侵消
  if (my > opp && my >= 2) v += (my - opp) * 0.8 // 己方厚且边空 → 巩固/拆边

  // 中腹大场：net≈0 但处于双方势力交界（消长点）。
  if (de >= 4 && my > 0 && opp > 0) v += 12

  return v
}

/**
 * 返回当前局面下"边角国家利益最高的若干候选点"（按价值降序）。
 * 让 AI 在脱先/中盘也能判断：该侵消哪条对方大空、巩固哪条己方边空、
 * 抢占哪个空角、在双方势力交界何处行棋。每步调用一次，性能可控。
 */
export function getSideValueMoves(
  board: CellValue[][],
  size: number,
  color: Player,
  koPoint: Point | null,
  count = 6,
): Point[] {
  const inf = influenceMap(board, size, color, 4)
  const rules = new GoRules(size)
  rules.restoreBoard(board.map((r) => [...r]), koPoint)

  const scored: { p: Point; v: number }[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== 0) continue
      if (!rules.isValidMove(x, y, color)) continue
      scored.push({ p: { x, y }, v: regionValue(board, size, x, y, color, inf) })
    }
  }
  scored.sort((a, b) => b.v - a.v)
  return scored.slice(0, count).map((s) => s.p)
}

/**
 * 局部边角利益（供 playout 随机采样时启发，O(局部) 不查全局图）。
 * 仅对边角位置有意义；中腹返回 0，由全局候选引导。
 */
export function localEdgeValue(
  board: CellValue[][],
  size: number,
  x: number,
  y: number,
  color: Player,
): number {
  const de = distEdgeOf(x, y, size)
  if (de > 3) return 0
  const colorNum: CellValue = color === 'black' ? 1 : 2
  const oppNum: CellValue = colorNum === 1 ? 2 : 1

  let my = 0
  let opp = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      const c = board[ny][nx]
      if (c === colorNum) my++
      else if (c === oppNum) opp++
    }
  }

  let v = de <= 1 ? 4 : de === 2 ? 10 : 6
  const contest = Math.min(my, opp)
  v += contest * 3 // 边角必争点
  if (opp > my && opp >= 2) v += (opp - my) * 2 // 对方厚势 → 打入/侵消
  if (my > opp && my >= 2) v += (my - opp) * 1 // 己方厚 → 巩固
  return v
}
