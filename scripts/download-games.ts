/**
 * 下载公开免费的职业围棋棋谱（SGF）合集。
 *
 * 数据源：CWI（荷兰数学与计算机科学研究中心）职业棋谱库
 *   https://homepages.cwi.nl/~aeb/go/games/
 *   含 9 万+ 日本职业棋局，作者声明属公共领域（可自由用于训练/研究）。
 *   整包 games.tgz 仅 46MB。
 *
 * 产出：data/games/*.sgf（供 scripts/train-policy.ts 训练策略模型）。
 *
 * 设计：纯 Node（zlib 解压 + 自写最小 tar 解析），不引第三方依赖。
 *   - 文件已存在则跳过下载。
 *   - 解压时按 MAX_FILES 上限截断，避免一次性写 9 万个小文件拖慢 NTFS。
 *   - 失败只告警、不阻断（无棋谱时训练脚本会明确提示）。
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { Buffer } from 'node:buffer'

const here = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(here, '..', 'data', 'games')
const ARCHIVE_URL = 'https://homepages.cwi.nl/~aeb/go/games/games.tgz'
// 解压文件数上限：9 万局里训练只需抽样几千局，截断写入以免 NTFS 写爆。
const MAX_FILES = 25000

async function download(): Promise<Buffer> {
  mkdirSync(DATA_DIR, { recursive: true })
  if (typeof fetch !== 'function') throw new Error('Node 版本过低（需 >= 18 支持 fetch）')
  console.log(`↓ 下载职业棋谱合集 ${ARCHIVE_URL} …`)
  const res = await fetch(ARCHIVE_URL, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`)
  const total = Number(res.headers.get('content-length') ?? 0)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      got += value.byteLength
      if (total) process.stdout.write(`\r  ${(got / 1e6).toFixed(0)} / ${(total / 1e6).toFixed(0)} MB`)
    }
  }
  console.log('\n✓ 下载完成，解压中…')
  return Buffer.concat(chunks.map((c) => Buffer.from(c)))
}

/** 极简 tar 解析：仅提取 .sgf 文件，按 MAX_FILES 截断。 */
function extractSGF(buffer: Buffer, destDir: string): number {
  mkdirSync(destDir, { recursive: true })
  let off = 0
  let count = 0
  let skipped = 0
  const block = 512
  while (off + block <= buffer.length) {
    const name = buffer.toString('utf8', off, off + 100).replace(/\0.*$/, '')
    const sizeStr = buffer.toString('utf8', off + 124, off + 136).replace(/\0.*$/, '').trim()
    const size = parseInt(sizeStr, 8) || 0
    const typeflag = buffer[off + 156]
    off += block
    if (name === '' && size === 0) break // 结束的空块
    const dataLen = Math.ceil(size / block) * block
    if (typeflag === 0 || typeflag === '0'.charCodeAt(0)) {
      // 普通文件
      if (/\.sgf$/i.test(name)) {
        if (count >= MAX_FILES) { skipped++; off += dataLen; continue }
        const dirs = name.split('/')
        const fname = dirs.pop()!
        const sub = join(destDir, ...dirs)
        if (dirs.length) mkdirSync(sub, { recursive: true })
        const content = buffer.subarray(off, off + size)
        writeFileSync(join(sub, fname), content)
        count++
        if (count % 2000 === 0) console.log(`  已解压 ${count} 局…`)
      }
      off += dataLen
    } else {
      off += dataLen
    }
  }
  if (skipped > 0) console.log(`  （已达上限 ${MAX_FILES}，剩余 ${skipped} 局未写入）`)
  return count
}

async function main(): Promise<void> {
  mkdirSync(DATA_DIR, { recursive: true })
  // 如果已有足够多的棋谱，跳过下载（便于重复运行）。
  const existing = (function walk(d: string): number {
    let n = 0
    try {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) n += walk(join(d, e.name))
        else if (/\.sgf$/i.test(e.name)) n++
      }
    } catch { /* ignore */ }
    return n
  })(DATA_DIR)
  if (existing >= 200) {
    console.log(`✓ 已有 ${existing} 个棋谱，跳过下载。`)
    return
  }

  const gz = await download()
  const tarBuf = gunzipSync(gz)
  const n = extractSGF(Buffer.from(tarBuf), DATA_DIR)
  console.log(`✓ 棋谱就绪：${n} 个 .sgf → ${DATA_DIR}`)
  if (n === 0) console.warn('! 未解压出任何 .sgf，请检查压缩包格式。')
}

main().catch((e) => {
  console.error('! 下载/解压棋谱失败：', e)
  process.exit(1)
})
