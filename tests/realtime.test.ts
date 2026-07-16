import { describe, it, expect } from 'vitest'
import { GoRules } from '@/lib/game/rules'

describe('GoRules (used by realtime WS engine)', () => {
  it('accepts a legal move on an empty board', () => {
    const g = new GoRules(9)
    expect(g.isValidMove(4, 4, 'black')).toBe(true)
    const cap = g.placeStone(4, 4, 'black')
    expect(cap.captured).toHaveLength(0)
  })

  it('rejects a move on an occupied point', () => {
    const g = new GoRules(9)
    g.placeStone(2, 2, 'black')
    expect(g.isValidMove(2, 2, 'white')).toBe(false)
  })

  it('rejects out-of-bounds moves', () => {
    const g = new GoRules(9)
    expect(g.isValidMove(-1, 0, 'black')).toBe(false)
    expect(g.isValidMove(9, 0, 'black')).toBe(false)
  })

  it('captures a surrounded single stone', () => {
    const g = new GoRules(9)
    // black at (1,1); white surrounds on 3 sides, last at (0,1) captures
    g.placeStone(1, 1, 'black')
    g.placeStone(2, 1, 'white')
    g.placeStone(1, 2, 'white')
    g.placeStone(1, 0, 'white')
    const r = g.placeStone(0, 1, 'white')
    expect(r.captured).toContainEqual({ x: 1, y: 1 })
  })

  it('rejects suicide (no liberties, no capture)', () => {
    const g = new GoRules(9)
    // White surrounds an empty point fully so black would have no liberties.
    g.placeStone(0, 1, 'white')
    g.placeStone(1, 0, 'white')
    g.placeStone(1, 2, 'white')
    // (1,1) empty; black playing there has liberties? it has (2,1) open.
    // Place white at (2,1) then black at (1,1) is suicide.
    g.placeStone(2, 1, 'white')
    expect(g.isValidMove(1, 1, 'black')).toBe(false)
  })
})
