import { PROBLEM_POOLS } from '../lib/game/problem-generator'
import { GoRules } from '../lib/game/rules'

function dump(id: string, cat: string, diff: number) {
  const probs = PROBLEM_POOLS[cat](diff)
  const p = probs.find(x => x.id === id)!
  const b = p.boardState
  const size = b.length
  console.log(`\n=== ${id} (size ${size}) 设计答案 ${JSON.stringify(p.correctMoves)} ===`)
  // 打印棋盘 列x 行y
  let header = 'y\\x '
  for (let x = 0; x < size; x++) header += String(x).padStart(3)
  console.log(header)
  for (let y = 0; y < size; y++) {
    let row = String(y).padStart(3) + ' '
    for (let x = 0; x < size; x++) {
      const v = b[y][x]
      let c = '.'
      if (v === 1) c = 'B'
      else if (v === 2) c = 'W'
      // 标记设计答案
      if (p.correctMoves.some(m => m.x === x && m.y === y)) c = '*'
      row += c.padStart(3)
    }
    console.log(row)
  }
  // 列出所有能提子的点
  const r = new GoRules(size)
  const caps: string[] = []
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (b[y][x] !== 0) continue
    const tr = new GoRules(size); tr.loadState(b)
    if (!tr.isValidMove(x, y, 'black')) continue
    const res = tr.placeStone(x, y, 'black')
    if (res.captured.length > 0) caps.push(`(${x},${y})提${res.captured.length}`)
  }
  console.log('黑可提子点:', caps.join(' '))
}

dump('capture-1-3', 'capture', 1)
dump('tesuji-1-2', 'tesuji', 1)
