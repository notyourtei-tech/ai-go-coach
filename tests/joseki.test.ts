import { describe, it, expect } from 'vitest'
import { getJosekiResponses, getEmptyCornerMove, findBestCapture } from '@/lib/game/joseki'
import { GoRules } from '@/lib/game/rules'
import type { CellValue, Player } from '@/types/game'

function emptyBoard(size: number): CellValue[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => 0 as CellValue))
}

function place(board: CellValue[][], x: number, y: number, c: CellValue) {
  const rules = new GoRules(board.length)
  rules.restoreBoard(board, null)
  const res = rules.placeStone(x, y, c === 1 ? 'black' : 'white')
  // mirror captured removals
  for (const cap of res.captured) board[cap.y][cap.x] = 0
  board[y][x] = c
}

describe('joseki book', () => {
  it('suggests an empty-corner star point on an empty board', () => {
    const board = emptyBoard(19)
    const mv = getEmptyCornerMove(board, 19, 'black', null)
    expect(mv).not.toBeNull()
    // 19x19 star point is (3,3) in one of the corners
    expect(board[mv!.y][mv!.x]).toBe(0)
  })

  it('responds to a star-point approach with a joseki move', () => {
    const board = emptyBoard(19)
    place(board, 3, 3, 1) // 黑星
    place(board, 4, 5, 2) // 白小飞挂（黑星之后）
    const resp = getJosekiResponses(board, 19, 'black', null)
    expect(resp.length).toBeGreaterThan(0)
    // 守角/夹应手应当紧邻白挂角 (4,5)
    expect(resp.some((r) => Math.abs(r.x - 4) <= 2 && Math.abs(r.y - 5) <= 2)).toBe(true)
  })

  it('does not force a joseki when opponent did not follow the line', () => {
    const board = emptyBoard(19)
    place(board, 3, 3, 1) // 黑星
    place(board, 10, 10, 2) // 白脱先（不挂角）
    const resp = getJosekiResponses(board, 19, 'black', null)
    expect(resp.length).toBe(0) // 无定式前缀匹配 → 退化为普通搜索
  })

  it('finds a capture when available', () => {
    const board = emptyBoard(9)
    // 白一颗子在 (1,1)，被黑 (0,1)(2,1)(1,0) 包围，仅剩 (1,2) 一气；
    // 黑下 (1,2) 即提掉白子。
    place(board, 1, 1, 2)
    place(board, 0, 1, 1)
    place(board, 2, 1, 1)
    place(board, 1, 0, 1)
    const cap = findBestCapture(board, 9, 'black', null)
    expect(cap).not.toBeNull()
    expect(cap!.stones).toBeGreaterThanOrEqual(1)
  })
})
