import { describe, expect, it } from 'vitest'
import { parseSGF } from '@/lib/sgf/parser'
import { useGameStore } from '@/stores/useGameStore'

describe('replaying SGF on the board', () => {
  it('restores a pass when undoing the next stone', () => {
    const { moves } = parseSGF('(;SZ[9];B[cc];W[];B[gg])')
    const game = useGameStore.getState()
    game.initializeGame(9, 6.5, 'japanese', 'pvp')
    for (const move of moves) {
      if (move.x === -1) game.pass()
      else expect(game.placeStone(move.x, move.y)).toBe(true)
    }
    expect(game.undo()).toBe(true)
    const state = useGameStore.getState()
    expect(state.consecutivePasses).toBe(1)
    expect(state.board[2][2]).toBe(1)
    expect(state.board[6][6]).toBe(0)
    expect(state.currentPlayer).toBe('black')
    expect(state.moveHistory).toMatchObject([{ color: 'black' }, { x: -1, y: -1, color: 'white' }])
  })
})
