/**
 * 训练「死活学习模型」(life-death) —— 把海量死活题（tsumego）喂给 AI，
 * 让它**自己归纳出判断力**，而不是我们替它写「叫吃就提 / 被叫吃就救」规则。
 *
 * 标签来源：仓库已有的真·死活求解器（solver.ts 的极小化极大搜索）。
 * 在 2.5 万职业棋谱上，对「气数 / 眼数处于模糊中间区」的棋块跑
 * 有界局部求解，得到真实的 活/死 结论作为监督标签；而对清晰情形
 * （0 气=死、≥2 眼=活、1 气无眼=死、≥6 气=活）直接打标签，
 * 既保证质量又把求解开销压到最低。
 *
 * 模型：线性逻辑回归（同策略模型），P(这块棋活)=sigmoid(w·特征)。
 * 产物：public/ai/life-death-model.json（几 KB，推理侧由 Worker 载入）。
 *
 * 运行：npm run train:life-death   （需先 npm run games:download）
 */
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoRules } from '../lib/game/rules'
import { getGroup, getAllGroups, countEyes, type GroupInfo } from '../lib/game/solver'
import { extractLifeDeathFeatures, LD_DIM } from '../lib/game/life-death'
import { sigmoid } from '../lib/game/policy-features'
import type { CellValue, Player } from '../types/game'

// —— SGF 主线着法解析（与 train-policy 同款健壮解析器）——
interface ParsedSGMove { x: number; y: number; color: 'black' | 'white' }
function parseSGFMoves(content: string): { moves: ParsedSGMove[]; size: number; komi: number } {
  const trimmed = content.trim()
  if (!trimmed.startsWith('(')) return { moves: [], size: 19, komi: 7.5 }
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const len = trimmed.length
  let pos = 0
  let size = 19
  let komi = 7.5
  const moves: ParsedSGMove[] = []
  const toXY = (coord: string): { x: number; y: number } | null => {
    if (coord.length !== 2) return null
    const x = letters.indexOf(coord[0].toLowerCase())
    const y = letters.indexOf(coord[1].toLowerCase())
    if (x < 0 || y < 0 || x >= size || y >= size) return null
    return { x, y }
  }
  const readPropVal = (): string | null => {
    if (trimmed[pos] !== '[') return null
    pos++
    let v = ''
    while (pos < len && trimmed[pos] !== ']') {
      if (trimmed[pos] === '\\') {
        pos++
        if (pos < len) { v += trimmed[pos]; pos++ }
      } else { v += trimmed[pos]; pos++ }
    }
    if (pos < len) pos++
    return v
  }
  const readNodeProps = (): void => {
    while (pos < len && trimmed[pos] !== ';' && trimmed[pos] !== '(' && trimmed[pos] !== ')') {
      const m = trimmed.slice(pos).match(/^([A-Za-z]+)\[/)
      if (!m) { pos++; continue }
      const name = m[1].toUpperCase()
      pos += name.length
      const val = readPropVal()
      if (val == null) continue
      if (name === 'SZ') { const n = parseInt(val); if (n > 0 && n <= 25) size = n }
      else if (name === 'KM') { const k = parseFloat(val); if (!Number.isNaN(k)) komi = k }
      else if (name === 'B' && val !== '') { const p = toXY(val); if (p) moves.push({ ...p, color: 'black' }) }
      else if (name === 'W' && val !== '') { const p = toXY(val); if (p) moves.push({ ...p, color: 'white' }) }
    }
  }
  const parseNode = (): void => {
    if (trimmed[pos] !== ';') return
    pos++
    readNodeProps()
    if (trimmed[pos] === ';') {
      parseNode()
    } else if (trimmed[pos] === '(') {
      pos++
      parseNode()
      let depth = 1
      while (pos < len && depth > 0) {
        if (trimmed[pos] === '(') depth++
        else if (trimmed[pos] === ')') depth--
        pos++
      }
    }
  }
  pos = trimmed.indexOf(';')
  if (pos < 0) return { moves, size, komi }
  parseNode()
  return { moves, size, komi }
}

const KEY = (x: number, y: number) => `${x},${y}`
const inB = (x: number, y: number, n: number) => x >= 0 && y >= 0 && x < n && y < n

// —— 有界局部死活求解器（标签用）：极小化极大，节点/深度硬上限 ——
// 上限刻意压低：标签只要求「模糊区棋块」的粗判活/死，不需要精确解；
// 越低越快，且线性模型本身也只学一个趋势信号。
const NODE_CAP = 700
const MAX_DEPTH = 5

function solveLocal(board: CellValue[][], start: { x: number; y: number }): 'alive' | 'dead' | 'uncertain' {
  const size = board.length
  const g0 = getGroup(board, start.x, start.y)
  if (!g0) return 'uncertain'
  if (g0.libertyCount === 0) return 'dead'
  if (countEyes(board, g0) >= 2) return 'alive'
  const owner: CellValue = g0.color
  const attacker: Player = owner === 1 ? 'white' : 'black'
  const rep = g0.stones[0]

  const evaluate = (b: CellValue[][]): number => {
    const g = getGroup(b, rep.x, rep.y)
    if (!g || g.libertyCount === 0) return 1
    if (countEyes(b, g) >= 2) return -1
    return Math.max(-0.9, Math.min(0.9, 1 - g.libertyCount / 4))
  }
  const candidateMoves = (b: CellValue[][], toMove: Player): { x: number; y: number }[] => {
    const set = new Set<string>()
    const og = getGroup(b, rep.x, rep.y)
    if (og) og.liberties.forEach((l) => set.add(KEY(l.x, l.y)))
    const tColor: CellValue = toMove === 'black' ? 1 : 2
    for (const s of g0.stones) {
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as [number, number][]) {
        const nx = s.x + dx
        const ny = s.y + dy
        if (!inB(nx, ny, size)) continue
        if (b[ny][nx] === tColor) {
          const ag = getGroup(b, nx, ny)
          if (ag) ag.liberties.forEach((l) => set.add(KEY(l.x, l.y)))
        }
      }
    }
    return Array.from(set).map((k) => { const [x, y] = k.split(',').map(Number); return { x, y } })
      .filter((p) => b[p.y][p.x] === 0)
  }
  const applyMove = (b: CellValue[][], m: { x: number; y: number }, color: Player): CellValue[][] => {
    const nb = b.map((r) => [...r])
    const r = new GoRules(size)
    r.restoreBoard(nb, null)
    if (!r.isValidMove(m.x, m.y, color)) return nb
    r.placeStone(m.x, m.y, color)
    return r.getBoard()
  }
  let nodes = 0
  const solve = (b: CellValue[][], toMove: Player, depth: number): number => {
    nodes++
    if (nodes > NODE_CAP) return evaluate(b)
    const ev = evaluate(b)
    if (ev === 1 || ev === -1) return ev
    if (depth >= MAX_DEPTH) return ev
    const moves = candidateMoves(b, toMove)
    if (moves.length === 0) return ev
    const attackerMove = toMove === attacker
    let best = attackerMove ? -2 : 2
    for (const m of moves) {
      const nb = applyMove(b, m, toMove)
      const r = solve(nb, toMove === 'black' ? 'white' : 'black', depth + 1)
      if (attackerMove ? r > best : r < best) best = r
    }
    return best
  }
  const v = solve(board, attacker, 0)
  if (v >= 0.6) return 'dead'
  if (v <= -0.6) return 'alive'
  return 'uncertain'
}

const here = dirname(fileURLToPath(import.meta.url))
const GAMES_DIR = join(here, '..', 'data', 'games')
const OUT_DIR = join(here, '..', 'public', 'ai')
const OUT_FILE = join(OUT_DIR, 'life-death-model.json')

const MAX_GAMES = Number(process.env.MAX_GAMES ?? 300)
const SAMPLE_STEP = Number(process.env.SAMPLE_STEP ?? 18)
const MAX_GROUPS = Number(process.env.MAX_GROUPS ?? 3)
const MAX_SAMPLES = Number(process.env.MAX_SAMPLES ?? 20000)
const EPOCHS = Number(process.env.EPOCHS ?? 6)
const LR = 0.05
const L2 = 1e-4
const BATCH = 256

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function collectSGF(dir: string): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    let ents: ReturnType<typeof readdirSync>
    try { ents = readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.sgf$/i.test(e.name)) out.push(p)
    }
  }
  walk(dir)
  return out
}

async function main(): Promise<void> {
  if (!existsSync(GAMES_DIR)) {
    console.error(`! 找不到棋谱目录 ${GAMES_DIR}\n  请先运行：npm run games:download`)
    process.exit(1)
  }
  let files = collectSGF(GAMES_DIR)
  if (files.length === 0) {
    console.error(`! ${GAMES_DIR} 下没有 .sgf 文件，请先下载棋谱。`)
    process.exit(1)
  }
  shuffle(files)
  files = files.slice(0, Math.min(MAX_GAMES, files.length))
  console.log(`✓ 棋谱文件 ${files.length} 个（上限 ${MAX_GAMES}），开始为死活模型造标签…`)

  const batchX: number[][] = []
  const batchY: number[] = []
  let samples = 0
  let gamesUsed = 0
  let gameIdx = 0

  for (const file of files) {
    if (samples >= MAX_SAMPLES) break
    gameIdx++
    if (gameIdx % 25 === 0) {
      console.log(`  …已处理 ${gameIdx}/${files.length} 局，累计样本 ${samples}`)
    }
    const content = readFileSync(file, 'utf8')
    const parsed = parseSGFMoves(content)
    const moves = parsed.moves
    if (moves.length < 8) continue
    const size = parsed.size || 19
    const rules = new GoRules(size)
    let ok = true
    let ply = 0
    for (const mv of moves) {
      if (mv.x == null || mv.y == null) continue
      const color: Player = mv.color
      if (!rules.isValidMove(mv.x, mv.y, color)) { ok = false; break }
      rules.placeStone(mv.x, mv.y, color)
      ply++
      if (ply % SAMPLE_STEP === 0 && samples < MAX_SAMPLES) {
        const board = rules.getBoard().map((r) => [...r]) as CellValue[][]
        const groups = getAllGroups(board)
          .filter((g) => g.stones.length <= 14)
          .sort((a, b) => b.stones.length - a.stones.length)
          .slice(0, MAX_GROUPS)
        for (const g of groups) {
          const c: CellValue = g.color
          const eyes = countEyes(board, g)
          const lib = g.libertyCount
          let label: 0 | 1 | undefined
          if (lib === 0) label = 0
          else if (eyes >= 2) label = 1
          else if (lib === 1 && eyes === 0) label = 0
          else if (lib >= 6) label = 1
          else {
            const v = solveLocal(board, g.stones[0])
            if (v === 'alive') label = 1
            else if (v === 'dead') label = 0
            else continue
          }
          const f = extractLifeDeathFeatures(board, g as GroupInfo, c)
          batchX.push(f)
          batchY.push(label)
          samples++
        }
      }
    }
    if (ok) gamesUsed++
  }

  if (samples === 0) {
    console.error('! 没有产生任何训练样本，请检查棋谱。')
    process.exit(1)
  }

  // 类别均衡：职业棋谱里"活"块远多于"死"块，若不处理模型会学成
  // "无脑判活"的先验偏置（验证显示死块仍被判 0.66 概率）。这里对
  // 多数类（活）做下采样，使死/活样本数接近 1:1，逼模型真正
  // 学到区分特征，而非偷懒走先验。
  {
    const pos: number[] = []
    const neg: number[] = []
    for (let i = 0; i < samples; i++) (batchY[i] === 1 ? pos : neg).push(i)
    const keep = Math.min(pos.length, neg.length)
    if (keep > 0 && pos.length !== neg.length) {
      shuffle(pos); shuffle(neg)
      const sel = [...pos.slice(0, keep), ...neg.slice(0, keep)]
      shuffle(sel)
      const bx: number[][] = []
      const by: number[] = []
      for (const i of sel) { bx.push(batchX[i]); by.push(batchY[i]) }
      batchX.length = 0; batchY.length = 0
      for (let i = 0; i < bx.length; i++) { batchX.push(bx[i]); batchY.push(by[i]) }
      samples = batchX.length
      console.log(`✓ 标注样本 ${pos.length + neg.length} 个 → 均衡后 ${samples} 个（活 ${keep} / 死 ${keep}）`)
    }
  }

  console.log(`✓ 来自 ${gamesUsed} 局，开始训练逻辑回归…`)

  const w = new Float64Array(LD_DIM)
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    const idx = shuffle([...Array(samples).keys()])
    for (let s = 0; s < samples; s += BATCH) {
      const end = Math.min(s + BATCH, samples)
      const grad = new Float64Array(LD_DIM)
      for (let k = s; k < end; k++) {
        const i = idx[k]
        const f = batchX[i]
        let z = 0
        for (let d = 0; d < LD_DIM; d++) z += w[d] * f[d]
        const err = sigmoid(z) - batchY[i]
        for (let d = 0; d < LD_DIM; d++) grad[d] += err * f[d]
      }
      const n = end - s
      for (let d = 0; d < LD_DIM; d++) w[d] -= LR * (grad[d] / n + L2 * w[d])
    }
  }

  mkdirSync(OUT_DIR, { recursive: true })
  const payload = {
    dim: LD_DIM,
    weights: Array.from(w),
    trainedGroups: samples,
    version: 1,
  }
  writeFileSync(OUT_FILE, JSON.stringify(payload))
  console.log(`✓ 训练完成：用了 ${gamesUsed} 局，约 ${samples} 个块标签`)
  console.log(`✓ 模型已写出 → ${OUT_FILE} (${(statSync(OUT_FILE).size / 1024).toFixed(1)} KB)`)
}

main().catch((e) => {
  console.error('! 训练失败：', e)
  process.exit(1)
})
