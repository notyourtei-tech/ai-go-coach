import { PrismaClient } from '@prisma/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Prisma 7 requires a Driver Adapter. For zero-install local dev we use
// better-sqlite3 against the SQLite file referenced by DATABASE_URL.
function resolveDbPath(): string {
  const url = process.env.DATABASE_URL || 'file:./prisma/dev.db'
  return url.replace(/^file:/, '')
}

function createClient() {
  const adapter = new PrismaBetterSqlite3({ url: resolveDbPath() })
  return new PrismaClient({ adapter })
}

export function getPrisma() {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createClient()
  }
  return globalForPrisma.prisma
}

// For backward compatibility
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    return getPrisma()[prop as keyof PrismaClient]
  }
})
