import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { reportError } from '@/lib/observability/report'

const DEFAULT_USER_ID = 'default-user'
const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'

function coord(x: number, y: number, size: number): string {
  if (x < 0) return 'pass'
  return `${GTP_LETTERS[x]}${size - y}`
}

function phaseOf(moveNumber: number, boardSize: number): 'opening' | 'middle' | 'endgame' {
  const ratio = moveNumber / (boardSize * boardSize)
  if (ratio < 0.18) return 'opening'
  if (ratio > 0.72) return 'endgame'
  return 'middle'
}

const PHASE_LABEL: Record<string, string> = {
  opening: '布局',
  middle: '中盘',
  endgame: '收官',
}

export async function GET() {
  try {
    const games = await prisma.game.findMany({
      where: { userId: DEFAULT_USER_ID },
      include: {
        moves: { orderBy: { moveNumber: 'asc' } },
        analyses: { orderBy: { moveNumber: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    })

    const items: Array<{
      gameId: string
      moveNumber: number
      coord: string
      color: string
      severity: string | null
      phase: string
      explanation: string | null
      recommendation: string | null
      winrateChange: number | null
    }> = []

    for (const game of games) {
      const moveByNum = new Map(game.moves.map((m) => [m.moveNumber, m]))
      for (const a of game.analyses) {
        if (!a.isMistake) continue
        const m = moveByNum.get(a.moveNumber ?? -1)
        if (!m) continue
        items.push({
          gameId: game.id,
          moveNumber: a.moveNumber ?? 0,
          coord: coord(m.x, m.y, game.boardSize),
          color: m.color,
          severity: a.mistakeSeverity,
          phase: phaseOf(a.moveNumber ?? 0, game.boardSize),
          explanation: a.explanation,
          recommendation: a.recommendation,
          winrateChange: a.winrateChange,
        })
      }
    }

    // Summary: counts by phase and severity.
    const byPhase: Record<string, number> = {}
    const bySeverity: Record<string, number> = { critical: 0, moderate: 0 }
    for (const it of items) {
      byPhase[it.phase] = (byPhase[it.phase] || 0) + 1
      if (it.severity === 'critical') bySeverity.critical++
      else if (it.severity === 'moderate') bySeverity.moderate++
    }

    return NextResponse.json({
      total: items.length,
      summary: {
        byPhase: Object.entries(byPhase).map(([k, v]) => ({ key: k, label: PHASE_LABEL[k] || k, count: v })),
        bySeverity,
      },
      items,
    })
  } catch (error) {
    reportError(error, { route: 'api/mistakes' })
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
