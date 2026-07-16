import { describe, it, expect } from 'vitest'
import { PLAYER_STYLES, StyleBasedAI } from '@/lib/game/player-styles'
import { MasterAI } from '@/lib/game/mcts-ai'
import { GoRules } from '@/lib/game/rules'
import type { CellValue, Player } from '@/types/game'

function emptyBoard(size: number): CellValue[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => 0 as CellValue))
}

function isLegal(board: CellValue[][], x: number, y: number, color: Player): boolean {
  const rules = new GoRules(board.length)
  rules.restoreBoard(board, null)
  return rules.isValidMove(x, y, color)
}

describe('PLAYER_STYLES data integrity', () => {
  it('has no duplicate ids or names (real-data bug guard)', () => {
    const ids = new Set<string>()
    const names = new Set<string>()
    for (const p of PLAYER_STYLES) {
      const id = p.id.trim()
      const name = p.name.trim()
      expect(ids.has(id), `duplicate id: ${id}`).toBe(false)
      expect(names.has(name), `duplicate name: ${name}`).toBe(false)
      ids.add(id)
      names.add(name)
      // Every style field must be within [0,1]
      for (const k of Object.keys(p.style) as (keyof typeof p.style)[]) {
        expect(p.style[k]).toBeGreaterThanOrEqual(0)
        expect(p.style[k]).toBeLessThanOrEqual(1)
      }
    }
    // Historical + modern greats are present
    const nameSet = new Set(PLAYER_STYLES.map(p => p.name))
    for (const must of ['本因坊秀策', '吴清源', '李昌镐', '李世石', '柯洁', 'AlphaGo']) {
      expect(nameSet.has(must), `missing master: ${must}`).toBe(true)
    }
  })

  it('contains the newly added historical greats', () => {
    const nameSet = new Set(PLAYER_STYLES.map(p => p.name))
    for (const must of ['本因坊丈和', '王积薪', '顾师言', '刘仲甫', '过惕生']) {
      expect(nameSet.has(must), `missing historical master: ${must}`).toBe(true)
    }
  })
})

describe('StyleBasedAI', () => {
  it('returns a legal move on an empty board', () => {
    const board = emptyBoard(9)
    const ai = new StyleBasedAI(9, PLAYER_STYLES[0].style)
    const mv = ai.pickMove(board, 'black', null)
    expect(mv).not.toBeNull()
    expect(isLegal(board, mv!.x, mv!.y, 'black')).toBe(true)
  })
})

describe('MasterAI (strong + stylistic)', () => {
  // MCTS at 9x9 uses ~140-200 playouts per candidate × 36 candidates;
  // a single pickMove legitimately takes longer than the default 5s budget.
  it('returns a legal move on an empty board', { timeout: 30000 }, () => {
    const board = emptyBoard(9)
    const ai = new MasterAI(9, PLAYER_STYLES[0].style)
    const mv = ai.pickMove(board, 'black', null)
    expect(mv).not.toBeNull()
    expect(isLegal(board, mv!.x, mv!.y, 'black')).toBe(true)
  })

  it('returns a legal move on a mid-game board', { timeout: 30000 }, () => {
    const board = emptyBoard(9)
    // a couple of stones so MCTS playouts terminate faster
    board[4][4] = 1
    board[2][2] = 2
    const ai = new MasterAI(9, PLAYER_STYLES.find(p => p.name === '李昌镐')!.style)
    const mv = ai.pickMove(board, 'white', null)
    expect(mv).not.toBeNull()
    expect(isLegal(board, mv!.x, mv!.y, 'white')).toBe(true)
  })
})
