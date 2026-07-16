import { describe, it, expect } from 'vitest'
import { genmoveHeuristic } from '@/lib/katago/heuristic'
import type { MoveRec } from '@/lib/katago/engines'

describe('genmoveHeuristic', () => {
  it('returns a legal empty point on an empty board', () => {
    const mv = genmoveHeuristic(9, [], 'black')
    expect(mv).not.toBe('pass')
    if (mv !== 'pass') {
      expect(mv.x).toBeGreaterThanOrEqual(0)
      expect(mv.x).toBeLessThan(9)
      expect(mv.y).toBeGreaterThanOrEqual(0)
      expect(mv.y).toBeLessThan(9)
    }
  })

  it('does not play on an occupied point', () => {
    const moves: MoveRec[] = [{ x: 4, y: 4, color: 'black' }]
    const mv = genmoveHeuristic(9, moves, 'white')
    expect(mv).not.toEqual({ x: 4, y: 4 })
  })

  it('is instant (returns synchronously, no async search)', () => {
    const start = Date.now()
    genmoveHeuristic(19, [], 'black')
    expect(Date.now() - start).toBeLessThan(100)
  })

  it('passes when the board is essentially full', () => {
    const moves: MoveRec[] = []
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        // Fill nearly all points; alternate colors to avoid mass captures.
        moves.push({ x, y, color: (x + y) % 2 === 0 ? 'black' : 'white' })
      }
    }
    const mv = genmoveHeuristic(5, moves, 'black')
    expect(mv).toBe('pass')
  })
})
