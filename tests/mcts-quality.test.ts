import { describe, it, expect } from 'vitest'
import { MCTSGoAI } from '@/lib/game/mcts-ai'
import { GoRules } from '@/lib/game/rules'
import type { CellValue, Player, Point } from '@/types/game'

function emptyBoard(size: number): CellValue[][] {
  return Array.from({ length: size }, () => Array<CellValue>(size).fill(0))
}

function isLegal(board: CellValue[][], size: number, color: Player, p: Point | null): boolean {
  if (!p) return false
  const r = new GoRules(size)
  r.restoreBoard(board.map((row) => [...row]), null)
  return r.isValidMove(p.x, p.y, color)
}

describe('MCTSGoAI 不应瞎下棋', () => {
  it('开局走正经的角/边要点，而不是天元或乱点', () => {
    const size = 9
    const ai = new MCTSGoAI(size, 40, 20)
    const board = emptyBoard(size)
    const mv = ai.pickMove(board, 'black', null)
    expect(mv).not.toBeNull()
    expect(isLegal(board, size, 'black', mv)).toBe(true)
    // 9 路的天元是 (4,4)：开局不应直接走天元。
    expect(mv!.x === 4 && mv!.y === 4).toBe(false)
  })

  it('存在能吃子的棋时必吃（脱先/漏算的最低保障）', () => {
    const size = 9
    const board = emptyBoard(size)
    // 白棋两颗子 (4,4)(4,5) 被黑棋围住，仅 (4,3) 一气。
    // 注：board[y][x]。
    board[4][4] = 2
    board[5][4] = 2
    board[4][3] = 1 // (3,4)
    board[4][5] = 1 // (5,4)
    board[5][3] = 1 // (3,5)
    board[5][5] = 1 // (5,5)
    board[6][4] = 1 // (4,6)
    // 黑走 (4,3) 提掉两颗白子。
    const ai = new MCTSGoAI(size, 60, 24)
    const mv = ai.pickMove(board, 'black', null)
    expect(mv).toEqual({ x: 4, y: 3 })
  })

  it('中盘在合理时间内返回合法着法且不抛异常', () => {
    const size = 13
    const board = emptyBoard(size)
    // 随意摆 ~24 子形成中盘局面。
    const stones: [number, number, CellValue][] = [
      [2, 2, 1], [3, 2, 2], [2, 3, 2], [6, 6, 1], [6, 7, 2], [7, 6, 2],
      [10, 10, 1], [10, 11, 2], [11, 10, 2], [2, 10, 1], [3, 10, 2], [2, 11, 2],
      [10, 2, 1], [11, 2, 2], [10, 3, 2], [6, 2, 1], [7, 2, 2], [6, 3, 2],
      [2, 6, 1], [3, 6, 2], [2, 7, 2], [8, 8, 1], [8, 9, 2], [9, 8, 2],
    ]
    for (const [x, y, c] of stones) board[y][x] = c
    const ai = new MCTSGoAI(size, 60, 24)
    const t0 = Date.now()
    const mv = ai.pickMove(board, 'black', null)
    const dt = Date.now() - t0
    expect(mv).not.toBeNull()
    expect(isLegal(board, size, 'black', mv)).toBe(true)
    expect(dt).toBeLessThan(6000)
  })
})
