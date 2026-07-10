import { spawn, type ChildProcess } from 'child_process'
import path from 'path'
import { existsSync } from 'fs'
import { resolveKataGoModel, type MoveRec, type AnalyzeResult, type TopMove, GTP_LETTERS } from './engines'

const katagoDir = () => path.resolve(/*turbopackIgnore: true*/ process.cwd(), 'katago')
function kataGoExe(): string {
  return process.env.KATAGO_PATH || path.join(katagoDir(), 'katago.exe')
}
function kataGoConfig(): string {
  return process.env.KATAGO_CONFIG || path.join(katagoDir(), 'gtp_example.cfg')
}

export interface AnalyzeOpts {
  boardSize: number
  komi: number
  moves: MoveRec[]
  color: 'black' | 'white'
  visits: number
  strength?: 'fast' | 'strong'
  timeoutMs?: number
}

export interface ProgressInfo {
  /** visits of the current best move */
  visits: number
  /** total root visits searched so far */
  rootVisits: number
  /** current best move (GTP vertex) */
  bestMove: string
  /** winrate of the current best move (0-1) */
  winrate: number
}

interface Vertex {
  visits: number
  winrate: number
  scoreLead: number
}

/**
 * Single persistent KataGo GTP process, shared across requests.
 *
 * Why: every interactive deep analysis / neural genmove used to cold-spawn the
 * engine (≈2–3s of model load). Now we keep ONE process alive, serialize
 * GTP sessions through a queue, stream `info move` lines for live progress,
 * and auto-exit it after a period of idleness so it doesn't linger.
 *
 * The completion logic mirrors the proven single-shot `runSession`: KataGo
 * acks `kata-analyze` with an opening `=`, streams `info move` lines during
 * search, then emits a closing `=` when the visit budget is spent — we finish
 * then (with a small grace period for the final flush). A hard wall-clock
 * timeout is the fallback so the UI never hangs.
 */
class KataGoPool {
  private child: ChildProcess | null = null
  private childDied = false
  private queue: Array<() => Promise<void>> = []
  private running = false
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private lineBuf = ''
  private vertices = new Map<string, Vertex>()
  private lastInfoAt = 0
  private idleMs = 5 * 60 * 1000

  get available(): boolean {
    return existsSync(kataGoExe()) && existsSync(resolveKataGoModel())
  }

  private ensureChild(): ChildProcess | null {
    if (this.child && !this.childDied) return this.child
    if (this.child) {
      try { this.child.kill() } catch { /* ignore */ }
      this.child = null
    }
    if (!this.available) { this.child = null; return null }

    const child = spawn(
      kataGoExe(),
      ['gtp', '-model', resolveKataGoModel(), '-config', kataGoConfig()],
      {
        cwd: katagoDir(),
        env: { ...process.env, OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || '2' },
      },
    )
    child.stderr.on('data', () => { /* info stream is on stdout */ })
    child.on('exit', () => { this.childDied = true; this.child = null })
    child.on('error', () => { this.childDied = true; this.child = null })
    child.on('close', () => { this.childDied = true; this.child = null })
    this.child = child
    this.childDied = false
    return child
  }

  private scheduleIdleExit() {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      if (this.child) { try { this.child.kill() } catch { /* ignore */ } }
      this.child = null
    }, this.idleMs)
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push(async () => {
        try { resolve(await task()) } catch (e) { reject(e) }
      })
      this.pump()
    })
  }

  private async pump() {
    if (this.running) return
    this.running = true
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null }
    while (this.queue.length) {
      const t = this.queue.shift()!
      try { await t() } catch { /* continue queue */ }
    }
    this.running = false
    this.scheduleIdleExit()
  }

  private parseInfoLine(line: string, onInfo?: (p: ProgressInfo) => void) {
    const m = line.match(
      /move\s+(\S+)\s+visits\s+(\d+)(?:.*?winrate\s+([\d.]+))?(?:.*?scoreLead\s+([-\d.]+))?/,
    )
    if (!m) return
    const v = m[1]
    const visits = parseInt(m[2], 10)
    const winrate = m[3] !== undefined ? parseFloat(m[3]) : 0.5
    const scoreLead = m[4] !== undefined ? parseFloat(m[4]) : 0
    this.vertices.set(v, { visits, winrate, scoreLead })

    if (onInfo) {
      const now = Date.now()
      if (now - this.lastInfoAt < 120) return // throttle to ~8/s
      this.lastInfoAt = now
      const entries = [...this.vertices.entries()].sort((a, b) => b[1].visits - a[1].visits)
      const [bestV, best] = entries[0]
      const total = entries.reduce((s, e) => s + e[1].visits, 0)
      onInfo({ visits: best.visits, rootVisits: total, bestMove: bestV, winrate: best.winrate })
    }
  }

  private runRaw(
    commands: string[],
    expectedResponses: number,
    timeoutMs: number,
    onInfo?: (p: ProgressInfo) => void,
  ): Promise<{ stdout: string; ok: boolean }> {
    return new Promise((resolve) => {
      const child = this.ensureChild()
      if (!child || !child.stdout) { resolve({ stdout: '', ok: false }); return }

      this.lineBuf = ''
      this.vertices = new Map()
      this.lastInfoAt = 0
      let stdout = ''
      let settled = false
      let seen = 0

      const finish = (ok: boolean) => {
        if (settled) return
        settled = true
        if (child.stdout) child.stdout.off('data', onData)
        resolve({ stdout, ok })
      }

      const onData = (d: Buffer) => {
        const s = d.toString()
        stdout += s
        this.lineBuf += s
        const parts = this.lineBuf.split('\n')
        this.lineBuf = parts.pop() || ''
        for (const raw of parts) {
          const t = raw.trim()
          if (t.startsWith('=') || t.startsWith('?')) {
            seen++
            if (seen >= expectedResponses) {
              setTimeout(() => finish(stdout.includes('info move') || stdout.includes('=')), 700)
            }
          } else if (t.startsWith('info')) {
            this.parseInfoLine(t, onInfo)
          }
        }
      }
      child.stdout.on('data', onData)
      child.stdin?.write(commands.join('\n') + '\n')
      setTimeout(() => {
        finish(stdout.includes('info move') || stdout.includes('='))
      }, timeoutMs)
    })
  }

  private verticesToResult(): AnalyzeResult | null {
    const entries = [...this.vertices.entries()].sort((a, b) => b[1].visits - a[1].visits)
    if (entries.length === 0) return null
    const topMoves: TopMove[] = entries.slice(0, 5).map(([v, info]) => ({
      move: v,
      winrate: info.winrate,
      visits: info.visits,
    }))
    const [bestV, best] = entries[0]
    return { winrate: best.winrate, scoreLead: best.scoreLead, topMoves }
  }

  /** Deep analysis of a single position, with optional live progress. */
  analyze(opts: AnalyzeOpts, onProgress?: (p: ProgressInfo) => void): Promise<AnalyzeResult | null> {
    if (!this.available) return Promise.resolve(null)
    return this.enqueue(async () => {
      const commands = [
        `boardsize ${opts.boardSize}`,
        `komi ${opts.komi}`,
        'clear_board',
        ...opts.moves.map((m) => `play ${m.color} ${GTP_LETTERS[m.x]}${opts.boardSize - m.y}`),
        `kata-analyze ${opts.color} ${opts.visits}`,
      ]
      const expected = 5 + opts.moves.length
      const { ok } = await this.runRaw(commands, expected, opts.timeoutMs ?? 30000, onProgress)
      if (!ok) return null
      return this.verticesToResult()
    })
  }

  /** Neural move generation (AI play). */
  genmove(opts: AnalyzeOpts): Promise<string | null> {
    if (!this.available) return Promise.resolve(null)
    return this.enqueue(async () => {
      const commands = [
        `boardsize ${opts.boardSize}`,
        `komi ${opts.komi}`,
        'clear_board',
        ...opts.moves.map((m) => `play ${m.color} ${GTP_LETTERS[m.x]}${opts.boardSize - m.y}`),
        `genmove ${opts.color}`,
      ]
      const expected = 4 + opts.moves.length
      const { stdout } = await this.runRaw(commands, expected, opts.timeoutMs ?? 150000)
      const lines = stdout.split('\n')
      for (let i = lines.length - 1; i >= 0; i--) {
        const t = lines[i].trim()
        if (t.startsWith('=') || t.startsWith('?')) {
          const v = t.replace(/^[=?]\s*/, '').trim()
          if (v) return v
        }
      }
      return null
    })
  }

  dispose() {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    if (this.child) { try { this.child.kill() } catch { /* ignore */ } }
    this.child = null
  }
}

// Singleton across hot-reloads / requests within one server process.
const g = globalThis as unknown as { __kataGoPool?: KataGoPool }
export const kataGoPool = g.__kataGoPool ?? (g.__kataGoPool = new KataGoPool())
