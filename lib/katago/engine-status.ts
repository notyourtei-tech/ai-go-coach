import { engineAvailable, resolveKataGoModel } from './engines'
import { detectGPU } from './gpu'

export interface EngineStatus {
  /** Real KataGo (neural) is usable — binary + model present. */
  deepAvailable: boolean
  /** Leela Zero (AlphaGo/AlphaZero lineage) — needs weights file. */
  leelaAvailable: boolean
  engine: 'katago' | 'leela' | 'none'
  /** A CUDA GPU is present (deep NN is fast there). */
  gpu: boolean
  /**
   * Deep neural is the DEFAULT analysis path. True when the operator opted in
   * via REAL_ANALYSIS=1 OR we auto-detected a GPU (the 野狐-style auto switch).
   */
  defaultDeep: boolean
  autoDeep: boolean
  model: string
  note: string
}

let cache: EngineStatus | null = null
let cacheAt = 0
const TTL = 30_000

export function getEngineStatus(): EngineStatus {
  const now = Date.now()
  if (cache && now - cacheAt < TTL) return cache

  const deepAvailable = engineAvailable('katago')
  const leelaAvailable = engineAvailable('leela')
  const gpu = detectGPU()
  const forced = process.env.REAL_ANALYSIS === '1'
  const defaultDeep = forced || gpu

  let model = 'unknown'
  try {
    const p = resolveKataGoModel()
    model = p.split(/[\\/]/).pop() || p
  } catch {
    /* ignore */
  }

  let note: string
  if (deepAvailable) {
    if (defaultDeep) {
      note = gpu
        ? '检测到 GPU，已自动将「深度神经网络」设为默认（实时可用）。'
        : '真实神经网络(KataGo)为默认（REAL_ANALYSIS=1）；纯 CPU 上深度分析较慢，可改回快速评估。'
    } else {
      note = '真实神经网络(KataGo)可用，但默认关闭。开启「深度分析」后调用真实引擎（纯 CPU 较慢）。'
    }
  } else {
    note = '未找到 KataGo 引擎，仅有快速启发式评估可用。'
  }
  if (leelaAvailable) {
    note += ' Leela Zero 备选引擎可用。'
  }

  const status: EngineStatus = {
    deepAvailable,
    leelaAvailable,
    engine: deepAvailable ? 'katago' : leelaAvailable ? 'leela' : 'none',
    gpu,
    defaultDeep,
    autoDeep: gpu && !forced,
    model,
    note,
  }
  cache = status
  cacheAt = now
  return status
}
