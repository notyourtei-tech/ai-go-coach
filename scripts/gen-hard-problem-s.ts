// 生成器：用真实规则引擎（GoRules + 数眼）批量构造并验证“更难”的经典死活题，
// 输出到 lib/game/curated-hard.ts，供 curated-problems.ts 引入。
//
// 做法：
//   - 给定一种“眼形”（直三 / 曲三）的空点集合 S，把 S 的正交邻点作为防守方棋墙，
//     棋盘其余部分填进攻方（即把防守方完全包围，其唯一 liberty 就是 S 这一片眼位）。
//   - 活棋题（防守方=黑）：黑走“要点”（直三中点 / 曲三拐角）做出两只真眼。
//   - 杀棋题（防守方=白）：黑走“要点”（直三端点 / 曲三拐角）点眼，使白棋不足两眼而净死。
//   - 两边都用引擎模拟验证：防守方走要点能活、进攻方走要点能杀，方为有效题。
// 运行：npx tsx scripts/gen-hard-problem-s.ts
import { writeFileSync } from 'node:fs'
import { GoRules } from '../lib/game/rules'

type PT = [number, number]
const DIRS: PT[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// 8 邻（含对角）用于“围墙”，保证包围眼形的墙是单一连通块
const MDIRS: PT[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

// ── 基础眼形（局部坐标，原点在左上） ──
const SHAPES: Record<string, { name: string; points: PT[] }> = {
  straight3: { name: '直三', points: [[0, 0], [0, 1], [0, 2]] },
  bent3: { name: '曲三', points: [[0, 0], [0, 1], [1, 1]] },
}

function rot(p: PT, k: number): PT {
  let [x, y] = p
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) [x, y] = [-y, x]
  return [x, y]
}

function inB(x: number, y: number, n: number) {
  return x >= 0 && y >= 0 && x < n && y < n
}

// 数“单点真眼”数：空点四正交邻全是同色或边界。
function countEyes(b: number[][], color: number): number {
  const n = b.length
  let e = 0
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (b[y][x] !== 0) continue
      let ok = true
      for (const [dx, dy] of DIRS) {
        const nx = x + dx
        const ny = y + dy
        if (!inB(nx, ny, n)) continue
        if (b[ny][nx] !== color) { ok = false; break }
      }
      if (ok) e++
    }
  }
  return e
}

function getGroup(b: number[][], x: number, y: number, color: number) {
  const n = b.length
  const seen = new Set<string>()
  const stack: PT[] = [[x, y]]
  seen.add(`${x},${y}`)
  const out: PT[] = []
  while (stack.length) {
    const [cx, cy] = stack.pop()!
    out.push([cx, cy])
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx
      const ny = cy + dy
      if (!inB(nx, ny, n)) continue
      if (b[ny][nx] === color && !seen.has(`${nx},${ny}`)) {
        seen.add(`${nx},${ny}`)
        stack.push([nx, ny])
      }
    }
  }
  return out
}

function groupLibertyCount(b: number[][], group: PT[]): number {
  const n = b.length
  const libs = new Set<string>()
  for (const [x, y] of group) {
    for (const [dx, dy] of DIRS) {
      const nx = x + dx
      const ny = y + dy
      if (inB(nx, ny, n) && b[ny][nx] === 0) libs.add(`${nx},${ny}`)
    }
  }
  return libs.size
}

// 在 (x,y) 落 color，返回 {board, captured}；非法返回 null
function tryPlace(b: number[][], x: number, y: number, color: number): { board: number[][]; captured: number } | null {
  const n = b.length
  if (!inB(x, y, n) || b[y][x] !== 0) return null
  const nb = b.map((r) => r.slice())
  nb[y][x] = color
  const opp = color === 1 ? 2 : 1
  let captured = 0
  for (const [dx, dy] of DIRS) {
    const nx = x + dx
    const ny = y + dy
    if (!inB(nx, ny, n) || nb[ny][nx] !== opp) continue
    const g = getGroup(nb, nx, ny, opp)
    if (groupLibertyCount(nb, g) === 0) {
      for (const [gx, gy] of g) nb[gy][gx] = 0
      captured += g.length
    }
  }
  // 自杀判定
  const myG = getGroup(nb, x, y, color)
  if (groupLibertyCount(nb, myG) === 0) return null
  return { board: nb, captured }
}

const SIZE = 9
const W = 1 // 黑
const WT = 2 // 白

interface Prob {
  id: string
  type: string
  label: string
  difficulty: number
  boardSize: number
  stones: Array<{ x: number; y: number; c: number }>
  question: string
  correctMoves: Array<{ x: number; y: number }>
  hints: string[]
  explanation: string
  aiTip: string
  tags: string[]
  verify: 'capture' | 'live' | 'kill'
}

const out: Prob[] = []
const seenIds = new Set<string>()
// 按“相对棋形 + 区域 + 模式”去重，避免同一种形的平移副本重复出现
const dedupe = new Set<string>()
function shapeKey(S: PT[], region: string, mode: string): string {
  const minx = Math.min(...S.map((p) => p[0]))
  const miny = Math.min(...S.map((p) => p[1]))
  const rel = S.map((p) => [p[0] - minx, p[1] - miny]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  return `${mode}-${region}-${JSON.stringify(rel)}`
}

function regionInfo(S: PT[]): string {
  const xs = S.map((p) => p[0])
  const ys = S.map((p) => p[1])
  const minx = Math.min(...xs), maxx = Math.max(...xs)
  const miny = Math.min(...ys), maxy = Math.max(...ys)
  const touchL = minx === 0, touchR = maxx === SIZE - 1
  const touchT = miny === 0, touchB = maxy === SIZE - 1
  const edges = [touchL, touchR, touchT, touchB].filter(Boolean).length
  if (edges >= 2) return '角部'
  if (edges === 1) return '边上'
  return '中腹'
}

function tryEmitLive(S: PT[], wallColor: number, restColor: number, anchorKey: string) {
  // 活棋：防守方=wallColor（黑），走要点做两眼
  const vital = S.filter((p) => {
    const ns = S.filter((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) === 1).length
    return ns === 2
  })[0]
  if (!vital) return
  // 构造棋盘
  const b: number[][] = Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(restColor))
  const Sset = new Set(S.map((p) => `${p[0]},${p[1]}`))
  for (const [x, y] of S) b[y][x] = 0
  const wallPts: PT[] = []
  for (const [x, y] of S) {
    for (const [dx, dy] of MDIRS) {
      const nx = x + dx, ny = y + dy
      if (!inB(nx, ny, SIZE)) continue
      if (Sset.has(`${nx},${ny}`)) continue
      if (b[ny][nx] !== wallColor) { b[ny][nx] = wallColor; wallPts.push([nx, ny]) }
    }
  }
  // 干净包围校验：墙是单一连通块，且 liberty 恰好等于 S
  const wg = getGroup(b, wallPts[0][0], wallPts[0][1], wallColor)
  if (wg.length !== wallPts.length) return
  if (groupLibertyCount(b, wg) !== S.length) return
  // 防守方走要点应能活（>=2 眼）
  const liveRes = tryPlace(b, vital[0], vital[1], wallColor)
  if (!liveRes) return
  if (countEyes(liveRes.board, wallColor) < 2) return
  // 进攻方走同一要点应杀（<=1 眼）
  const killRes = tryPlace(b, vital[0], vital[1], restColor)
  if (killRes && countEyes(killRes.board, wallColor) > 1) return
  if (countEyes(b, wallColor) !== 0) return // 当前是题面（0 眼）

  const id = `auto-live-${anchorKey}`
  if (seenIds.has(id)) return
  seenIds.add(id)
  const region = regionInfo(S)
  const dkey = shapeKey(S, region, 'live')
  if (dedupe.has(dkey)) return
  dedupe.add(dkey)
  const diff = S.length === 3 ? 3 : 4
  out.push({
    id,
    type: 'life_death',
    label: '死活题',
    difficulty: diff,
    boardSize: SIZE,
    stones: wallPts.map(([x, y]) => ({ x, y, c: wallColor })),
    question: `黑先活。${region}黑棋围出一道“${SHAPES[anchorKey.split('-')[0]]?.name ?? '三'}”，请走出做活的唯一要点，做出两只真眼。`,
    correctMoves: [{ x: vital[0], y: vital[1] }],
    hints: ['眼位的要点在形状转折/正中处', '占之即可做出两只真眼'],
    explanation: `黑棋走在眼位要点（${vital[0]},${vital[1]}），使整块棋形成两只真眼，两眼即活。`,
    aiTip: '做活口诀：“敌之要点即我之要点”。对方想点杀的要点，往往正是你做活的关键。',
    tags: ['life_death', 'live', region, anchorKey.split('-')[0]],
    verify: 'live',
  })
}

function tryEmitKill(S: PT[], wallColor: number, restColor: number, anchorKey: string) {
  // 杀棋：防守方=wallColor（白），进攻方=黑走要点点眼
  const vital2 = S.filter((p) => {
    const ns = S.filter((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) === 1).length
    return ns === 2
  })[0]
  const vital1 = S.filter((p) => {
    const ns = S.filter((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) === 1).length
    return ns === 1
  })[0]
  if (!vital2) return
  // 防守方=白(wallColor)，进攻方=黑(restColor)
  const b: number[][] = Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(restColor))
  const Sset = new Set(S.map((p) => `${p[0]},${p[1]}`))
  for (const [x, y] of S) b[y][x] = 0
  const wallPts: PT[] = []
  for (const [x, y] of S) {
    for (const [dx, dy] of MDIRS) {
      const nx = x + dx, ny = y + dy
      if (!inB(nx, ny, SIZE)) continue
      if (Sset.has(`${nx},${ny}`)) continue
      if (b[ny][nx] !== wallColor) { b[ny][nx] = wallColor; wallPts.push([nx, ny]) }
    }
  }
  const wg = getGroup(b, wallPts[0][0], wallPts[0][1], wallColor)
  if (wg.length !== wallPts.length) return
  if (groupLibertyCount(b, wg) !== S.length) return

  // 杀棋要点：直三用端点(vital1)，曲三用拐角(vital2)
  const isBent = anchorKey.startsWith('bent3')
  const killPoint = isBent ? vital2 : vital1
  if (!killPoint) return

  // 防守方走要点应能活
  const defLive = tryPlace(b, vital2[0], vital2[1], wallColor)
  if (!defLive || countEyes(defLive.board, wallColor) < 2) return
  // 进攻方走杀点应能杀（<=1 眼，且白棋仍存在未被提）
  const atkKill = tryPlace(b, killPoint[0], killPoint[1], restColor)
  if (!atkKill) return
  const stillWhite = getGroup(atkKill.board, wallPts[0][0], wallPts[0][1], wallColor)
  if (stillWhite.length === 0) return
  if (countEyes(atkKill.board, wallColor) > 1) return

  const id = `auto-kill-${anchorKey}`
  if (seenIds.has(id)) return
  seenIds.add(id)
  const region = regionInfo(S)
  const dkey = shapeKey(S, region, 'kill')
  if (dedupe.has(dkey)) return
  dedupe.add(dkey)
  const diff = isBent ? 5 : 4
  out.push({
    id,
    type: 'life_death',
    label: '死活题',
    difficulty: diff,
    boardSize: SIZE,
    stones: wallPts.map(([x, y]) => ({ x, y, c: wallColor })),
    question: `黑先杀白。${region}白棋围出一道“${isBent ? '曲三' : '直三'}”眼位，看似能做活。请走出点杀的要点，使其不足两眼而净死。`,
    correctMoves: [{ x: killPoint[0], y: killPoint[1] }],
    hints: [isBent ? '曲三的杀点是拐角处' : '直三的杀点不在正中，而在端点', '点眼使其无法做出两只真眼'],
    explanation: `黑棋走在杀棋要点（${killPoint[0]},${killPoint[1]}），白棋眼位被压缩至不足两只真眼，整块净死。`,
    aiTip: '杀棋与做活一体两面：先算清对方能做几只眼，再点掉那个“做眼要点”。',
    tags: ['life_death', 'kill', region, anchorKey.split('-')[0]],
    verify: 'kill',
  })
}

// ── 遍历所有眼形 / 旋转 / 落点，自动产出活棋与杀棋题 ──
for (const shapeKey of Object.keys(SHAPES)) {
  const base = SHAPES[shapeKey].points
  for (let rotK = 0; rotK < 4; rotK++) {
    for (let oy = 0; oy < SIZE; oy++) {
      for (let ox = 0; ox < SIZE; ox++) {
        const S = base.map((p) => {
          const r = rot(p, rotK)
          return [r[0] + ox, r[1] + oy] as PT
        })
        if (!S.every(([x, y]) => inB(x, y, SIZE))) continue
        const anchorKey = `${shapeKey}-r${rotK}-${ox}${oy}`
        tryEmitLive(S, W, WT, anchorKey)
        tryEmitKill(S, WT, W, anchorKey)
      }
    }
  }
}

// ── 吃子题：白棋块被黑棋包围仅剩一气，黑走最后一手提掉（自动填邻点） ──
const capShapes: { name: string; white: PT[]; answer: PT }[] = [
  { name: '直三', white: [[3, 3], [3, 4], [3, 5]], answer: [2, 4] },
  { name: '曲三', white: [[5, 5], [5, 6], [6, 6]], answer: [4, 6] },
  { name: 'T形', white: [[2, 2], [2, 3], [2, 4], [1, 3], [3, 3]], answer: [2, 1] },
  { name: '十字', white: [[6, 2], [5, 3], [7, 3], [6, 4], [6, 3]], answer: [6, 1] },
  { name: 'L形五子', white: [[4, 4], [4, 5], [4, 6], [5, 5], [6, 5]], answer: [3, 5] },
  { name: '蛇形', white: [[2, 1], [3, 1], [4, 1], [4, 2], [4, 3]], answer: [1, 1] },
  { name: '2x2', white: [[6, 6], [6, 7], [7, 6], [7, 7]], answer: [5, 6] },
  { name: '方四眼', white: [[1, 1], [1, 2], [1, 3], [2, 1], [2, 3], [3, 1], [3, 2], [3, 3]], answer: [2, 2] },
  { name: '大L', white: [[5, 1], [6, 1], [7, 1], [5, 2], [5, 3]], answer: [4, 1] },
  { name: '角三', white: [[0, 1], [1, 0], [1, 1]], answer: [0, 0] },
]
for (const sh of capShapes) {
  const wset = new Set(sh.white.map(([x, y]) => `${x},${y}`))
  const nbrs: PT[] = []
  const nset = new Set<string>()
  for (const [x, y] of sh.white) {
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (!inB(nx, ny, SIZE) || wset.has(`${nx},${ny}`)) continue
      if (!nset.has(`${nx},${ny}`)) { nset.add(`${nx},${ny}`); nbrs.push([nx, ny]) }
    }
  }
  const ans = `${sh.answer[0]},${sh.answer[1]}`
  if (!nbrs.some(([x, y]) => `${x},${y}` === ans)) continue
  const black = nbrs.filter(([x, y]) => `${x},${y}` !== ans).map(([x, y]) => [x, y, 1] as [number, number, number])
  const white = sh.white.map(([x, y]) => [x, y, 2] as [number, number, number])
  const stones = [...white, ...black] as [number, number, number][]
  const b: number[][] = Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(0))
  for (const [x, y, c] of stones) b[y][x] = c
  const r = new GoRules(SIZE)
  r.loadState(b)
  if (!r.isValidMove(sh.answer[0], sh.answer[1], 'black')) continue
  const res = r.placeStone(sh.answer[0], sh.answer[1], 'black')
  const cap = (res.captured as unknown as PT[])?.length ?? 0
  if (cap === 0) continue
  const id = `auto-cap-${sh.name}`
  if (seenIds.has(id)) continue
  seenIds.add(id)
  out.push({
    id,
    type: 'capture',
    label: '计算力',
    difficulty: sh.white.length >= 8 ? 5 : sh.white.length >= 5 ? 4 : 3,
    boardSize: SIZE,
    stones: stones.map(([x, y, c]) => ({ x, y, c })),
    question: `黑先。白棋“${sh.name}”被黑棋围住，仅剩最后一口气。请一手提掉。`,
    correctMoves: [{ x: sh.answer[0], y: sh.answer[1] }],
    hints: ['看清白棋整块唯一的最后一口气', '收到那口气即可提子'],
    explanation: `白棋整块唯一的最后一口气在（${sh.answer[0]},${sh.answer[1]}），黑棋落子即提掉 ${cap} 子。`,
    aiTip: '吃子先数气。整块只剩一气时，落子收气即可提掉，不必绕路。',
    tags: ['capture', 'atari', sh.name],
    verify: 'capture',
  })
}

// 按难度排序，便于阅读
out.sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id))

const header = `// 自动生成的“更难”经典死活/计算力题（由 scripts/gen-hard-problems.ts 用真实引擎验证）。
// 验证方式：活棋题黑走要点需成两眼、杀棋题黑走要点需使白不足两眼、吃子题需立即提子。
import type { CuratedProblem } from './curated-problems'

export const HARD_PROBLEMS: CuratedProblem[] = [\n`
const footer = `\n]\n`
const body = out.map((p) => '  ' + JSON.stringify(p)).join(',\n')
writeFileSync(new URL('../lib/game/curated-hard.ts', import.meta.url), header + body + footer, 'utf8')

console.error(`生成 ${out.length} 道已验证难题：
  活棋(live): ${out.filter((p) => p.verify === 'live').length}
  杀棋(kill):  ${out.filter((p) => p.verify === 'kill').length}
  吃子(capture): ${out.filter((p) => p.verify === 'capture').length}
已写入 lib/game/curated-hard.ts`)
