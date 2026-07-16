/**
 * 策略特征提取（监督学习策略网络 / Policy Network 的「浅层」实现）
 * ---------------------------------------------------------------
 * 这是照搬 AlphaGo 第一步「SL policy」的思路，但用 CPU 友好的
 * 线性模型替代神经网络：把每个候选点的局部盘面编码成定长特征向量，
 * 训练时学一个权重 w，使 P(职业会下这手) = sigmoid(w·features)。
 *
 * 设计要点（性能）：
 *   - 全部特征都是 O(局部 8 邻域) 计算，绝不扫描整盘 / 复制棋盘，
 *     因此无论是 rankMoves 的候选预排序，还是 playout 的逐手引导都足够快。
 *   - 唯一稍重的「吃子/叫吃」特征用**有上限的局部组扫描**（组过大则跳过），
 *     且仅在 includeAtari=true（候选预排序、训练）时计算；playout 引导用
 *     includeAtari=false 的纯轻量特征，保证不拖慢。
 *   - 训练与推理共用本文件，避免特征漂移。
 */
import type { CellValue, Player, Point } from '@/types/game'

/** 特征维度（含 bias=1 恒为 1 的第 0 维）。改这里必须同步训练脚本。 */
export const FEATURE_DIM = 22

const DIRS: [number, number][] = [
  [0, -1], [1, 0], [0, 1], [-1, 0], // 正交
  [-1, -1], [1, -1], [1, 1], [-1, 1], // 对角
]

interface GroupInfo {
  liberties: number
  size: number
  libPoint: Point | null
}

/** 有上限的组扫描：返回 (气数, 棋子数, 唯一气点)。组超过 cap 则视为"太大"返回 liberties=-1。 */
function groupInfo(
  board: CellValue[][],
  sx: number,
  sy: number,
  color: CellValue,
  size: number,
  cap = 24,
): GroupInfo {
  const visited = new Set<number>()
  const stack: [number, number][] = [[sx, sy]]
  visited.add(sy * size + sx)
  let count = 0
  const libs = new Set<number>()
  let tooBig = false
  while (stack.length) {
    const [cx, cy] = stack.pop()!
    count++
    if (count > cap) { tooBig = true; break }
    for (const [dx, dy] of DIRS.slice(0, 4)) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      const v = board[ny][nx]
      if (v === 0) libs.add(ny * size + nx)
      else if (v === color && !visited.has(ny * size + nx)) {
        visited.add(ny * size + nx)
        stack.push([nx, ny])
      }
    }
  }
  if (tooBig) return { liberties: -1, size: count, libPoint: null }
  let libPoint: Point | null = null
  if (libs.size === 1) {
    const k = libs.values().next().value!
    libPoint = { x: k % size, y: Math.floor(k / size) }
  }
  return { liberties: libs.size, size: count, libPoint }
}

/**
 * 提取候选点 (x,y)（假设为空、合法）的策略特征。
 * @param includeAtari 是否计算吃子/叫吃特征（较重）。playout 引导传 false。
 * @returns 长度 FEATURE_DIM 的特征向量，第 0 维恒为 1（截距）。
 */
export function extractPolicyFeatures(
  board: CellValue[][],
  x: number,
  y: number,
  color: Player,
  size: number,
  lastMove: Point | null,
  includeAtari = false,
): number[] {
  const my: CellValue = color === 'black' ? 1 : 2
  const opp: CellValue = my === 1 ? 2 : 1
  const f = new Array<number>(FEATURE_DIM).fill(0)
  f[0] = 1 // bias

  const ortho: number[] = []
  const diag: number[] = []
  let offboardOrtho = 0
  let cornerSides = 0
  // 记录两条垂直边是否越界，用于 isCorner
  let offTop = false, offBottom = false, offLeft = false, offRight = false

  const sample = (dx: number, dy: number): number => {
    const nx = x + dx
    const ny = y + dy
    if (nx < 0 || nx >= size || ny < 0 || ny >= size) return -2 // wall 哨兵
    const v = board[ny][nx]
    if (v === my) return 1
    if (v === opp) return -1
    return 0
  }

  const o = [
    sample(0, -1), sample(1, 0), sample(0, 1), sample(-1, 0),
  ]
  const d = [
    sample(-1, -1), sample(1, -1), sample(1, 1), sample(-1, 1),
  ]
  for (let i = 0; i < 4; i++) {
    if (o[i] === -2) { offboardOrtho++; if (i === 0) offTop = true; if (i === 1) offRight = true; if (i === 2) offBottom = true; if (i === 3) offLeft = true }
    if (d[i] === -2) { /* diag wall */ }
  }
  if (offTop && offLeft) cornerSides++
  if (offTop && offRight) cornerSides++
  if (offBottom && offLeft) cornerSides++
  if (offBottom && offRight) cornerSides++

  for (let i = 0; i < 4; i++) {
    ortho[i] = o[i] === -2 ? 0 : o[i]
    diag[i] = d[i] === -2 ? 0 : d[i]
    f[1 + i] = ortho[i]
    f[5 + i] = diag[i]
  }

  const adjOwn = ortho.filter((v) => v === 1).length / 4
  const adjOpp = ortho.filter((v) => v === -1).length / 4
  const contactOpp = ortho.some((v) => v === -1) ? 1 : 0
  const emptyOrtho = ortho.filter((v) => v === 0).length / 4
  const emptyDiag = diag.filter((v) => v === 0).length / 4
  const eyeLike = (ortho.concat(diag).filter((v) => v === 1).length +
    (offboardOrtho /* wall counts like own for eye */)) / 8

  const distEdge = Math.min(x, y, size - 1 - x, size - 1 - y)
  const half = (size - 1) / 2
  const distEdgeN = half > 0 ? distEdge / half : 0
  const lineClass = distEdge === 0 ? 0 : distEdge === 1 ? 1 : distEdge === 2 ? 2 : 3

  let distLast = 1
  if (lastMove) {
    distLast = Math.max(Math.abs(x - lastMove.x), Math.abs(y - lastMove.y)) / size
  }

  const ownLibProxy = (emptyOrtho * 1 + emptyDiag * 0.5) / (1 + 0.5)

  f[9] = adjOwn
  f[10] = adjOpp
  f[11] = contactOpp
  f[12] = emptyOrtho
  f[13] = emptyDiag
  f[14] = offboardOrtho > 0 ? 1 : 0
  f[15] = cornerSides > 0 ? 1 : 0
  f[16] = distEdgeN
  f[17] = lineClass / 3
  f[18] = distLast
  f[19] = eyeLike
  f[21] = ownLibProxy

  // 吃子 / 叫吃（有上限组扫描，仅 includeAtari 时）
  let atari = 0
  if (includeAtari) {
    let captured = false
    let atariFlag = false
    for (const [dx, dy] of DIRS.slice(0, 4)) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (board[ny][nx] !== opp) continue
      const info = groupInfo(board, nx, ny, opp, size, 24)
      if (info.liberties === 1) {
        if (info.libPoint && info.libPoint.x === x && info.libPoint.y === y) captured = true
        else atariFlag = true
      }
    }
    atari = captured ? 1 : atariFlag ? 0.5 : 0
  }
  f[20] = atari

  return f
}

/** 逻辑回归激活函数。 */
export function sigmoid(z: number): number {
  if (z <= -30) return 0
  if (z >= 30) return 1
  return 1 / (1 + Math.exp(-z))
}
