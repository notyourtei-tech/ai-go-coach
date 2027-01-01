import { describe, it, expect } from 'vitest'
import { parseSGF, generateSGF } from '@/lib/sgf/parser'
import { useGameStore } from '@/stores/useGameStore'

const state = useGameStore.getState
function load(sgf: string) {
  state().loadRecord(parseSGF(sgf))
  return state()
}

describe('SGF setup nodes', () => {
  it('round-trips ranges, edits and player changes without turning setup into moves', () => {
    const source = '(;SZ[9]HA[4]AB[aa:bb]AW[gg];AE[ab]PL[W];W[cc](;AE[aa]AB[dd];B[])(;W[ff]))'
    const { moves, gameInfo } = parseSGF(source)
    expect(moves.map(m => [m.moveNumber, m.x])).toEqual([[1, 2], [2, -1]])
    expect(gameInfo.handicap).toBe(4)
    const output = generateSGF(moves, gameInfo)
    expect(parseSGF(output).gameInfo.setup).toEqual(gameInfo.setup)
    const result = load(output)
    expect(result.board[0].slice(0, 2)).toEqual([0, 1])
    expect(result.board[1].slice(0, 2)).toEqual([0, 1])
    expect(result.board[2][2]).toBe(2)
    expect(result.board[3][3]).toBe(1)
    expect(result.board[6][6]).toBe(2)
    expect(result.board[5][5]).toBe(0)
    expect(result.capturedStones).toEqual({ black: 0, white: 0 })
    expect(result.consecutivePasses).toBe(1)
  })

  it('loads handicap positions without moves, honors PL and preserves the turn on undo', () => {
    const start = load('(;SZ[9]HA[2]AB[cc][gg])')
    expect(start.moveHistory).toHaveLength(0)
    expect(start.currentPlayer).toBe('white')
    expect(start.placeStone(3, 3)).toBe(true)
    expect(state().undo()).toBe(true)
    expect(state().currentPlayer).toBe('white')
    expect(state().board).toEqual(start.board)
    expect(load('(;SZ[9]HA[2]AB[cc][gg]PL[B])').currentPlayer).toBe('black')
    expect(load('(;SZ[9]AW[cc]PL[W])').currentPlayer).toBe('white')
  })

  it('captures setup stones using normal rules and restores them on undo', () => {
    const result = load('(;SZ[9]AW[aa]AB[ab]PL[B];B[ba];W[gg])')
    expect(result.capturedStones.black).toBe(1)
    expect(result.board[0][0]).toBe(0)
    result.undo()
    expect(state().capturedStones.black).toBe(1)
    state().undo()
    expect(state().capturedStones.black).toBe(0)
    expect(state().board[0][0]).toBe(2)
  })

  it('keeps edits at the cursor but drops later edits when branching after undo', () => {
    const result = load('(;SZ[9]AB[aa];W[cc];AE[aa]PL[W];W[dd];AB[ee])')
    result.undo()
    expect(state().board[0][0]).toBe(0)
    expect(state().currentPlayer).toBe('white')
    expect(state().placeStone(5, 5)).toBe(true)
    const saved = generateSGF(state().moveHistory, {
      boardSize: 9, komi: 0, rules: 'chinese', ...state().recordSetup,
    })
    const replay = load(saved)
    expect(replay.board[4][4]).toBe(0)
    expect(replay.board[5][5]).toBe(2)
    replay.resetGame()
    expect(state().recordSetup).toEqual({})
  })

  it('leaves the existing game intact if a move hits a setup stone', () => {
    const previous = load('(;SZ[9];B[gg])')
    expect(() => load('(;SZ[9]AB[cc];W[cc])')).toThrow(/第 1 手/)
    expect(state()).toBe(previous)
  })

  it('enforces ko after a setup capture, then clears it after a pass or board edit', () => {
    const prefix = '(;SZ[9]AB[ba][ab][bc]AW[bb][ca][cc][db];B[cb]'
    expect(() => load(prefix + ';W[bb])')).toThrow(/第 2 手/)
    expect(load(prefix + ';W[])').koPoint).toBeNull()
    state().undo()
    expect(state().koPoint).toEqual({ x: 1, y: 1 })
    expect(load(prefix + ';AE[ba];W[bb])').board[1][1]).toBe(2)
  })

  it('allows continued play after editing a finished diagram and does not leak it into a new game', () => {
    const result = load('(;SZ[9]AB[cc];W[];B[];AE[cc]PL[B];B[cc])')
    expect(result.gameStatus).toBe('playing')
    expect(result.consecutivePasses).toBe(0)
    result.initializeGame(9, 0, 'chinese', 'pvp')
    expect(state().recordSetup).toEqual({})
    expect(state().board[2][2]).toBe(0)
  })

  it('round-trips handicap stones from the game settings as setup points', () => {
    state().initializeGame(9, 0.5, 'chinese', 'pvp', [
      { x: 2, y: 2, color: 'black' }, { x: 6, y: 6, color: 'black' },
    ])
    const original = state()
    const sgf = generateSGF([], { boardSize: 9, komi: 0.5, rules: 'chinese', ...original.recordSetup })
    expect(load(sgf).board).toEqual(original.board)
    expect(state().currentPlayer).toBe('white')
  })

  it.each(['AB[jj]', 'AW[aa:jj]', 'AB[cc:aa]', 'AB[aa]AE[aa]', 'AB[aa:cc]AW[bb]',
    'AB[]', 'PL[X]', 'PL[B][W]', 'AB[aa]B[bb]', 'AE[tt]', 'AB[ab:bc:cd]'])(
    'rejects invalid or ambiguous setup %s', props => {
      expect(() => parseSGF(`(;SZ[9]${props})`)).toThrow()
    },
  )
})
