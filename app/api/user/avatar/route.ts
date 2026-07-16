import { writeFile, mkdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/security/auth'
import { apiError, apiJson, enforceRateLimit } from '@/lib/security/api'
import { reportError } from '@/lib/observability/report'

const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
}
const MAX_BYTES = 2 * 1024 * 1024 // 2MB

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const limited = await enforceRateLimit(`avatar-upload:${ip}`, 10, 10 * 60 * 1000)
  if (limited) return limited

  const me = await getCurrentUser()
  if (!me) return apiError(401, 'Not authenticated')

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return apiError(400, 'Invalid form data')
  }

  const file = form.get('file')
  if (!(file instanceof File)) return apiError(400, '未收到文件')
  if (!ALLOWED.has(file.type)) return apiError(400, '仅支持 PNG / JPG / GIF / WebP')
  if (file.size > MAX_BYTES) return apiError(400, '图片过大（上限 2MB）')

  const ext = EXT[file.type]
  const dir = join(process.cwd(), 'public', 'uploads', 'avatars')
  await mkdir(dir, { recursive: true })
  const filename = `${randomBytes(16).toString('hex')}.${ext}`
  const buf = Buffer.from(await file.arrayBuffer())
  await writeFile(join(dir, filename), buf)

  // 清理上一张上传的头像，避免残留文件。
  if (me.avatar && me.avatar.startsWith('/uploads/avatars/')) {
    unlink(join(process.cwd(), 'public', me.avatar)).catch(() => {})
  }

  try {
    const updated = await prisma.user.update({
      where: { id: me.id },
      data: { avatar: `/uploads/avatars/${filename}` },
    })
    return apiJson({ avatar: updated.avatar })
  } catch (error) {
    reportError(error, { route: 'api/user/avatar' })
    return apiError(500, 'Internal server error')
  }
}
