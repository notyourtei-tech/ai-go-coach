import { NextResponse } from 'next/server'
import { analyzeGame } from '@/lib/ai/analyzer'
import { reportError } from '@/lib/observability/report'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { gameId, analysisDepth } = body

    if (!gameId) {
      return NextResponse.json(
        { error: 'Game ID is required' },
        { status: 400 }
      )
    }

    const result = await analyzeGame({
      gameId,
      analysisDepth: analysisDepth || 'basic'
    })

    return NextResponse.json(result)
  } catch (error) {
    reportError(error, { route: 'api/analysis/deep' })
    return NextResponse.json(
      { error: 'Analysis failed' },
      { status: 500 }
    )
  }
}
