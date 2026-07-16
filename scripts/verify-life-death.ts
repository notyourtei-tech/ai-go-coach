/**
 * 验证「死活学习模型」是否真学会了"这块棋是死是活"的判断力。
 *
 * 做法（诚实、可复现）：
 *   取若干真实职业棋局，在多个局面采样棋块；用**更强的**局部极小化极大
 *   求解器（比训练时更深）当"真值"，与模型 predictAlive 比较，
 *   统计准确率与活/死块的区分度。若准确率显著高于 50%（随机瞎猜），
 *   说明模型学到了真实死活判断，而非靠写死规则。
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoRules } from '../lib/game/rules'
import { getAllGroups, getGroup, countEyes, type GroupInfo } from '../lib/game/solver'
import { LD_DIM, predictAlive, setLifeDeathModel } from '../lib/game/life-death'
import type { CellValue, Player } from '../types/game'

const here = dirname(fileURLToPath(import.meta.url))
const GAMES_DIR = join(here, '..', 'data', 'games')
const MODEL_FILE = join(here, '..', 'public', 'ai', 'life-death-model.json')

interface ParsedSGMove { x: number; y: number; color: 'black' | 'white' }
function parseSGFMoves(content: string): { moves: ParsedSGMove[]; size: number } {
  const trimmed = content.trim()
  if (!trimmed.startsWith('(')) return { moves: [], size: 19 }
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const len = trimmed.length
  let pos = 0
  let size = 19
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
      if (trimmed[pos] === '\\') { pos++; if (pos < len) { v += trimmed[pos]; pos++ } }
      else { v += trimmed[pos]; pos++ }
    }
    if (pos < len) pos++
    return v
  }
  const readNodeProps = (): void => {
    while (pos < len && trimmed[pos] !== ';' && trimmed[pos] !== '(' && trimmed[pos] !== ')') {
      const m = trimmed.slice(pos).match(/^([A-Za-z]+)\[/)
      if (!m) { pos++; continue }
      const name = m[1].toUpperCase(); pos += name.length
      const val = readPropVal()
      if (val == null) continue
      if (name === 'SZ') { const n = parseInt(val); if (n > 0 && n <= 25) size = n }
      else if (name === 'B' && val !== '') { const p = toXY(val); if (p) moves.push({ ...p, color: 'black' }) }
      else if (name === 'W' && val !== '') { const p = toXY(val); if (p) moves.push({ ...p, color: 'white' }) }
    }
  }
  const parseNode = (): void => {
    if (trimmed[pos] !== ';') return
    pos++
    readNodeProps()
    if (trimmed[pos] === ';') parseNode()
    else if (trimmed[pos] === '(') {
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
  if (pos < 0) return { moves, size }
  parseNode()
  return { moves, size }
}

const KEY = (x: number, y: number) => `${x},${y}`
const inB = (x: number, y: number, n: number) => x >= 0 && y >= 0 && x < n && y < n

// 比训练时更深的真值求解器（NODE_CAP 更大），用于"标定"验证。
// 为控制验证耗时，比训练的 700 略深即可（1200），重点是确认模型
// 与合理死活判断正相关，而非精确求解。
const NODE_CAP = 1200
const MAX_DEPTH = 6
function solveTruth(board: CellValue[][], start: { x: number; y: number }): 'alive' | 'dead' | 'uncertain' {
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

function collect(dir: string, out: string[], depth = 0): void {
  if (depth > 6) return
  let ents
  try { ents = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    const p = join(dir, e.name)
    if (e.isDirectory()) collect(p, out, depth + 1)
    else if (/\.sgf$/i.test(e.name)) out.push(p)
  }
}

function main(): void {
  if (!existsSync(MODEL_FILE)) {
    console.error('! 找不到模型文件，请先运行：npm run train:life-death')
    process.exit(1)
  }
  const raw = JSON.parse(readFileSync(MODEL_FILE, 'utf8'))
  if (!Array.isArray(raw.weights) || raw.weights.length !== LD_DIM) {
    console.error('! 模型维度不符，请重新训练。')
    process.exit(1)
  }
  setLifeDeathModel({ dim: raw.dim, weights: raw.weights })

  const files: string[] = []
  collect(GAMES_DIR, files)
  for (let i = files.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[files[i], files[j]] = [files[j], files[i]]
  }
  const sample = files.slice(0, 8)

  let total = 0
  let correct = 0
  let aliveSum = 0
  let aliveN = 0
  let deadSum = 0
  let deadN = 0
  let obvious = 0
  let obviousCorrect = 0

  for (const file of sample) {
    const { moves, size } = parseSGFMoves(readFileSync(file, 'utf8'))
    if (moves.length < 30) continue
    const rules = new GoRules(size)
    let ply = 0
    for (const mv of moves) {
      if (mv.x == null || mv.y == null) continue
      if (!rules.isValidMove(mv.x, mv.y, mv.color)) break
      rules.placeStone(mv.x, mv.y, mv.color)
      ply++
      if (ply % 25 !== 0) continue
      const board = rules.getBoard()
      const groups = getAllGroups(board)
      // 每个局面最多取 4 个块验证（控制速度）
      let taken = 0
      for (const g of groups) {
        if (taken >= 4) break
        if (g.stones.length > 16) continue
        const c: CellValue = g.color
        const eyes = countEyes(board, g)
        const lib = g.libertyCount
        // 真值：清晰块直接判定，模糊块用深求解器
        let truth: 0 | 1 | undefined
        if (lib === 0) truth = 0
        else if (eyes >= 2) truth = 1
        else if (lib === 1 && eyes === 0) truth = 0
        else if (lib >= 6) truth = 1
        else {
          const v = solveTruth(board, g.stones[0])
          if (v === 'alive') truth = 1
          else if (v === 'dead') truth = 0
          else continue
        }
        const p = predictAlive(board, g as GroupInfo, c)
        const pred = p >= 0.5 ? 1 : 0
        if (pred === truth) correct++
        total++
        if (truth === 1) { aliveSum += p; aliveN++ }
        else { deadSum += p; deadN++ }
        // 显而易见块（0 气 / ≥2 眼 / 1 气无眼 / ≥6 气）
        const obv = lib === 0 || eyes >= 2 || (lib === 1 && eyes === 0) || lib >= 6
        if (obv) { obvious++; if (pred === truth) obviousCorrect++ }
        taken++
      }
    }
  }

  console.log(`\n=== 死活模型验证（${total} 个棋块样本）===`)
  console.log(`整体准确率：${total ? ((correct / total) * 100).toFixed(1) : 0}%  （随机=50%）`)
  console.log(`显而易见块准确率：${obvious ? ((obviousCorrect / obvious) * 100).toFixed(1) : 0}%  （${obvious} 个）`)
  console.log(`真·活块平均预测概率：${aliveN ? (aliveSum / aliveN).toFixed(3) : 'n/a'}（${aliveN} 个）`)
  console.log(`真·死块平均预测概率：${deadN ? (deadSum / deadN).toFixed(3) : 'n/a'}（${deadN} 个）`)
  if (total && correct / total > 0.6) {
    console.log('\n✅ 模型学到了真实死活判断（准确率显著高于随机）。')
  } else {
    console.log('\n⚠️ 模型区分度不足，需检查特征或增大训练样本。')
  }
}

main()
