// 对杀（紧气对杀 / capturing race）求解器。
//
// 在局部棋盘上给定黑白两块互相包围的棋组，判断先手方能否赢得对杀
// （即先提掉对方整块）。纯函数、不依赖 GoRules / Node，可被生成器与服务端校验复用。
//
// 算法：极小化极大搜索 + 记忆化 + 节点预算（超出预算时用“气数启发式”截断，
// 保证对任意输入都能在有限时间内返回）。对生成所需的局部小棋形，完整搜索
// 远在预算之内，结果为精确解。

export type Cell = 0 | 1 | 2 // 0=空, 1=黑, 2=白

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

function inB(x: number, y: number, n: number): boolean {
  return x >= 0 && y >= 0 && x < n && y < n
}

function group(b: Cell[][], x: number, y: number, color: Cell): Array<[number, number]> {
  const n = b.length
  if (b[y]?.[x] !== color) return []
  const seen = new Set<string>()
  const stack: Array<[number, number]> = [[x, y]]
  seen.add(`${x},${y}`)
  const out: Array<[number, number]> = []
  while (stack.length) {
    const [cx, cy] = stack.pop()!
    out.push([cx, cy])
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx
      const ny = cy + dy
      if (!inB(nx, ny, n)) continue
      const k = `${nx},${ny}`
      if (!seen.has(k) && b[ny][nx] === color) {
        seen.add(k)
        stack.push([nx, ny])
      }
    }
  }
  return out
}

function liberties(b: Cell[][], grp: Array<[number, number]>): Set<string> {
  const n = b.length
  const s = new Set<string>()
  for (const [gx, gy] of grp) {
    for (const [dx, dy] of DIRS) {
      const nx = gx + dx
      const ny = gy + dy
      if (inB(nx, ny, n) && b[ny][nx] === 0) s.add(`${nx},${ny}`)
    }
  }
  return s
}

function countColor(b: Cell[][], color: Cell): number {
  let c = 0
  for (const row of b) for (const v of row) if (v === color) c++
  return c
}

// 落子（含提子），非法（占子/自杀）返回 null
function place(b: Cell[][], x: number, y: number, color: Cell): Cell[][] | null {
  const n = b.length
  if (!inB(x, y, n) || b[y][x] !== 0) return null
  const nb: Cell[][] = b.map((r) => r.slice())
  nb[y][x] = color
  const opp: Cell = color === 1 ? 2 : 1
  for (const [dx, dy] of DIRS) {
    const nx = x + dx
    const ny = y + dy
    if (!inB(nx, ny, n) || nb[ny][nx] !== opp) continue
    const g = group(nb, nx, ny, opp)
    if (liberties(nb, g).size === 0) for (const [gx, gy] of g) nb[gy][gx] = 0
  }
  const mg = group(nb, x, y, color)
  if (liberties(nb, mg).size === 0) return null
  return nb
}

// 是否“真眼”：四正交邻均为同色或边界，且四对角不全为对方（简化真眼判定）
function hasRealEye(b: Cell[][], grp: Array<[number, number]>): boolean {
  const n = b.length
  const mySet = new Set(grp.map(([x, y]) => `${x},${y}`))
  const libs = liberties(b, grp)
  for (const k of libs) {
    const [lx, ly] = k.split(',').map(Number) as [number, number]
    let orthoOk = true
    const diagOpp = 4 // 对角中对方数量
    let diagOppCount = 0
    for (const [dx, dy] of DIRS) {
      const nx = lx + dx
      const ny = ly + dy
      if (!inB(nx, ny, n)) continue // 边界视为 OK
      if (b[ny][nx] !== (b[ly][lx] as Cell)) orthoOk = false
    }
    const diags: Array<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
    for (const [dx, dy] of diags) {
      const nx = lx + dx
      const ny = ly + dy
      if (!inB(nx, ny, n)) continue
      if (b[ny][nx] !== (b[ly][lx] as Cell)) diagOppCount++
    }
    if (orthoOk && diagOppCount < 4) return true
    void diagOpp
  }
  return false
}

export type RaceWinner = 1 | 2 | 0 // 黑胜 / 白胜 / 双活或超限

// 气数启发式（仅在超出搜索预算时作为截断依据）
function heuristic(b: Cell[][], toMove: 1 | 2): 1 | 2 | 0 {
  const n = b.length
  // 找黑白棋组
  let bx = -1, by = -1, wx = -1, wy = -1
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (b[y][x] === 1 && bx < 0) { bx = x; by = y }
      if (b[y][x] === 2 && wx < 0) { wx = x; wy = y }
    }
  if (wx < 0) return 1
  if (bx < 0) return 2
  const bg = group(b, bx, by, 1)
  const wg = group(b, wx, wy, 2)
  const blackEye = hasRealEye(b, bg)
  const whiteEye = hasRealEye(b, wg)
  if (blackEye && !whiteEye) return 1
  if (whiteEye && !blackEye) return 2
  if (blackEye && whiteEye) return 0
  const bl = liberties(b, bg)
  const wl = liberties(b, wg)
  // 共享单官（同时是两方气的点）
  let shared = 0
  for (const k of bl) if (wl.has(k)) shared++
  const bTot = bl.size
  const wTot = wl.size
  // 简版规则：总气多者胜；相等时先手（toMove）胜。
  // （对无眼、无劫的局部棋形足够准确；超限截断本就用它。）
  if (bTot > wTot) return 1
  if (bTot < wTot) return 2
  return toMove
}

export function raceResult(
  board: Cell[][],
  first: 1 | 2,
  budget = 12_000,
): RaceWinner {
  const n = board.length
  const memo = new Map<string, number>()
  let nodes = 0

  function rec(b: Cell[][], toMove: 1 | 2, depth: number): number {
    const opp: 1 | 2 = toMove === 1 ? 2 : 1
    if (countColor(b, opp) === 0) return toMove
    if (countColor(b, toMove) === 0) return opp
    if (depth > 40) return heuristic(b, toMove)

    const key = JSON.stringify(b) + ':' + toMove
    const cached = memo.get(key)
    if (cached !== undefined) return cached

    nodes++
    if (nodes > budget) return heuristic(b, toMove)

    const seen = new Set<string>()
    const cands = new Set<string>()
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (b[y][x] !== opp || seen.has(`${x},${y}`)) continue
        const g = group(b, x, y, opp)
        g.forEach((p) => seen.add(`${p[0]},${p[1]}`))
        for (const [gx, gy] of g) {
          for (const [dx, dy] of DIRS) {
            const nx = gx + dx
            const ny = gy + dy
            if (inB(nx, ny, n) && b[ny][nx] === 0) cands.add(`${nx},${ny}`)
          }
        }
      }
    }

    if (cands.size === 0) {
      memo.set(key, opp)
      return opp
    }

    let toMoveWins = false
    for (const c of cands) {
      const [mx, my] = c.split(',').map(Number) as [number, number]
      const nb = place(b, mx, my, toMove)
      if (!nb) continue
      if (countColor(nb, opp) === 0) {
        toMoveWins = true
        break
      }
      if (countColor(nb, toMove) === 0) continue
      if (rec(nb, opp, depth + 1) === toMove) {
        toMoveWins = true
        break
      }
    }

    const w = toMoveWins ? toMove : opp
    memo.set(key, w)
    return w
  }

  return rec(board, first, 0) as RaceWinner
}
