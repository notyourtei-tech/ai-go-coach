import { CellValue, Player } from '@/types/game'
import { getJosekiResponses, getEmptyCornerMove } from '@/lib/game/joseki'
import { getPreferredOpeningPoints } from '@/lib/game/player-styles'
import { MCTSGoAI } from '@/lib/game/mcts-ai'

const emptyBoard = (size: number): CellValue[][] =>
  Array.from({ length: size }, () => Array<CellValue>(size).fill(0))

const has = (pts: { x: number; y: number }[], x: number, y: number) =>
  pts.some((p) => p.x === x && p.y === y)

/**
 * 验证「定式」已被喂给 AI：
 * 黑星位 + 白小飞挂 后，AI（黑）应走出真实定式应手（小飞守角 (4,4) 等）。
 */
test('定式：星位被小飞挂后，AI 走出真实定式应手', () => {
  const size = 19
  const board = emptyBoard(size)
  board[3][3] = 1 // 黑星 (3,3)
  board[5][4] = 2 // 白小飞挂 (4,5)
  const res = getJosekiResponses(board, size, 'black', null)
  expect(res.length).toBeGreaterThan(0)
  // 小飞守角 (4,4) 是经典星位定式应手，必须在候选中。
  expect(has(res, 4, 4)).toBe(true)
})

/**
 * 验证「向小目/中国流」等招牌开局点确实存在并被返回。
 */
test('开局原型：中国流签名点 (3,3)/(9,3) 被返回', () => {
  const pts = getPreferredOpeningPoints('chinese', 19, 'black')
  expect(has(pts, 3, 3)).toBe(true) // 星
  expect(has(pts, 9, 3)).toBe(true) // 边星（四线）
})

test('开局原型：三连星签名点 (3,3)/(3,7)/(3,11) 被返回', () => {
  const pts = getPreferredOpeningPoints('sanrensei', 19, 'black')
  expect(has(pts, 3, 3)).toBe(true)
  expect(has(pts, 3, 7)).toBe(true)
  expect(has(pts, 3, 11)).toBe(true)
})

/**
 * 验证「金角银边草肚皮」：空盘首手必须占角（星/小目/三三），
 * 绝不能走天元 / 中腹。9 路棋盘角部星位在 (1,1)/(1,7)/(7,1)/(7,7)。
 */
test('金角银边草肚皮：空盘首手占角而非中腹', () => {
  const size = 9
  const ai = new MCTSGoAI(size, 30, 20, 800)
  const move = ai.pickMove(emptyBoard(size), 'black', null)
  expect(move).not.toBeNull()
  const corners = [
    { x: 1, y: 1 }, { x: 1, y: 7 }, { x: 7, y: 1 }, { x: 7, y: 7 },
    { x: 2, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 7 }, { x: 7, y: 2 },
  ]
  expect(has(corners, move!.x, move!.y)).toBe(true)
})

/**
 * 验证「金角优先于草肚皮」：两个角已占、轮黑行棋时，
 * AI 的首选候选里绝不出现天元（中腹），优先剩余边角。
 */
test('金角银边草肚皮：中腹天元不会成为布局首选', () => {
  const size = 19
  const board = emptyBoard(size)
  board[3][3] = 1 // 黑星
  board[15][15] = 2 // 白对角星
  const corner = getEmptyCornerMove(board, size, 'black', null)
  expect(corner).not.toBeNull()
  // 仍有空角时，绝不会去占天元 (9,9)。
  expect(corner!.x === 9 && corner!.y === 9).toBe(false)
})
