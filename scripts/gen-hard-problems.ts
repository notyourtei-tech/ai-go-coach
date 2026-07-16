// 一次性工具：自动为白棋块构造“仅剩一气”的吃子题（黑棋填满白棋所有
// 正交邻点、只留 answer 那一气），保证 atari=1 且 answer 必提子。
// 另含 4 道直三做活题（经典两真眼形）。打印验证通过的题为 JSON。
// 运行：npx tsx scripts/gen-hard-problems.ts
import { GoRules } from '../lib/game/rules'

type Stone = 0 | 1 | 2
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]

interface CapShape {
  kind: 'capture'
  id: string
  difficulty: number
  size: number
  white: [number, number][] // 白棋块坐标
  answer: [number, number] // 必须是白棋块的正交邻点（最后一气）
  question: string
  hints: string[]
  explanation: string
  aiTip: string
  tags: string[]
}
interface LiveShape {
  kind: 'live'
  id: string
  difficulty: number
  size: number
  black: [number, number][] // 黑棋已有棋形
  answer: [number, number] // 做出两真眼的一手
  question: string
  hints: string[]
  explanation: string
  aiTip: string
  tags: string[]
}

const caps: CapShape[] = [
  {
    kind: 'capture', id: 'hard-cap-2x2-left', difficulty: 3, size: 9,
    white: [[1, 1], [1, 2], [2, 1], [2, 2]], answer: [0, 1],
    question: '黑先。白棋 2×2 四子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['白棋四子只剩一口气', '收到那口气即可提子'],
    explanation: '白 2×2 四子组唯一的最后一口气在左侧，黑棋落子即提掉四子。',
    aiTip: '吃子先数气。2×2 四子被围、只剩一气时，收到那口气就能整块提掉。',
    tags: ['吃子', '收气', '2x2'],
  },
  {
    kind: 'capture', id: 'hard-cap-2x2-top', difficulty: 3, size: 9,
    white: [[4, 4], [4, 5], [5, 4], [5, 5]], answer: [4, 3],
    question: '黑先。白棋 2×2 四子被黑棋围在中腹，仅剩最后一口气。请一手提掉。',
    hints: ['白棋四子只剩一口气', '那口气在上方'],
    explanation: '白 2×2 四子组唯一的最后一口气在上方，黑棋落子即提掉四子。',
    aiTip: '中腹的 2×2 收气与角部同理：整块只剩一气时，落子收气即可提掉。',
    tags: ['吃子', '收气', '2x2'],
  },
  {
    kind: 'capture', id: 'hard-cap-L5', difficulty: 4, size: 9,
    white: [[1, 3], [1, 4], [1, 5], [2, 4], [3, 4]], answer: [0, 4],
    question: '黑先。白棋“L 形”五子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['白棋五子呈 L 形', '最后一口气在 L 的长臂外端'],
    explanation: '白 L 形五子组唯一的最后一口气在左侧外端，黑棋落子即提掉五子。',
    aiTip: 'L 形、曲形长块的收气：先看清整块的气，找到唯一的最后一口气再收。',
    tags: ['吃子', '收气', 'L形'],
  },
  {
    kind: 'capture', id: 'hard-cap-snake', difficulty: 4, size: 9,
    white: [[2, 2], [3, 2], [4, 2], [4, 3], [4, 4]], answer: [1, 2],
    question: '黑先。白棋“蛇形”五子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['白棋五子呈蛇形', '最后一口气在蛇尾'],
    explanation: '白蛇形五子组唯一的最后一口气在蛇尾外端，黑棋落子即提掉五子。',
    aiTip: '蛇形长块的收气：顺着棋形数气，蛇头蛇尾都可能是最后一气，看准再收。',
    tags: ['吃子', '收气', '蛇形'],
  },
  {
    kind: 'capture', id: 'hard-cap-plus', difficulty: 4, size: 9,
    white: [[3, 3], [2, 4], [4, 4], [3, 5], [3, 4]], answer: [3, 2],
    question: '黑先。白棋“十字”五子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['白棋五子呈十字', '最后一口气在竖笔顶端'],
    explanation: '白十字五子组唯一的最后一口气在竖笔顶端，黑棋落子即提掉五子。',
    aiTip: '十字、梅花等多臂棋形：先看清整块的气，找到唯一的最后一口气再收。',
    tags: ['吃子', '收气', '十字'],
  },
  {
    kind: 'capture', id: 'hard-cap-throwin', difficulty: 5, size: 9,
    white: [[1, 1], [1, 2], [1, 3], [2, 1], [2, 3], [3, 1], [3, 2], [3, 3]], answer: [2, 2],
    question: '黑先。白棋围出一个“眼”，但那眼正是它唯一的气。请走出“扑”（填眼）净吃白棋整块。',
    hints: ['白棋围出的眼就是它唯一的气', '直接填进眼里即可提子'],
    explanation: '白棋八子围出一个眼，那眼正是它唯一的气。黑棋填进眼里，白棋因无气被整块提掉。',
    aiTip: '“填眼”吃子：当对方围出的眼就是它唯一的气时，直接填进去即可提掉整块，不必绕路。',
    tags: ['吃子', '填眼', '手筋'],
  },
  {
    kind: 'capture', id: 'hard-cap-bigL', difficulty: 5, size: 9,
    white: [[5, 5], [5, 6], [5, 7], [6, 5], [7, 5], [6, 6]], answer: [4, 5],
    question: '黑先。白棋“大 L 形”六子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['白棋六子呈大 L 形', '最后一口气在 L 的转角外'],
    explanation: '白大 L 形六子组唯一的最后一口气在转角外端，黑棋落子即提掉六子。',
    aiTip: '大 L 形长块的收气：转角处往往是最后一气，看准再收。',
    tags: ['吃子', '收气', '大L形'],
  },
  {
    kind: 'capture', id: 'hard-cap-T', difficulty: 4, size: 9,
    white: [[6, 2], [6, 3], [6, 4], [5, 3], [7, 3]], answer: [6, 1],
    question: '黑先。白棋“T 形”五子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['白棋五子呈 T 形', '最后一口气在竖笔顶端'],
    explanation: '白 T 形五子组唯一的最后一口气在竖笔顶端，黑棋落子即提掉五子。',
    aiTip: 'T 形棋块的收气：竖笔顶端常是最后一气，数准再收。',
    tags: ['吃子', '收气', 'T形'],
  },
  {
    kind: 'capture', id: 'hard-cap-corner3', difficulty: 3, size: 9,
    white: [[0, 1], [1, 0], [1, 1]], answer: [0, 0],
    question: '黑先。角部白棋三子被黑棋围住，仅剩最后一口气。请一手提掉。',
    hints: ['角部白三子只剩一口气', '那口气就在角上'],
    explanation: '角部白三子组唯一的最后一口气在角点（0,0），黑棋落子即提掉三子。',
    aiTip: '角部三子的收气：角点常是最后一气。占之即可提子。',
    tags: ['吃子', '收气', '角部'],
  },
  {
    kind: 'capture', id: 'hard-cap-ring8', difficulty: 5, size: 9,
    white: [[2, 2], [2, 3], [2, 4], [3, 2], [3, 4], [4, 2], [4, 3], [4, 4]], answer: [3, 3],
    question: '黑先。白棋围出一个“眼”，但那眼正是它唯一的气。请填眼净吃白棋整块。',
    hints: ['白棋围出的眼就是它唯一的气', '填进眼里即可提子'],
    explanation: '白棋八子围出一个眼，那眼正是它唯一的气。黑棋填进眼里，白棋因无气被整块提掉。',
    aiTip: '填眼吃子：对方围出的眼若恰是唯一的气，直接填入即提整块。这是收气吃子的常用手筋。',
    tags: ['吃子', '填眼', '手筋'],
  },
]

// 直三做活（经典两真眼形）：黑三子成“三”，两端有黑帽，落中点做两真眼。
const lives: LiveShape[] = [
  {
    kind: 'live', id: 'hard-live-left', difficulty: 3, size: 9,
    black: [[1, 1], [1, 2], [1, 3], [0, 0], [0, 4], [1, 0], [1, 4]], answer: [0, 2],
    question: '黑先活。黑棋在左边围出“直三”，请走出做活的关键一手。',
    hints: ['直三的眼位要点在中间', '占据中间点即可做出两只真眼'],
    explanation: '黑棋走直三中间（0,2），左右两侧各成一个真眼，黑棋两眼活棋。',
    aiTip: '直三做活：占据中间要点即活。口诀“敌之要点即我之要点”。',
    tags: ['做活', '直三', '边上'],
  },
  {
    kind: 'live', id: 'hard-live-top', difficulty: 3, size: 9,
    black: [[1, 1], [2, 1], [3, 1], [0, 0], [4, 0], [0, 1], [4, 1]], answer: [2, 0],
    question: '黑先活。黑棋在上边围出“直三”，请找出做活要点。',
    hints: ['上边直三同样点中间', '做出左右两只眼'],
    explanation: '黑棋走直三中间（2,0），左右两端各成一真眼，黑棋活棋。',
    aiTip: '上边做活与边同理：直三点中间，做出两只真眼。',
    tags: ['做活', '直三', '上边'],
  },
  {
    kind: 'live', id: 'hard-live-right', difficulty: 3, size: 9,
    black: [[7, 1], [7, 2], [7, 3], [8, 0], [8, 4], [7, 0], [7, 4]], answer: [8, 2],
    question: '黑先活。黑棋在右边围出“直三”，请找出做活要点。',
    hints: ['右边直三点中间', '做出左右两只眼'],
    explanation: '黑棋走直三中间（8,2），左右两端各成一真眼，黑棋活棋。',
    aiTip: '右边做活：直三点中间，做出两只真眼。',
    tags: ['做活', '直三', '右边'],
  },
  {
    kind: 'live', id: 'hard-live-bottom', difficulty: 3, size: 9,
    black: [[1, 7], [2, 7], [3, 7], [0, 8], [4, 8], [0, 7], [4, 7]], answer: [2, 8],
    question: '黑先活。黑棋在下边围出“直三”，请找出做活要点。',
    hints: ['下边直三点中间', '做出左右两只眼'],
    explanation: '黑棋走直三中间（2,8），左右两端各成一真眼，黑棋活棋。',
    aiTip: '下边做活：直三点中间，做出两只真眼。',
    tags: ['做活', '直三', '下边'],
  },
]

function countSingleEyes(b: Stone[][], eye: Stone): number {
  const n = b.length
  let e = 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (b[y][x] !== 0) continue
    let ok = true
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue
      if (b[ny][nx] !== eye) { ok = false; break }
    }
    if (ok) e++
  }
  return e
}

function buildBoard(size: number, stones: [number, number, number][]): Stone[][] {
  const b: Stone[][] = Array.from({ length: size }, () => Array<Stone>(size).fill(0))
  for (const [x, y, c] of stones) if (x >= 0 && x < size && y >= 0 && y < size) b[y][x] = c as Stone
  return b
}

function orthNeighbors(size: number, white: [number, number][]): [number, number][] {
  const set = new Set<string>()
  const out: [number, number][] = []
  const wset = new Set(white.map(([x, y]) => `${x},${y}`))
  for (const [x, y] of white) for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
    const k = `${nx},${ny}`
    if (wset.has(k)) continue
    if (!set.has(k)) { set.add(k); out.push([nx, ny]) }
  }
  return out
}

const emitted: Record<string, unknown>[] = []
const report: string[] = []

for (const c of caps) {
  const nb = orthNeighbors(c.size, c.white)
  const ans = `${c.answer[0]},${c.answer[1]}`
  if (!nb.some(([x, y]) => `${x},${y}` === ans)) {
    report.push(`XX ${c.id} — answer 不是白棋的正交邻点`)
    continue
  }
  const blackCells = nb.filter(([x, y]) => `${x},${y}` !== ans).map(([x, y]) => [x, y, 1] as [number, number, number])
  const whiteCells = c.white.map(([x, y]) => [x, y, 2] as [number, number, number])
  const stones = [...whiteCells, ...blackCells] as [number, number, number][]
  const b = buildBoard(c.size, stones)
  const r = new GoRules(c.size); r.loadState(b)
  if (!r.isValidMove(c.answer[0], c.answer[1], 'black')) {
    report.push(`XX ${c.id} — answer 非法`)
    continue
  }
  const res = r.placeStone(c.answer[0], c.answer[1], 'black')
  const cap = res.captured.length
  if (cap === 0) {
    report.push(`XX ${c.id} — answer 未提子 (cap=0)`)
    continue
  }
  emitted.push({
    id: c.id, type: 'capture', label: '计算力', difficulty: c.difficulty,
    boardSize: c.size, stones, question: c.question,
    correctMoves: [{ x: c.answer[0], y: c.answer[1] }],
    hints: c.hints, explanation: c.explanation, aiTip: c.aiTip, tags: c.tags, verify: 'capture',
  })
  report.push(`OK ${c.id} — cap=${cap}`)
}

function countEyesLive(b: Stone[][], black: [number, number][]): number {
  const board = buildBoard(9, black.map(([x, y]) => [x, y, 1] as [number, number, number]))
  return countSingleEyes(board, 1)
}
for (const l of lives) {
  const before = countEyesLive(buildBoard(9, l.black.map(([x, y]) => [x, y, 1] as [number, number, number])), l.black)
  const r = new GoRules(9); r.loadState(buildBoard(9, l.black.map(([x, y]) => [x, y, 1] as [number, number, number])))
  if (!r.isValidMove(l.answer[0], l.answer[1], 'black')) {
    report.push(`XX ${l.id} — answer 非法`)
    continue
  }
  r.placeStone(l.answer[0], l.answer[1], 'black')
  const after = countSingleEyes(r.getBoard(), 1)
  if (after < 2) {
    report.push(`XX ${l.id} — 落子后真眼仅 ${after}`)
    continue
  }
  emitted.push({
    id: l.id, type: 'life_death', label: '死活题', difficulty: l.difficulty,
    boardSize: 9, stones: l.black.map(([x, y]) => [x, y, 1] as [number, number, number]),
    question: l.question,
    correctMoves: [{ x: l.answer[0], y: l.answer[1] }],
    hints: l.hints, explanation: l.explanation, aiTip: l.aiTip, tags: l.tags, verify: 'live',
  })
  report.push(`OK ${l.id} — beforeEyes=${before} afterEyes=${after}`)
}

for (const e of emitted) console.log(JSON.stringify(e))
console.error('SUMMARY:\n  ' + report.join('\n  '))
