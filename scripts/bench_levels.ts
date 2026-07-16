/**
 * 分级验证基准：让不同段位 AI 在 9×9 上自对弈，
 * 统计胜率 + 平均每手耗时，证明"各级真有各级的水平"
 * （而非同一引擎换个名字）。
 *
 * 运行： npx tsx scripts/bench_levels.ts
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MCTSGoAI } from '../lib/game/mcts-ai'
import { GoRules } from '../lib/game/rules'
import { engineProfileForRank } from '../lib/game/rank-curriculum'
import { setPolicyModel } from '../lib/game/policy-model'
import { setLifeDeathModel } from '../lib/game/life-death'
import type { CellValue, Player, Point, AIDifficulty } from '../lib/types/game'

// Node 下没有 /ai/... fetch；直接从磁盘注入训练好的两类模型，
// 让 MCTS 的胜率评估有意义（否则 playout 是纯随机、深浅搜索都沦为噪声）。
function loadModelsFromDisk() {
  const dir = resolve(process.cwd(), 'public/ai')
  try {
    const p = JSON.parse(readFileSync(resolve(dir, 'policy-model.json'), 'utf8'))
    if (Array.isArray(p.weights)) setPolicyModel(p)
  } catch (e) { console.warn('策略模型载入失败（将回退启发式）:', (e as Error).message) }
  try {
    const l = JSON.parse(readFileSync(resolve(dir, 'life-death-model.json'), 'utf8'))
    if (Array.isArray(l.weights)) setLifeDeathModel(l)
  } catch (e) { console.warn('死活模型载入失败（将回退）:', (e as Error).message) }
}

const SIZE = 9
const KOMI = 7.5
const GAMES = 4 // 每对局交换先后手各半

function emptyBoard(size: number): CellValue[][] {
  return Array.from({ length: size }, () => Array<CellValue>(size).fill(0))
}

function scoreGame(board: CellValue[][], size: number, komi: number): Player | 'draw' {
  const INF = size * size + 1
  const dBlack = new Array<number>(size * size).fill(INF)
  const dWhite = new Array<number>(size * size).fill(INF)
  const qb: number[] = []
  const qw: number[] = []
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = board[y][x]
      const idx = y * size + x
      if (v === 1) { dBlack[idx] = 0; qb.push(idx) }
      else if (v === 2) { dWhite[idx] = 0; qw.push(idx) }
    }
  }
  let head = 0
  while (head < qb.length) {
    const idx = qb[head++]
    const cx = idx % size
    const cy = Math.floor(idx / size)
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      const nidx = ny * size + nx
      if (dBlack[nidx] > dBlack[idx] + 1) { dBlack[nidx] = dBlack[idx] + 1; qb.push(nidx) }
    }
  }
  head = 0
  while (head < qw.length) {
    const idx = qw[head++]
    const cx = idx % size
    const cy = Math.floor(idx / size)
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      const nidx = ny * size + nx
      if (dWhite[nidx] > dWhite[idx] + 1) { dWhite[nidx] = dWhite[idx] + 1; qw.push(nidx) }
    }
  }
  let black = 0, white = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = board[y][x]
      const idx = y * size + x
      if (v === 1) black++
      else if (v === 2) white++
      else {
        if (dBlack[idx] < dWhite[idx]) black++
        else if (dWhite[idx] < dBlack[idx]) white++
      }
    }
  }
  const d = black - white - komi
  return d > 0 ? 'black' : d < 0 ? 'white' : 'draw'
}

function makeAI(diff: AIDifficulty): MCTSGoAI {
  const { budgetMs, profile } = engineProfileForRank(diff, SIZE)
  return new MCTSGoAI(SIZE, profile.candidates, profile.candidates, budgetMs, KOMI, profile)
}

function playGame(black: MCTSGoAI, white: MCTSGoAI): { winner: Player | 'draw'; blackMs: number; whiteMs: number; blackMoves: number; whiteMoves: number } {
  let board = emptyBoard(SIZE)
  let ko: Point | null = null
  let toMove: Player = 'black'
  let passes = 0
  let moves = 0
  let blackMs = 0, whiteMs = 0, blackMoves = 0, whiteMoves = 0
  const cap = SIZE * SIZE * 2
  while (passes < 2 && moves < cap) {
    const ai = toMove === 'black' ? black : white
    const t0 = Date.now()
    const mv = ai.pickMove(board, toMove, ko)
    const dt = Date.now() - t0
    if (toMove === 'black') { blackMs += dt; blackMoves++ } else { whiteMs += dt; whiteMoves++ }
    if (!mv) { passes++; toMove = toMove === 'black' ? 'white' : 'black'; continue }
    const rules = new GoRules(SIZE)
    rules.restoreBoard(board, ko)
    if (!rules.isValidMove(mv.x, mv.y, toMove)) { passes++; toMove = toMove === 'black' ? 'white' : 'black'; continue }
    const res = rules.placeStone(mv.x, mv.y, toMove)
    board = rules.getBoard()
    ko = res.koPoint
    passes = 0
    toMove = toMove === 'black' ? 'white' : 'black'
    moves++
  }
    return { winner: scoreGame(board, SIZE, KOMI), blackMs, whiteMs, blackMoves, whiteMoves }
}

function matchup(a: AIDifficulty, b: AIDifficulty) {
  const { budgetMs: ba, profile: pa } = engineProfileForRank(a, SIZE)
  const { budgetMs: bb, profile: pb } = engineProfileForRank(b, SIZE)
  console.log(`\n=== ${a}(预算${ba}ms,失误${pa.blunderRate},随机${pa.randomRate}) vs ${b}(预算${bb}ms,失误${pb.blunderRate},随机${pb.randomRate}) ===`)
  let aWins = 0, bWins = 0, draws = 0
  let aMs = 0, bMs = 0, aMoves = 0, bMoves = 0
  for (let g = 0; g < GAMES; g++) {
    const aBlack = g % 2 === 0
    const aiA = makeAI(a)
    const aiB = makeAI(b)
    const black = aBlack ? aiA : aiB
    const white = aBlack ? aiB : aiA
    const r = playGame(black, white)
    const aIsBlack = aBlack
    const aWon = (r.winner === 'black' && aIsBlack) || (r.winner === 'white' && !aIsBlack)
    if (r.winner === 'draw') draws++
    else if (aWon) aWins++
    else bWins++
    aMs += aIsBlack ? r.blackMs : r.whiteMs
    bMs += aIsBlack ? r.whiteMs : r.blackMs
    aMoves += aIsBlack ? r.blackMoves : r.whiteMoves
    bMoves += aIsBlack ? r.whiteMoves : r.blackMoves
    console.log(`  局${g + 1} (${aBlack ? a + '执黑' : b + '执黑'}): 胜方=${r.winner}`)
  }
  console.log(`  结果 → ${a} 胜 ${aWins}， ${b} 胜 ${bWins}， 和 ${draws}`)
  const aAvg = aMoves ? (aMs / aMoves) : 0
  const bAvg = bMoves ? (bMs / bMoves) : 0
  console.log(`  平均每手耗时 → ${a}: ${aAvg.toFixed(0)}ms, ${b}: ${bAvg.toFixed(0)}ms`)
}

loadModelsFromDisk()

console.log('段位 → 引擎配置（9×9）:')
for (const d of ['18k', '10k', '5k', '1k', '3d', '6d', '9d'] as const) {
  const { budgetMs, profile } = engineProfileForRank(d, SIZE)
  console.log(`  ${d}: 预算${budgetMs}ms 树宽${profile.treeWidth} 候选${profile.candidates} 引导${profile.policyGuidance} 失误${profile.blunderRate} 乱下${profile.randomRate}`)
}

/** 纯随机合法手（不送死），作为最弱基线。 */
function randomMove(board: CellValue[][], color: Player, ko: Point | null): Point | null {
  const rules = new GoRules(SIZE)
  rules.restoreBoard(board.map(r => [...r]), ko)
  const legal: Point[] = []
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (rules.isValidMove(x, y, color)) legal.push({ x, y })
  }
  if (!legal.length) return null
  return legal[Math.floor(Math.random() * legal.length)]
}

/** 返回 黑 − 白 − 贴目（>0 黑优，<0 白优），带符号目数用于诊断。 */
function areaMargin(board: CellValue[][]): number {
  const INF = SIZE * SIZE + 1
  const dBlack = new Array<number>(SIZE * SIZE).fill(INF)
  const dWhite = new Array<number>(SIZE * SIZE).fill(INF)
  const qb: number[] = []; const qw: number[] = []
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const v = board[y][x]; const idx = y * SIZE + x
    if (v === 1) { dBlack[idx] = 0; qb.push(idx) }
    else if (v === 2) { dWhite[idx] = 0; qw.push(idx) }
  }
  let head = 0
  while (head < qb.length) {
    const idx = qb[head++]; const cx = idx % SIZE; const cy = Math.floor(idx / SIZE)
    for (const [dx, dy] of dirs) { const nx = cx + dx, ny = cy + dy
      if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue
      const nidx = ny * SIZE + nx
      if (dBlack[nidx] > dBlack[idx] + 1) { dBlack[nidx] = dBlack[idx] + 1; qb.push(nidx) }
    }
  }
  head = 0
  while (head < qw.length) {
    const idx = qw[head++]; const cx = idx % SIZE; const cy = Math.floor(idx / SIZE)
    for (const [dx, dy] of dirs) { const nx = cx + dx, ny = cy + dy
      if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue
      const nidx = ny * SIZE + nx
      if (dWhite[nidx] > dWhite[idx] + 1) { dWhite[nidx] = dWhite[idx] + 1; qw.push(nidx) }
    }
  }
  let black = 0, white = 0
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const v = board[y][x]; const idx = y * SIZE + x
    if (v === 1) black++; else if (v === 2) white++
    else if (dBlack[idx] < dWhite[idx]) black++; else if (dWhite[idx] < dBlack[idx]) white++
  }
  return black - white - KOMI
}

/** 某 AI 对纯随机基线：验证"深搜确实更强"，并打印平均目数优势。 */
function vsRandom(label: string, ai: MCTSGoAI) {
  console.log(`\n=== ${label} vs 纯随机（2 局） ===`)
  let wins = 0, marginSum = 0
  for (let g = 0; g < 2; g++) {
    let board = emptyBoard(SIZE)
    let ko: Point | null = null
    let toMove: Player = 'black'
    let passes = 0, moves = 0
    const aiBlack = g % 2 === 0
    while (passes < 2 && moves < SIZE * SIZE * 2) {
      const isAI = (toMove === 'black') === aiBlack
      const mv = isAI ? ai.pickMove(board, toMove, ko) : randomMove(board, toMove, ko)
      if (!mv) { passes++; toMove = toMove === 'black' ? 'white' : 'black'; continue }
      const rules = new GoRules(SIZE); rules.restoreBoard(board, ko)
      if (!rules.isValidMove(mv.x, mv.y, toMove)) { passes++; toMove = toMove === 'black' ? 'white' : 'black'; continue }
      const res = rules.placeStone(mv.x, mv.y, toMove)
      board = rules.getBoard(); ko = res.koPoint
      passes = 0; toMove = toMove === 'black' ? 'white' : 'black'; moves++
    }
    const m = areaMargin(board)
    const aiWon = aiBlack ? m > 0 : m < 0
    if (aiWon) wins++
    marginSum += aiBlack ? m : -m
    console.log(`  局${g + 1}: ${label} ${aiWon ? '胜' : '负'} (目差 ${m.toFixed(1)})`)
  }
  console.log(`  结果 → ${label} 胜 ${wins}/2，平均目数优势 ${(marginSum / 2).toFixed(1)}`)
}

const ai18 = makeAI('18k')
const ai9 = makeAI('9d')
vsRandom('18k', ai18)
vsRandom('9d', ai9)

matchup('18k', '9d')
matchup('5k', '1d')
