// 用真实围棋规则引擎校验 + 自动建议正确着法
import { GoRules } from '../lib/game/rules'
import { Player, CellValue } from '../lib/types/game'
import { PROBLEM_POOLS } from '../lib/game/problem-generator'

function colorNum(p: Player): CellValue { return p === 'black' ? 1 : 2 }

function countTrueEyesForColor(board: CellValue[][], eyeColor: CellValue): number {
  const size = board.length
  const DIRS = [[1,0],[-1,0],[0,1],[0,-1]]
  let eyes = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== 0) continue
      let ok = true
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
        if (board[ny][nx] !== eyeColor) { ok = false; break }
      }
      if (ok) eyes++
    }
  }
  return eyes
}

// 该色是否整体至少有2个真眼 (粗略: 全局真眼数>=2 视为活)
function isAlive(board: CellValue[][], color: CellValue): boolean {
  return countTrueEyesForColor(board, color) >= 2
}

function detectMover(board: CellValue[][], m: {x:number;y:number}): Player {
  const r = new GoRules(board.length)
  r.loadState(board)
  if (r.isValidMove(m.x, m.y, 'black')) return 'black'
  if (r.isValidMove(m.x, m.y, 'white')) return 'white'
  return 'black'
}

// 暴力搜索最佳着法
function suggestMove(board: CellValue[][], mover: Player, kind: 'capture'|'live'|'connect'|'legal', targetColor: CellValue): {x:number;y:number;info:string} | null {
  const size = board.length
  const r = new GoRules(size)
  let best: {x:number;y:number;score:number;info:string} | null = null
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (board[y][x] !== 0) continue
    const tr = new GoRules(size); tr.loadState(board)
    if (!tr.isValidMove(x, y, mover)) continue
    const res = tr.placeStone(x, y, mover)
    let score = -1; let info = ''
    if (kind === 'capture') { score = res.captured; info = `提${res.captured}子` }
    else if (kind === 'live') {
      const eyes = countTrueEyesForColor(tr.getBoard(), targetColor)
      score = eyes * 100; info = `真眼${eyes}`
    } else if (kind === 'connect') {
      // 落子后两块 targetColor 是否连通 (简化: 若落子点四邻有>=2个同色组且合并后气>=2)
      const nb: Set<number> = new Set()
      const DIRS=[[1,0],[-1,0],[0,1],[0,-1]]
      for (const [dx,dy] of DIRS){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=size||ny>=size)continue;if(board[ny][nx]===targetColor)nb.add(ny*size+nx)}
      score = nb.size * 10; info = `连接${nb.size}块`
    } else { score = 1; info = '合法' }
    if (!best || score > best.score) best = { x, y, score, info }
  }
  return best ? { x: best.x, y: best.y, info: best.info } : null
}

interface Issue { id: string; msg: string }
const issues: Issue[] = []
const suggestions: string[] = []

for (const [cat, gen] of Object.entries(PROBLEM_POOLS)) {
  for (const diff of [1, 2, 3]) {
    let problems: any[]
    try { problems = gen(diff) } catch (e) { issues.push({ id:`${cat}-${diff}`, msg:`gen抛错:${(e as Error).message}` }); continue }
    if (!problems?.length) { issues.push({ id:`${cat}-${diff}`, msg:`无题` }); continue }
    for (const p of problems) {
      const size = p.boardSize
      if (!Array.isArray(p.boardState) || p.boardState.length !== size) { issues.push({id:p.id,msg:`尺寸不符`}); continue }
      const label = (p.categoryLabel||'')+(p.question||'')
      const kind: 'capture'|'live'|'connect'|'legal' =
        /capture|吃子|提/.test(label) ? 'capture' :
        /活|live/i.test(label) ? 'live' :
        /连接|connect/.test(label) ? 'connect' : 'legal'
      for (const m of p.correctMoves) {
        const r = new GoRules(size); r.loadState(p.boardState)
        const mover = detectMover(p.boardState, m)
        const targetColor = colorNum(mover)
        if (!r.isValidMove(m.x, m.y, mover)) {
          const sug = suggestMove(p.boardState, mover, kind, targetColor)
          issues.push({ id:p.id, msg:`正确着法(${m.x},${m.y})对${mover}非法` })
          suggestions.push(`  → ${p.id} [${cat}/${diff}] 设计(${m.x},${m.y})非法, 建议(${sug?.x},${sug?.y}) ${sug?.info||'无'}`)
          continue
        }
        const res = r.placeStone(m.x, m.y, mover)
        if (kind === 'capture' && res.captured.length === 0) {
          const sug = suggestMove(p.boardState, mover, 'capture', targetColor)
          issues.push({ id:p.id, msg:`吃子题(${m.x},${m.y})未提子` })
          suggestions.push(`  → ${p.id} 设计(${m.x},${m.y})未提子, 建议(${sug?.x},${sug?.y}) ${sug?.info||'无'}`)
        }
        if (kind === 'live' && !isAlive(r.getBoard(), targetColor)) {
          const sug = suggestMove(p.boardState, mover, 'live', targetColor)
          const eyes = countTrueEyesForColor(r.getBoard(), targetColor)
          issues.push({ id:p.id, msg:`做活题(${m.x},${m.y})真眼仅${eyes}` })
          suggestions.push(`  → ${p.id} 设计(${m.x},${m.y})眼${eyes}, 建议(${sug?.x},${sug?.y}) ${sug?.info||'无'}`)
        }
      }
    }
  }
}

if (issues.length === 0) console.log('✅ 所有练习题校验通过。')
else {
  console.log(`❌ ${issues.length} 处问题:`)
  for (const i of issues) console.log(`  [${i.id}] ${i.msg}`)
  console.log('\n建议修正:')
  for (const s of suggestions) console.log(s)
  process.exit(1)
}
