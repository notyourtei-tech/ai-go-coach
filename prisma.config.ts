import path from 'node:path'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'prisma/config'

// Prisma CLI 不总自动加载 .env，这里显式读取，确保 db push / generate / seed 连到正确的库。
function resolveDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL
  if (fromEnv) return fromEnv

  try {
    const envPath = path.join(__dirname, '.env')
    const content = readFileSync(envPath, 'utf8')
    const match = content.match(/DATABASE_URL=["']?([^"'\n]+)["']?/)
    if (match && match[1]) return match[1]
  } catch {
    // 忽略，使用兜底
  }

  // 本地默认：零安装的 SQLite
  return 'file:./prisma/dev.db'
}

export default defineConfig({
  schema: path.join(__dirname, 'prisma', 'schema.prisma'),
  datasource: {
    url: resolveDatabaseUrl(),
  },
})
