/**
 * 策略模型加载器（推理侧）
 * ---------------------------------------------------------------
 * 训练产物：public/ai/policy-model.json（几 KB，逻辑回归权重）。
 * 该文件由 `npm run train:policy` 生成，运行时由 Web Worker 在初始化时
 * 通过 fetch('/ai/policy-model.json') 载入并缓存。
 *
 * 降级：在 SSR / Node / 隐私模式（无 fetch 或不支持相对 URL）下，
 * getPolicyModel() 返回 null，MCTS 自动回退到原来的轻量启发式 +
 * 随机 playout——绝不因此报错或卡死。
 */
import { FEATURE_DIM } from './policy-features'

export interface PolicyModel {
  dim: number
  weights: number[]
  /** 训练用到的棋谱局数（仅用于展示/校验）。 */
  trainedGames?: number
  samples?: number
  version?: number
}

let model: PolicyModel | null = null
let loading: Promise<void> | null = null

export function getPolicyModel(): PolicyModel | null {
  return model
}

export function hasPolicyModel(): boolean {
  return model !== null && model.dim === FEATURE_DIM
}

/** 仅供测试/基准注入模型（运行时加载器不受影响）。 */
export function setPolicyModel(m: PolicyModel | null): void {
  model = m
  loading = null
}

/**
 * 载入策略模型（幂等）。仅应在浏览器 Worker / 客户端调用。
 * 在 Node 下 fetch('/ai/...') 会抛错，被 catch 后 model 保持 null。
 */
export function loadPolicyModel(): Promise<void> | null {
  if (model || loading) return loading
  if (typeof fetch !== 'function') return null
  loading = (async () => {
    try {
      const res = await fetch('/ai/policy-model.json')
      if (!res.ok) return
      const j = (await res.json()) as Partial<PolicyModel>
      if (j && Array.isArray(j.weights) && j.dim === FEATURE_DIM) {
        model = {
          dim: j.dim,
          weights: j.weights,
          trainedGames: j.trainedGames,
          samples: j.samples,
          version: j.version,
        }
      }
    } catch {
      // 静默降级：无模型也能正常博弈（启发式兜底）
    }
  })()
  return loading
}
