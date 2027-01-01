import path from 'path'
import { spawn } from 'child_process'
import { existsSync } from 'fs'

/**
 * Engine abstraction for local Go AIs.
 *
 * - KataGo: the neural engine already bundled (Eigen/CPU build). Uses the
 *   small b18c384 model by default for CPU-friendly speed; falls back to the
 *   larger b28c512 model when `strength: 'strong'`.
 * - Leela Zero: the open-source re-implementation of DeepMind's AlphaGo/AlphaZero
 *   (the lineage that beat Ke Jie). Its engine binary is bundled; it needs a
 *   weights file to run (and a GPU to be practical on this CPU-only box).
 */

export const katagoDir = () => path.join(process.cwd(), 'katago')

export type EngineId = 'katago' | 'leela'

export interface MoveRec {
  x: number
  y: number
  color: 'black' | 'white'
}

export interface TopMove {
  move: string
  winrate: number | null
  visits: number
  /** Principal variation (GTP coord sequence, including the move itself as pv[0]). */
  pv?: string[]
}

export interface AnalyzeResult {
  winrate: number | null
  scoreLead: number | null
  topMoves: TopMove[]
}

// GTP column letters (standard: A-T, skipping I)
export const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'

export function moveToGTP(m: MoveRec, boardSize: number): string {
  if (m.x < 0) return 'pass'
  return `${GTP_LETTERS[m.x]}${boardSize - m.y}`
}

export function gtpToXY(vertex: string, boardSize: number): { x: number; y: number } | null {
  if (!vertex || vertex.toLowerCase() === 'pass' || vertex.toLowerCase() === 'resign') return null
  const col = GTP_LETTERS.indexOf(vertex[0].toUpperCase())
  const row = parseInt(vertex.slice(1), 10)
  if (col < 0 || isNaN(row)) return null
  const y = boardSize - row
  return { x: col, y }
}

export function kataGoExe() {
  return process.env.KATAGO_PATH || path.join(katagoDir(), 'katago.exe')
}
export function kataGoConfig() {
  return process.env.KATAGO_CONFIG || path.join(katagoDir(), 'gtp_example.cfg')
}
export function resolveKataGoModel(strength?: 'fast' | 'strong'): string {
  const d = katagoDir()
  if (strength === 'strong' && existsSync(path.join(d, 'model.bin'))) {
    return path.join(d, 'model.bin')
  }
  return process.env.KATAGO_MODEL || path.join(d, 'model-small.bin.gz')
}

/**
 * KataGo 的「人类风格模型」(human-SL net, b18c384nbt-humanv0.bin.gz)。
 * 与常规模型不同，它能在搜索中模仿某个段位棋手的着法分布
 * （humanSLProfile = preaz_<rank>），从而实现「真·九段（会脱谱）」、
 * 「真·18k（会送吃）」这样有血有肉的段位棋力，而不是无性格的纯强 AI。
 * 本仓库未内置该模型；缺失时返回 null，调用方据此优雅降级。
 * 下载：https://github.com/lightvector/KataGo/releases/tag/v1.15.0
 */
export function resolveHumanModel(): string | null {
  const d = katagoDir()
  const env = process.env.KATAGO_HUMAN_MODEL
  if (env && existsSync(env)) return env
  const def = path.join(d, 'b18c384nbt-humanv0.bin.gz')
  return existsSync(def) ? def : null
}

/**
 * human-SL 落子的基础配置：复用官方 gtp_human9d_search_example.cfg
 * （含 human 融合搜索的全部调参）。具体段位由 GTP 命令
 * `param humanSLProfile preaz_<rank>` 在每次落子前动态覆盖。
 */
function kataGoHumanConfig(): string {
  return process.env.KATAGO_HUMAN_CONFIG || path.join(katagoDir(), 'gtp_human9d_search_example.cfg')
}

function leelaExe() {
  return path.join(katagoDir(), 'leela-zero', 'leela-zero-0.17-cpuonly-win64', 'leelaz.exe')
}
function leelaWeights() {
  return process.env.LEELA_WEIGHTS || path.join(katagoDir(), 'leela-zero', 'weights.txt.gz')
}

// Check host-provided paths separately from files under the packaged katago directory.
// This keeps the build's file tracer scoped to the bundled assets.
export function engineAvailable(id: EngineId, strength?: 'fast' | 'strong'): boolean {
  if (id === 'katago') {
    const exe = process.env.KATAGO_PATH
    const model = process.env.KATAGO_MODEL
    if (!(exe ? existsSync(exe) : existsSync(path.join(katagoDir(), 'katago.exe')))) return false
    if (strength === 'strong' && existsSync(path.join(katagoDir(), 'model.bin'))) return true
    return model ? existsSync(model) : existsSync(path.join(katagoDir(), 'model-small.bin.gz'))
  }
  const weights = process.env.LEELA_WEIGHTS
  return existsSync(leelaExe()) && (weights ? existsSync(weights) : existsSync(path.join(katagoDir(), 'leela-zero', 'weights.txt.gz')))
}

interface SessionResult {
  stdout: string
  ok: boolean
}

function countResponses(s: string): number {
  let c = 0
  for (const l of s.split('\n')) {
    const t = l.trim()
    if (t.startsWith('=') || t.startsWith('?')) c++
  }
  return c
}

/**
 * Run a GTP session. We do NOT send `quit` immediately: KataGo streams its
 * `kata-analyze` result as `info move ...` lines *after* the opening `=` ack,
 * and a premature `quit` aborts that stream. Instead we finish as soon as we
 * have seen `expectedResponses` GTP response markers (a `kata-analyze` yields
 * two `=` markers: open + close; a `genmove`/`play` yields one), with a small
 * grace period for the final flush. A hard timeout is the fallback.
 */
function runSession(
  exePath: string,
  engineArgs: string[],
  commands: string[],
  timeoutMs: number,
  expectedResponses: number,
): Promise<SessionResult> {
  return new Promise((resolve) => {
    let stdout = ''
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      try { child.kill() } catch { /* ignore */ }
      resolve({ stdout, ok })
    }

    const child = spawn(exePath, engineArgs, {
      cwd: katagoDir(),
      env: { ...process.env, OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || '2' },
    })

    let seen = 0
    child.stdout.on('data', (d) => {
      stdout += d.toString()
      const c = countResponses(stdout)
      if (c >= expectedResponses && c > seen) {
        seen = c
        setTimeout(() => finish(stdout.includes('=') || stdout.includes('info move')), 600)
      }
    })
    child.stderr.on('data', () => { /* ignore (info stream is on stdout) */ })

    child.on('error', () => finish(false))
    child.on('close', () => finish(true))

    const timer = setTimeout(() => {
      finish(stdout.includes('=') || stdout.includes('info move'))
    }, timeoutMs)

    child.stdin.write(commands.join('\n') + '\n')
    // Safety: ensure stdin closes eventually so the engine doesn't hang.
    setTimeout(() => { try { child.stdin.end() } catch { /* ignore */ } }, Math.max(1000, timeoutMs - 2000))
    void timer
  })
}

/**
 * Parse a KataGo `kata-analyze` block. KataGo v1.16.5 streams each root
 * move as `info move <v> visits <n> ... winrate <w> ... scoreLead <s> ...
 * order <o> pv <moves>`, repeatedly as the search deepens. We keep the LAST
 * occurrence per vertex (the deepest, final iteration) and derive the overall
 * side-to-move winrate from the best move.
 */
function parseInfoBlock(text: string): AnalyzeResult {
  const records = text.split('info move')
  const byVertex = new Map<string, { vertex: string; visits: number; winrate: number; scoreLead: number; pv: string[] }>()
  for (let i = 1; i < records.length; i++) {
    const r = records[i]
    const m = r.match(/^\s*(\S+)\s+visits\s+(\d+).*?winrate\s+([\d.]+).*?scoreLead\s+([-\d.]+)/)
    if (!m) continue
    const pvMatch = r.match(/\bpv\s+([A-Za-z0-9 ]+)\s*$/)
    const pv = pvMatch ? pvMatch[1].trim().split(/\s+/).filter(Boolean) : []
    byVertex.set(m[1], {
      vertex: m[1],
      visits: parseInt(m[2], 10),
      winrate: parseFloat(m[3]),
      scoreLead: parseFloat(m[4]),
      pv,
    })
  }
  const moves = [...byVertex.values()].sort((a, b) => b.visits - a.visits)
  const topMoves: TopMove[] = moves.slice(0, 5).map((mv) => ({
    move: mv.vertex,
    winrate: mv.winrate,
    visits: mv.visits,
    pv: mv.pv,
  }))
  const best = moves[0] || null
  return {
    winrate: best ? best.winrate : null,
    scoreLead: best ? best.scoreLead : null,
    topMoves,
  }
}

/** Split a full GTP log into one AnalyzeResult per `kata-analyze` response. */
function parseGameAnalyses(stdout: string): AnalyzeResult[] {
  const lines = stdout.split('\n')
  const blocks: string[] = []
  let buf: string[] = []
  let inBlock = false
  for (const line of lines) {
    const t = line.trim()
    if (t.startsWith('=')) {
      if (inBlock && buf.length) {
        blocks.push(buf.join('\n'))
        buf = []
      }
      inBlock = false
      continue
    }
    if (t.startsWith('info move')) {
      inBlock = true
      buf.push(line)
    } else if (inBlock) {
      buf.push(line)
    }
  }
  if (inBlock && buf.length) blocks.push(buf.join('\n'))
  return blocks.map(parseInfoBlock)
}

function parseGenmove(stdout: string): string | null {
  const lines = stdout.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim()
    if (line.startsWith('=') || line.startsWith('?')) {
      const v = line.replace(/^[=?]\s*/, '').trim()
      if (v) return v
    }
  }
  return null
}

function boardCommands(moves: MoveRec[], boardSize: number, komi: number): string[] {
  const cmds = [`boardsize ${boardSize}`, `komi ${komi}`, 'clear_board']
  for (const m of moves) cmds.push(`play ${m.color} ${moveToGTP(m, boardSize)}`)
  return cmds
}

/** Single-position analysis (for the "AI 选点 / 胜率变化" panel). */
export async function analyzeWithKataGo(opts: {
  boardSize: number
  komi: number
  moves: MoveRec[]
  color: 'black' | 'white'
  visits: number
  strength?: 'fast' | 'strong'
  timeoutMs?: number
}): Promise<AnalyzeResult | null> {
  const exe = kataGoExe()
  const model = resolveKataGoModel(opts.strength)
  if (!engineAvailable('katago', opts.strength)) return null

  const commands = [
    ...boardCommands(opts.moves, opts.boardSize, opts.komi),
    `kata-analyze ${opts.color} ${opts.visits}`,
  ]
  const res = await runSession(
    exe,
    ['gtp', '-model', model, '-config', kataGoConfig()],
    commands,
    // NOTE: this KataGo build does NOT honor the `maxVisits`/`maxTime`
    // search-limit override, so we cap by wall-clock instead to keep the
    // interactive panel from hanging. 30s is plenty on a GPU and bounds
    // the CPU fallback; the caller falls back to the heuristic on timeout.
    opts.timeoutMs ?? 30000,
    5 + opts.moves.length, // setup `=` + 2 `=` for the single analyze
  )
  if (!res.ok) return null
  const parsed = parseInfoBlock(res.stdout)
  if (parsed.winrate === null && parsed.topMoves.length === 0) return null
  return parsed
}

/** Single move generation (for AI play). Supports the human-SL mode:
 *  pass humanProfile (e.g. 'preaz_9d') + pickLambda to make KataGo
 *  imitate a real player of that rank — including a "9d" that is strong
 *  and will deviate from joseki on its own judgment. Requires the
 *  human-SL model file; if absent we silently fall back to the normal model. */
export async function genmoveWithKataGo(opts: {
  boardSize: number
  komi: number
  moves: MoveRec[]
  color: 'black' | 'white'
  visits: number
  strength?: 'fast' | 'strong'
  timeoutMs?: number
  /** KataGo human-SL profile, e.g. 'preaz_9d'. Needs the human model file. */
  humanProfile?: string
  /** humanSLChosenMovePickLambda: smaller → stronger & more "off-joseki". */
  pickLambda?: number
}): Promise<string | null> {
  const exe = kataGoExe()
  const model = resolveKataGoModel(opts.strength)
  const humanModel = opts.humanProfile ? resolveHumanModel() : null
  if (!engineAvailable('katago', opts.strength)) return null

  const commands = [
    ...boardCommands(opts.moves, opts.boardSize, opts.komi),
    `genmove ${opts.color}`,
  ]

  // Human-SL params (profile + strength λ) must be passed as *startup* overrides,
  // NOT as GTP `param` commands: `humanSLChosenMovePiklLambda` is non-overridable
  // at GTP runtime, and KataGo's key is spelled "Pikl" (not "Pick").
  const humanOverrides =
    humanModel && opts.humanProfile
      ? [
          '-override-config',
          `humanSLProfile=${opts.humanProfile}`,
          '-override-config',
          `humanSLChosenMovePiklLambda=${opts.pickLambda ?? 100000000}`,
        ]
      : []

  const res = await runSession(
    exe,
    [
      'gtp',
      '-model', model,
      ...(humanModel ? ['-human-model', humanModel] : []),
      '-config', humanModel ? kataGoHumanConfig() : kataGoConfig(),
      ...humanOverrides,
    ],
    commands,
    opts.timeoutMs ?? 150000,
    4 + opts.moves.length,
  )
  if (!res.ok) return null
  return parseGenmove(res.stdout)
}

/** Per-move analysis for an entire game (for real 复盘). Best-effort. */
export interface GameAnalysisRow {
  moveNumber: number
  winrate: number | null
  scoreLead: number | null
  recommendation: string | null
  topMoves: TopMove[]
}

export async function analyzeGameWithKataGo(opts: {
  boardSize: number
  komi: number
  moves: MoveRec[]
  visits: number
  strength?: 'fast' | 'strong'
  timeoutMs?: number
}): Promise<GameAnalysisRow[]> {
  const exe = kataGoExe()
  const model = resolveKataGoModel(opts.strength)
  if (!engineAvailable('katago', opts.strength)) return []

  const commands = [`boardsize ${opts.boardSize}`, `komi ${opts.komi}`, 'clear_board']
  for (const m of opts.moves) commands.push(`play ${m.color} ${moveToGTP(m, opts.boardSize)}`)

  // After each move, analyze for the side to move next.
  for (let i = 0; i < opts.moves.length; i++) {
    const nextColor = opts.moves[i].color === 'black' ? 'white' : 'black'
    commands.push(`kata-analyze ${nextColor} ${opts.visits}`)
  }

  const res = await runSession(
    exe,
    ['gtp', '-model', model, '-config', kataGoConfig()],
    commands,
    opts.timeoutMs ?? 180000,
    3 + 3 * opts.moves.length, // setup `=` + play `=` + 2 `=` per kata-analyze
  )
  if (!res.ok) return []

  const blocks = parseGameAnalyses(res.stdout)
  const results: GameAnalysisRow[] = []
  for (let i = 0; i < blocks.length && i < opts.moves.length; i++) {
    const b = blocks[i]
    results.push({
      moveNumber: i + 1,
      winrate: b.winrate,
      scoreLead: b.scoreLead,
      recommendation: b.topMoves[0]?.move ?? null,
      topMoves: b.topMoves,
    })
  }
  return results
}

/** Leela Zero move generation (open-source AlphaGo/AlphaZero lineage). */
export async function genmoveWithLeela(opts: {
  boardSize: number
  komi: number
  moves: MoveRec[]
  color: 'black' | 'white'
  visits: number
  timeoutMs?: number
}): Promise<string | null> {
  const exe = leelaExe()
  const weights = leelaWeights()
  if (!engineAvailable('leela')) return null

  const commands = [
    ...boardCommands(opts.moves, opts.boardSize, opts.komi),
    `genmove ${opts.color}`,
  ]
  const res = await runSession(
    exe,
    ['-g', '-t', '2', '-w', weights, '-p', String(opts.visits)],
    commands,
    opts.timeoutMs ?? 150000,
    4 + opts.moves.length, // setup `=` + 1 `=` for the genmove
  )
  if (!res.ok) return null
  return parseGenmove(res.stdout)
}

/**
 * Parse a Leela Zero `lz-analyze` block. Its `winrate` is emitted in
 * permille (0–1000) on most builds, sometimes percent — normalize to 0–1.
 * Leela has no `scoreLead` concept, so that stays 0.
 */
function parseLeelaBlock(text: string): AnalyzeResult {
  const records = text.split('info move')
  const byVertex = new Map<string, { vertex: string; visits: number; winrate: number; scoreLead: number; pv: string[] }>()
  for (let i = 1; i < records.length; i++) {
    const r = records[i]
    const m = r.match(/^\s*(\S+)\s+visits\s+(\d+).*?winrate\s+([\d.]+)/)
    if (!m) continue
    let w = parseFloat(m[3])
    if (w > 2) w = w <= 100 ? w / 100 : w / 1000 // percent or permille → 0-1
    const pvMatch = r.match(/\bpv\s+([A-Za-z0-9 ]+)\s*$/)
    const pv = pvMatch ? pvMatch[1].trim().split(/\s+/).filter(Boolean) : []
    byVertex.set(m[1], {
      vertex: m[1],
      visits: parseInt(m[2], 10),
      winrate: w,
      scoreLead: 0,
      pv,
    })
  }
  const moves = [...byVertex.values()].sort((a, b) => b.visits - a.visits)
  const topMoves: TopMove[] = moves.slice(0, 5).map((mv) => ({
    move: mv.vertex,
    winrate: mv.winrate,
    visits: mv.visits,
    pv: mv.pv,
  }))
  const best = moves[0] || null
  return {
    winrate: best ? best.winrate : null,
    scoreLead: best ? best.scoreLead : null,
    topMoves,
  }
}

/** Leela Zero single-position analysis (open-source AlphaGo/AlphaZero lineage). */
export async function analyzeWithLeela(opts: {
  boardSize: number
  komi: number
  moves: MoveRec[]
  color: 'black' | 'white'
  visits: number
  timeoutMs?: number
}): Promise<AnalyzeResult | null> {
  const exe = leelaExe()
  const weights = leelaWeights()
  if (!engineAvailable('leela')) return null

  const commands = [
    ...boardCommands(opts.moves, opts.boardSize, opts.komi),
    `lz-analyze ${opts.visits}`,
  ]
  const res = await runSession(
    exe,
    ['-g', '-t', '2', '-w', weights, '-p', String(opts.visits)],
    commands,
    opts.timeoutMs ?? 30000,
    5 + opts.moves.length,
  )
  if (!res.ok) return null
  const parsed = parseLeelaBlock(res.stdout)
  if (parsed.winrate === null && parsed.topMoves.length === 0) return null
  return parsed
}
