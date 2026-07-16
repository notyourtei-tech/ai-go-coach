/**
 * 死活 / 「块是死是活」学习模型（推理侧）
 * ---------------------------------------------------------------
 * 设计哲学（与用户诉求一致）：
 *   不再用「写死的战术规则」（如「对方叫吃就提 / 我方叫吃就救 /
 *   死征判定」等硬编码 if），而是让 AI **靠学到的判断力** 知道一块棋
 *   死活——就像人类棋手读棋形一样。
 *
 * 做法：把每个棋块编码成定长特征（气数、眼数、是否边角、被对方包围
 * 程度、块大小…），用逻辑回归学一个线性模型：P(这块棋活) = sigmoid(w·f)。
 * 标签来自仓库已有的「真·死活求解器」(solver.ts 的极小化极大搜索) 在
 * 2.5 万职业棋谱上标注的「活/死」结论 —— 相当于把海量死活题（tsumego）
 * 喂给 AI，让它自己归纳出判断力，而非我们替它写规则。
 *
 * 推理时提供两个核心量：
 *   - netAliveStones(board, color)：盘面某色「被认为活着」的棋子总数
 *     （死块按 ~0 计），用于终局价值评估（死块不计入目数）。
 *   - lifeDeathDelta(board, move, color)：落该手后「我方净活子 − 对方净活子」
 *     的变化，作为候选着法的学习化战术分（救大龙 / 杀对方大块 → 大涨）。
 *
 * 无模型（未训练 / 隐私模式）时所有函数返回 0，引擎自动降级为
 * 启发式 + 随机 playout，绝不报错或卡死。
 */
import { CellValue, Player, Point } from '@/types/game'
import { GoRules } from './rules'
import { getAllGroups, countEyes, type GroupInfo } from './solver'
import { sigmoid } from './policy-features'

/** 特征维度（含 bias=1 的第 0 维）。改这里必须同步训练脚本。 */
export const LD_DIM = 13

export interface LifeDeathModel {
  dim: number
  weights: number[]
  trainedGroups?: number
  version?: number
}

let model: LifeDeathModel | null = null
let loading: Promise<void> | null = null

export function getLifeDeathModel(): LifeDeathModel | null {
  return model
}
export function hasLifeDeathModel(): boolean {
  return model !== null && model.dim === LD_DIM
}
/** 仅供测试/基准注入模型。 */
export function setLifeDeathModel(m: LifeDeathModel | null): void {
  model = m
  loading = null
}

/**
 * 载入死活模型（幂等）。仅应在浏览器 Worker / 客户端调用。
 * 与策略模型同域静态托管于 /ai/life-death-model.json。
 */
export function loadLifeDeathModel(): Promise<void> | null {
  if (model || loading) return loading
  if (typeof fetch !== 'function') return null
  loading = (async () => {
    try {
      const res = await fetch('/ai/life-death-model.json')
      if (!res.ok) return
      const j = (await res.json()) as Partial<LifeDeathModel>
      if (j && Array.isArray(j.weights) && j.dim === LD_DIM) {
        model = {
          dim: j.dim,
          weights: j.weights,
          trainedGroups: j.trainedGroups,
          version: j.version,
        }
      }
    } catch {
      // 静默降级
    }
  })()
  return loading
}

const inB = (x: number, y: number, size: number) => x >= 0 && y >= 0 && x < size && y < size

/** 把单个棋块编码为特征向量（第 0 维恒为 1，截距）。 */
export function extractLifeDeathFeatures(
  board: CellValue[][],
  g: GroupInfo,
  color: CellValue,
): number[] {
  const size = board.length
  const f = new Array<number>(LD_DIM).fill(0)
  f[0] = 1 // bias
  const n = g.stones.length
  const eyes = countEyes(board, g)

  // 特征 1：块大小（对数，压缩到 ~0..1）
  f[1] = Math.log2(n + 1) / 5
  // 特征 2：气数（截断到 10）
  f[2] = Math.min(g.libertyCount, 10) / 10
  // 特征 3/4：恰 1 气 / 恰 2 气（叫吃 / 紧气）
  f[3] = g.libertyCount === 1 ? 1 : 0
  f[4] = g.libertyCount === 2 ? 1 : 0
  // 特征 5：眼数（≥2 眼即活）
  f[5] = Math.min(eyes, 2) / 2
  // 特征 6/7：是否触边 / 是否处角（边角块眼位更易做活）
  let edge = 0
  let corner = 0
  for (const s of g.stones) {
    if (s.x === 0 || s.y === 0 || s.x === size - 1 || s.y === size - 1) edge = 1
    if ((s.x <= 1 && s.y <= 1) || (s.x <= 1 && s.y >= size - 2) ||
        (s.x >= size - 2 && s.y <= 1) || (s.x >= size - 2 && s.y >= size - 2)) corner = 1
  }
  f[6] = edge
  f[7] = corner
  // 特征 8：被对方包围程度（正交邻点中对方占比，越高越危险）
  let oppNeighbor = 0
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
  for (const s of g.stones) {
    for (const [dx, dy] of dirs) {
      const nx = s.x + dx
      const ny = s.y + dy
      if (inB(nx, ny, size) && board[ny][nx] === (color === 1 ? 2 : 1)) oppNeighbor++
    }
  }
  f[8] = Math.min(oppNeighbor / (n * 4 + 1), 1)
  // 特征 9：1 气且无眼 → 基本死（强死信号）
  f[9] = g.libertyCount <= 2 && eyes === 0 ? 1 : 0
  // 特征 10：有眼且气 ≥3 → 基本活（强活信号）
  f[10] = eyes >= 1 && g.libertyCount >= 3 ? 1 : 0
  // 特征 11：块很大（≥8 子）→ 通常已生根，偏活
  f[11] = n >= 8 ? 1 : 0
  // 特征 12：被点眼风险——对方气点很少且眼=0
  f[12] = g.libertyCount <= 3 && eyes === 0 ? 1 : 0
  return f
}

/** 预测某块「活着」的概率 [0,1]。无模型返回 0.5（中性）。 */
export function predictAlive(board: CellValue[][], g: GroupInfo, color: CellValue): number {
  const m = model
  if (!m || m.dim !== LD_DIM) return 0.5
  const f = extractLifeDeathFeatures(board, g, color)
  let z = 0
  for (let i = 0; i < LD_DIM; i++) z += m.weights[i] * f[i]
  return sigmoid(z)
}

/** 盘面某色「净活子数」：每块按 子数 × P(活) 累加；死块≈0。 */
export function netAliveStones(board: CellValue[][], color: CellValue): number {
  const groups = getAllGroups(board)
  let total = 0
  for (const g of groups) {
    if (g.color === color) total += g.stones.length * predictAlive(board, g, color)
  }
  return total
}

/**
 * 落子 (x,y) 后「我方净活子 − 对方净活子」相对落子前的变化。
 * 正值 = 该手让己方更活 / 对方更死（救大龙、杀对方大块都会大涨）。
 * 无模型或非法手返回 0。O(局部棋盘扫描)，每候选调用一次足够快。
 */
export function lifeDeathDelta(
  board: CellValue[][],
  x: number,
  y: number,
  color: Player,
  koPoint: Point | null,
): number {
  const colorNum: CellValue = color === 'black' ? 1 : 2
  const oppNum: CellValue = color === 'black' ? 2 : 1
  const before = netAliveStones(board, colorNum) - netAliveStones(board, oppNum)

  const r = new GoRules(board.length)
  r.restoreBoard(board.map((row) => [...row]), koPoint)
  if (!r.isValidMove(x, y, color)) return 0
  r.placeStone(x, y, color)
  const after = r.getBoard()
  const afterNet = netAliveStones(after, colorNum) - netAliveStones(after, oppNum)
  return afterNet - before
}

/** 按色统计「净活子」与「总子」，供终局价值评估做死活修正。无模型时退回无修正。 */
export function netAliveByColor(board: CellValue[][]): {
  blackAlive: number
  whiteAlive: number
  blackTotal: number
  whiteTotal: number
} {
  if (!hasLifeDeathModel()) {
    let bt = 0
    let wt = 0
    for (const row of board) for (const v of row) {
      if (v === 1) bt++
      else if (v === 2) wt++
    }
    return { blackAlive: bt, whiteAlive: wt, blackTotal: bt, whiteTotal: wt }
  }
  const groups = getAllGroups(board)
  let ba = 0
  let wa = 0
  let bt = 0
  let wt = 0
  for (const g of groups) {
    const n = g.stones.length
    if (g.color === 1) {
      bt += n
      ba += n * predictAlive(board, g, 1)
    } else {
      wt += n
      wa += n * predictAlive(board, g, 2)
    }
  }
  return { blackAlive: ba, whiteAlive: wa, blackTotal: bt, whiteTotal: wt }
}
