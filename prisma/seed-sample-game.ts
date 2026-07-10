import { PrismaClient, Prisma } from '@prisma/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { readFileSync } from 'node:fs'
import path from 'node:path'

// ts-node 不会自动加载 .env，这里手动读取，确保连到正确的库。
function resolveDbUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  try {
    const envPath = path.resolve(process.cwd(), '.env')
    const content = readFileSync(envPath, 'utf8')
    const m = content.match(/DATABASE_URL=["']?([^"'\n]+)["']?/)
    if (m && m[1]) return m[1]
  } catch {
    // 忽略
  }
  return 'file:./prisma/dev.db'
}

// Prisma 7 运行时客户端依赖 DATABASE_URL 环境变量，构造前注入。
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = resolveDbUrl()
}

function resolveDbPath(): string {
  return (process.env.DATABASE_URL || 'file:./prisma/dev.db').replace(/^file:/, '')
}

// Prisma 7 需要 Driver Adapter；本地零安装使用 better-sqlite3。
const adapter = new PrismaBetterSqlite3({ url: resolveDbPath() })
const prisma = new PrismaClient({ adapter })

const DEFAULT_USER_ID = 'default-user'

// 9 路示例对局（坐标 0 索引）。下面给出每一步的“落子方视角胜率”，
// 用于 /analysis/[id] 复盘页面展示真实胜率曲线与失误标记。
const SAMPLE_MOVES: { x: number; y: number; color: 'black' | 'white'; winrate: number; isMistake: boolean; severity: 'critical' | 'moderate' | null; recommendation: string }[] = [
  { x: 2, y: 2, color: 'black', winrate: 0.52, isMistake: false, severity: null, recommendation: 'E5' },
  { x: 6, y: 6, color: 'white', winrate: 0.50, isMistake: false, severity: null, recommendation: 'E3' },
  { x: 2, y: 6, color: 'black', winrate: 0.55, isMistake: false, severity: null, recommendation: 'C5' },
  { x: 6, y: 2, color: 'white', winrate: 0.48, isMistake: false, severity: null, recommendation: 'G5' },
  { x: 4, y: 4, color: 'black', winrate: 0.58, isMistake: false, severity: null, recommendation: 'D6' },
  { x: 3, y: 3, color: 'white', winrate: 0.40, isMistake: true, severity: 'critical', recommendation: 'E6' },
  { x: 5, y: 5, color: 'black', winrate: 0.62, isMistake: false, severity: null, recommendation: 'F4' },
  { x: 2, y: 4, color: 'white', winrate: 0.45, isMistake: true, severity: 'critical', recommendation: 'G4' },
  { x: 4, y: 2, color: 'black', winrate: 0.60, isMistake: false, severity: null, recommendation: 'E3' },
  { x: 6, y: 4, color: 'white', winrate: 0.50, isMistake: true, severity: 'moderate', recommendation: 'F6' },
  { x: 3, y: 5, color: 'black', winrate: 0.63, isMistake: false, severity: null, recommendation: 'D7' },
  { x: 5, y: 3, color: 'white', winrate: 0.48, isMistake: true, severity: 'critical', recommendation: 'F5' },
  { x: 4, y: 6, color: 'black', winrate: 0.66, isMistake: false, severity: null, recommendation: 'E7' },
  { x: 6, y: 3, color: 'white', winrate: 0.52, isMistake: true, severity: 'moderate', recommendation: 'G5' },
  { x: 2, y: 5, color: 'black', winrate: 0.68, isMistake: false, severity: null, recommendation: 'C6' },
  { x: 5, y: 2, color: 'white', winrate: 0.50, isMistake: true, severity: 'critical', recommendation: 'F3' },
]

async function main() {
  // 确保默认用户存在（Game.userId 外键）
  await prisma.user.upsert({
    where: { id: DEFAULT_USER_ID },
    update: {},
    create: { id: DEFAULT_USER_ID, email: 'default@example.com', name: '默认用户', passwordHash: 'seed' },
  })

  // 幂等：先清掉旧的示例对局
  await prisma.game.deleteMany({ where: { opponent: 'SAMPLE_BOT' } })

  const game = await prisma.game.create({
    data: {
      userId: DEFAULT_USER_ID,
      opponent: 'SAMPLE_BOT',
      boardSize: 9,
      komi: 5.5,
      rules: 'chinese',
      result: 'B+R',
      winner: 'black',
      playerColor: 'black',
    },
  })

  await prisma.move.createMany({
    data: SAMPLE_MOVES.map((m, i) => ({
      gameId: game.id,
      moveNumber: i + 1,
      x: m.x,
      y: m.y,
      color: m.color,
      timestamp: new Date(Date.now() + i * 1000),
    })),
  })

  const rows = SAMPLE_MOVES.map((m, i) => {
    const prev = i === 0 ? null : SAMPLE_MOVES[i - 1].winrate
    const change = prev == null ? null : +(m.winrate - prev).toFixed(4)
    const topMoves: Prisma.InputJsonValue = [
      { move: m.recommendation, winrate: +(m.winrate).toFixed(3) },
      { move: 'D4', winrate: +(m.winrate - 0.05).toFixed(3) },
      { move: 'E5', winrate: +(m.winrate - 0.1).toFixed(3) },
    ]
    return {
      gameId: game.id,
      moveNumber: i + 1,
      winrate: m.winrate,
      prevWinrate: prev,
      winrateChange: change,
      scoreLead: +((m.winrate - 0.5) * 20).toFixed(2),
      recommendation: m.recommendation,
      topMoves,
      isMistake: m.isMistake,
      mistakeSeverity: m.severity,
      explanation: `AI 推荐着法：${m.recommendation}`,
      source: 'neural',
      analyzedAt: new Date(),
    }
  })

  await prisma.analysis.createMany({ data: rows })

  console.log(`示例对局已写入，gameId=${game.id}，共 ${SAMPLE_MOVES.length} 手，分析 ${rows.length} 条`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
