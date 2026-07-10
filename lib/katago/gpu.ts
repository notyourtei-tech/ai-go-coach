import { execFileSync } from 'child_process'

let gpuCache: boolean | null = null
let gpuCacheAt = 0
const GPU_TTL_MS = 5 * 60 * 1000

/**
 * Best-effort detection of an NVIDIA CUDA GPU (野狐-style auto switch):
 * if a CUDA device is present we treat the deep neural path as the default
 * (it is fast there), otherwise we stay on the instant heuristic.
 *
 * Tries, in order:
 *  1. `nvidia-smi -L` (NVIDIA Windows/Linux binary)
 *  2. CUDA_VISIBLE_DEVICES env
 * Result is cached for 5 min so the play page's status probe is cheap.
 */
export function detectGPU(): boolean {
  const now = Date.now()
  if (gpuCache !== null && now - gpuCacheAt < GPU_TTL_MS) return gpuCache

  let detected = false
  try {
    execFileSync('nvidia-smi', ['-L'], { timeout: 2500, stdio: 'ignore', windowsHide: true })
    detected = true
  } catch {
    // nvidia-smi missing / no device -> fall through
    detected = !!process.env.CUDA_VISIBLE_DEVICES &&
      process.env.CUDA_VISIBLE_DEVICES.trim() !== '' &&
      process.env.CUDA_VISIBLE_DEVICES.trim() !== '-1'
  }

  gpuCache = detected
  gpuCacheAt = now
  return detected
}

/** Reset the cached GPU probe (used on dev hot-reload to re-detect). */
export function resetGPUCache() {
  gpuCache = null
  gpuCacheAt = 0
}
