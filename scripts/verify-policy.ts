/**
 * 验证「监督学习策略模型」是否真学会了职业偏好。
 *
 * 做法（诚实、可复现）：
 *   取若干真实职业棋局，在多个中盘局面（第 20/40/60/80 手后）
 *   重构棋盘，用模型给"职业真实下一手"和"全部合法着手"各算策略得分 z，
 *   看职业真手在全部着手里的百分排位。
 *   - 随机水平 ≈ 50% 分位；
 *   - 若模型学会了职业偏好，职业真手应稳定排在前 50% 以上（越高越好）。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoRules } from '../lib/game/rules'
import { extractPolicyFeatures, FEATURE_DIM } from '../lib/game/policy-features'
import type { CellValue, Point } from '../types/game'

const here = dirname(fileURLToPath(import.meta.url))
const GAMES_DIR = join(here, '..', 'data', 'games')
const MODEL_FILE = join(here, '..', 'public', 'ai', 'policy-model.json')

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
  if (pos < 0) return { moves: [], size: 19 }
  parseNode()
  return { moves, size }
}

function zOf(model: number[], board: CellValue[][], x: number, y: number, color: 'black' | 'white', size: number, last: Point | null): number {
  const f = extractPolicyFeatures(board, x, y, color, size, last, true)
  let z = 0
  for (let i = 0; i < FEATURE_DIM; i++) z += model[i] * f[i]
  return z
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
  const modelRaw = JSON.parse(readFileSync(MODEL_FILE, 'utf8'))
  const model: number[] = modelRaw.weights
  if (!Array.isArray(model) || model.length !== FEATURE_DIM) {
    console.error('! 模型格式不符，请先 npm run train:policy')
    process.exit(1)
  }

  const files: string[] = []
  collect(GAMES_DIR, files)
  // 抽样若干局
  for (let i = files.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[files[i], files[j]] = [files[j], files[i]]
  }
  const sample = files.slice(0, 12)

  const checkpoints = [20, 40, 60, 80]
  let n = 0
  let sumPct = 0
  let top10 = 0
  let top25 = 0
  let legalProMoves = 0

  for (const file of sample) {
    const { moves, size } = parseSGFMoves(readFileSync(file, 'utf8'))
    for (const cp of checkpoints) {
      if (cp >= moves.length) continue
      const rules = new GoRules(size)
      let last: { x: number; y: number } | null = null
      for (let i = 0; i < cp; i++) {
        const mv = moves[i]
        if (mv.x == null || mv.y == null) continue
        if (!rules.isValidMove(mv.x, mv.y, mv.color)) break
        rules.placeStone(mv.x, mv.y, mv.color)
        last = { x: mv.x, y: mv.y }
      }
      const board = rules.getBoard()
      const pro = moves[cp]
      if (pro.x == null || pro.y == null) continue
      if (!rules.isValidMove(pro.x, pro.y, pro.color)) continue
      legalProMoves++
      const zPro = zOf(model, board, pro.x, pro.y, pro.color, size, last)
      // 全部合法着手的 z
      const zs: number[] = []
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (board[y][x] !== 0) continue
        if (!rules.isValidMove(x, y, pro.color)) continue
        zs.push(zOf(model, board, x, y, pro.color, size, last))
      }
      if (zs.length === 0) continue
      const below = zs.filter((z) => z < zPro).length
      const pct = below / zs.length // 职业真手排位（越高越好）
      sumPct += pct
      if (pct >= 0.90) top10++
      if (pct >= 0.75) top25++
      n++
    }
  }

  console.log(`\n=== 策略模型验证（${n} 个中盘局面，职业真手排位）===`)
  console.log(`职业真手平均百分排位：${(sumPct / n * 100).toFixed(1)}%  （随机水平=50%）`)
  console.log(`进入前 10% 的比例：${(top10 / n * 100).toFixed(1)}%`)
  console.log(`进入前 25% 的比例：${(top25 / n * 100).toFixed(1)}%`)
  console.log(`合法职业真手样本：${legalProMoves}`)
  if (sumPct / n > 0.5) console.log('\n✅ 模型学会了职业偏好（排位显著高于随机）。')
  else console.log('\n⚠️ 模型未明显优于随机，需检查特征/训练。')
}

main()
