import { prisma } from '@/lib/prisma'

interface AnalysisConfig {
  gameId: string
  analysisDepth?: 'basic' | 'detailed' | 'full'
}

/**
 * 模拟AI分析 (实际应调用KataGo)
 * 这里生成示例数据用于演示
 */
export async function analyzeGame(config: AnalysisConfig) {
  const { gameId, analysisDepth = 'basic' } = config

  // Get game with moves
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: {
      moves: {
        orderBy: { moveNumber: 'asc' }
      }
    }
  })

  if (!game) {
    throw new Error('Game not found')
  }

  const analyses = []
  let currentWinrate = 0.5 // Start at 50%

  // Simulate analysis for each move
  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i]
    
    // Simulate winrate changes (random for demo)
    const winrateChange = (Math.random() - 0.5) * 0.2 // -10% to +10%
    const prevWinrate = currentWinrate
    currentWinrate = Math.max(0.05, Math.min(0.95, currentWinrate + winrateChange))
    
    // Determine if this is a mistake
    const isMistake = winrateChange < -0.08
    let mistakeSeverity: string | null = null
    
    if (isMistake) {
      if (winrateChange < -0.15) {
        mistakeSeverity = 'critical'
      } else if (winrateChange < -0.10) {
        mistakeSeverity = 'moderate'
      } else {
        mistakeSeverity = 'minor'
      }
    }

    // Generate explanation based on mistake type
    let explanation = ''
    if (mistakeSeverity === 'critical') {
      explanation = `这步棋是严重失误，胜率下降了${Math.abs(Math.round(winrateChange * 100))}%。建议重新考虑这个位置的走法。`
    } else if (mistakeSeverity === 'moderate') {
      explanation = `这步棋稍有问题，胜率有所下降。可以考虑其他候选点。`
    } else if (winrateChange > 0.05) {
      explanation = `好棋！这步棋提升了胜率。`
    }

    // Generate recommendation (simulated)
    const recommendation = generateRecommendation(move.x, move.y, game.boardSize)

    analyses.push({
      gameId,
      moveNumber: move.moveNumber,
      winrate: currentWinrate,
      prevWinrate,
      winrateChange,
      scoreLead: (currentWinrate - 0.5) * 20, // Simulated score lead
      recommendation,
      topMoves: generateTopMoves(recommendation, game.boardSize),
      explanation,
      isMistake,
      mistakeSeverity,
      analyzedAt: new Date()
    })
  }

  // Save analyses to database
  await prisma.analysis.createMany({
    data: analyses
  })

  return {
    message: 'Analysis completed',
    analysisCount: analyses.length,
    mistakes: analyses.filter(a => a.isMistake).length
  }
}

/**
 * Generate simulated recommendation
 */
function generateRecommendation(x: number, y: number, boardSize: number): string {
  const letters = 'ABCDEFGHJKLMNOPQRST'
  const dx = Math.random() > 0.5 ? 1 : -1
  const dy = Math.random() > 0.5 ? 1 : -1
  const newX = Math.max(0, Math.min(boardSize - 1, x + dx))
  const newY = Math.max(0, Math.min(boardSize - 1, y + dy))
  return `${letters[newX]}${boardSize - newY}`
}

/**
 * Generate top 5 moves
 */
function generateTopMoves(primaryMove: string, boardSize: number = 19) {
  const moves = [primaryMove]
  const letters = 'ABCDEFGHJKLMNOPQRST'
  
  while (moves.length < 5) {
    const letterIdx = Math.floor(Math.random() * Math.min(letters.length, boardSize))
    const num = Math.floor(Math.random() * boardSize) + 1
    const move = `${letters[letterIdx]}${num}`
    if (!moves.includes(move)) {
      moves.push(move)
    }

  }
  
  return moves.map((move, index) => ({
    move,
    winrate: 0.5 + (0.1 / (index + 1)),
    visits: 1000 / (index + 1)
  }))
}
