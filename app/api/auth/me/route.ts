import { getCurrentUser } from '@/lib/security/auth'
import { apiJson, apiError } from '@/lib/security/api'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return apiError(401, 'Not authenticated')
  return apiJson({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      level: user.level,
      winRate: user.winRate,
      totalGames: user.totalGames,
    },
  })
}
