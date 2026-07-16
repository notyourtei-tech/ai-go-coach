/**
 * Runtime engine policy.
 *
 * The bundled KataGo runs on a CPU-only (Eigen) build here, where a single
 * genmove at production visit counts can take minutes — unacceptable for a live
 * request path and a trivial DoS vector. This module centralizes the tradeoff
 * so deployments can pick the right engine for their hardware via env:
 *
 *   AI_ENGINE_MODE = 'auto' | 'katago' | 'leela' | 'heuristic'
 *     auto (default): use neural engine if a GPU is signalled, else heuristic.
 *   AI_HAS_GPU = '1'    → allow high-visit neural search on this box.
 *   AI_MAX_GENMOVE_MS   → hard ceiling on how long a move request may block.
 *
 * On CPU boxes the safe商用 path is either 'heuristic' (instant) or an external
 * GPU inference service; do NOT expose a 3-minute neural search to the public.
 */

export type EngineMode = 'auto' | 'katago' | 'leela' | 'heuristic'

export interface EnginePolicy {
  mode: Exclude<EngineMode, 'auto'>
  /** Whether neural search (KataGo/Leela) is permitted at all. */
  neuralAllowed: boolean
  /** Hard ceiling for a single genmove request (ms). */
  maxGenmoveMs: number
  /** Upper bound on search visits regardless of client request. */
  maxVisits: number
}

function envInt(name: string, fallback: number): number {
  const n = parseInt(process.env[name] ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

const hasGpu = process.env.AI_HAS_GPU === '1'

export function getEnginePolicy(): EnginePolicy {
  const raw = (process.env.AI_ENGINE_MODE as EngineMode) || 'auto'

  // Resolve 'auto' based on hardware signal.
  let mode: Exclude<EngineMode, 'auto'>
  if (raw === 'auto') {
    mode = hasGpu ? 'katago' : 'heuristic'
  } else {
    mode = raw
  }

  const neuralAllowed = mode === 'katago' || mode === 'leela'

  // On GPU allow real search + longer budget. On CPU KataGo (Eigen) is
  // slow, so we (a) cap visits very low (a few — the human-SL / policy
  // net still gives a strong move distribution) and (b) give a generous
  // wall-clock budget so a move CAN come back instead of always
  // timing out and falling through to the heuristic. The front-end abort
  // (150s) covers this; when it does time out, play gracefully falls
  // back to the local engine (which now also has real life/death reading).
  const maxGenmoveMs = envInt('AI_MAX_GENMOVE_MS', hasGpu ? 20_000 : 90_000)
  const maxVisits = envInt('AI_MAX_VISITS', hasGpu ? 400 : 8)

  return { mode, neuralAllowed, maxGenmoveMs, maxVisits }
}
