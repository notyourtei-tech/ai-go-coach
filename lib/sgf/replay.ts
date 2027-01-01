import { GoRules } from '@/lib/game/rules'
import type { CellValue, Move, Player } from '@/types/game'
import type { RecordSetup } from './parser'

/** A snapshot at index N includes all setup edits between move N and N + 1. */
export function replayGame(
  moves: Move[], size: number, record: RecordSetup = {}, validate = false,
) {
  const rules = new GoRules(size)
  const boardSnapshots: CellValue[][][] = []
  const capturedStones = { black: 0, white: 0 }
  let currentPlayer: Player = (record.handicap ?? 0) > 1 ? 'white' : 'black'
  let consecutivePasses = 0
  let cursor = 0
  const edits = record.setup ?? []

  for (let i = 0; i <= moves.length; i++) {
    const board = rules.getBoard()
    while (edits[cursor]?.afterMove === i) {
      const { points, player } = edits[cursor++]
      if (points.length) {
        for (const { x, y, value } of points) board[y][x] = value
        // Setup directly edits intersections. It never captures or creates ko.
        rules.loadState(board)
        consecutivePasses = 0
      }
      if (player) currentPlayer = player
    }
    boardSnapshots.push(board)
    if (i === moves.length) break

    const { x, y, color } = moves[i]
    if (validate && consecutivePasses >= 2) throw new Error('终局后仍有着法')
    if (x === -1 && y === -1) {
      consecutivePasses++
      rules.loadState(board)
    } else {
      if (validate && !rules.isValidMove(x, y, color)) throw new Error(`第 ${i + 1} 手无法落子`)
      consecutivePasses = 0
      capturedStones[color] += rules.placeStone(x, y, color).captured.length
    }
    currentPlayer = color === 'black' ? 'white' : 'black'
  }

  return {
    board: boardSnapshots[moves.length], boardSnapshots, capturedStones,
    consecutivePasses, currentPlayer, koPoint: rules.getKo(),
  }
}
