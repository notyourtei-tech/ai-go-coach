import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Prisma 6 reads the PostgreSQL connection URL from the schema's DATABASE_URL.
export function getPrisma() {
  return globalForPrisma.prisma ??= new PrismaClient()
}

export const prisma = getPrisma()
