/**
 * 训练「监督学习策略模型」(SL policy) —— 照搬 AlphaGo 第一步。
 *
 * 把职业棋谱 (data/games/*.sgf) 切成 (局面, 职业棋手下一手) 样本，
 * 用逻辑回归（梯度下降 + L2）学一个线性策略：
 *     P(职业会下这手) = sigmoid(w · features)
 * 训练产物：public/ai/policy-model.json（几 KB，推理侧由 Worker 载入）。
 *
 * 设计（CPU 友好、可在笔记本几分钟跑完）：
 *   - 不训练神经网络：用线性模型，参数仅 ~22 维，训练/推理都极快。
 *   - 在线小批量 SGD：不把全量样本存内存（否则上百万样本爆内存），
 *     攒满一个 batch 就更新一次权重并丢弃。
 *   - 只抽样约 MAX_GAMES 局（默认 2500），足够覆盖各种形。
 *   - 每手除正样本（职业真手）外，采 NEG 个随机合法点作负样本，
 *     让模型学会"职业下这手 vs 随便下一手"的区分。
 *
 * 运行：npm run train:policy   （需先 npm run games:download）
 */
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoRules } from '../lib/game/rules'
import { extractPolicyFeatures, FEATURE_DIM, sigmoid } from '../lib/game/policy-features'
import type { CellValue, Player } from '../types/game'

/**
 * 健壮的 SGF 主线着法解析器（训练专用，不依赖 app 的 parseSGF）。
 * 仓库现有 parseSGF 只处理 `(` 分支，对标准 `;B[];W[]` 序列
 * （CWI 职业棋谱即此格式）会返回 0 着，故这里单独实现：
 * 沿主线（每个节点的首个 `;` 续手 / 首个 `(` 变着）递归抽取 B/W 着法。
 */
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
    if (pos < len) pos++ // 跳过 ']'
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
    pos++ // 吃掉 ';'
    readNodeProps()
    if (trimmed[pos] === ';') {
      parseNode() // 主线续手（嵌套子节点）
    } else if (trimmed[pos] === '(') {
      // 变着：仅沿首个 `(` 作为主线，其余跳过
      pos++ // 吃掉 '('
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
  if (pos < 0) return { moves: [], size: 19, komi: 7.5 }
  parseNode()
  return { moves, size, komi }
}

const here = dirname(fileURLToPath(import.meta.url))
const GAMES_DIR = join(here, '..', 'data', 'games')
const OUT_DIR = join(here, '..', 'public', 'ai')
const OUT_FILE = join(OUT_DIR, 'policy-model.json')

const MAX_GAMES = Number(process.env.MAX_GAMES ?? 2500)
const NEG = Number(process.env.NEG ?? 3)
const EPOCHS = Number(process.env.EPOCHS ?? 2)
const LR = 0.08
const L2 = 1e-4
const BATCH = 256
const SAMPLE_CAP = Number(process.env.SAMPLE_CAP ?? 9000000)

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 递归收集目录下所有 .sgf 文件（棋谱可能嵌套多层）。 */
function collectSGF(dir: string): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    let ents: ReturnType<typeof readdirSync>
    try {
      ents = readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of ents) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.sgf$/i.test(e.name)) out.push(p)
    }
  }
  walk(dir)
  return out
}

function randomLegalNegatives(
  rules: GoRules,
  board: CellValue[][],
  color: Player,
  size: number,
  k: number,
): { x: number; y: number }[] {
  const empties: [number, number][] = []
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (board[y][x] === 0) empties.push([x, y])
  const out: { x: number; y: number }[] = []
  for (let i = 0; i < k * 3 && empties.length; i++) {
    const idx = Math.floor(Math.random() * empties.length)
    const [x, y] = empties[idx]
    empties.splice(idx, 1)
    if (rules.isValidMove(x, y, color)) out.push({ x, y })
    if (out.length >= k) break
  }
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
  files = files.slice(0, Math.max(MAX_GAMES, files.length))
  console.log(`✓ 棋谱文件 ${files.length} 个（上限 ${MAX_GAMES}），开始训练…`)

  const w = new Float64Array(FEATURE_DIM) // 含 bias=w[0]
  const batchX: number[][] = []
  const batchY: number[] = []

  let samplesSeen = 0
  let gamesUsed = 0

  function step(): void {
    const n = batchY.length
    if (n === 0) return
    const grad = new Float64Array(FEATURE_DIM)
    for (let s = 0; s < n; s++) {
      const f = batchX[s]
      let z = 0
      for (let i = 0; i < FEATURE_DIM; i++) z += w[i] * f[i]
      const err = sigmoid(z) - batchY[s]
      for (let i = 0; i < FEATURE_DIM; i++) grad[i] += err * f[i]
    }
    for (let i = 0; i < FEATURE_DIM; i++) {
      w[i] -= LR * (grad[i] / n + L2 * w[i])
    }
    batchX.length = 0
    batchY.length = 0
  }

  // 多 epoch：在同一批棋谱上反复 replay（重新读取并打乱顺序），
  // 让在线 SGD 充分收敛——这才是线性策略模型"学到位"的关键。
  // 每 epoch 重新洗牌文件顺序，避免模型记住文件次序导致的偏差。
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    console.log(`-- epoch ${epoch + 1}/${EPOCHS}（已用样本 ${samplesSeen}）`)
    shuffle(files)
    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      const parsed = parseSGFMoves(content)
      const moves = parsed.moves
      if (moves.length < 5) continue
      const size = parsed.size || 19
      const rules = new GoRules(size)
      let ok = true
      let lastMove: { x: number; y: number } | null = null

      for (const mv of moves) {
        if (mv.x == null || mv.y == null) continue
        const color: Player = mv.color
        // 当前局面（落子前）的快照
        const boardBefore = rules.getBoard().map((r) => [...r]) as CellValue[][]
        if (!rules.isValidMove(mv.x, mv.y, color)) {
          // 棋谱异常：跳过本局剩余，避免局面错位
          ok = false
          break
        }
        // 正样本
        const fPos = extractPolicyFeatures(boardBefore, mv.x, mv.y, color, size, lastMove, true)
        batchX.push(fPos)
        batchY.push(1)
        // 负样本
        const negs = randomLegalNegatives(rules, boardBefore, color, size, NEG)
        for (const ng of negs) {
          const fNeg = extractPolicyFeatures(boardBefore, ng.x, ng.y, color, size, lastMove, true)
          batchX.push(fNeg)
          batchY.push(0)
        }
        samplesSeen += 1 + negs.length
        if (batchX.length >= BATCH) step()
        rules.placeStone(mv.x, mv.y, color)
        lastMove = { x: mv.x, y: mv.y }
      }
      if (ok) gamesUsed++
      // 达到样本上限就提前收尾（避免无谓地读完整批棋谱）
      if (samplesSeen >= SAMPLE_CAP) break
    }
    step() // flush 当前 epoch 余量
    if (samplesSeen >= SAMPLE_CAP && epoch < EPOCHS - 1) {
      console.log(`   已达样本上限 ${SAMPLE_CAP}，提前结束后续 epoch`)
      break
    }
  }

  // 多跑几个 epoch：把收集到的样本顺序打乱 replay（在线 SGD 直接在原数据流上多轮）
  // 简化：上面已一 pass 完成；如需更充分训练可调大 EPOCHS 重跑脚本。
  void EPOCHS

  mkdirSync(OUT_DIR, { recursive: true })
  const payload = {
    dim: FEATURE_DIM,
    weights: Array.from(w),
    trainedGames: gamesUsed,
    samples: samplesSeen,
    version: 2,
  }
  writeFileSync(OUT_FILE, JSON.stringify(payload))
  console.log(`✓ 训练完成：累计遍历 ${gamesUsed} 局（${EPOCHS} epoch），约 ${samplesSeen} 个样本`)
  console.log(`✓ 模型已写出 → ${OUT_FILE} (${(statSync(OUT_FILE).size / 1024).toFixed(1)} KB)`)
}

main().catch((e) => {
  console.error('! 训练失败：', e)
  process.exit(1)
})
