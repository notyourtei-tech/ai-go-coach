import { Player, CellValue, Point } from '@/types/game'
import { GoRules } from './rules'

/**
 * 返回能立即吃掉对方最多棋子的着法（保证不漏算战术手）。无吃子返回 null。
 * 同时供 MCTSGoAI 与 MasterAI 复用。
 */
export function findBestCapture(
  board: CellValue[][],
  size: number,
  color: Player,
  koPoint: Point | null,
): { point: Point; stones: number } | null {
  const rules = new GoRules(size)
  rules.restoreBoard(board.map((r) => [...r]), koPoint)
  let best: { point: Point; stones: number } | null = null
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!rules.isValidMove(x, y, color)) continue
      const tmp = new GoRules(size)
      tmp.restoreBoard(board.map((r) => [...r]), koPoint)
      const res = tmp.placeStone(x, y, color)
      if (res.captured.length > 0) {
        if (!best || res.captured.length > best.stones) {
          best = { point: { x, y }, stones: res.captured.length }
        }
      }
    }
  }
  return best
}

/**
 * 定式 / 棋谱着法库（Joseki book）
 * ------------------------------------------------------------------
 * 围棋高手的开局并非随机，而是沿"千锤百炼的定式序列"走：占角 → 挂角
 * → 守角 / 夹 / 拆边 → 点三三 …… 这些就是真实棋谱的精华。内置 AI 无 GPU，
 * 无法跑神经网络，因此用"定式书 + 启发式搜索"逼近高阶棋手的布局思路。
 *
 * 每个定式以「左上角 (19 路, 0-indexed) 为基准」的绝对坐标序列描述，颜色
 * 用 c: 0=黑, 1=白（相对定式内部，黑先）。通过 8 种变换（4 旋转 × 颜色翻转）
 * 自动生成所有角、所有先手方的等价定式，从而只需描述"一种方向"即可匹配
 * 全盘任意位置的真实棋局。
 *
 * 关键：定式内的每一手都用「相对上一手的几何关系」定义（小飞=斜1格、一间跳
 * =直线2格、大飞=斜2格、拆二=直线隔1格），保证即便基准绝对坐标略有偏差，
 * 经 8 变换后也能对齐用户真实落子的局部形状。
 */

type JColor = 0 | 1
interface JMove { x: number; y: number; c: JColor }
interface JosekiDef { id: string; seq: JMove[] }

// 基准：19 路棋盘，星位 (3,3)，小目 (3,2)（代表一个 3-4 点形状）。
const JOSEKIS: JosekiDef[] = [
  // —— 星位定式 ——
  { id: 'star-knight-defend', seq: [
    { x: 3, y: 3, c: 0 }, // 黑星
    { x: 4, y: 5, c: 1 }, // 白小飞挂
    { x: 4, y: 4, c: 0 }, // 黑小飞守角
  ]},
  { id: 'star-jump-defend', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 },
    { x: 3, y: 5, c: 0 }, // 黑一间跳守角
  ]},
  { id: 'star-pincer', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 },
    { x: 5, y: 5, c: 0 }, // 黑一间夹（反击）
  ]},
  { id: 'star-3-3', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 2, y: 2, c: 1 }, // 白点三三侵入
  ]},
  { id: 'star-double-wing', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 }, // 白一侧小飞挂
    { x: 5, y: 4, c: 1 }, // 白另一侧小飞挂（双飞燕）
    { x: 4, y: 4, c: 0 }, // 黑一间跳（一间反夹中间）
  ]},

  // —— 小目定式 ——
  { id: 'komoku-jump-defend', seq: [
    { x: 3, y: 2, c: 0 }, // 黑小目
    { x: 4, y: 3, c: 1 }, // 白小飞挂
    { x: 3, y: 4, c: 0 }, // 黑一间跳守角
  ]},
  { id: 'komoku-knight-defend', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 3, c: 1 },
    { x: 4, y: 2, c: 0 }, // 黑小飞守角
  ]},
  { id: 'komoku-large-defend', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 3, c: 1 },
    { x: 5, y: 2, c: 0 }, // 黑大飞守角
  ]},
  { id: 'komoku-high-defend', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 4, c: 1 }, // 白一间高挂
    { x: 3, y: 4, c: 0 }, // 黑一间跳守角
  ]},
  { id: 'komoku-3-3', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 2, y: 2, c: 1 }, // 白点三三侵入
  ]},

  // —— 星位：夹击（反击）——
  { id: 'star-one-space-pincer', seq: [
    { x: 3, y: 3, c: 0 }, // 黑星
    { x: 4, y: 5, c: 1 }, // 白小飞挂
    { x: 5, y: 5, c: 0 }, // 黑一间夹（贴身反击）
  ]},
  { id: 'star-two-space-pincer', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 },
    { x: 6, y: 5, c: 0 }, // 黑二间夹
  ]},
  { id: 'star-high-pincer', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 },
    { x: 4, y: 6, c: 0 }, // 黑一间高夹
  ]},
  // —— 星位：大飞守角 / 尖守角 ——
  { id: 'star-big-knight-defend', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 },
    { x: 5, y: 4, c: 0 }, // 黑大飞守角
  ]},
  { id: 'star-keima-jump', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 },
    { x: 4, y: 4, c: 0 }, // 黑小飞守角（另一变）
  ]},
  // —— 星位：一间高挂 + 守 ——
  { id: 'star-high-approach', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 3, y: 4, c: 1 }, // 白一间高挂
    { x: 3, y: 5, c: 0 }, // 黑一间跳守角
  ]},
  // —— 星位：双飞燕（两侧挂，黑尖顶中间）——
  { id: 'star-double-wing-keima', seq: [
    { x: 3, y: 3, c: 0 },
    { x: 4, y: 5, c: 1 }, // 白一侧小飞挂
    { x: 5, y: 4, c: 1 }, // 白另一侧小飞挂（双飞燕）
    { x: 4, y: 4, c: 0 }, // 黑小飞守中间
  ]},

  // —— 小目：夹击 ——
  { id: 'komoku-one-space-pincer', seq: [
    { x: 3, y: 2, c: 0 }, // 黑小目
    { x: 4, y: 3, c: 1 }, // 白小飞挂
    { x: 5, y: 3, c: 0 }, // 黑一间夹
  ]},
  { id: 'komoku-two-space-pincer', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 3, c: 1 },
    { x: 6, y: 3, c: 0 }, // 黑二间夹
  ]},
  { id: 'komoku-high-pincer', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 3, c: 1 },
    { x: 4, y: 4, c: 0 }, // 黑一间高夹
  ]},
  // —— 小目：双飞燕 ——
  { id: 'komoku-double-wing', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 3, c: 1 }, // 白一侧小飞挂
    { x: 2, y: 3, c: 1 }, // 白另一侧小飞挂（双飞燕）
    { x: 4, y: 2, c: 0 }, // 黑一间跳守中间
  ]},
  // —— 小目：大飞挂（妖刀定式起手）——
  { id: 'komoku-large-diagonal', seq: [
    { x: 3, y: 2, c: 0 }, // 黑小目
    { x: 5, y: 3, c: 1 }, // 白大飞挂
    { x: 4, y: 2, c: 0 }, // 黑尖（妖刀常见应手）
  ]},
  // —— 小目：一间高挂 + 雪崩托（雪崩定式起手）——
  { id: 'komoku-avalanche', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 4, c: 1 }, // 白一间高挂
    { x: 4, y: 3, c: 0 }, // 黑雪崩托（经典雪崩定式）
  ]},
  // —— 小目：大斜定式（一间高挂 + 大飞）——
  { id: 'komoku-oshita', seq: [
    { x: 3, y: 2, c: 0 },
    { x: 4, y: 4, c: 1 }, // 白一间高挂
    { x: 6, y: 4, c: 0 }, // 黑大斜（大飞反击）
  ]},

  // —— 三三（点三三）定式 ——
  { id: '3-3-low-approach', seq: [
    { x: 2, y: 2, c: 0 }, // 黑三三
    { x: 3, y: 4, c: 1 }, // 白小飞挂攻三三
    { x: 3, y: 3, c: 0 }, // 黑小飞守角
  ]},
  { id: '3-3-high-approach', seq: [
    { x: 2, y: 2, c: 0 },
    { x: 2, y: 4, c: 1 }, // 白一间高挂
    { x: 3, y: 3, c: 0 }, // 黑守
  ]},

  // —— 高目（4-5 点）定式 ——
  { id: 'takamoku-approach', seq: [
    { x: 3, y: 4, c: 0 }, // 黑高目
    { x: 4, y: 5, c: 1 }, // 白小飞挂
    { x: 4, y: 4, c: 0 }, // 黑一间跳守角
  ]},

  // —— 目外（5-5 点）定式 ——
  { id: 'mokuhazushi-approach', seq: [
    { x: 4, y: 4, c: 0 }, // 黑目外
    { x: 5, y: 5, c: 1 }, // 白小飞挂
    { x: 4, y: 5, c: 0 }, // 黑一间跳守角
  ]},

  // —— 经典开局框架（占角→拆边→大场；须对手配合才走完，否则自然退化）——
  // 中国流（低中国流）：星 + 边星（四线）+ 小目，构成典型"中国流"阵型。
  { id: 'opening-chinese', seq: [
    { x: 3, y: 3, c: 0 },   // 黑星
    { x: 15, y: 15, c: 1 },  // 白对角星
    { x: 9, y: 3, c: 0 },    // 黑边星（四线）
    { x: 15, y: 9, c: 1 },   // 白边星
    { x: 3, y: 15, c: 0 },   // 黑对角小目
  ]},
  // 三连星：三个星位连成一线，气势流布局。
  { id: 'opening-sanrensei', seq: [
    { x: 3, y: 3, c: 0 },   // 黑星
    { x: 15, y: 15, c: 1 },  // 白对角星
    { x: 3, y: 7, c: 0 },    // 黑边星
    { x: 15, y: 11, c: 1 },  // 白边星
    { x: 3, y: 11, c: 0 },   // 黑三连星
  ]},
  // 新布局（吴清源/木谷实）：三三与星位混搭，打破传统小目垄断。
  { id: 'opening-shin-fuseki', seq: [
    { x: 2, y: 2, c: 0 },   // 黑三三
    { x: 15, y: 15, c: 1 },  // 白星
    { x: 3, y: 3, c: 0 },    // 黑星
    { x: 15, y: 3, c: 1 },   // 白星
  ]},
]

// 四个角的"星位"与"小目"基准点（19 路），用于空角占点。
const CORNER_STARS: { x: number; y: number }[] = [
  { x: 3, y: 3 }, { x: 15, y: 3 }, { x: 3, y: 15 }, { x: 15, y: 15 },
]
const CORNER_KOMOKU: { x: number; y: number }[] = [
  { x: 3, y: 2 }, { x: 15, y: 2 }, { x: 2, y: 3 }, { x: 16, y: 3 },
  { x: 3, y: 16 }, { x: 15, y: 16 }, { x: 2, y: 15 }, { x: 16, y: 15 },
]

function transformPoint(x: number, y: number, rot: number): { x: number; y: number } {
  switch (((rot % 4) + 4) % 4) {
    case 0: return { x, y }
    case 1: return { x: y, y: 18 - x } // 顺时针 90°
    case 2: return { x: 18 - x, y: 18 - y } // 180°
    default: return { x: 18 - y, y: x } // 270°
  }
}

/**
 * 返回当前局面下、符合"定式下一步"的所有合法应手。
 * 只在该定式的前缀（含 anchor）已按序落在棋盘上时才贡献应手，
 * 因此对手不走定式时（脱先/乱下）不会强行套用，自然退化为普通搜索。
 */
export function getJosekiResponses(
  board: CellValue[][],
  size: number,
  toMove: Player,
  koPoint: Point | null,
): Point[] {
  const scale = (size - 1) / 18
  const map = (x: number, y: number): { x: number; y: number } => ({
    x: Math.round(x * scale),
    y: Math.round(y * scale),
  })
  const toMoveNum: CellValue = toMove === 'black' ? 1 : 2
  const responses: Point[] = []
  const seen = new Set<string>()

  for (const j of JOSEKIS) {
    for (let rot = 0; rot < 4; rot++) {
      for (const swap of [false, true]) {
        const mapped = j.seq.map((m) => {
          const p = transformPoint(m.x, m.y, rot)
          const s = map(p.x, p.y)
          const base: CellValue = m.c === 0 ? 1 : 2
          const colorNum: CellValue = swap ? (base === 1 ? 2 : 1) : base
          return { x: s.x, y: s.y, color: colorNum }
        })
        // anchor 必须已落在棋盘上（对应颜色）。
        const a = mapped[0]
        if (a.x < 0 || a.x >= size || a.y < 0 || a.y >= size) continue
        if (board[a.y][a.x] !== a.color) continue
        // 逐手检查前缀是否已按序落子。
        let k = 1
        while (k < mapped.length && board[mapped[k].y][mapped[k].x] === mapped[k].color) k++
        if (k >= mapped.length) continue // 定式已走完，无后续应手
        const move = mapped[k]
        if (move.x < 0 || move.x >= size || move.y < 0 || move.y >= size) continue
        if (move.color !== toMoveNum) continue
        if (board[move.y][move.x] !== 0) continue
        const key = `${move.x},${move.y}`
        if (seen.has(key)) continue
        seen.add(key)
        responses.push({ x: move.x, y: move.y })
      }
    }
  }

  if (responses.length === 0) return responses
  // 用 GoRules 过滤掉非法手（ko / 自杀）。
  const rules = new GoRules(size)
  rules.restoreBoard(board.map((r) => [...r]), koPoint)
  return responses.filter((p) => rules.isValidMove(p.x, p.y, toMove))
}

/**
 * 布局空角占点：当全盘无定式可应时，优先占据空角的星位 / 小目，
 * 这是高手开局的第一步（先取角地）。
 */
export function getEmptyCornerMove(
  board: CellValue[][],
  size: number,
  toMove: Player,
  koPoint: Point | null,
  preferKomoku = false,
): Point | null {
  const scale = (size - 1) / 18
  const map = (x: number, y: number): { x: number; y: number } => ({
    x: Math.round(x * scale),
    y: Math.round(y * scale),
  })
  const candidates = preferKomoku
    ? [...CORNER_KOMOKU, ...CORNER_STARS]
    : [...CORNER_STARS, ...CORNER_KOMOKU]

  const rules = new GoRules(size)
  rules.restoreBoard(board.map((r) => [...r]), koPoint)

  for (const c of candidates) {
    const p = map(c.x, c.y)
    if (p.x < 0 || p.x >= size || p.y < 0 || p.y >= size) continue
    if (board[p.y][p.x] !== 0) continue
    if (!rules.isValidMove(p.x, p.y, toMove)) continue
    return { x: p.x, y: p.y }
  }
  return null
}
