import { expect, it } from 'vitest'

// Opt in with a disposable, migrated PostgreSQL database. No data is changed.
it.runIf(process.env.TEST_DATABASE_URL)('uses the migrated PostgreSQL schema for both client entry points', async () => {
  const previous = process.env.DATABASE_URL
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  const { getPrisma, prisma } = await import('@/lib/prisma')
  try {
    const client = getPrisma()
    expect(client).toBe(prisma)
    expect(await client.$queryRaw`SELECT current_database() AS db`).toHaveLength(1)
    expect(await prisma.user.count()).toBeGreaterThanOrEqual(0)
    expect(await prisma.game.count()).toBeGreaterThanOrEqual(0)
  } finally {
    await prisma.$disconnect()
    if (previous === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previous
  }
})
