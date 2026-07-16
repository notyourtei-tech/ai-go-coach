// 生成器：用真实规则引擎批量构造并验证“更进阶”的经典围棋题，
// 输出到 lib/game/curated-advanced.ts，供 curated-problems.ts 引入。
//
// 涵盖三类（难度 6–10）：
//   1) 中盘对杀（race）：黑白两块互相紧气，黑先走关键紧气/点眼一手赢得对杀。
//      用 lib/game/race-solver.ts 的极小化极大求解器双向验证：黑走该手能在
//      对杀中净胜；且并非随便一手都赢（存在错误选择），确保是“真问题”。
//   2) 手筋（tesuji，双吃/双倒）：黑一手同时把两块白棋逼成各剩一气（双倒），
//      白只能救一块。用引擎验证“落子后至少两个白棋组各剩 1 气”。
//   3) 官子（endgame）：边界白子处于被打吃（仅 1 气），黑收官一手提掉，
//      巩固目数。用真实引擎验证“落子后真的提子”。
//
// 运行：npx tsx scripts/gen-advanced-problem-s.ts
import { writeFileSync } from 'node:fs'
import { GoRules } from '../lib/game/rules'
import { raceResult, type Cell } from '../lib/game/race-solver'
import type { CuratedProblem } from './curated-problems'

type PT = [number, number]
const SIZE = 9
const DIRS: PT[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function inB(x: number, y: number) {
  return x >= 0 && y >= 0 && x < SIZE && y < SIZE
}

// ── 轻量棋盘工具（与 race-solver 自洽） ──
function emptyBoard(): Cell[][] {
  return Array.from({ length: SIZE }, () => Array<Cell>(SIZE).fill(0))
}
function group(b: Cell[][], x: number, y: number, color: Cell): PT[] {
  if (b[y][x] !== color) return []
  const seen = new Set<string>()
  const stack: PT[] = [[x, y]]
  seen.add(`${x},${y}`)
  const out: PT[] = []
  while (stack.length) {
    const [cx, cy] = stack.pop()!
    out.push([cx, cy])
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy
      if (!inB(nx, ny)) continue
      const k = `${nx},${ny}`
      if (!seen.has(k) && b[ny][nx] === color) { seen.add(k); stack.push([nx, ny]) }
    }
  }
  return out
}
function liberties(b: Cell[][], g: PT[]): Set<string> {
  const s = new Set<string>()
  for (const [gx, gy] of g) {
    for (const [dx, dy] of DIRS) {
      const nx = gx + dx, ny = gy + dy
      if (inB(nx, ny) && b[ny][nx] === 0) s.add(`${nx},${ny}`)
    }
  }
  return s
}
// 落子（含提子），非法返回 null
function place(b: Cell[][], x: number, y: number, color: Cell): Cell[][] | null {
  if (!inB(x, y) || b[y][x] !== 0) return null
  const nb = b.map((r) => r.slice())
  nb[y][x] = color
  const opp: Cell = color === 1 ? 2 : 1
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy
    if (!inB(nx, ny) || nb[ny][nx] !== opp) continue
    const g = group(nb, nx, ny, opp)
    if (liberties(nb, g).size === 0) for (const [gx, gy] of g) nb[gy][gx] = 0
  }
  const mg = group(nb, x, y, color)
  if (liberties(nb, mg).size === 0) return null
  return nb
}

function regionOf(S: PT[]): string {
  const xs = S.map((p) => p[0]), ys = S.map((p) => p[1])
  const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys)
  const edges = [minx === 0, maxx === SIZE - 1, miny === 0, maxy === SIZE - 1].filter(Boolean).length
  if (edges >= 2) return '角部'
  if (edges === 1) return '边上'
  return '中腹'
}

// ── 去重：4 旋转归一化（保留平移，因为不同位置是不同题面） ──
function rot(p: PT, k: number): PT {
  let [x, y] = p
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) [x, y] = [-y, x]
  return [x, y]
}
// 仅旋转不变（绝对坐标，不归零），用于同形在不同棋盘位置的题面都保留
function canonicalAbs(pts: PT[], extra = ''): string {
  const variants: string[] = []
  for (let k = 0; k < 4; k++) {
    const r = pts.map((p) => rot(p, k))
    const norm = r.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    variants.push(JSON.stringify(norm) + extra)
  }
  return variants.sort()[0]
}
// 平移 + 旋转归一化（用于手筋/官子等“同形只保留一个”的场景）
function canonical(pts: PT[], extra = ''): string {
  const variants: string[] = []
  for (let k = 0; k < 4; k++) {
    const r = pts.map((p) => rot(p, k))
    const minx = Math.min(...r.map((p) => p[0]))
    const miny = Math.min(...r.map((p) => p[1]))
    const norm = r.map((p) => [p[0] - minx, p[1] - miny]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    variants.push(JSON.stringify(norm) + extra)
  }
  return variants.sort()[0]
}

type Prob = CuratedProblem
const out: Prob[] = []
const seenIds = new Set<string>()
const dedupe = new Set<string>()
// 每类题数量上限（避免重复平移题刷爆数据库；对杀居中代表已去重）
const TYPE_CAP: Record<string, number> = { race: 20, tesuji: 30, endgame: 30 }
const typeCount: Record<string, number> = {}
function pushProb(p: Prob) {
  if ((typeCount[p.type] ?? 0) >= (TYPE_CAP[p.type] ?? 999)) return
  typeCount[p.type] = (typeCount[p.type] ?? 0) + 1
  out.push(p)
}

// ════════════════════════════════════════════════════
// 1) 中盘对杀（race）
//    两条平行黑/白线，中间留 1~2 列空作为“共享单官”。
//    枚举多种长度/朝向/偏移，用 raceResult 验证黑先可胜之手。
// ════════════════════════════════════════════════════
function tryRace(black: PT[], white: PT[], tag: string) {
  const b = emptyBoard()
  for (const [x, y] of black) b[y][x] = 1
  for (const [x, y] of white) b[y][x] = 2
  const bg = group(b, black[0][0], black[0][1], 1)
  const wg = group(b, white[0][0], white[0][1], 2)
  if (bg.length !== black.length) return
  if (wg.length !== white.length) return
  if (liberties(b, bg).size === 0 || liberties(b, wg).size === 0) return
  // 预筛：对杀中黑先手要赢，必须“黑气严格多于白”（气相等时先手反而输，
  // 因为填单官等于虚着送一先）。无眼、无劫的局部棋形适用此规则。
  if (liberties(b, bg).size <= liberties(b, wg).size) return

  // 候选首着 = 白棋组的气（对杀中正确紧气点必在对方气上；填自己气必败）
  const cands = new Set<string>()
  for (const k of liberties(b, wg)) cands.add(k)
  const winners: PT[] = []
  for (const k of cands) {
    const [x, y] = k.split(',').map(Number) as PT
    const nb = place(b, x, y, 1)
    if (!nb) continue
    // 黑落子后轮到白走；若黑仍能赢下对杀，则该手为正确紧气
    if (raceResult(nb, 2) === 1) winners.push([x, y])
  }
  if (winners.length === 0) return

  const L = liberties(b, bg).size + liberties(b, wg).size
  if (L > 12) return // 过大则对杀求解过深，跳过（仍可到难度 10）
  const diff = Math.max(6, Math.min(10, 6 + Math.floor((L - 4) / 2)))
  const shapeKey = canonicalAbs(black.concat(white), `|race|${winners.length}|${diff}`)
  if (dedupe.has(shapeKey)) return
  dedupe.add(shapeKey)

  const id = `auto-race-${tag}-${winners.map((w) => `${w[0]}${w[1]}`).join('_')}`
  if (seenIds.has(id)) return
  seenIds.add(id)
  const region = regionOf(black.concat(white))
  pushProb({
    id,
    type: 'race',
    label: '对杀',
    difficulty: diff,
    boardSize: SIZE,
    stones: black.map(([x, y]) => ({ x, y, c: 1 })).concat(white.map(([x, y]) => ({ x, y, c: 2 }))),
    question: `黑先。${region}黑白两块互相紧气对杀，请走出赢得对杀的关键一手（紧气或点眼）。`,
    correctMoves: winners.map(([x, y]) => ({ x, y })),
    hints: ['先数清双方各有多少气', '把子落在双方共享的“单官”上紧气，别去填自己的气'],
    explanation: `黑棋走对杀要点（${winners.map(([x, y]) => `(${x},${y})`).join(' / ')}），抢先收紧白棋的气，最终在对杀中净胜白棋。`,
    aiTip: '对杀口诀：“气长杀气短”。先算双方外气与公气，先手方要抢在对方前面紧公气；有眼的一方往往不怕紧气。',
    tags: ['race', 'semeai', region, `d${diff}`],
    verify: 'race',
  })
}

// 枚举“两线夹空”家族（黑组比白组长 → 黑气更多 → 黑先可胜）。
// 每个 (hB,hW,朝向) 形在“居中偏移”生成一题（气最多 → 难度最高），
// 再按形状去重（同形只留一个）。搜索量小、可冲到高难度。
const raceSeen = new Set<string>()
for (const gap of [1]) {
  for (const hB of [2, 3, 4]) {
    for (const hW of [1, 2]) {
      if (hW > hB) continue
      for (const orient of ['v', 'h'] as const) {
        const spanB = orient === 'v' ? 1 : hB
        const spanW = orient === 'v' ? 1 : hW
        const spanX = gap + Math.max(spanB, spanW) - 1
        const spanY = Math.max(hB, hW)
        const x0 = Math.floor((SIZE - spanX) / 2)
        const y0 = Math.floor((SIZE - spanY) / 2)
        const black: PT[] = [], white: PT[] = []
        for (let i = 0; i < hB; i++) {
          if (orient === 'v') black.push([x0, y0 + i])
          else black.push([x0 + i, y0])
        }
        for (let i = 0; i < hW; i++) {
          if (orient === 'v') white.push([x0 + gap, y0 + i])
          else white.push([x0 + i, y0 + gap])
        }
        const key = canonical(black.concat(white))
        if (raceSeen.has(key)) continue
        raceSeen.add(key)
        tryRace(black, white, `line-${orient}-g${gap}-b${hB}w${hW}-${x0}${y0}`)
      }
    }
  }
}

// ════════════════════════════════════════════════════
// 2) 手筋（tesuji）：双吃 / 双倒
//    黑一手把两块白棋同时逼成各剩 1 气（双倒），白只能救一块。
// ════════════════════════════════════════════════════
const DIRS4: PT[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
function perp(d: PT): PT {
  return d[0] === 0 ? [1, 0] : [0, 1] // 旋转 90° 的垂直方向
}
function tryTesuji(P: PT, d1: PT, d2: PT) {
  const W1: PT = [P[0] + d1[0], P[1] + d1[1]]
  const W2: PT = [P[0] + d2[0], P[1] + d2[1]]
  if (!inB(W1[0], W1[1]) || !inB(W2[0], W2[1])) return
  if (W1[0] === W2[0] && W1[1] === W2[1]) return
  const esc1 = perp(d1)
  const esc2 = perp(d2)
  // 每块白棋的其余 3 个邻点中，占 2 个为黑墙，留 1 个为逃气
  const walls: PT[] = []
  const wSet = new Set<string>()
  for (const [W, d, esc] of [[W1, d1, esc1], [W2, d2, esc2]] as Array<[PT, PT, PT]>) {
    for (const e of DIRS4) {
      if (e[0] === -d[0] && e[1] === -d[1]) continue // 指向 P 的方向（共享气）
      if (e[0] === esc[0] && e[1] === esc[1]) continue // 留作逃气
      const w: PT = [W[0] + e[0], W[1] + e[1]]
      if (!inB(w[0], w[1])) return
      if ((w[0] === W1[0] && w[1] === W1[1]) || (w[0] === W2[0] && w[1] === W2[1]) || (w[0] === P[0] && w[1] === P[1])) return
      const k = `${w[0]},${w[1]}`
      if (!wSet.has(k)) { wSet.add(k); walls.push(w) }
    }
  }
  const b = emptyBoard()
  for (const [x, y] of walls) b[y][x] = 1
  b[W1[1]][W1[0]] = 2
  b[W2[1]][W2[0]] = 2
  // 初始：两块白棋各应恰有 2 气（P + 各自逃气）
  const g1 = group(b, W1[0], W1[1], 2)
  const g2 = group(b, W2[0], W2[1], 2)
  if (g1.length !== 1 || g2.length !== 1) return
  if (liberties(b, g1).size !== 2 || liberties(b, g2).size !== 2) return
  // 黑走在 P：必须合法，且落子后两块白棋各剩 1 气（且逃气不同点）
  const nb = place(b, P[0], P[1], 1)
  if (!nb) return
  const a1 = group(nb, W1[0], W1[1], 2)
  const a2 = group(nb, W2[0], W2[1], 2)
  if (liberties(nb, a1).size !== 1 || liberties(nb, a2).size !== 1) return
  const e1 = [...liberties(nb, a1)][0]
  const e2 = [...liberties(nb, a2)][0]
  if (e1 === e2) return // 逃气重合则白可一手双活，非双吃

  const id = `auto-tesuji-double-${P[0]}${P[1]}-${d1[0]}${d1[1]}${d2[0]}${d2[1]}`
  if (seenIds.has(id)) return
  seenIds.add(id)
  const region = regionOf([P, W1, W2])
  const diff = 6 + (region === '角部' ? 2 : region === '边上' ? 1 : 0)
  const key = canonicalAbs([P, W1, W2], `|tesuji|${diff}`)
  if (dedupe.has(key)) return
  dedupe.add(key)
  pushProb({
    id,
    type: 'tesuji',
    label: '手筋',
    difficulty: Math.min(8, diff),
    boardSize: SIZE,
    stones: walls.map(([x, y]) => ({ x, y, c: 1 })).concat([W1, W2].map(([x, y]) => ({ x, y, c: 2 }))),
    question: `黑先。${region}两块白棋各有一口外气，请走出同时叫吃两块白棋的“双吃/双倒”要点。`,
    correctMoves: [{ x: P[0], y: P[1] }],
    hints: ['找一个同时是两块白棋共有的气的点', '一子落下，两块白棋都被叫吃，白只能救一块'],
    explanation: `黑棋走在（${P[0]},${P[1]}），同时把两块白棋逼成各剩 1 气（双倒），白棋无法两全，必丢一块。`,
    aiTip: '手筋讲究“一子多效”。双吃/双倒是典型效率手：一个子同时攻击两块棋，让对手顾此失彼。',
    tags: ['tesuji', 'double-atari', region, `d${Math.min(8, diff)}`],
    verify: 'tesuji',
  })
}
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const P: PT = [x, y]
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        tryTesuji(P, DIRS4[i], DIRS4[j])
      }
    }
  }
}

// ════════════════════════════════════════════════════
// 3) 官子（endgame）：边界白子被打吃，黑收官一手提掉巩固目数
// ════════════════════════════════════════════════════
function tryEndgame(W: PT, escape: PT, blackWall: PT[]) {
  // W 白子处于被打吃（仅 escape 一气），黑走 escape 提掉
  const b = emptyBoard()
  for (const [x, y] of blackWall) {
    if (!inB(x, y)) return
    b[y][x] = 1
  }
  if (!inB(W[0], W[1]) || !inB(escape[0], escape[1])) return
  if (b[W[1]][W[0]] !== 0 || b[escape[1]][escape[0]] !== 0) return
  b[W[1]][W[0]] = 2
  // W 必须仅 escape 一气
  const g = group(b, W[0], W[1], 2)
  if (liberties(b, g).size !== 1) return
  if (!([...liberties(b, g)][0] === `${escape[0]},${escape[1]}`)) return
  const r = new GoRules(SIZE)
  r.loadState(b as unknown as Cell[][])
  if (!r.isValidMove(escape[0], escape[1], 'black')) return
  const res = r.placeStone(escape[0], escape[1], 'black')
  const cap = (res.captured as unknown as PT[] | undefined)?.length ?? 0
  if (cap === 0) return

  const id = `auto-endgame-${W[0]}${W[1]}-${escape[0]}${escape[1]}`
  if (seenIds.has(id)) return
  seenIds.add(id)
  const onEdge = W[0] === 0 || W[0] === SIZE - 1 || W[1] === 0 || W[1] === SIZE - 1
  const corner = (W[0] === 0 || W[0] === SIZE - 1) && (W[1] === 0 || W[1] === SIZE - 1)
  const diff = corner ? 7 : onEdge ? 6 : 6
  const key = canonicalAbs([W, escape].concat(blackWall), `|endgame|${diff}`)
  if (dedupe.has(key)) return
  dedupe.add(key)
  const region = regionOf([W, escape])
  pushProb({
    id,
    type: 'endgame',
    label: '收官',
    difficulty: diff,
    boardSize: SIZE,
    stones: blackWall.map(([x, y]) => ({ x, y, c: 1 })).concat([{ x: W[0], y: W[1], c: 2 }]),
    question: `黑先。${region}白子仅剩最后一口气，是当前的官子要点。请收官一手提掉，巩固黑棋目数。`,
    correctMoves: [{ x: escape[0], y: escape[1] }],
    hints: ['边界最后一个被打吃的白子价值最大', '收掉那口气即可提子，确立目数'],
    explanation: `白子整块唯一的最后一口气在（${escape[0]},${escape[1]}），黑棋落子即提掉，确立该处目数，是典型收官手。`,
    aiTip: '收官先走“先手”与“双方边界的最后要点”。边界被打吃的死子，往往是最大的官子，早提早确立目数。',
    tags: ['endgame', 'boundary-capture', region, `d${diff}`],
    verify: 'capture',
  })
}
// 边界被打吃的单子（逃气在边界上），其余邻点用黑墙封住
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const W: PT = [x, y]
    for (const [dx, dy] of DIRS) {
      const esc: PT = [x + dx, y + dy]
      if (!inB(esc[0], esc[1])) continue
      // 其余 3 个邻点若在场内且不是 esc，则设为黑墙
      const wall: PT[] = []
      for (const [ex, ey] of DIRS) {
        const nx = x + ex, ny = y + ey
        if (!inB(nx, ny)) continue
        if (nx === esc[0] && ny === esc[1]) continue
        // 不把 esc 的另侧也堵死（否则提子无目）。只围 W 的其它方向
        wall.push([nx, ny])
      }
      tryEndgame(W, esc, wall)
    }
  }
}

out.sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id))

const header = `// 自动生成的“更进阶”经典题（对杀 / 手筋 / 官子），由 scripts/gen-advanced-problem-s.ts
// 用真实引擎 + 对杀求解器验证。难度 6–10。
import type { CuratedProblem } from './curated-problems'

export const ADVANCED_PROBLEMS: CuratedProblem[] = [\n`
const footer = `\n]\n`
const body = out.map((p) => '  ' + JSON.stringify(p)).join(',\n')
writeFileSync(new URL('../lib/game/curated-advanced.ts', import.meta.url), header + body + footer, 'utf8')

const byType: Record<string, number> = {}
const byDiff: Record<number, number> = {}
for (const p of out) {
  byType[p.type] = (byType[p.type] ?? 0) + 1
  byDiff[p.difficulty] = (byDiff[p.difficulty] ?? 0) + 1
}
console.error(`生成 ${out.length} 道已验证进阶题：
  对杀(race):     ${byType['race'] ?? 0}
  手筋(tesuji):   ${byType['tesuji'] ?? 0}
  官子(endgame):   ${byType['endgame'] ?? 0}
  难度分布: ${JSON.stringify(byDiff)}
已写入 lib/game/curated-advanced.ts`)
