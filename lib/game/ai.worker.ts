import { MCTSGoAI, HeuristicAI, MasterAI } from './mcts-ai'
import type { CellValue, Player, Point } from '@/types/game'
import type { OpeningArchetype } from './player-styles'
import type { EngineProfile } from './rank-curriculum'
import { loadPolicyModel } from './policy-model'
import { loadLifeDeathModel } from './life-death'

// 初始化时异步载入两类「学习模型」：
//  - 策略模型（public/ai/policy-model.json）：职业棋谱教出的"该下哪"偏好。
//  - 死活模型（public/ai/life-death-model.json）：从死活题(tsumego)归纳出的
//    "这块棋是死是活"判断力，取代写死的提子/救活/征子规则。
// 首次落子可能赶不上，自动降级为启发式；之后均走学习模型。
loadPolicyModel()
loadLifeDeathModel()

export interface AIWorkerRequest {
  id: number
  engine: 'heuristic' | 'mcts' | 'style'
  board: CellValue[][]
  color: Player
  koPoint: Point | null
  /** 上一手坐标：供策略特征（贴近战斗/脱离战斗）使用。 */
  lastMove?: Point | null
  randomness?: number
  simulations?: number
  candidates?: number
  /** 段位时间预算（ms）：各级搜索深度不同 → 棋力分层。 */
  budgetMs?: number
  /** 段位引擎画像：树宽 / 候选 / playout 引导 / 失误注入。 */
  profile?: EngineProfile
  style?: {
    aggression: number
    influence: number
    reading: number
    flexibility: number
    endgame: number
    opening: number
  }
  /** 开局原型（参考真实棋谱）：让历史棋手走出招牌布局，AI 棋手发挥高阶实力。 */
  archetype?: OpeningArchetype
}

const ctx = self as unknown as Worker

ctx.onmessage = (e: MessageEvent<AIWorkerRequest>) => {
  const req = e.data
  let move: Point | null = null
  try {
    if (req.engine === 'heuristic') {
      move = new HeuristicAI(req.board.length, req.randomness ?? 0.3).pickMove(
        req.board,
        req.color,
        req.koPoint,
      )
    } else if (req.engine === 'style' && req.style) {
      // MasterAI: strong (MCTS) play re-ranked by the master's style
      // + opening archetype (signature joseki from real game records).
      move = new MasterAI(req.board.length, req.style, 'pro', req.archetype).pickMove(
        req.board,
        req.color,
        req.koPoint,
      )
    } else {
      // 段位引擎：按 budgetMs（搜索深度）+ profile（树宽/引导/失误）分层。
      // 不传则回退到默认满血强引擎（旧行为，用于测试 / 兜底）。
      const prof = req.profile
      const mcts = new MCTSGoAI(
        req.board.length,
        prof?.candidates ?? 40,
        prof?.candidates ?? 20,
        req.budgetMs,
        7.5,
        prof,
      )
      move = mcts.pickMove(
        req.board,
        req.color,
        req.koPoint,
        req.lastMove ?? null,
      )
    }
  } catch {
    move = null
  }
  ctx.postMessage({ id: req.id, move })
}
