import { describe, it, expect } from 'vitest'
import {
  CURATED_PROBLEMS,
  getCuratedProblems,
  buildBoardCells,
} from '@/lib/game/curated-problems'

describe('curated problems dataset', () => {
  it('has a non-empty dataset', () => {
    expect(CURATED_PROBLEMS.length).toBeGreaterThan(0)
  })

  it('every problem has required fields and valid shape', () => {
    for (const p of CURATED_PROBLEMS) {
      expect(typeof p.id).toBe('string')
      expect(p.id.length).toBeGreaterThan(0)
      expect(p.boardSize).toBeGreaterThanOrEqual(5)
      expect(p.difficulty).toBeGreaterThanOrEqual(1)
      expect(p.difficulty).toBeLessThanOrEqual(10)
      expect(Array.isArray(p.correctMoves)).toBe(true)
      expect(p.correctMoves.length).toBeGreaterThan(0)
    }
  })

  it('has unique problem ids', () => {
    const ids = CURATED_PROBLEMS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('correct moves land on empty intersections', () => {
    for (const p of CURATED_PROBLEMS) {
      const board = buildBoardCells(p.boardSize, p.stones)
      for (const mv of p.correctMoves) {
        expect(board[mv.y][mv.x]).toBe(0)
      }
    }
  })
})

describe('getCuratedProblems filtering', () => {
  it('respects the count limit', () => {
    const res = getCuratedProblems({ count: 3 })
    expect(res.length).toBeLessThanOrEqual(3)
  })

  it('filters by difficulty', () => {
    const diff = CURATED_PROBLEMS[0].difficulty
    const res = getCuratedProblems({ difficulty: diff })
    expect(res.every((p) => p.difficulty === diff)).toBe(true)
  })

  it('filters by type', () => {
    const type = CURATED_PROBLEMS[0].type
    const res = getCuratedProblems({ type })
    expect(res.every((p) => p.type === type)).toBe(true)
  })

  it('returns empty for an unknown type', () => {
    const res = getCuratedProblems({ type: '__nope__' })
    expect(res).toEqual([])
  })
})

describe('buildBoardCells', () => {
  it('produces a size x size grid', () => {
    const grid = buildBoardCells(9, [{ x: 2, y: 3, c: 1 }])
    expect(grid).toHaveLength(9)
    expect(grid[0]).toHaveLength(9)
    expect(grid[3][2]).toBe(1)
  })

  it('ignores out-of-bounds stones', () => {
    const grid = buildBoardCells(9, [{ x: 99, y: 99, c: 1 }])
    expect(grid.flat().every((c) => c === 0)).toBe(true)
  })
})
