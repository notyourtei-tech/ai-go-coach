import { kataGoPool } from '@/lib/katago/pool'
import { analyzeWithLeela, type MoveRec } from '@/lib/katago/engines'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function visitsForBoard(boardSize: number, override?: number): number {
  if (override && override > 0) return Math.min(override, 60)
  if (boardSize <= 9) return 30
  if (boardSize <= 13) return 20
  return 16
}

/**
 * Streaming deep-neural analysis (野狐-style live progress).
 *
 * Emits newline-delimited JSON:
 *   {"type":"status","message":"..."}
 *   {"type":"progress","stage":"searching","visits":N,"rootVisits":N,"bestMove":"Q16","winrate":0.52}
 *   {"type":"done","analysis":{...neural result...}}
 *   {"type":"error","message":"..."}
 *
 * KataGo runs on the persistent pool so progress events stream as the search
 * deepens. Leela Zero (no live-stream parse) emits only the final result.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  const boardSize = (body.boardSize as number) || 19
  const komi = (body.komi as number) ?? 7.5
  const color = (body.color as 'black' | 'white') || 'black'
  const visits = visitsForBoard(boardSize, body.maxVisits as number | undefined)
  const moves: MoveRec[] =
    Array.isArray(body.moves) && (body.moves as unknown[]).length > 0
      ? (body.moves as { x: number; y: number; color: 'black' | 'white' }[]).map((m) => ({
          x: m.x,
          y: m.y,
          color: m.color,
        }))
      : []
  const engine: 'katago' | 'leela' = body.engine === 'leela' ? 'leela' : 'katago'

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))
        } catch {
          /* stream closed */
        }
      }

      if (moves.length === 0) {
        send({ type: 'error', message: '需要落子序列才能进行深度分析' })
        try { controller.close() } catch { /* ignore */ }
        return
      }

      send({ type: 'status', message: engine === 'leela' ? 'Leela Zero 思考中…' : '正在加载神经网络模型并搜索…' })

      try {
        if (engine === 'leela') {
          const real = await analyzeWithLeela({ boardSize, komi, moves, color, visits })
          if (real) {
            send({ type: 'done', analysis: { ...real, engine: 'leela', source: 'neural' } })
          } else {
            send({ type: 'error', message: 'Leela Zero 不可用，请检查权重文件是否已放置' })
          }
        } else {
          const real = await kataGoPool.analyze(
            { boardSize, komi, moves, color, visits, strength: body.strength as 'fast' | 'strong', timeoutMs: 30000 },
            (p) =>
              send({
                type: 'progress',
                stage: 'searching',
                visits: p.visits,
                rootVisits: p.rootVisits,
                bestMove: p.bestMove,
                winrate: p.winrate,
              }),
          )
          if (real) {
            send({ type: 'done', analysis: { ...real, engine: 'katago', source: 'neural' } })
          } else {
            send({ type: 'error', message: 'KataGo 不可用或分析超时（纯 CPU 较慢，可改回快速评估）' })
          }
        }
      } catch (e) {
        send({ type: 'error', message: String((e as Error)?.message || e) })
      } finally {
        try { controller.close() } catch { /* ignore */ }
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
