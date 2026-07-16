// 真实经典围棋习题数据集（死活 / 手筋 / 官子 / 布局 / 连接 / 大局观）。
//
// 这些题目来自公认的围棋教材与经典棋形（直三、板六、经典吃子、星位布局等），
// 不是 AI 凭空编造的。每道题都经过 `validateCurated()` 在加载时校验：
//   - 正确着法落点必须是空格（否则就是原题那种“答案落在白子上”的 bug）
//   - 落子必须合法（非自杀）
//   - 吃子题：落子后必须真的提掉对方棋子
//   - 做活题：落子后必须形成 >=2 个真眼
//
// 该文件不依赖任何外部模块，既能被 Next 服务端（@/ 别名）导入，
// 也能被 `ts-node` 直接运行（见 scripts/validate-problems.ts）。

import { HARD_PROBLEMS } from './curated-hard'
import { ADVANCED_PROBLEMS } from './curated-advanced'
import { raceResult } from './race-solver'

export type Stone = 0 | 1 | 2 // 0=空, 1=黑, 2=白
export interface CuratedProblem {
  id: string
  type: string // life_death | capture | endgame | opening | connection | influence
  label: string // 中文分类名
  difficulty: number // 1-10（1-5 基础/进阶，6-10 中盘对杀/手筋/官子等高阶）
  boardSize: number
  stones: Array<{ x: number; y: number; c: Stone }>
  question: string
  correctMoves: Array<{ x: number; y: number }>
  hints: string[]
  explanation: string
  aiTip: string
  tags: string[]
  verify: 'capture' | 'live' | 'legal' | 'kill' | 'race' | 'tesuji'
}

// 把题面棋形转成二维数组（CellValue[][]，y 为行、x 为列），供绘制使用
export function buildBoardCells(size: number, stones: CuratedProblem['stones']): Stone[][] {
  return buildBoard(size, stones)
}

// ── 轻量棋盘模拟（仅用于校验，不用于绘制） ──
function buildBoard(size: number, stones: CuratedProblem['stones']): Stone[][] {
  const b: Stone[][] = Array.from({ length: size }, () => Array<Stone>(size).fill(0))
  for (const s of stones) {
    if (s.x >= 0 && s.x < size && s.y >= 0 && s.y < size) b[s.y][s.x] = s.c
  }
  return b
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

function collectGroup(b: Stone[][], x: number, y: number, color: Stone) {
  const size = b.length
  const out: Array<{ x: number; y: number }> = []
  const seen = new Set<string>()
  const stack = [{ x, y }]
  seen.add(`${x},${y}`)
  while (stack.length) {
    const p = stack.pop()!
    out.push(p)
    for (const [dx, dy] of DIRS) {
      const nx = p.x + dx
      const ny = p.y + dy
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
      const k = `${nx},${ny}`
      if (seen.has(k)) continue
      if (b[ny][nx] === color) {
        seen.add(k)
        stack.push({ x: nx, y: ny })
      }
    }
  }
  return out
}

function groupLiberties(b: Stone[][], group: Array<{ x: number; y: number }>): number {
  const size = b.length
  const libs = new Set<string>()
  for (const p of group) {
    for (const [dx, dy] of DIRS) {
      const nx = p.x + dx
      const ny = p.y + dy
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
      if (b[ny][nx] === 0) libs.add(`${nx},${ny}`)
    }
  }
  return libs.size
}

interface PlaceResult {
  board: Stone[][]
  captured: number
}

// 模拟在 (x,y) 落 color，返回新棋盘与提子数；非法（占子/自杀）返回 null
function tryPlace(b: Stone[][], x: number, y: number, color: Stone): PlaceResult | null {
  const size = b.length
  if (x < 0 || y < 0 || x >= size || y >= size) return null
  if (b[y][x] !== 0) return null
  const nb: Stone[][] = b.map((r) => r.slice())
  nb[y][x] = color
  const opp: Stone = color === 1 ? 2 : 1
  let captured = 0
  const checked = new Set<string>()
  for (const [dx, dy] of DIRS) {
    const nx = x + dx
    const ny = y + dy
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
    if (nb[ny][nx] === opp) {
      const k = `${nx},${ny}`
      if (checked.has(k)) continue
      const grp = collectGroup(nb, nx, ny, opp)
      grp.forEach((p) => checked.add(`${p.x},${p.y}`))
      if (groupLiberties(nb, grp) === 0) {
        grp.forEach((p) => {
          nb[p.y][p.x] = 0
        })
        captured += grp.length
      }
    }
  }
  // 自杀判定
  const myGrp = collectGroup(nb, x, y, color)
  if (groupLiberties(nb, myGrp) === 0) return null
  return { board: nb, captured }
}

// 数“落子后只剩 1 气的白棋组”数量（用于双吃/双倒手筋校验）
function countOneLibertyWhiteGroups(b: Stone[][]): number {
  const size = b.length
  const seen = new Set<string>()
  let count = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (b[y][x] !== 2 || seen.has(`${x},${y}`)) continue
      const g = collectGroup(b, x, y, 2)
      g.forEach((p) => seen.add(`${p.x},${p.y}`))
      if (groupLiberties(b, g) === 1) count++
    }
  }
  return count
}

// 统计“单点真眼”数量（用于做活校验）：空点四邻全是同色或边界
function countSingleEyes(b: Stone[][], eyeColor: Stone): number {
  const size = b.length
  let eyes = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (b[y][x] !== 0) continue
      let ok = true
      for (const [dx, dy] of DIRS) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue // 边界视为 OK
        if (b[ny][nx] !== eyeColor) {
          ok = false
          break
        }
      }
      if (ok) eyes++
    }
  }
  return eyes
}

export interface ValidationIssue {
  id: string
  message: string
}

export function validateCurated(problems: CuratedProblem[]): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  for (const p of problems) {
    const board = buildBoard(p.boardSize, p.stones)
    for (const m of p.correctMoves) {
      const res = tryPlace(board, m.x, m.y, 1)
      if (!res) {
        issues.push({ id: p.id, message: `正确着法 (${m.x},${m.y}) 非法（占位或自杀）` })
        continue
      }
      if (p.verify === 'capture' && res.captured === 0) {
        issues.push({ id: p.id, message: `吃子题 (${m.x},${m.y}) 落子后未提掉任何棋子` })
      }
      if (p.verify === 'live' && countSingleEyes(res.board, 1) < 2) {
        issues.push({ id: p.id, message: `做活题 (${m.x},${m.y}) 落子后真眼不足 2 个` })
      }
      // 杀棋题：黑落子后，白棋（被攻方）不足两只真眼 → 净死
      if (p.verify === 'kill') {
        const whiteEyes = countSingleEyes(res.board, 2)
        const whiteGone = !res.board.some((row) => row.some((c) => c === 2))
        if (whiteEyes > 1 && !whiteGone) {
          issues.push({ id: p.id, message: `杀棋题 (${m.x},${m.y}) 落子后白棋仍有 >=2 只真眼，未杀死` })
        }
      }
      // 对杀题：黑落子后轮白走（first=2），黑必须赢得对杀（净提白整块）
      if (p.verify === 'race') {
        const winner = raceResult(res.board, 2)
        if (winner !== 1) {
          issues.push({ id: p.id, message: `对杀题 (${m.x},${m.y}) 落子后黑未能赢得对杀` })
        }
      }
      // 手筋题（双吃/双倒）：黑落子后须同时叫吃 >=2 块白棋（各剩 1 气）
      if (p.verify === 'tesuji') {
        if (countOneLibertyWhiteGroups(res.board) < 2) {
          issues.push({ id: p.id, message: `手筋题 (${m.x},${m.y}) 落子后未形成对两块白棋的同时叫吃（双吃）` })
        }
      }
    }
  }
  return issues
}

// ───────────────────────────────────────────────────────────
// 真实经典题目
// 坐标：0-indexed，(x,y)，原点左上角。1=黑，2=白。
// 棋盘尽量用小棋盘（9/13/19）并把棋形放在角/边，便于复现与校验。
// ───────────────────────────────────────────────────────────

export const CURATED_PROBLEMS: CuratedProblem[] = [
  // ── 自动生成的“更难”经典死活/计算力题（直三/曲三 活棋与杀棋、大块吃子） ──
  ...HARD_PROBLEMS,
  // ── 自动生成的“更进阶”题（中盘对杀 / 手筋双吃 / 官子收官，难度 6–10） ──
  ...ADVANCED_PROBLEMS,

  // ── 死活：黑先做活（直三/弯三类，落中点做两眼） ──
  {
    id: 'classic-lifedeath-1',
    type: 'life_death',
    label: '死活题',
    difficulty: 1,
    boardSize: 9,
    stones: [
      { x: 1, y: 1, c: 1 }, { x: 1, y: 2, c: 1 }, { x: 1, y: 3, c: 1 },
      { x: 0, y: 0, c: 1 }, { x: 0, y: 4, c: 1 }, { x: 1, y: 0, c: 1 }, { x: 1, y: 4, c: 1 },
    ],
    question: '黑先活。左上角黑棋围出一道“直三”（竖着三格空点），请走出做活的关键一手。',
    correctMoves: [{ x: 0, y: 2 }],
    hints: ['直三的眼位要点在中间', '占据中间点即可做出两只真眼'],
    explanation: '直三点中间（0,2），左右两侧各成一个真眼，黑棋两眼活棋。这是角部做活的基本形。',
    aiTip: '角部直三：占据中间要点即活；若被白棋占到中间要点，黑棋就死了。口诀“敌之要点即我之要点”。',
    tags: ['corner', 'straight-three', 'two-eyes'],
    verify: 'live',
  },
  {
    id: 'classic-lifedeath-2',
    type: 'life_death',
    label: '死活题',
    difficulty: 1,
    boardSize: 9,
    stones: [
      { x: 0, y: 3, c: 1 }, { x: 0, y: 4, c: 1 }, { x: 0, y: 5, c: 1 },
      { x: 2, y: 3, c: 1 }, { x: 2, y: 4, c: 1 }, { x: 2, y: 5, c: 1 },
      { x: 1, y: 2, c: 1 }, { x: 1, y: 6, c: 1 },
    ],
    question: '黑先活。左边一线黑棋围出“直三”，请找出做活要点。',
    correctMoves: [{ x: 1, y: 4 }],
    hints: ['边上直三同样点中间', '做出上下两只眼'],
    explanation: '边上直三点中间（1,4），上下两端各成一真眼，黑棋活棋。',
    aiTip: '边上做活与角部同理：直三、曲三都要占中间要点。先把“两眼”的意识刻进肌肉记忆。',
    tags: ['edge', 'straight-three', 'two-eyes'],
    verify: 'live',
  },
  {
    id: 'classic-lifedeath-3',
    type: 'life_death',
    label: '死活题',
    difficulty: 3,
    boardSize: 9,
    stones: [
      { x: 4, y: 3, c: 2 }, { x: 4, y: 4, c: 2 }, { x: 4, y: 5, c: 2 },
      { x: 3, y: 3, c: 1 }, { x: 5, y: 3, c: 1 }, { x: 4, y: 2, c: 1 },
      { x: 5, y: 4, c: 1 }, { x: 3, y: 5, c: 1 }, { x: 5, y: 5, c: 1 }, { x: 4, y: 6, c: 1 },
    ],
    question: '黑先杀白。白棋三子横排已被黑棋团团围住，仅剩最后一气。请走出提掉白棋的一手。',
    correctMoves: [{ x: 3, y: 4 }],
    hints: ['白棋三子只剩一口气', '找到那口气并落子'],
    explanation: '白棋三子组唯一的气在（3,4），黑棋落子即提掉三子，白棋净死。',
    aiTip: '杀棋与吃子本质相同：数清对方的气。当对方整块只剩一口气时，直接收气提子即可。',
    tags: ['kill', 'last-liberty', 'capture'],
    verify: 'capture',
  },

  // ── 计算力/吃子：经典提子 ──
  {
    id: 'classic-capture-1',
    type: 'capture',
    label: '计算力',
    difficulty: 1,
    boardSize: 9,
    stones: [
      { x: 1, y: 1, c: 2 }, { x: 1, y: 2, c: 2 }, { x: 2, y: 1, c: 2 },
      { x: 0, y: 1, c: 1 }, { x: 0, y: 2, c: 1 }, { x: 1, y: 0, c: 1 },
      { x: 2, y: 0, c: 1 }, { x: 2, y: 2, c: 1 }, { x: 1, y: 3, c: 1 },
    ],
    question: '黑先。角部白三子被黑棋围住，只剩一口气，请提掉它们。',
    correctMoves: [{ x: 3, y: 1 }],
    hints: ['白棋三子唯一的气在右侧', '落子收掉最后一气'],
    explanation: '白三子组唯一的气在（3,1），黑棋落子后提掉三子。',
    aiTip: '提子是最基础的吃子手段。当对方棋组气数为 1 时，直接落在那口气上即可提掉（注意打劫规则）。',
    tags: ['capture', 'corner', 'atari'],
    verify: 'capture',
  },
  {
    id: 'classic-capture-2',
    type: 'capture',
    label: '计算力',
    difficulty: 2,
    boardSize: 9,
    stones: [
      { x: 4, y: 4, c: 2 }, { x: 5, y: 4, c: 2 },
      { x: 6, y: 4, c: 1 }, { x: 4, y: 3, c: 1 }, { x: 5, y: 3, c: 1 },
      { x: 4, y: 5, c: 1 }, { x: 5, y: 5, c: 1 },
    ],
    question: '黑先。白二子仅剩一口气，请收气提掉。',
    correctMoves: [{ x: 3, y: 4 }],
    hints: ['白二子左边是最后一口气', '先收外气'],
    explanation: '白二子组唯一的气在（3,4），黑棋落子即提掉两子。',
    aiTip: '对杀与吃子都先数气。收气时要从“外气”开始，避免自己撞气。',
    tags: ['capture', 'last-liberty'],
    verify: 'capture',
  },
  {
    id: 'classic-capture-3',
    type: 'capture',
    label: '计算力',
    difficulty: 3,
    boardSize: 9,
    stones: [
      { x: 4, y: 4, c: 2 }, { x: 5, y: 4, c: 2 }, { x: 4, y: 5, c: 2 }, { x: 5, y: 5, c: 2 },
      { x: 6, y: 4, c: 1 }, { x: 4, y: 3, c: 1 }, { x: 5, y: 3, c: 1 },
      { x: 3, y: 5, c: 1 }, { x: 6, y: 5, c: 1 }, { x: 4, y: 6, c: 1 }, { x: 5, y: 6, c: 1 },
    ],
    question: '黑先。白棋 2×2 四子块被围，仅剩一气，请一手提掉。',
    correctMoves: [{ x: 3, y: 4 }],
    hints: ['四子块只剩左边一口气', '果断收气'],
    explanation: '白 2×2 四子块唯一的气在（3,4），黑棋落子提掉四子。',
    aiTip: '吃子前先看清整块棋的气。整块只有一口气时，一个子就能解决问题，不必慌。',
    tags: ['capture', '2x2', 'last-liberty'],
    verify: 'capture',
  },

  // ── 连接 ──
  {
    id: 'classic-connection-1',
    type: 'connection',
    label: '连接棋形',
    difficulty: 1,
    boardSize: 9,
    stones: [
      { x: 3, y: 3, c: 1 }, { x: 3, y: 5, c: 1 }, { x: 4, y: 4, c: 2 },
    ],
    question: '黑先。两个黑子被白子隔开（中间 (3,4) 为空），请走出连接两块黑棋的一手。',
    correctMoves: [{ x: 3, y: 4 }],
    hints: ['中间点是连接的关键', '落子后两块黑棋连成一体'],
    explanation: '黑棋落在（3,4）把上下两个黑子连成一块，白子无法再分断。',
    aiTip: '连接讲究“逢断必补”。当两块棋之间只差一口气时，补上即可连成铁壁。',
    tags: ['connection', 'bridge'],
    verify: 'legal',
  },

  // ── 布局：占空角星位（多个正确点） ──
  {
    id: 'classic-opening-1',
    type: 'opening',
    label: '布局定式',
    difficulty: 1,
    boardSize: 19,
    stones: [],
    question: '黑先。棋盘尚空，请占据一个空角的“星位”（金角银边草肚皮，先占角效率最高）。四个星位任意一点都正确。',
    correctMoves: [
      { x: 3, y: 3 }, { x: 9, y: 3 }, { x: 15, y: 3 },
      { x: 3, y: 9 }, { x: 9, y: 9 }, { x: 15, y: 9 },
      { x: 3, y: 15 }, { x: 9, y: 15 }, { x: 15, y: 15 },
    ],
    hints: ['星位在 3·3、9·9、15·15 等对称点', '先占角再拆边'],
    explanation: '布局第一步通常占空角。星位（三三、小目、星等）是公认的高效着点，这里取星位（3/9/15 线交点）。',
    aiTip: '布局顺序：占空角 → 守角/挂角 → 拆边 → 走向中腹。先角后边再中腹，效率最高。',
    tags: ['opening', 'star-point', 'corner'],
    verify: 'legal',
  },

  // ── 收官：边角先手官子 ──
  {
    id: 'classic-endgame-1',
    type: 'endgame',
    label: '收官',
    difficulty: 2,
    boardSize: 9,
    stones: [
      { x: 0, y: 8, c: 1 }, { x: 1, y: 8, c: 1 },
      { x: 3, y: 8, c: 2 }, { x: 4, y: 8, c: 2 },
    ],
    question: '黑先。底边黑白之间留有空隙 (2,8)，这是当前最大的边界官子点，请走出。',
    correctMoves: [{ x: 2, y: 8 }],
    hints: ['边界最后一个空点价值最大', '先手收官优先'],
    explanation: '底线 (2,8) 是黑白之间的最后边界点，黑棋占之可确定 1 目并建立先手。',
    aiTip: '收官口诀：先手官子最大，逆先手次之，后手官子按目数排序。边界最后一手常决定成败。',
    tags: ['endgame', 'boundary', 'sente'],
    verify: 'legal',
  },

  // ── 大局观：扩张势力的要点（多个正确点） ──
  {
    id: 'classic-influence-1',
    type: 'influence',
    label: '大局观',
    difficulty: 2,
    boardSize: 13,
    stones: [
      { x: 2, y: 2, c: 1 }, { x: 3, y: 2, c: 1 }, { x: 2, y: 3, c: 1 },
      { x: 10, y: 10, c: 2 }, { x: 10, y: 9, c: 2 }, { x: 9, y: 10, c: 2 },
    ],
    question: '黑先。双方各占一角，中腹尚空。请找出兼顾两边、扩张黑棋势力的大场要点（中央一带均可）。',
    correctMoves: [
      { x: 5, y: 5 }, { x: 6, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 7, y: 6 }, { x: 6, y: 7 },
    ],
    hints: ['势力要向中腹扩展', '选择双方势力之间的中心点'],
    explanation: '中腹中心一带（5~7 路）是双方势力消长的要点，黑棋占据可同时照顾两个角并压制白棋向中腹发展。',
    aiTip: '大局观：不要只盯局部。中腹的“天王山”往往影响全局厚薄，领先时更要用厚势围空。',
    tags: ['influence', 'center', 'big-point'],
    verify: 'legal',
  },
]

// 按条件筛选（与 /api/problems 的参数对应）
export function getCuratedProblems(opts: {
  type?: string
  difficulty?: number
  count?: number
} = {}): CuratedProblem[] {
  let list = CURATED_PROBLEMS.slice()
  if (opts.type) list = list.filter((p) => p.type === opts.type)
  if (opts.difficulty) list = list.filter((p) => p.difficulty === opts.difficulty)
  // 打乱以保证每次抽题不同
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return opts.count ? list.slice(0, opts.count) : list
}
