import { describe, it, expect } from 'vitest'
import { CellValue } from '@/types/game'
import { influenceMap, getSideValueMoves, localEdgeValue } from '@/lib/game/board-eval'

function emptyBoard(size: number): CellValue[][] {
  return Array.from({ length: size }, () => Array<CellValue>(size).fill(0))
}
function place(board: CellValue[][], x: number, y: number, c: CellValue) {
  board[y][x] = c
}

describe('board-eval: 边角实利 / 势力评估', () => {
  it('influenceMap marks own-side area as positive', () => {
    const board = emptyBoard(9)
    place(board, 2, 2, 1) // 黑子
    const inf = influenceMap(board, 9, 'black', 4)
    expect(inf[2][3]).toBeGreaterThan(0)
    expect(inf[3][2]).toBeGreaterThan(0)
    // 远离己方子的中腹应为 ~0（无归属倾向）
    expect(Math.abs(inf[8][8])).toBeLessThan(0.001)
  })

  it('on an empty board suggests an edge/corner point, not center', () => {
    const board = emptyBoard(9)
    const moves = getSideValueMoves(board, 9, 'black', null, 8)
    expect(moves.length).toBeGreaterThan(0)
    const m = moves[0]
    const de = Math.min(m.x, m.y, 8 - m.x, 8 - m.y)
    expect(de).toBeLessThanOrEqual(3)
  })

  it('targets the actual occupied corner (invasion / approach), not random center', () => {
    const board = emptyBoard(9)
    // 黑在左上角小目附近成角
    place(board, 3, 3, 1)
    place(board, 3, 4, 1)
    place(board, 4, 3, 1)
    const moves = getSideValueMoves(board, 9, 'white', null, 8)
    expect(moves.length).toBeGreaterThan(0)
    // 白方应被引导到黑角附近（逼角 / 点三三侵消），而非中腹
    const nearCorner = moves.some((m) => Math.abs(m.x - 3) + Math.abs(m.y - 3) <= 3)
    expect(nearCorner).toBe(true)
  })

  it('localEdgeValue favors a contested edge point over a quiet center', () => {
    const board = emptyBoard(9)
    // 边上一侧黑、一侧白 => 必争点
    place(board, 0, 4, 1)
    place(board, 1, 4, 1)
    place(board, 0, 4 + 1, 2) // 注意：简化，直接用已有
    const edge = localEdgeValue(board, 9, 2, 4, 'black')
    const center = localEdgeValue(board, 9, 4, 4, 'black')
    expect(edge).toBeGreaterThan(0)
    expect(center).toBe(0) // 中腹不在此判断
  })
})
