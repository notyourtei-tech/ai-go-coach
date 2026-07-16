/**
 * 自动下载 KataGo human 风格模型（首次运行 / 缺失时）。
 *
 * 对弈的「真实段位」能力依赖 KataGo 的 human-SL 模型
 * （b18c384nbt-humanv0.bin.gz）：9 段即最强且会脱谱，18 级则是
 * 会送吃的初学者。普通模型（model.bin / model-small.bin.gz）仓库已自带，
 * 唯独这个 human 模型需单独获取——本脚本让它在 `npm run dev`
 * 时自动落地，免去手动下载。
 *
 * 设计要点：
 *   - 文件已存在则直接跳过（不重复下载）。
 *   - 下载失败（离线 / 404 / 网络异常）只告警、不阻断 dev 启动；
 *     缺少该模型时，对弈路由会优雅降级为普通 KataGo / 启发式。
 *   - 真正的「按段位模仿」需在 GPU 环境运行（见 lib/katago/engine-config.ts
 *     的 AI_ENGINE_MODE / AI_HAS_GPU 策略）。
 */
import { existsSync, createWriteStream, renameSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const KATAGO_DIR = join(here, '..', 'katago')

const HUMAN_MODEL = 'b18c384nbt-humanv0.bin.gz'
const HUMAN_URL =
  'https://github.com/lightvector/KataGo/releases/download/v1.15.0/b18c384nbt-humanv0.bin.gz'

async function main(): Promise<void> {
  const dest = join(KATAGO_DIR, HUMAN_MODEL)
  if (existsSync(dest)) {
    const mb = (statSync(dest).size / 1e6).toFixed(0)
    console.log(`✓ KataGo human 模型已存在（${HUMAN_MODEL}，${mb} MB），跳过下载。`)
    return
  }

  console.log(`↓ 正在下载 KataGo human 模型（${HUMAN_MODEL}）… 首次约数百 MB，请耐心等待。`)
  const tmp = join(KATAGO_DIR, HUMAN_MODEL + '.part')
  try {
    if (typeof fetch !== 'function') {
      throw new Error('当前 Node 版本过低（需 >= 18 以支持 fetch）')
    }
    const res = await fetch(HUMAN_URL, { redirect: 'follow' })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`)

    const total = Number(res.headers.get('content-length') ?? 0)
    const file = createWriteStream(tmp)
    let got = 0
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        file.write(Buffer.from(value))
        got += value.byteLength
        if (total) process.stdout.write(`\r  ${(got / 1e6).toFixed(0)} / ${(total / 1e6).toFixed(0)} MB`)
      }
    }
    await new Promise<void>((r) => file.end(() => r()))
    renameSync(tmp, dest)
    console.log(`\n✓ 下载完成：${dest}`)
  } catch (e) {
    console.warn(
      `\n! 自动下载 human 模型失败（${String(e)}）。\n` +
        `  可手动下载后放入 katago/ 目录：\n  ${HUMAN_URL}\n` +
        `  缺少该模型时，对弈将自动降级为普通 KataGo / 启发式，仍可正常游戏。`,
    )
    // 非致命：不阻断 dev 启动。
  }
}

main()
