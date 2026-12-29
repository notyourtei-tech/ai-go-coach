import { describe, expect, it } from 'vitest'
import { generateSGF, parseSGF } from '@/lib/sgf/parser'

describe('SGF import and export', () => {
  it('keeps the root metadata and reads all four moves in sequence', () => {
    const { gameInfo, moves } = parseSGF('(;GM[1]FF[4]SZ[9]KM[6.5];B[gc];W[cg];B[cc];W[gg])')
    expect(gameInfo).toMatchObject({ boardSize: 9, komi: 6.5 })
    expect(moves.map(m => [m.moveNumber, m.color, m.x, m.y])).toEqual([
      [1, 'black', 6, 2], [2, 'white', 2, 6], [3, 'black', 2, 2], [4, 'white', 6, 6],
    ])
  })

  it('reads the first variation, including nested branches, and ignores markup in comments', () => {
    const { gameInfo, moves } = parseSGF(
      '(;SZ[13] RU[Japanese] PB[山田\\]太郎]\nC[;B[aa\\] ()]TR[bb][cc]\n' +
      '(;B[dd];W[ee](;B[ff])(;B[gg]))(;B[hh]))',
    )
    expect(gameInfo).toMatchObject({ boardSize: 13, rules: 'japanese', blackPlayer: '山田]太郎' })
    expect(moves.map(m => m.x)).toEqual([3, 4, 5])
  })

  it('round-trips passes and escaped names without losing turn order', () => {
    const moves = [
      { x: 2, y: 2, color: 'black' as const },
      { x: -1, y: -1, color: 'white' as const },
      { x: 4, y: 5, color: 'black' as const },
    ]
    const info = { boardSize: 19, komi: 0, rules: 'chinese', blackPlayer: 'A]\\B', result: 'B+R' }
    const game = parseSGF(generateSGF(moves, info))
    expect(game.gameInfo).toMatchObject(info)
    expect(game.moves).toMatchObject(moves)
  })

  it('supports legacy pass notation and a move in the root', () => {
    expect(parseSGF('(;B[tt];W[aa])').moves).toMatchObject([
      { x: -1, y: -1, color: 'black' }, { x: 0, y: 0, color: 'white' },
    ])
  })

  it.each(['(;SZ[9];B[jj])', '(;SZ[9];W[a])', '(;B[cc]', '(;B[aa]W[bb])', '(;SZ[bad])', '(;C[unclosed)'])(
    'rejects invalid input %s instead of returning a partial game', sgf => {
      expect(() => parseSGF(sgf)).toThrow()
    },
  )
})
