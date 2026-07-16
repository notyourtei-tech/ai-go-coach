/**
 * 死活 / 官子 自动求解器（启发式 + 有界局部搜索）。
 *
 * 设计目标：在无法调用真实神经网络（本机无 KataGo 可执行文件）的前提下，
 * 提供一个「能用、可离线测试」的求解器：
 *  - 死活：识别棋块 → 真眼计数 → 有界极小化极大搜索给出攻防最佳手与结论
 *  - 官子：基于领地的「边界点」估值，给出优先收官次序
 *
 * 搜索有硬性节点上限与深度上限，保证任何输入都能快速返回（不会卡死）。
 */
import { CellValue, Player, Point } from '@/types/game'
import { GoRules } from '@/lib/game/rules'

const GTP = 'ABCDEFGHJKLMNOPQRST'

export function gtpCoord(x: number, y: number, size: number): string {
  return `${GTP[x]}${size - y}`
}

interface Keyed {
  x: number
  y: number
}

const key = (p: Keyed) => `${p.x},${p.y}`
const inBounds = (x: number, y: number, size: number) => x >= 0 && y >= 0 && x < size && y < size
const other = (c: CellValue): CellValue => (c === 1 ? 2 : 1)

export interface GroupInfo {
  color: CellValue
  stones: Point[]
  liberties: Point[]
  libertyCount: number
}

/** Flood-fill a group (stones of the same color connected orthogonally) + its liberties. */
export function getGroup(board: CellValue[][], x: number, y: number): GroupInfo | null {
  const size = board.length
  if (!inBounds(x, y, size)) return null
  const color = board[y][x]
  if (color === 0) return null
  const visited = new Set<string>()
  const stones: Point[] = []
  const libSet = new Set<string>()
  const liberties: Point[] = []
  const q: Keyed[] = [{ x, y }]
  visited.add(key({ x, y }))
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
  while (q.length) {
    const c = q.shift()!
    stones.push({ x: c.x, y: c.y })
    for (const [dx, dy] of dirs) {
      const nx = c.x + dx
      const ny = c.y + dy
      if (!inBounds(nx, ny, size)) continue
      if (board[ny][nx] === 0) {
        const k = key({ x: nx, y: ny })
        if (!libSet.has(k)) {
          libSet.add(k)
          liberties.push({ x: nx, y: ny })
        }
      } else if (board[ny][nx] === color) {
        const k = key({ x: nx, y: ny })
        if (!visited.has(k)) {
          visited.add(k)
          q.push({ x: nx, y: ny })
        }
      }
    }
  }
  return { color, stones, liberties, libertyCount: liberties.length }
}

export function getAllGroups(board: CellValue[][]): GroupInfo[] {
  const size = board.length
  const seen = new Set<string>()
  const groups: GroupInfo[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== 0 && !seen.has(key({ x, y }))) {
        const g = getGroup(board, x, y)!
        g.stones.forEach((s) => seen.add(key(s)))
        groups.push(g)
      }
    }
  }
  return groups
}

/** A "real eye": empty point fully surrounded (orthogonally) by `color`,
 *  with at most one diagonal occupied by the opponent (else it is a false eye). */
export function isEye(board: CellValue[][], x: number, y: number, color: CellValue): boolean {
  const size = board.length
  if (!inBounds(x, y, size) || board[y][x] !== 0) return false
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
  for (const [dx, dy] of dirs) {
    const nx = x + dx
    const ny = y + dy
    if (!inBounds(nx, ny, size)) continue // board edge counts as own
    if (board[ny][nx] !== color) return false
  }
  const diags = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
  let opp = 0
  for (const [dx, dy] of diags) {
    const nx = x + dx
    const ny = y + dy
    if (inBounds(nx, ny, size) && board[ny][nx] !== color && board[ny][nx] !== 0) opp++
  }
  return opp <= 1
}

export function countEyes(board: CellValue[][], group: GroupInfo): number {
  const size = board.length
  const cand = new Set<string>()
  for (const s of group.stones) {
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = s.x + dx
      const ny = s.y + dy
      if (inBounds(nx, ny, size) && board[ny][nx] === 0) cand.add(key({ x: nx, y: ny }))
    }
  }
  let eyes = 0
  for (const k of cand) {
    const [x, y] = k.split(',').map(Number)
    if (isEye(board, x, y, group.color)) eyes++
  }
  return eyes
}

function applyMove(board: CellValue[][], m: Keyed, color: Player): CellValue[][] {
  const size = board.length
  const nb = board.map((r) => [...r])
  const rules = new GoRules(size)
  rules.restoreBoard(nb, null)
  if (!rules.isValidMove(m.x, m.y, color)) return nb
  rules.placeStone(m.x, m.y, color)
  return rules.getBoard()
}

export interface LifeDeathResult {
  verdict: 'alive' | 'dead' | 'uncertain'
  reason: string
  /** Best move for the side to act: the killing move if dead, the living move if alive. */
  bestMove: Point | null
  pv: Point[]
  region: Point[]
  eyes: number
}

const NODE_CAP = 30000
const MAX_DEPTH = 8

/**
 * Judge the life/death of the group containing `start`, and return the best
 * attacking/defending sequence (principal variation).
 */
export function analyzeLifeDeath(board: CellValue[][], start: Point): LifeDeathResult {
  const size = board.length
  const group = getGroup(board, start.x, start.y)
  if (!group) {
    return { verdict: 'uncertain', reason: '请先点选一个棋子', bestMove: null, pv: [], region: [], eyes: 0 }
  }
  if (group.libertyCount === 0) {
    return { verdict: 'dead', reason: '该块气数已尽，已被提吃', bestMove: null, pv: [], region: group.stones, eyes: 0 }
  }
  const eyes = countEyes(board, group)
  if (eyes >= 2) {
    return {
      verdict: 'alive',
      reason: `已具备 ${eyes} 只真眼，两眼即活`,
      bestMove: null,
      pv: [],
      region: group.stones,
      eyes,
    }
  }

  // Local region: the group, its liberties, and the liberties' neighbors.
  const regionSet = new Set<string>()
  group.stones.forEach((s) => regionSet.add(key(s)))
  group.liberties.forEach((l) => regionSet.add(key(l)))
  for (const l of group.liberties) {
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = l.x + dx
      const ny = l.y + dy
      if (inBounds(nx, ny, size)) regionSet.add(key({ x: nx, y: ny }))
    }
  }
  const region = Array.from(regionSet).map((k) => {
    const [x, y] = k.split(',').map(Number)
    return { x, y }
  })

  const ownerColor = group.color
  const ownerPlayer: Player = ownerColor === 1 ? 'black' : 'white'
  const attacker: Player = ownerPlayer === 'black' ? 'white' : 'black'
  const rep = group.stones[0]

  // Evaluate from the attacker's perspective: +1 = group dead, -1 = group alive.
  const evaluate = (b: CellValue[][]): number => {
    const g = getGroup(b, rep.x, rep.y)
    if (!g || g.libertyCount === 0) return 1
    if (countEyes(b, g) >= 2) return -1
    return Math.max(-0.9, Math.min(0.9, 1 - g.libertyCount / 4))
  }

  const candidateMoves = (b: CellValue[][], toMove: Player): Keyed[] => {
    const set = new Set<string>()
    const og = getGroup(b, rep.x, rep.y)
    if (og) og.liberties.forEach((l) => set.add(key(l)))
    const tColor: CellValue = toMove === 'black' ? 1 : 2
    for (const p of region) {
      if (b[p.y][p.x] === tColor) {
        const ag = getGroup(b, p.x, p.y)
        if (ag) ag.liberties.forEach((l) => set.add(key(l)))
      }
    }
    return Array.from(set)
      .map((k) => {
        const [x, y] = k.split(',').map(Number)
        return { x, y }
      })
      .filter((p) => b[p.y][p.x] === 0)
  }

  let nodes = 0
  const solve = (
    b: CellValue[][],
    toMove: Player,
    depth: number,
  ): { value: number; pv: Point[] } => {
    nodes++
    if (nodes > NODE_CAP) return { value: evaluate(b), pv: [] }
    const ev = evaluate(b)
    if (ev === 1 || ev === -1) return { value: ev, pv: [] }
    if (depth >= MAX_DEPTH) return { value: ev, pv: [] }

    const moves = candidateMoves(b, toMove)
    if (moves.length === 0) return { value: ev, pv: [] }

    const attackerMove = toMove === attacker
    let best = attackerMove ? -2 : 2
    let bestPv: Point[] = []
    for (const m of moves) {
      const nb = applyMove(b, m, toMove)
      const r = solve(nb, toMove === 'black' ? 'white' : 'black', depth + 1)
      if (attackerMove ? r.value > best : r.value < best) {
        best = r.value
        bestPv = [{ x: m.x, y: m.y }, ...r.pv]
      }
    }
    return { value: best, pv: bestPv }
  }

  const res = solve(board, attacker, 0)

  let verdict: LifeDeathResult['verdict']
  let reason: string
  let bestMove: Point | null = res.pv[0] ?? null
  if (res.value >= 0.6) {
    verdict = 'dead'
    reason = bestMove
      ? `黑/白可攻杀：最佳着手 ${gtpCoord(bestMove.x, bestMove.y, size)}，可净杀此块`
      : '此块可被净杀'
  } else if (res.value <= -0.6) {
    verdict = 'alive'
    reason = bestMove
      ? `此块可做活：最佳防守 ${gtpCoord(bestMove.x, bestMove.y, size)}，可成两眼`
      : '此块可活'
  } else {
    verdict = 'uncertain'
    reason = '攻防复杂，局部难分生死（建议实战检验）'
    // For uncertain, prefer the move that maximises the owner's liberties.
    const defMoves = candidateMoves(board, ownerPlayer)
    let bestLib = -1
    let bestDef: Point | null = null
    for (const m of defMoves) {
      const nb = applyMove(board, m, ownerPlayer)
      const g = getGroup(nb, rep.x, rep.y)
      const lib = g ? g.libertyCount : -1
      if (lib > bestLib) {
        bestLib = lib
        bestDef = { x: m.x, y: m.y }
      }
    }
    bestMove = bestMove ?? bestDef
  }

  return {
    verdict,
    reason,
    bestMove,
    pv: res.pv,
    region,
    eyes,
  }
}

export interface EndgameMove {
  move: Point
  gain: number
  side: 'black' | 'white'
  note: string
}

/**
 * 官子建议：把棋盘按「领地归属」做泛洪填充（空点只与某色相邻→该色领地；
 * 与两色都相邻→单官/dame），对每个边界点的价值 = 其所在空区大小，
 * 据此给出优先收官次序。
 */
export function suggestEndgame(board: CellValue[][], topN = 10): EndgameMove[] {
  const size = board.length
  const owner = Array.from({ length: size }, () => Array(size).fill(0)) // 0 neutral,1 black,2 white
  const visited = Array.from({ length: size }, () => Array(size).fill(false))

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== 0 || visited[y][x]) continue
      const region: Keyed[] = []
      const q: Keyed[] = [{ x, y }]
      visited[y][x] = true
      let touchesBlack = false
      let touchesWhite = false
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
      while (q.length) {
        const c = q.shift()!
        region.push(c)
        for (const [dx, dy] of dirs) {
          const nx = c.x + dx
          const ny = c.y + dy
          if (!inBounds(nx, ny, size)) continue
          if (board[ny][nx] === 1) touchesBlack = true
          else if (board[ny][nx] === 2) touchesWhite = true
          else if (board[ny][nx] === 0 && !visited[ny][nx]) {
            visited[ny][nx] = true
            q.push({ x: nx, y: ny })
          }
        }
      }
      const own: CellValue = touchesBlack && !touchesWhite ? 1 : touchesWhite && !touchesBlack ? 2 : 0
      region.forEach((p) => (owner[p.y][p.x] = own))
    }
  }

  // For each empty point, value = size of the territory region it secures, and
  // which side benefits.
  const scored: EndgameMove[] = []
  const seenTerritory = new Set<string>()
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== 0 || owner[y][x] === 0) continue
      // boundary if adjacent to a stone of the owning color
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
      let onBoundary = false
      for (const [dx, dy] of dirs) {
        const nx = x + dx
        const ny = y + dy
        if (inBounds(nx, ny, size) && board[ny][nx] === owner[y][x]) onBoundary = true
      }
      if (!onBoundary) continue
      const tk = `${owner[y][x]}`
      if (seenTerritory.has(tk)) continue
      // size of this territory
      let area = 0
      const v2 = Array.from({ length: size }, () => Array(size).fill(false))
      const qq: Keyed[] = [{ x, y }]
      v2[y][x] = true
      while (qq.length) {
        const c = qq.shift()!
        area++
        for (const [dx, dy] of dirs) {
          const nx = c.x + dx
          const ny = c.y + dy
          if (!inBounds(nx, ny, size)) continue
          if (owner[ny][nx] === owner[y][x] && !v2[ny][nx]) {
            v2[ny][nx] = true
            qq.push({ x: nx, y: ny })
          }
        }
      }
      scored.push({
        move: { x, y },
        gain: area,
        side: owner[y][x] === 1 ? 'black' : 'white',
        note: `${owner[y][x] === 1 ? '黑' : '白'}方领地约 ${area} 目`,
      })
      seenTerritory.add(tk)
    }
  }

  scored.sort((a, b) => b.gain - a.gain)
  return scored.slice(0, topN)
}
