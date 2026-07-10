import { PrismaClient, Prisma } from '@prisma/client'
import { CURATED_PROBLEMS, validateCurated } from '../lib/game/curated-problems'

const prisma = new PrismaClient()

async function main() {
  // 先校验，避免把错误数据写进库
  const issues = validateCurated(CURATED_PROBLEMS)
  if (issues.length > 0) {
    console.error('习题校验失败，终止 seed：')
    for (const i of issues) console.error(`  - [${i.id}] ${i.message}`)
    process.exit(1)
  }

  console.log(`开始写入 ${CURATED_PROBLEMS.length} 道真实经典习题...`)

  // 清空旧数据（含之前占位用的假题），避免脏数据残留
  await prisma.problem.deleteMany({})

  for (const p of CURATED_PROBLEMS) {
    await prisma.problem.create({
      data: {
        type: p.type,
        difficulty: p.difficulty,
        boardSize: p.boardSize,
        boardState: JSON.stringify({ size: p.boardSize, stones: p.stones }),
        question: p.question,
        correctMoves: p.correctMoves as Prisma.InputJsonValue,
        hints: p.hints as Prisma.InputJsonValue,
        explanation: p.explanation,
        aiTip: p.aiTip,
        tags: p.tags as Prisma.InputJsonValue,
        source: 'curated',
      },
    })
  }

  console.log(`成功写入 ${CURATED_PROBLEMS.length} 道真实习题（来源：公认经典死活/手筋题）`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
