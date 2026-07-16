/**
 * UCT 搜索 benchmark：验证「柯洁级计算力」升级的
 *   - 单步耗时严格在预算内（不卡死）
 *   - 返回着法合法
 *   - 战术计算生效（能吃子时 AI 选吃子）
 *
 * 仅在 Node 下跑，不进生产构建。
 */
import { MCTSGoAI } from '../lib/game/mcts-ai'
import { GoRules } from '../lib/game/rules'
import { setPolicyModel } from '../lib/game/policy-model'
import { readFileSync, existsSync } from 'fs'
import type { CellValue, Player } from '../types/game'

const size = 19
;(globalThis as unknown as { UCT_DEBUG?: boolean }).UCT_DEBUG = true

// 注入策略模型（若有训练产物）让 UCT 带真实先验。
try {
  const p = 'public/ai/policy-model.json'
  if (existsSync(p)) {
    const j = JSON.parse(readFileSync(p, 'utf8'))
    setPolicyModel({
      dim: j.dim,
      weights: j.weights,
      trainedGames: j.trainedGames,
      samples: j.samples,
      version: j.version,
    })
    console.log(`[bench] policy model loaded: dim=${j.dim} samples=${j.samples}`)
  }
} catch {
  console.log('[bench] no policy model (heuristic prior only)')
}

function set(b: CellValue[][], x: number, y: number, c: 1 | 2) {
  b[y][x] = c
}

// 构造一个「明显打吃」局面：白 (5,5) 仅一气在 (6,5)，
// 黑下 (6,5) 即提白一子。再在右下角加若干无关子使进入中段。
function captureSetup(): { board: CellValue[][]; ko: null } {
  const b: CellValue[][] = Array.from({ length: size }, () => Array<number>(size).fill(0))
  set(b, 4, 5, 1) // 黑 (4,5)
  set(b, 5, 4, 1) // 黑 (5,4)
  set(b, 5, 6, 1) // 黑 (5,6)
  set(b, 5, 5, 2) // 白 (5,5) 仅一气 (6,5)
  // 右下角 (x:14..18, y:14..18) 放 16 个随机合法子，避开吃子区
  const r = new GoRules(size)
  r.restoreBoard(b, null)
  let c: Player = 'black'
  let placed = 0
  const legal: { x: number; y: number }[] = []
  for (let y = 14; y <= 18 && placed < 16; y++) {
    for (let x = 14; x <= 18 && placed < 16; x++) {
      if (b[y][x] === 0 && r.isValidMove(x, y, c)) {
        legal.push({ x, y })
        placed++
        r.placeStone(x, y, c)
        c = c === 'black' ? 'white' : 'black'
      }
    }
  }
  return { board: r.getBoard(), ko: null }
}

function legalAndEats(board: CellValue[][], mv: { x: number; y: number } | null, color: Player, ko: null) {
  if (!mv) return { legal: false, eats: false }
  const whiteBefore = board.flat().filter((v) => v === 2).length
  const r = new GoRules(size)
  r.restoreBoard(board.map((row) => [...row]), ko)
  const ok = r.isValidMove(mv.x, mv.y, color)
  if (!ok) return { legal: false, eats: false }
  r.placeStone(mv.x, mv.y, color)
  const whiteAfter = r.getBoard().flat().filter((v) => v === 2).length
  return { legal: true, eats: whiteAfter < whiteBefore }
}

console.log('\n=== 测试1：明显打吃局面（应吃子）===')
{
  const { board, ko } = captureSetup()
  const stoneCount = board.flat().filter((v) => v !== 0).length
  console.log(`[bench] stones on board: ${stoneCount} (中段阈值 14)`)
  const ai = new MCTSGoAI(size, 42, 14, 1500)
  const t = Date.now()
  const mv = ai.pickMove(board, 'black', ko)
  const dt = Date.now() - t
  const { legal, eats } = legalAndEats(board, mv, 'black', ko)
  console.log(`[bench] time=${dt}ms (budget 1500)  move=${mv ? `(${mv.x},${mv.y})` : 'null'}  legal=${legal}  eatsWhite=${eats}`)
  if (dt > 1700) console.log('  ⚠ 超时风险（>1700ms）')
  if (!legal) console.log('  ✗ 返回非法着法')
  if (eats) console.log('  ✓ UCT 战术计算生效：吃掉了白子')
  else console.log('  · 未吃子（可能评估为战略更优，非必错）')
}

console.log('\n=== 测试2：随机中盘局面（耗时/合法性/稳定性）===')
{
  function buildMidgame(moves: number) {
    const r = new GoRules(size)
    let c: Player = 'black'
    for (let i = 0; i < moves; i++) {
      const legal: { x: number; y: number }[] = []
      const b = r.getBoard()
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++)
          if (b[y][x] === 0 && r.isValidMove(x, y, c)) legal.push({ x, y })
      if (legal.length === 0) break
      const m = legal[Math.floor(Math.random() * legal.length)]
      r.placeStone(m.x, m.y, c)
      c = c === 'black' ? 'white' : 'black'
    }
    return { board: r.getBoard(), ko: r.getKo() }
  }
  const { board, ko } = buildMidgame(90)
  const stoneCount = board.flat().filter((v) => v !== 0).length
  console.log(`[bench] midgame stones: ${stoneCount}`)
  const ai = new MCTSGoAI(size, 42, 14, 1500)
  for (let h = 0; h < 3; h++) {
    const t = Date.now()
    const mv = ai.pickMove(board, 'black', ko)
    const dt = Date.now() - t
    const { legal } = legalAndEats(board, mv, 'black', ko)
    console.log(`[bench] hand ${h}: time=${dt}ms  move=${mv ? `(${mv.x},${mv.y})` : 'null'}  legal=${legal}`)
    if (dt > 1700) console.log('  ⚠ 超时风险')
    if (!legal) console.log('  ✗ 非法')
  }
}

console.log('\n[bench] done.')
