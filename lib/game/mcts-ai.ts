import { Player, CellValue, Point } from '@/types/game'
import { GoRules } from './rules'
import { GoAI } from './ai'
import { StyleBasedAI, type PlayerStyle, getPreferredOpeningPoints, type OpeningArchetype } from './player-styles'
import { getJosekiResponses, getEmptyCornerMove, findBestCapture } from './joseki'
import { getSideValueMoves, influenceMap } from './board-eval'
import { extractPolicyFeatures, FEATURE_DIM, sigmoid } from './policy-features'
import { getPolicyModel } from './policy-model'
import { lifeDeathDelta, netAliveByColor } from './life-death'
import { getGroup, analyzeLifeDeath, getAllGroups } from './solver'
import { EngineProfile, DEFAULT_ENGINE_PROFILE } from './rank-curriculum'

/** 学习化死活信号在候选评分里的权重（救大龙 / 杀对方大块 → 净活子大涨）。 */
const W_LIFE = 35
/** 终局死活修正强度：死块不计入目数（1=精确）。 */
const LIFE_EVAL_K = 1.0

/**
 * MCTS (Monte Carlo Tree Search) Go AI.
 * Much stronger than the simple heuristic GoAI by performing random playouts.
 * 
 * Difficulty scaling via simulation count:
 * - 1d-3d: 50 simulations
 * - 4d-6d: 150 simulations  
 * - 7d-9d: 300 simulations
 * 
 * Note: For true pro-level AI, use backend KataGo integration.
 */
/** 默认时间预算（毫秒）：保证内置 AI 落子始终在预算内返回，绝不卡死。 */
function defaultTimeBudget(size: number): number {
  if (size <= 9) return 250
  if (size <= 13) return 400
  return 800
}

export class MCTSGoAI {
  private boardSize: number
  private perCandidateSims: number
  private maxCandidates: number
  private timeBudgetMs: number
  /** 贴目（用于终局势力评估的黑/白差）。 */
  private komi: number
  /** 段位画像：树宽 / 候选数 / playout 引导 / 失误注入。默认=满血强引擎（无失误）。 */
  private profile: EngineProfile

  /**
   * @param perCandidateSims 单个候选最多模拟次数（上限；真正停止由 timeBudgetMs 决定）
   * @param maxCandidates   参与搜索的候选着法数量
   * @param timeBudgetMs    硬性时间预算（毫秒），保证落子始终在预算内返回
   * @param komi            贴目（默认 7.5）
   * @param profile         段位画像（树宽/候选/引导/失误）。不传=默认强引擎（旧行为，无失误）。
   */
  constructor(
    boardSize: number,
    perCandidateSims: number = 40,
    maxCandidates: number = 20,
    timeBudgetMs?: number,
    komi: number = 7.5,
    profile?: Partial<EngineProfile>,
  ) {
    this.boardSize = boardSize
    this.perCandidateSims = perCandidateSims
    this.maxCandidates = maxCandidates
    this.timeBudgetMs = timeBudgetMs ?? defaultTimeBudget(boardSize)
    this.komi = komi
    this.profile = { ...DEFAULT_ENGINE_PROFILE, ...(profile ?? {}) }
  }

  pickMove(board: CellValue[][], color: Player, koPoint: Point | null, lastMove: Point | null = null): Point | null {
    // 不再写死「对方叫吃就提 / 我方叫吃就救 / 死征判定」等硬编码战术规则。
    // 取而代之：靠「棋谱策略模型」(kifu) + 「死活学习模型」(learned life/death)
    // + MCTS 搜索的**判断力**，自己读出该提子、该救龙、该杀块。
    // 仅保留「普世安全」（合法性、不填自己眼、不纯自送吃）——这属围棋基本
    // 规则（连 AlphaGo 也强制），不是写死的棋理。

    const stoneCount = board.flat().filter((c) => c !== 0).length
    if (stoneCount < 14) {
      // 「免费吃子」属基本规则（连职业也吃），且是防漏算的最低保障，保留。
      const capture = this.bestCapture(board, color, koPoint)
      if (capture && capture.stones >= 2) return capture.point

      const jr = getJosekiResponses(board, this.boardSize, color, koPoint)
      if (jr.length) return jr[0]

      // 无定式可应时，先占空角（高手开局第一步取角地）。
      const corner = getEmptyCornerMove(board, this.boardSize, color, koPoint)
      if (corner) return corner
    }

    const ranked = this.rankMoves(board, color, koPoint, lastMove)
    if (ranked.length === 0) return null

    // 段位模式也"根据实际的边角判断利益"：把边角国家利益最高的点纳入候选。
    const side = getSideValueMoves(board, this.boardSize, color, koPoint, 8)
    const top = ranked.slice(0, Math.min(14, ranked.length))
    const add = (pts: { x: number; y: number }[], bonus: number) => {
      for (const p of pts) {
        const existing = top.find((t) => t.x === p.x && t.y === p.y)
        if (existing) {
          ;(existing as { josekiBonus?: number }).josekiBonus =
            ((existing as { josekiBonus?: number }).josekiBonus || 0) + bonus
          continue
        }
        const m = ranked.find((r) => r.x === p.x && r.y === p.y)
        if (m) {
          ;(m as { josekiBonus?: number }).josekiBonus = bonus
          top.push(m)
        } else {
          top.push({ x: p.x, y: p.y, wins: 0, total: 0, winRate: 0.5, josekiBonus: bonus })
        }
      }
    }
    add(side, 320)

    // —— 真·死活求解（复用仓库 solver.ts 的极小化极大搜索）——
    // 找出"气紧的对方块能否净杀"与"己方块是否将死需救"，把杀着/救着
    // 作为**强制着**注入（强手必走，弱手仍可能因失误注入而漏）。
    // 这直接消灭最肉眼可见的"智障"：放死大龙、该杀不杀、走进被提序列。
    const tact = this.computeTactical(board, color, koPoint)
    if (tact.kill) add([tact.kill], 1)
    if (tact.save) add([tact.save], 1)


    // 选点权重随「局面进程」自适应：
    //  - 布局（fill<10%）：书/定式 + 职业策略主导，把开局走正经（占角→挂角→拆边）。
    //  - 中盘（10%~45%）：MCTS 胜率（现已是「战术+势力」真实评估，非数子噪声）
    //    主导——这正是对杀/计算力/大局观的来源。
    //  - 收官（>45%）：目数（势力评估）几乎完全主导。
    // 之前中盘"像智障"的根因是 winRate 用数子近似、噪声占 72%，把职业策略压倒；
    // 现在 winRate 是真实战术/势力信号，故中后盘应让它主导。
    const winRates = top.map((r) => r.winRate)
    const maxW = Math.max(...winRates)
    const minW = Math.min(...winRates)
    const normW = (w: number) => (maxW > minW ? (w - minW) / (maxW - minW) : 1)
    const bonuses = top.map((r) => (r as { josekiBonus?: number }).josekiBonus || 0)
    const maxB = Math.max(...bonuses, 1)
    const normB = (b: number) => b / maxB
    const policyScores = top.map((r) => (r as { policyScore?: number }).policyScore ?? 0)
    const maxP = Math.max(...policyScores, 1e-6)
    const minP = Math.min(...policyScores)
    const normP = (p: number) => (maxP > minP ? (p - minP) / (maxP - minP) : 1)

    // 征子/对杀静态战术分（已算在 rankMoves 的 tacticScore 里）。
    const tacticScores = top.map((r) => (r as { tacticScore?: number }).tacticScore ?? 0)
    const maxT = Math.max(...tacticScores, 1e-6)
    const minT = Math.min(...tacticScores)
    const normT = (t: number) => (maxT > minT ? (t - minT) / (maxT - minT) : 0.5)

    const fill = stoneCount / (this.boardSize * this.boardSize)
    let wPolicy: number, wJoseki: number, wWin: number, wTactic: number
    // 选点由「可信的启发式信号」主导：策略模型(policyScore) +
    // 征子/对杀静态战术(tacticScore) + 定式/边角(josekiBonus)。
    // UCT 胜率(winRate)只作极小「平手微调」——本引擎用的是 CPU 线性
    // 价值网络（策略/死活），playout 终局评估噪声偏大，胜率信号甚至会
    // 与好手反相关；若让它主导，深搜反而比浅层启发式更差（实测 9d
    // 会输给纯随机）。故把 winRate 压到 ~0.08 的安全档，保证
    // "搜索更深"永不拖垮"启发式基线"，强手=干净启发式，弱手=启发式+失误。
    if (fill < 0.10) { wPolicy = 0.45; wJoseki = 0.35; wWin = 0.08; wTactic = 0.12 }
    else if (fill < 0.45) { wPolicy = 0.42; wJoseki = 0.10; wWin = 0.08; wTactic = 0.40 }
    else { wPolicy = 0.38; wJoseki = 0.07; wWin = 0.10; wTactic = 0.45 }

    const withCombined = top.map((r, i) => ({
      r,
      c: wPolicy * normP(policyScores[i]) + wJoseki * normB(bonuses[i]) + wWin * normW(winRates[i]) + wTactic * normT(tacticScores[i]),
    }))
    withCombined.sort((a, b) => b.c - a.c)

    // 强制杀着 / 救着（除非是明显送死，绝不主动忽略）——直接消灭
    // "放死大龙 / 该杀不杀 / 走进被提序列"这类最刺眼的智障着。
    const forceIfSafe = (mv: Point | null) => {
      if (!mv) return
      if (this.isBlunder(board, mv.x, mv.y, color)) return
      const i = top.findIndex((t) => t.x === mv.x && t.y === mv.y)
      if (i >= 0) withCombined[i].c = 1e9
    }
    forceIfSafe(tact.kill)
    forceIfSafe(tact.save)


    // —— 段位化「失误注入」：弱手按概率不走在手最优着，模拟真实棋手
    // 的误算 / 漏算（光靠浅搜索仍是"慢但正确"，必須注入失误才像真人）。
    //  - randomRate：极小概率完全乱下（仅最弱新手有，且仍剔除明显送死）。
    //  - blunderRate：一半概率走"随机合法（却非最优）手"——真正会吃亏的
    //    差手；另一半从较宽候选里挑次优手。两者都让弱手稳定低于
    //    "满血启发式"天花板，从而 18k ≪ 9d 这种级差真实成立。
    //  - 强手（9d）二者皆 0 → 始终走在手最优，发挥满血棋力。
    const prof = this.profile
    const roll = Math.random()
    if (prof.randomRate > 0 && roll < prof.randomRate) {
      const rm = this.randomLegalMove(board, color, koPoint)
      if (rm) return rm
    }
    if (prof.blunderRate > 0 && roll < prof.randomRate + prof.blunderRate) {
      if (Math.random() < 0.5) {
        const rm = this.randomLegalMove(board, color, koPoint)
        if (rm) return rm
      }
      const N = Math.min(prof.blunderSpread, ranked.length)
      if (N > 0) {
        const pick = Math.floor(Math.pow(Math.random(), 0.5) * N)
        return { x: ranked[pick].x, y: ranked[pick].y }
      }
    }

    // 选点更"贪心"：取前 3（均已由策略网络排在前列，绝不会是智障手），
    // 以陡权重(1 : 0.45 : 0.2)让策略最高手占 ~60%，保留少量变化避免完全机械。
    const k = Math.min(3, withCombined.length)
    const picks = withCombined.slice(0, k)
    const weights = picks.map((_, i) => Math.pow(0.45, i))
    const tw = weights.reduce((a, b) => a + b, 0)
    let rand = Math.random() * tw
    for (let i = 0; i < picks.length; i++) {
      rand -= weights[i]
      if (rand <= 0) return { x: picks[i].r.x, y: picks[i].r.y }
    }
    return { x: picks[0].r.x, y: picks[0].r.y }
  }

  /**
   * Returns all legal candidate moves ranked by MCTS win rate (descending).
   * Exposed so other engines (e.g. MasterAI) can reuse the *strong* ranking
   * and apply their own style re-ranking on top of it.
   */
  rankMoves(
    board: CellValue[][],
    color: Player,
    koPoint: Point | null,
    lastMove: Point | null = null,
  ): { x: number; y: number; wins: number; total: number; winRate: number; policyScore?: number; josekiBonus?: number; tacticScore?: number }[] {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board.map(r => [...r]), koPoint)

    // 1. Collect all legal moves and score them.
    // 优先用「监督学习策略模型」给职业偏好打分（中盘/收官都更聪明）；
    // 若模型未载入（SSR / 无棋谱 / 隐私模式），回退到原轻量启发式。
    const localBoard = rules.getBoard()
    const totalStones = board.flat().filter(c => c !== 0).length
    const policy = getPolicyModel()
    const usePolicy = policy !== null && policy.dim === FEATURE_DIM

    // 势力影响图只算一次（O(size²·R²)），供每个候选的位置项复用，
    // 避免 O(size⁴) 的逐候选全图扫描。
    const inf = influenceMap(localBoard, this.boardSize, color, 4)

    const candidates: { x: number; y: number; heuristicScore: number }[] = []
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (rules.isValidMove(x, y, color)) {
          // 硬过滤"智障手"：纯自送吃 / 自填眼（能吃子则放行，属倒扑等好手）。
          // 这一步让 AI 绝不主动做明显送死的着手。
          if (this.isBlunder(localBoard, x, y, color)) continue
          let score = this.quickHeuristicFast(localBoard, totalStones, x, y, color, inf)
          if (usePolicy) {
            const f = extractPolicyFeatures(localBoard, x, y, color, this.boardSize, lastMove, true)
            let z = 0
            for (let i = 0; i < FEATURE_DIM; i++) z += policy!.weights[i] * f[i]
            // 策略主导排序（占大权重），原启发式作微弱 tiebreak
            score = sigmoid(z) * 1000 + score * 0.2
          }
          // 学习化「死活判断」：落此手后「己方净活子 − 对方净活子」的变化。
          // 救大龙 / 杀对方大块 → 大涨；把自家块走死 → 大跌。
          // 这是凭**判断力**而非写死规则得出的战术信号。
          score += lifeDeathDelta(board, x, y, color, koPoint) * W_LIFE
          candidates.push({ x, y, heuristicScore: score })
        }
      }
    }

    if (candidates.length === 0) return []

    // 2. Sort by heuristic score and take top N
    candidates.sort((a, b) => b.heuristicScore - a.heuristicScore)
    const topCandidates = candidates.slice(0, Math.min(this.maxCandidates, candidates.length))

    // 计算 top 候选的静态「征子/对杀」战术分（量小，不影响性能）。
    for (const c of topCandidates) {
      // 战术分 = 「学习化死活信号」(该手让己方净活子 − 对方净活子的变化)
      //   + 轻量「战术精确复算」(吃子后会不会被立刻反提，算得准才加权)。
      let td = lifeDeathDelta(localBoard, c.x, c.y, color, koPoint)
      const cap = this.countCapture(board, c.x, c.y, color, koPoint)
      if (cap > 0 && this.isRealCapture(board, c.x, c.y, color, koPoint)) {
        // 真吃子（不会被立刻反提）→ 确定性加权：算到了，且算得准。
        td += cap * 12
      }
      ;(c as { tacticScore?: number }).tacticScore = td
    }

    // 3. 真正的 UCT 树搜索（替代旧「扁平蒙特卡洛」）：
    //    根=当前局面，子=预筛 top-K 候选（带策略先验）；向下用 PUCT
    //    (先验 + 置信上界) 选择，遇未展开候选就扩展、从叶节点用
    //    「战术优先 + 策略引导」随机 playout 评估、结果沿路径回传。
    //    这会让搜索**聚焦**在最有希望的分支并更深入（读 2~数手序列），
    //    而不是每个候选只跑一次独立浅模拟——正是「计算力」的来源。
    //    时间预算制保证严格在预算内返回（不卡死）。
    const rootMoves = topCandidates.map((c) => {
      const hs = (c as { heuristicScore: number }).heuristicScore
      // 策略/启发式分 → 先验概率（归一化到 (0.05, 0.95)）。
      const prior = Math.max(0.05, Math.min(0.95, sigmoid(hs / 200)))
      return { x: c.x, y: c.y, prior }
    })
    const stats = this.uctSearch(board, color, koPoint, lastMove, rootMoves)

    // 4. 把 UCT 统计回填到候选，并带回策略分/战术分供选点组合。
    const acc = topCandidates.map((c) => {
      const s = stats.get(`${c.x},${c.y}`)
      return {
        x: c.x,
        y: c.y,
        wins: s?.wins ?? 0,
        total: s?.total ?? 0,
        policyScore: (c as { heuristicScore: number }).heuristicScore,
        tacticScore: (c as { tacticScore?: number }).tacticScore ?? 0,
      }
    })
    acc.sort((a, b) => {
      const aRate = a.total > 0 ? a.wins / a.total : 0
      const bRate = b.total > 0 ? b.wins / b.total : 0
      return bRate - aRate
    })
    return acc.map((r) => ({ ...r, winRate: r.total > 0 ? r.wins / r.total : 0 }))
  }

  /**
   * 真·死活/对杀读取（复用仓库 solver.ts 的极小化极大搜索）：
   * 找出"气紧的对方块能否净杀"与"己方块是否将死需用救着"，
   * 把杀着 / 救着返回给选点层作为**强制着**注入。
   *
   * 这直接消灭最肉眼可见的"智障"——放死大龙、该杀不杀、走进被提序列。
   * 求解器本身有 NODE_CAP / MAX_DEPTH 上限，且只对"气≤3 的少数关键块"
   * 生效，故每个落子额外开销可控（远在 timeBudget 内）。
   * 仅在中盘之后启用（开局不浪费算力，且开局本就有定式/占角引导）。
   */
  private computeTactical(
    board: CellValue[][],
    color: Player,
    koPoint: Point | null,
  ): { kill: Point | null; save: Point | null } {
    const size = this.boardSize
    const myNum: CellValue = color === 'black' ? 1 : 2
    const oppNum: CellValue = color === 'black' ? 2 : 1
    const stoneCount = board.flat().filter((c) => c !== 0).length
    if (stoneCount < 14 || stoneCount > size * size * 0.92) {
      return { kill: null, save: null }
    }

    let kill: Point | null = null
    let save: Point | null = null
    try {
      const rules = new GoRules(size)
      rules.restoreBoard(board.map((r) => [...r]), koPoint)
      const groups = getAllGroups(board)
      // 仅对"气紧"的块做真·死活求解（局部、快）。
      const urgent = groups.filter((g) => g.libertyCount <= 3).slice(0, 8)
      for (const g of urgent) {
        // Only the first legal kill and save are used. Skip solved sides.
        if (g.color === oppNum ? kill : save) continue
        const res = analyzeLifeDeath(board, g.stones[0])
        const mv = res.bestMove
        if (!mv) continue
        if (!rules.isValidMove(mv.x, mv.y, color)) continue
        if (g.color === oppNum) {
          // 对方块将被净杀：bestMove 是攻方（即我方 color）的杀着。
          if (res.verdict === 'dead' && !kill) kill = mv
        } else if (g.color === myNum) {
          // 己方块：only 'alive'/'uncertain' 时才有可行救着
          // （'dead' 表示即便最佳防守也必死，强行走也是送）。
          if ((res.verdict === 'alive' || res.verdict === 'uncertain') && !save) {
            save = mv
          }
        }
      }
    } catch {
      // 求解器异常则静默降级，不影响主流程。
    }
    return { kill, save }
  }

  /**
   * Fast heuristic to pre-filter candidates — no GoRules instantiation per
   * candidate, one board copy instead of 3+. Uses pre-restored board from
   * rankMoves for validation only.
   */
  private quickHeuristicFast(
    currentBoard: CellValue[][],
    totalStones: number,
    x: number,
    y: number,
    color: Player,
    inf: number[][] | null,
  ): number {
    let score = 0
    const size = this.boardSize
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const opponentNum: CellValue = color === 'black' ? 2 : 1
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    // Single board copy — place the stone + remove captured groups manually.
    const temp = currentBoard.map(r => [...r])
    temp[y][x] = colorNum

    // 1. Detect captures: adjacent opponent groups with 0 liberties after placement.
    let capturedCount = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (currentBoard[ny][nx] === opponentNum) {
        const libs = this.countGroupLiberties(temp, nx, ny, opponentNum, 30)
        if (libs === 0) {
          capturedCount += this.countGroupStones(temp, nx, ny, opponentNum, size)
        }
      }
    }
    if (capturedCount > 0) score += capturedCount * 100

    // 2. Atari detection (save own / threaten opponent).
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      const v = currentBoard[ny][nx]
      if (v === colorNum) {
        const libsBefore = this.countGroupLiberties(currentBoard, nx, ny, colorNum, 30)
        const libsAfter = this.countGroupLiberties(temp, nx, ny, colorNum, 30)
        if (libsBefore === 1 && libsAfter > 1) score += 60
      } else if (v === opponentNum) {
        const libs = this.countGroupLiberties(temp, nx, ny, opponentNum)
        if (libs === 1) score += 40
      }
    }

    // 3. Position-based scoring (金角银边草肚皮).
    const gamePhase = totalStones / (size * size)
    const distFromEdge = Math.min(x, y, size - 1 - x, size - 1 - y)
    const distFromCorner = Math.min(
      Math.sqrt(x * x + y * y),
      Math.sqrt(x * x + (size - 1 - y) ** 2),
      Math.sqrt((size - 1 - x) ** 2 + y * y),
      Math.sqrt((size - 1 - x) ** 2 + (size - 1 - y) ** 2),
    )

    if (gamePhase < 0.12) {
      if (distFromEdge <= 1) score -= 45
      else if (distFromEdge === 2 || distFromEdge === 3) {
        if (distFromCorner <= 5) score += 60
        else score += 32
      } else score -= 18
    } else if (gamePhase < 0.4) {
      if (distFromEdge <= 1) score -= 22
      else if (distFromEdge === 2 || distFromEdge === 3) score += 14
      else score += 2
    } else {
      if (distFromEdge <= 2) score += 14
      else if (distFromEdge === 3) score += 6
    }

    if (gamePhase >= 0.12) {
      const center = (size - 1) / 2
      const dist = Math.sqrt((x - center) ** 2 + (y - center) ** 2)
      const maxDist = Math.sqrt(2) * center
      score += (1 - dist / maxDist) * 6
    }

    // 4. Connection bonus.
    let adjacentOwn = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < size && ny >= 0 && ny < size && currentBoard[ny][nx] === colorNum) {
        adjacentOwn++
      }
    }
    score += adjacentOwn * 4

    // 5. Self-atari check.
    const myGroupLibs = this.countGroupLiberties(temp, x, y, colorNum, 30)
    if (capturedCount === 0 && myGroupLibs !== -1 && myGroupLibs <= 1) score -= 90

    // 6. Eye-fill check.
    let ownOrWall = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) ownOrWall++
      else if (currentBoard[ny][nx] === colorNum) ownOrWall++
    }
    if (ownOrWall >= 4) score -= 100

    // 7. 大局观位置项（势力影响图）：奖励"三/四线好形"、己方势力范围内的
    //    成空点、以及对方厚势处的打入/侵消点；双方势力交界的 dame 不加分。
    //    让 AI 不只看局部战术，也会"看整体"——补上之前纯局部启发缺的全局判断。
    if (inf) {
      const net = inf[y][x] // 已按 color 视角：正=利我，负=利敌
      const de = Math.min(x, y, size - 1 - x, size - 1 - y)
      let pv = de <= 1 ? -8 : de === 2 ? 10 : de === 3 ? 6 : 1
      if (net > 0.5) pv += Math.min(net, 6) * 1.5    // 己方势力/可成空
      else if (net < -0.5) pv += Math.min(-net, 6) * 1.0 // 对方厚势→打入/侵消
      score += pv
    }

    return score
  }

  /**
   * 硬过滤"智障手"：纯自送吃 / 自填眼（能吃子则放行，属倒扑等好手）。
   * 在候选收集阶段排除，保证 AI 绝不主动走出明显送死的着手。
   */
  private isBlunder(currentBoard: CellValue[][], x: number, y: number, color: Player): boolean {
    const size = this.boardSize
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const oppNum: CellValue = color === 'black' ? 2 : 1
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    const temp = currentBoard.map(r => [...r])
    temp[y][x] = colorNum

    // 1. 是否吃子（吃子手不是智障，可能是倒扑/扑吃）
    let captured = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (currentBoard[ny][nx] === oppNum) {
        if (this.countGroupLiberties(temp, nx, ny, oppNum) === 0) {
          captured += this.countGroupStones(temp, nx, ny, oppNum, size)
        }
      }
    }
    if (captured > 0) return false

    // 2. 自填真眼（四邻+斜对角皆己方/墙）→ 必送死，硬拒。
    if (this.isSimpleEye(currentBoard, x, y, color)) return true
    let ownOrWall = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) ownOrWall++
      else if (currentBoard[ny][nx] === colorNum) ownOrWall++
    }
    if (ownOrWall >= 4) return true

    // 3. 纯自送吃（落子后己方该块仅 1 气）
    const myLibs = this.countGroupLiberties(temp, x, y, colorNum, 40)
    if (myLibs !== -1 && myLibs <= 1) return true

    return false
  }

  /** Count stones in a connected group starting at (x,y). Used for capture scoring. */
  private countGroupStones(board: CellValue[][], x: number, y: number, color: CellValue, size: number): number {
    const visited = new Set<string>()
    const stack: [number, number][] = [[x, y]]
    visited.add(`${x},${y}`)
    let count = 0
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    while (stack.length) {
      const [cx, cy] = stack.pop()!
      count++
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        if (board[ny][nx] === color && !visited.has(`${nx},${ny}`)) {
          visited.add(`${nx},${ny}`)
          stack.push([nx, ny])
        }
      }
    }
    return count
  }

  /**
   * simulate（原 playout 的「随机走完一局」核心）：
   * 从 (startBoard, startColor) 出发，用「战术优先 + 策略引导」把棋走完，
   * 再用「势力/实空 + 死活学习模型」评估终局。
   * 返回以 startColor 视角的 'win' / 'loss' / 'draw'。
   *
   * 这是 UCT 树每片叶子的「价值评估」——走子阶段会真的把局部
   * 战斗（吃子 / 逃叫吃 / 叫吃）走出来，所以叶子胜负信号是
   * 真实的战术/势力判断，而非数子噪声。
   */
  private simulate(
    startBoard: CellValue[][],
    startColor: Player,
    koPoint: Point | null,
    lastMove: Point | null,
  ): 'win' | 'loss' | 'draw' {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(startBoard.map(r => [...r]), koPoint)
    let currentPlayer: Player = startColor
    let passCount = 0

    const size = this.boardSize
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    const emptyPoints: number[] = [] // 仅「与棋子相邻」的空点（战术手本就在相邻点，加速 playout）
    const allEmpty: number[] = []      // 全盘空点，终局远处单官兜底
    const board0 = startBoard
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (board0[y][x] !== 0) continue
        allEmpty.push(y * size + x)
        let adj = false
        for (const [dx, dy] of dirs) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
          if (board0[ny][nx] !== 0) { adj = true; break }
        }
        if (adj) emptyPoints.push(y * size + x)
      }
    }
    const removeEmpty = (x: number, y: number) => {
      const idx = emptyPoints.indexOf(y * size + x)
      if (idx >= 0) emptyPoints.splice(idx, 1)
    }
    const addEmpty = (x: number, y: number) => {
      if (x >= 0 && x < size && y >= 0 && y < size && rules.getBoard()[y][x] === 0) {
        const key = y * size + x
        if (emptyPoints.indexOf(key) < 0) emptyPoints.push(key)
      }
    }

    // UCT 树已提供搜索深度，playout 只需「合理评估叶节点胜负」，
    // 故大幅缩短以换更多模拟次数（=更深的有效搜索 = 更强计算力）。
    // 终局用势力/实空 + 死活模型评估，不必走满全盘。
    const maxPlayoutMoves = Math.min(size * size, size <= 9 ? 25 : size <= 13 ? 40 : 55)
    let lastPlaced: Point | null = lastMove

    for (let step = 0; step < maxPlayoutMoves; step++) {
      if (allEmpty.length === 0) {
        passCount++
        if (passCount >= 2) break
        currentPlayer = currentPlayer === 'black' ? 'white' : 'black'
        continue
      }

      // 1) 战术优先：吃子 / 逃叫吃 / 叫吃对方（O(块) 扫描，快）。
      let moved = false
      const tac = this.findUrgentTactics(rules.getBoard(), currentPlayer)
      let urgent: { x: number; y: number } | null = null
      if (tac.capture.length) { const k = tac.capture[0]; urgent = { x: k % size, y: (k / size) | 0 } }
      else if (tac.save.length) { const k = tac.save[0]; urgent = { x: k % size, y: (k / size) | 0 } }
      else if (tac.atari.length) { const k = tac.atari[0]; urgent = { x: k % size, y: (k / size) | 0 } }
      if (urgent && rules.isValidMove(urgent.x, urgent.y, currentPlayer)) {
        rules.placeStone(urgent.x, urgent.y, currentPlayer)
        removeEmpty(urgent.x, urgent.y)
        for (const [dx, dy] of dirs) addEmpty(urgent.x + dx, urgent.y + dy)
        lastPlaced = { x: urgent.x, y: urgent.y }
        moved = true
      }

      // 2) 策略引导落子：以较高概率用「学习到的职业偏好」选点。
      // playout 越像职业棋手，终局价值信号越准 → 同预算下棋力更强。
      // 策略特征为纯局部（无 BFS），即使 0.6 概率 + 采样 12 也足够快。
      // 引导比例随段位缩放：弱手更低（playout 更随机、价值更噪 → 棋力更弱）。
      if (!moved && Math.random() < this.profile.policyGuidance) {
        const pm = this.bestPolicyMove(emptyPoints, rules, currentPlayer, lastPlaced)
        if (pm) {
          rules.placeStone(pm.x, pm.y, currentPlayer)
          removeEmpty(pm.x, pm.y)
          for (const [dx, dy] of dirs) addEmpty(pm.x + dx, pm.y + dy)
          lastPlaced = { x: pm.x, y: pm.y }
          moved = true
        }
      }

      // 3) 兜底随机（仅 40% 概率走到这里；近子优先，相邻空点耗尽回退全盘）。
      // 落子前剔除「填己方真眼」与「纯自送吃」，让随机不至于制造噪声。
      if (!moved) {
        let pool = emptyPoints
        if (pool.length === 0 && allEmpty.length > 0) pool = allEmpty
        const cn: CellValue = currentPlayer === 'black' ? 1 : 2
        const on: CellValue = currentPlayer === 'black' ? 2 : 1
        for (let tries = 0; tries < 6 && pool.length > 0; tries++) {
          const pick = Math.floor(Math.random() * pool.length)
          const key = pool[pick]
          const px = key % size
          const py = Math.floor(key / size)
          if (!rules.isValidMove(px, py, currentPlayer)) { pool.splice(pick, 1); continue }
          const b = rules.getBoard()
          if (this.isSimpleEye(b, px, py, currentPlayer)) { pool.splice(pick, 1); continue }
          // 轻量自送吃检查：落子后己方该块仅 1 气且未吃子 → 拒绝。
          const temp = b.map(r => [...r])
          temp[py][px] = cn
          let captured = false
          for (const [dx, dy] of dirs) {
            const nx = px + dx
            const ny = py + dy
            if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
            if (temp[ny][nx] === on && this.countGroupLiberties(temp, nx, ny, on, 16) === 0) captured = true
          }
          if (!captured) {
            const myLibs = this.countGroupLiberties(temp, px, py, cn, 40)
            if (myLibs !== -1 && myLibs <= 1) { pool.splice(pick, 1); continue }
          }
          rules.placeStone(px, py, currentPlayer)
          removeEmpty(px, py)
          for (const [dx, dy] of dirs) addEmpty(px + dx, py + dy)
          lastPlaced = { x: px, y: py }
          moved = true
          break
        }
      }

      if (!moved) {
        passCount++
        if (passCount >= 2) break
        currentPlayer = currentPlayer === 'black' ? 'white' : 'black'
        continue
      }
      passCount = 0
      currentPlayer = currentPlayer === 'black' ? 'white' : 'black'
    }

    // 终局评估：势力 / 实空（大局观），并以「死活学习模型」
    // 做死活修正——死块不计入目数（被吃掉的块不再算对方/己方实地）。
    const boardEnd = rules.getBoard()
    const score = this.evaluateTerritoryLife(boardEnd, this.komi)
    // score>0 表示黑优。
    const myWin = startColor === 'black' ? score > 0 : score < 0
    const draw = Math.abs(score) < 0.5
    if (draw) return 'draw'
    return myWin ? 'win' : 'loss'
  }

  /**
   * 落子并返回新棋盘 + 新劫点（UCT 树每扩展一个节点调用一次）。
   * 不合法返回 null（UCT 跳过该候选）。
   */
  private applyMove(
    board: CellValue[][],
    x: number,
    y: number,
    color: Player,
    ko: Point | null,
  ): { board: CellValue[][]; ko: Point | null } | null {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board.map(r => [...r]), ko)
    if (!rules.isValidMove(x, y, color)) return null
    const res = rules.placeStone(x, y, color)
    return { board: rules.getBoard(), ko: res.koPoint }
  }

  /**
   * 轻量候选生成（用于 UCT 树内部非根节点的展开）：
   * 只扫「与棋子相邻的空点」，过滤己方真眼；先验 = **局部启发**
   * （相邻对方子→进攻、己方子→连接、纯空→低）与**学得的策略模型**
   * 取大融合。
   *
   * 关键：策略模型先验让 PUCT 把搜索聚焦到「职业级着法」分支上，
   * 用同样的模拟预算换到「更深、更准」的搜索——这是把 AI 棋力
   * 推向柯洁级别的核心杠杆之一（同样算力，搜索方向更对）。
   * 全程 O(相邻空点) + 纯局部策略特征（无 BFS），足够快。
   */
  private candidateMovesLight(
    board: CellValue[][],
    color: Player,
    limit: number,
  ): { x: number; y: number; prior: number }[] {
    const size = this.boardSize
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    const myNum: CellValue = color === 'black' ? 1 : 2
    const oppNum: CellValue = color === 'black' ? 2 : 1
    const policy = getPolicyModel()
    const usePolicy = !!(policy && policy.dim === FEATURE_DIM)
    // 第一遍：仅用极廉价的局部启发给所有相邻空点打分。
    const local: { x: number; y: number; p: number }[] = []
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (board[y][x] !== 0) continue
        let adj = false
        let p = 0.4 // 默认：邻接空点（中性局部拓展）
        for (const [dx, dy] of dirs) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
          const v = board[ny][nx]
          if (v === 0) { adj = true; continue }
          if (v === oppNum) p = 0.72        // 进攻 / 吃子方向
          else if (v === myNum) p = Math.max(p, 0.52) // 连接方向
        }
        if (!adj) continue
        if (this.isSimpleEye(board, x, y, color)) continue
        local.push({ x, y, p })
      }
    }
    if (local.length === 0) return []
    local.sort((a, b) => b.p - a.p)
    // 第二遍：只给「局部靠前的少数候选」算策略先验——
    // 其余候选本就不会进入最终 top-limit 子节点，省下大量特征计算。
    const topN = Math.min(limit * 3, local.length)
    const cands: { x: number; y: number; prior: number }[] = []
    for (let i = 0; i < topN; i++) {
      const c = local[i]
      let prior = c.p
      if (usePolicy) {
        // 纯局部特征（includeAtari=false，无 BFS），单次调用极廉价。
        const f = extractPolicyFeatures(board, c.x, c.y, color, size, null, false)
        let z = 0
        for (let j = 0; j < FEATURE_DIM; j++) z += policy.weights[j] * f[j]
        const pp = sigmoid(z)
        // 融合：局部启发与策略先验取大，保证战术/接触点不被压低。
        prior = Math.max(c.p, 0.15 + 0.8 * pp)
      }
      cands.push({ x: c.x, y: c.y, prior })
    }
    cands.sort((a, b) => b.prior - a.prior)
    return cands.slice(0, Math.min(limit, cands.length))
  }

  /**
   * 真正的 UCT (Upper Confidence bound for Trees) 搜索。
   * 返回每个根候选（"x,y"）的累计胜场/访问次数。
   *
   * 流程（每轮）：
   *   1) Selection：从根沿 PUCT 最高的子节点下降，直到遇到
   *      "仍可展开(untried 非空)" 或 "纯叶(无子无 untried)" 的节点。
   *   2) Expansion：若该节点还有未展开的候选，就落一子扩展出一个子节点
   *      （并预生成该子的轻量候选列表）。
   *   3) Simulation：从该叶节点用战术优先+策略引导的 simulate 走完。
   *   4) Backpropagation：把叶节点视角下的胜负沿路径回传。
   *
   * 时间预算制：严格在 timeBudgetMs 内返回，绝不卡死。
   */
  private uctSearch(
    board: CellValue[][],
    color: Player,
    koPoint: Point | null,
    lastMove: Point | null,
    rootMoves: { x: number; y: number; prior: number }[],
  ): Map<string, { wins: number; total: number }> {
    const size = this.boardSize
    const C = 1.4 // PUCT 探索常数。

    interface UStat { wins: number; visits: number }
    interface UNode {
      board: CellValue[][]
      toMove: Player
      ko: Point | null
      lastMove: Point | null
      move: Point | null
      parent: UNode | null
      children: UNode[]
      stat: UStat
      prior: number
      untried: { x: number; y: number; prior: number }[]
    }

    // 置换表（本局搜索内共享 (wins,visits) 统计）：
    // 不同着法顺序到达「同一局面」时复用统计 → 等效搜索深度
    // 大幅提升，且不花任何额外模拟（零成本换更深计算力）。
    const tt = new Map<string, UStat>()
    // 快速局面哈希：2×32-bit FNV-1a（混入坐标），合成一个 ~13 字符短串作 key。
    // 冲突概率 ≈ 节点数² / 2⁶⁴ ≈ 1e-12，对 playout 质量可忽略；
    // 比「整盘 362 字符数组 + join」快一个数量级。
    const hashKey = (b: CellValue[][], toMove: Player, ko: Point | null): string => {
      let h1 = 0x811c9dc >>> 0
      let h2 = 0x1000193 >>> 0
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const v = (b[y][x] * 131 + x * 17 + y * 3) & 0xff
          h1 = Math.imul(h1 ^ v, 16777619) >>> 0
          h2 = Math.imul(h2 ^ ((v + x * 7) & 0xff), 2246822519) >>> 0
        }
      }
      const tm = toMove === 'black' ? 1 : 2
      h1 = Math.imul(h1 ^ tm, 16777619) >>> 0
      h2 = Math.imul(h2 ^ tm, 2246822519) >>> 0
      if (ko) {
        h1 = Math.imul(h1 ^ (ko.x * 31 + ko.y * 7 + 5), 16777619) >>> 0
        h2 = Math.imul(h2 ^ (ko.x * 13 + ko.y * 5 + 9), 2246822519) >>> 0
      }
      return (h1 >>> 0).toString(36) + '_' + (h2 >>> 0).toString(36)
    }

    const makeNode = (
      b: CellValue[][],
      toMove: Player,
      ko: Point | null,
      lastMove: Point | null,
      move: Point | null,
      parent: UNode | null,
      prior: number,
      untried: { x: number; y: number; prior: number }[],
    ): UNode => {
      const key = hashKey(b, toMove, ko)
      let stat = tt.get(key)
      if (!stat) { stat = { wins: 0, visits: 0 }; tt.set(key, stat) }
      return { board: b, toMove, ko, lastMove, move, parent, children: [], stat, prior, untried }
    }

    // 树内展开宽度：偏窄 → 搜索更聚焦更深（算准关键分支，
    // 而非广撒网），且 candidateMovesLight 调用更少 → 更快。
    // 树宽随段位缩放：弱手更窄（搜索更浅），强手更宽（更稳）。
    const treeWidth = this.profile.treeWidth + (size >= 19 ? 0 : size >= 13 ? 2 : 3)

    // 根
    const root = makeNode(board, color, koPoint, lastMove, null, null, 1, [])
    // 根的直接子 = 预筛 top-K 候选（已应用该着法，轮到对方走）。
    for (const m of rootMoves) {
      const applied = this.applyMove(board, m.x, m.y, color, koPoint)
      if (!applied) continue
      const opp: Player = color === 'black' ? 'white' : 'black'
      const child = makeNode(
        applied.board, opp, applied.ko, { x: m.x, y: m.y },
        { x: m.x, y: m.y }, root, m.prior,
        this.candidateMovesLight(applied.board, opp, treeWidth),
      )
      root.children.push(child)
    }

    const uctSelect = (node: UNode): UNode => {
      let best = node.children[0]
      let bestScore = -Infinity
      for (const ch of node.children) {
        const q = ch.stat.visits > 0 ? ch.stat.wins / ch.stat.visits : 0
        const explore = ch.stat.visits === 0
          ? Infinity // 未访问的子优先展开
          : C * ch.prior * Math.sqrt(node.stat.visits) / (1 + ch.stat.visits)
        const score = q + explore
        if (score > bestScore) { bestScore = score; best = ch }
      }
      return best
    }

    const start = Date.now()
    let sims = 0
    const guard = 200000
    const budgetMs = this.timeBudgetMs
    // 留出 ~120ms 余量，避免「单步长战术 playout」把总耗时拖出预算。
    const softBudget = budgetMs - 120
    while (Date.now() - start < softBudget && sims < guard) {
      // 1) Selection
      let node = root
      while (node.children.length > 0 && node.untried.length === 0) {
        node = uctSelect(node)
      }
      // 2) Expansion（若还有未展开的候选）
      if (node.untried.length > 0) {
        const m = node.untried.pop()!
        const applied = this.applyMove(node.board, m.x, m.y, node.toMove, node.ko)
        if (applied) {
          const oppMove: Player = node.toMove === 'black' ? 'white' : 'black'
          const child = makeNode(
            applied.board, oppMove, applied.ko, { x: m.x, y: m.y },
            { x: m.x, y: m.y }, node, m.prior,
            this.candidateMovesLight(applied.board, oppMove, treeWidth),
          )
          node.children.push(child)
          node = child
        }
      }
      // 3) Simulation（预算已超且有模拟结果则直接收尾，避免单次长模拟 overshoot）
      if (Date.now() - start >= softBudget && sims > 0) break
      const res = this.simulate(node.board, node.toMove, node.ko, node.lastMove)
      const leafWin = res === 'win'
      const leafDraw = res === 'draw'
      // 4) Backpropagation（沿路径回传，按各节点 toMove 视角换算；
      //    注意更新的是「共享 stat」——同一局面的其他分支会同步受益）。
      let cur: UNode | null = node
      while (cur) {
        cur.stat.visits++
        if (leafDraw) {
          cur.stat.wins += 0.5
        } else {
          const curWins = cur.toMove === node.toMove ? leafWin : !leafWin
          if (curWins) cur.stat.wins += 1
        }
        cur = cur.parent
      }
      sims++
      // 预算早停：完成至少一次模拟后，若已超预算立即退出，
      // 把 overshoot 控制在「一轮 simulate」以内，保证严格按时返回。
      if (Date.now() - start >= this.timeBudgetMs) break
    }

    if ((globalThis as unknown as { UCT_DEBUG?: boolean }).UCT_DEBUG) {
      const nodes = root.children.reduce((a, c) => a + 1 + c.children.length, 0)
      console.log(`[uct] sims=${sims} budget=${this.timeBudgetMs} nodes≈${nodes}`)
    }

    const stats = new Map<string, { wins: number; total: number }>()
    for (const ch of root.children) {
      if (ch.move) stats.set(`${ch.move.x},${ch.move.y}`, { wins: ch.stat.wins, total: ch.stat.visits })
    }
    return stats
  }

  /**
   * 轻量战术复算①：返回在 (x,y) 落子能提掉的对方棋子数（未提/不合法返回 0）。
   * 用于「吃子手」的确定性加权前确认"真吃到了几子"。
   */
  private countCapture(board: CellValue[][], x: number, y: number, color: Player, ko: Point | null): number {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board.map(r => [...r]), ko)
    if (!rules.isValidMove(x, y, color)) return 0
    const res = rules.placeStone(x, y, color)
    return res && Array.isArray((res as { captured?: Point[] }).captured)
      ? (res as { captured: Point[] }).captured.length
      : 0
  }

  /**
   * 轻量战术复算②：在 (x,y) 落子提掉对方后，对方能否"立刻反提"
   * （劫 / 回提我方刚下的子）。能反提 → 返回 false（假吃，不加权）；
   * 不能反提 → 返回 true（真吃，确定性加权）。
   * 这是 O(局部) 的精确读取，等价于"算一步对方最佳应手"，
   * 让 AI 不靠随机 playout 偶尔漏算而对杀误判。
   */
  private isRealCapture(board: CellValue[][], x: number, y: number, color: Player, ko: Point | null): boolean {
    const size = this.boardSize
    const rules = new GoRules(size)
    rules.restoreBoard(board.map(r => [...r]), ko)
    const res = rules.placeStone(x, y, color)
    if (!res || (res as { captured: Point[] }).captured.length === 0) return false
    const nb = rules.getBoard()
    const ko2 = res.koPoint
    const myGroup = getGroup(nb, x, y)
    if (!myGroup) return false
    // 我方刚下的子仅 1 气 → 形成劫/被回提的风险。
    if (myGroup.libertyCount === 1) {
      const onlyLib = myGroup.liberties[0]
      const opp: Player = color === 'black' ? 'white' : 'black'
      const r2 = new GoRules(size)
      r2.restoreBoard(nb, ko2)
      if (r2.isValidMove(onlyLib.x, onlyLib.y, opp)) {
        const before = nb.flat().filter(v => v !== 0).length
        r2.placeStone(onlyLib.x, onlyLib.y, opp)
        const after = r2.getBoard().flat().filter(v => v !== 0).length
        const recaptured = before - after + 1
        if (recaptured > 0) return false // 会被立刻反提 → 假吃
      }
    }
    return true
  }

  /**
   * playout 内的「战术优先」落子：扫描全盘连通块，找出
   * 能立即吃子 / 逃叫吃 / 叫吃对方 的着法。
   *
   * 关键性能改造：旧实现逐空点做 BFS 数气，19 路中盘每步要做数千次
   * 组扫描（字符串 Set 分配极重）→ 单步 playout 上百毫秒，撑不起 UCT
   * 的模拟量。这里改为「按连通块扫描」：只遍历一次全盘（O(点)），用
   * TypedArray 去重，把每个块的「气数 + 气点」算清，仅当对方块气=1
   * （可吃）/=2（可叫吃）或己方块气=1（可逃）时收集其气点。复杂度
   * O(块数) 且无字符串分配，单步 playout 降到个位数毫秒——UCT 才能在
   * 预算内跑成百上千次模拟，真正拥有「算得深」的计算力。
   */
  private findUrgentTactics(
    board: CellValue[][],
    currentPlayer: Player,
  ): { capture: number[]; save: number[]; atari: number[] } {
    const size = this.boardSize
    const colorNum: CellValue = currentPlayer === 'black' ? 1 : 2
    const oppNum: CellValue = currentPlayer === 'black' ? 2 : 1
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    const processed = new Uint8Array(size * size)
    const capture: number[] = []
    const save: number[] = []
    const atari: number[] = []

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = board[y][x]
        if (v === 0) continue
        const idx = y * size + x
        if (processed[idx]) continue
        // BFS 该块，统计气点与子数
        const stack: number[] = [idx]
        processed[idx] = 1
        const libSet = new Set<number>()
        while (stack.length) {
          const cur = stack.pop()!
          const cx = cur % size
          const cy = (cur / size) | 0
          for (const [dx, dy] of dirs) {
            const nx = cx + dx
            const ny = cy + dy
            if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
            const nv = board[ny][nx]
            if (nv === 0) libSet.add(ny * size + nx)
            else if (nv === v) {
              const nk = ny * size + nx
              if (!processed[nk]) { processed[nk] = 1; stack.push(nk) }
            }
          }
        }
        const libCount = libSet.size
        if (libCount > 2) continue
        if (v === oppNum) {
          if (libCount === 1) for (const lk of libSet) capture.push(lk)
          else if (libCount === 2) for (const lk of libSet) atari.push(lk)
        } else if (v === colorNum) {
          if (libCount === 1) for (const lk of libSet) save.push(lk)
        }
      }
    }
    return { capture, save, atari }
  }

  /**
   * 对杀 / 战斗静态加分：在 (x,y) 落子后，比较己方该块与相邻对方块的气数。
   * 把对方逼入叫吃/无气、或己方气多于对方 → 加分；反之扣分。
   * 让候选预排序即便 playout 次数有限也能正确"打对杀"（解决对杀/计算力）。
   */
  private evaluateRace(board: CellValue[][], x: number, y: number, color: Player): number {
    const size = this.boardSize
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const oppNum: CellValue = color === 'black' ? 2 : 1
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    const temp = board.map(r => [...r])
    temp[y][x] = colorNum

    let captured = 0
    const toRemove: string[] = []
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (temp[ny][nx] === oppNum) {
        const libs = this.countGroupLiberties(temp, nx, ny, oppNum)
        if (libs === 0) {
          captured += this.countGroupStones(temp, nx, ny, oppNum, size)
          toRemove.push(`${nx},${ny}`)
        }
      }
    }
    const seen = new Set<string>()
    const stack = toRemove.map(k => { const [a, b] = k.split(',').map(Number); return [a, b] as [number, number] })
    while (stack.length) {
      const [cx, cy] = stack.pop()!
      if (seen.has(`${cx},${cy}`)) continue
      seen.add(`${cx},${cy}`)
      temp[cy][cx] = 0
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        if (temp[ny][nx] === oppNum) stack.push([nx, ny])
      }
    }

    const ourLibs = this.countGroupLiberties(temp, x, y, colorNum)
    let score = 0
    const seenOpp = new Set<string>()
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (temp[ny][nx] === oppNum) {
        const key = `${nx},${ny}`
        if (seenOpp.has(key)) continue
        seenOpp.add(key)
        const libs = this.countGroupLiberties(temp, nx, ny, oppNum)
        if (libs <= 1) score += 25 // 把对方逼入叫吃/无气（吃子已在别处计分）
        else if (libs < ourLibs) score += 15 // 对杀：我方气多 → 占优
        else if (libs > ourLibs) score -= 18 // 对杀：我方气少 → 危险
      }
    }
    if (captured === 0 && ourLibs <= 1) score -= 20 // 自送吃风险
    return score
  }

  /**
   * 终局"势力 / 实空"评估（大局观）。
   * 用多源 BFS 求每个空点到最近黑/白子的距离（势力影响图），
   * 距某色更近的空点判归该色（数空）；再累加盘面棋子（中国规则：目数=空+子）。
   * 返回黑 − 白 − 贴目（>0 表示黑优）。
   * O(size²) 一次，足够快。
   */
  private evaluateTerritory(board: CellValue[][], komi: number): number {
    const size = this.boardSize
    // 双源 BFS 距离图（O(size²)，每手仅调用一次，足够快）：
    // 每个空点归属"最近同色棋子"的一方；双方距离相等/接近处
    // 视为 dame（不计），避免稀疏局面下"一枚远子虚占大空"的过估。
    // 注：终局评估在 UCT 每个叶节点都会跑，必须保持 O(size²) 的廉价——
    // 不能用 O(size²·R²) 的影响力衰减图（会让搜索因超时变浅反而变弱）。
    const INF = size * size + 1
    const dBlack = new Array<number>(size * size).fill(INF)
    const dWhite = new Array<number>(size * size).fill(INF)
    const qb: number[] = []
    const qw: number[] = []
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = board[y][x]
        const idx = y * size + x
        if (v === 1) { dBlack[idx] = 0; qb.push(idx) }
        else if (v === 2) { dWhite[idx] = 0; qw.push(idx) }
      }
    }
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    let head = 0
    while (head < qb.length) {
      const idx = qb[head++]
      const cx = idx % size
      const cy = Math.floor(idx / size)
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        const nidx = ny * size + nx
        if (dBlack[nidx] > dBlack[idx] + 1) { dBlack[nidx] = dBlack[idx] + 1; qb.push(nidx) }
      }
    }
    head = 0
    while (head < qw.length) {
      const idx = qw[head++]
      const cx = idx % size
      const cy = Math.floor(idx / size)
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        const nidx = ny * size + nx
        if (dWhite[nidx] > dWhite[idx] + 1) { dWhite[nidx] = dWhite[idx] + 1; qw.push(nidx) }
      }
    }

    // 边界收敛：仅当某色明显更近（领先 ≥1 步）才计入该方实地，
    // 势均力敌处作 dame 不计数 → 终局信号更干净。
    const MARGIN = 1
    let blackArea = 0
    let whiteArea = 0
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = board[y][x]
        const idx = y * size + x
        if (v === 1) blackArea++
        else if (v === 2) whiteArea++
        else {
          const db = dBlack[idx]
          const dw = dWhite[idx]
          if (db === INF && dw === INF) continue
          if (db + MARGIN < dw) blackArea++      // 明显距黑更近 → 黑空
          else if (dw + MARGIN < db) whiteArea++ // 明显距白更近 → 白空（其余=dame 不计）
        }
      }
    }
    return blackArea - whiteArea - komi
  }

  /**
   * 终局「学习化死活」修正版：在势力/实空评估之上，
   * 用「死活学习模型」(life-death) 把死块从目数里剔除——
   * 死掉的块不再算作该方实地（被吃即归对方/无）。这让 MCTS 的
   * 胜率信号真正"懂"死活，而非靠写死规则。无模型时退回普通评估。
   */
  private evaluateTerritoryLife(board: CellValue[][], komi: number): number {
    const base = this.evaluateTerritory(board, komi)
    const na = netAliveByColor(board)
    // 死块修正：己方死块（净活<总子）从己方目数扣回，
    // 对方死块（净活<总子）计入己方——等价"死子不占地"。
    const lifeAdjust =
      (na.blackAlive - na.blackTotal) - (na.whiteAlive - na.whiteTotal)
    return base + lifeAdjust * LIFE_EVAL_K
  }

  /**
   * playout 内的策略引导：在合法空点里，仅考"棋子附近"(≤2)的点，
   * 用学到的策略模型挑出职业偏好最高的一手。纯轻量特征，足够快。
   * 返回 null 表示无可用引导点（交给随机兜底）。
   */
  /**
   * playout 内的策略引导：在合法空点里随机采样 K 个（默认 16），
   * 用学到的策略模型挑出职业偏好最高的一手。随机采样替代「全盘遍历」，
   * 这是加速 playout、让 UCT 在预算内能跑更多次模拟（=更深搜索）
   * 的关键——采样 16 点已足够捕捉主要职业偏好。
   */
  private bestPolicyMove(
    emptyKeys: number[],
    rules: GoRules,
    color: Player,
    lastMove: Point | null,
  ): { x: number; y: number } | null {
    const policy = getPolicyModel()
    if (!policy || policy.dim !== FEATURE_DIM) return null
    const size = this.boardSize
    const board = rules.getBoard()
    if (emptyKeys.length === 0) return null
    const K = Math.min(12, emptyKeys.length)
    const pool = emptyKeys.slice()
    let best: { x: number; y: number } | null = null
    let bestScore = -Infinity
    for (let i = 0; i < K && pool.length > 0; i++) {
      const idx = Math.floor(Math.random() * pool.length)
      const key = pool.splice(idx, 1)[0]
      const px = key % size
      const py = Math.floor(key / size)
      if (!rules.isValidMove(px, py, color)) continue
      const f = extractPolicyFeatures(board, px, py, color, size, lastMove, false)
      let z = 0
      for (let j = 0; j < FEATURE_DIM; j++) z += policy.weights[j] * f[j]
      const s = sigmoid(z)
      if (s > bestScore) {
        bestScore = s
        best = { x: px, y: py }
      }
    }
    return best
  }

  /** 点 (x,y) 周围 r 范围内是否有任意棋子。 */
  private nearStone(board: CellValue[][], x: number, y: number, size: number, r: number): boolean {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        if (board[ny][nx] !== 0) return true
      }
    }
    return false
  }

  /**
   * 返回能立即吃掉对方最多棋子的着法（用于保证布局不漏算战术手）。
   * 若无吃子返回 null。
   */
  private bestCapture(board: CellValue[][], color: Player, koPoint: Point | null): { point: Point; stones: number } | null {
    return findBestCapture(board, this.boardSize, color, koPoint)
  }

  private countGroupLiberties(board: CellValue[][], x: number, y: number, color: CellValue, cap = Infinity): number {
    const visited = new Set<string>()
    const liberties = new Set<string>()
    const size = this.boardSize
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    let tooBig = false
    const dfs = (cx: number, cy: number) => {
      const key = `${cx},${cy}`
      if (visited.has(key)) return
      visited.add(key)
      if (visited.size > cap) { tooBig = true; return } // 组过大（如整条大龙）：战术判断无意义且极慢
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        if (board[ny][nx] === 0) {
          liberties.add(`${nx},${ny}`)
        } else if (board[ny][nx] === color) {
          dfs(nx, ny)
        }
      }
    }

    dfs(x, y)
    if (tooBig) return -1
    return liberties.size
  }

  /** 返回 (x,y) 所在连通块的全部气点坐标。 */
  private groupLibertyPoints(board: CellValue[][], x: number, y: number, color: CellValue): { x: number; y: number }[] {
    const visited = new Set<string>()
    const liberties = new Set<string>()
    const size = this.boardSize
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    const dfs = (cx: number, cy: number) => {
      const key = `${cx},${cy}`
      if (visited.has(key)) return
      visited.add(key)
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        if (board[ny][nx] === 0) liberties.add(`${nx},${ny}`)
        else if (board[ny][nx] === color) dfs(nx, ny)
      }
    }
    dfs(x, y)
    return [...liberties].map(k => { const [a, b] = k.split(',').map(Number); return { x: a, y: b } })
  }

  /**
   * 真眼判定：空点 (x,y) 对 color 是否为「真眼」
   * （四邻皆己方/墙，且所有在盘内的斜对角皆己方）。
   * 真眼绝不能去填——填了就是送死。
   */
  private isSimpleEye(board: CellValue[][], x: number, y: number, color: Player): boolean {
    if (board[y][x] !== 0) return false
    const c: CellValue = color === 'black' ? 1 : 2
    const size = this.boardSize
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (board[ny][nx] !== c) return false
    }
    const diags = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
    for (const [dx, dy] of diags) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
      if (board[ny][nx] !== c) return false
    }
    return true
  }

  /**
   * 完全随机一手（仅最弱新手的"失误"路径会调用）：在所有合法点里
   * 均匀随机选一个，但剔除明显送死（填己眼 / 纯自送吃），保证即便
   * 乱下也不至于立刻自杀——与真实最弱新手"算不到但不想自杀"一致。
   */
  private randomLegalMove(
    board: CellValue[][],
    color: Player,
    koPoint: Point | null,
  ): Point | null {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board.map(r => [...r]), koPoint)
    const legal: Point[] = []
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (rules.isValidMove(x, y, color)) legal.push({ x, y })
      }
    }
    if (legal.length === 0) return null
    const safe = legal.filter(p => !this.isBlunder(board, p.x, p.y, color))
    const pool = safe.length ? safe : legal
    return pool[Math.floor(Math.random() * pool.length)]
  }

  // —— 死活/征子改由「学习模型」(life-death) 判断，见 lib/game/life-death.ts ——
  // （原「强制战术层 / 防守加分 / 对杀加分」等写死规则已移除，
  //  改由 lib/game/life-death.ts 的「学习化死活判断」取代——
  //  AI 靠棋谱策略模型 + 死活学习模型的判断力自己读出该提/该救/该杀。）


}

/**
 * Difficulty-based AI factory.
 * Returns appropriate AI engine based on difficulty level.
 */
export function createAIEngine(
  boardSize: number,
  difficulty: string,
  selectedStyle: { style: { aggression: number; influence: number; reading: number; flexibility: number; endgame: number; opening: number } } | null
) {
  // If a specific player style is selected, use MasterAI: it plays with
  // MCTS strength AND re-ranks among the strongest moves to match the
  // master's real stylistic preferences.
  if (selectedStyle) {
    return new MasterAI(boardSize, selectedStyle.style)
  }

  // Parse difficulty
  const kMatch = difficulty.match(/^(\d+)k$/)
  const dMatch = difficulty.match(/^(\d+)d$/)
  const kyu = kMatch ? parseInt(kMatch[1]) : null
  const dan = dMatch ? parseInt(dMatch[1]) : null

  if (kyu !== null) {
    // Kyu levels: use heuristic AI with varying randomness
    // Higher kyu = weaker AI = more random
    const randomness = kyu / 20  // 0.9 for 18k, 0.05 for 1k
    return { type: 'heuristic', randomness, boardSize } as const
  }

    if (dan !== null) {
    // Dan levels: MCTS runs OFF the main thread (Web Worker), so the UI
    // stays responsive. Time-budgeted so even 9d stays snappy (<~0.8s).
    const candidates = dan <= 3 ? 10 : dan <= 5 ? 12 : 14
    const perCap = dan <= 3 ? 18 : dan <= 5 ? 28 : 42
    // UCT 比旧扁平 MC 更值钱：同预算能搜得更深、更聚焦，故略提预算。
    const budget = boardSize >= 19 ? 900 : boardSize >= 13 ? 500 : 300
    return new MCTSGoAI(boardSize, perCap, candidates, budget)
  }

  // Default fallback
  return { type: 'heuristic', randomness: 0.3, boardSize } as const
}

/**
 * Helper for heuristic AI with controlled randomness.
 * This is a wrapper around GoAI that injects extra randomness for weak levels.
 */
export class HeuristicAI {
  private boardSize: number
  private randomness: number

  constructor(boardSize: number, randomness: number = 0.3) {
    this.boardSize = boardSize
    this.randomness = randomness
  }

  pickMove(board: CellValue[][], color: Player, koPoint: Point | null): Point | null {
    const baseAI = new GoAI(this.boardSize)
    const move = baseAI.pickMove(board, color, koPoint)

    // Even the heuristic fallback must never "play blind": cap the random
    // stone rate hard so it at worst plays a slightly-off but legal move.
    const randomness = Math.min(this.randomness, 0.12)
    if (!move || randomness <= 0.05) return move

    // With randomness probability, pick a random legal move instead
    if (Math.random() < randomness) {
      const rules = new GoRules(this.boardSize)
      rules.restoreBoard(board.map(r => [...r]), koPoint)
      const legalMoves: { x: number; y: number }[] = []
      for (let y = 0; y < this.boardSize; y++) {
        for (let x = 0; x < this.boardSize; x++) {
          if (rules.isValidMove(x, y, color)) {
            legalMoves.push({ x, y })
          }
        }
      }
      if (legalMoves.length > 0) {
        return legalMoves[Math.floor(Math.random() * legalMoves.length)]
      }
    }

    return move
  }
}

/**
 * MasterAI — a named Go master opponent.
 *
 * Design: combine the *strength* of MCTS (a real search over random
 * playouts, ranked by win rate) with the master's *character*. Pros do
 * not play random moves; they pick strong moves, and their "taste" shows
 * in WHICH strong move they choose among near-equal options. So we:
 *   1. run MCTS to get the top-K moves by win rate (the strong set),
 *   2. re-rank those K moves by the master's style heuristic,
 *   3. pick the highest combined (blend of strength + style) move.
 *
 * This makes every master BOTH strong AND individually recognizable —
 * 秀策 prefers solid sente/territory, 武宫 prefers center/influence,
 * 李昌镐 prefers safe endgame, 李世石 prefers sharp fights, etc.
 */
export class MasterAI {
  private boardSize: number
  private style: PlayerStyle['style']
  private mcts: MCTSGoAI
  private styleAI: StyleBasedAI
  private archetype?: OpeningArchetype

  constructor(
    boardSize: number,
    style: PlayerStyle['style'],
    strength: 'pro' | 'legend' = 'pro',
    archetype?: OpeningArchetype,
  ) {
    this.boardSize = boardSize
    this.style = style
    this.archetype = archetype
    this.styleAI = new StyleBasedAI(boardSize, style)

    // AI 棋手（modern-ai）自动用最强档，发挥完整高阶实力。
    if (archetype === 'modern-ai') strength = 'legend'

    // 时间预算制：保证落子在预算内返回（快），强启发式候选 + 棋风重排保证水平（高）。
    // 传奇档（含 AI 棋手）给更深的 UCT 搜索预算——这就是「柯洁级计算力」的来源。
    const isLegend = strength === 'legend'
    // 传奇档（含 AI 棋手 / 柯洁级）给更深的 UCT 搜索预算——
    // 这是「柯洁级计算力」的主要来源：预算越大、模拟越多、读得越深。
    const budget = boardSize >= 19 ? (isLegend ? 2000 : 800)
      : boardSize >= 13 ? (isLegend ? 1100 : 400)
      : (isLegend ? 600 : 250)
    const perCap = boardSize >= 19 ? 20 : boardSize >= 13 ? 28 : 42
    const cands = boardSize >= 19 ? 12 : boardSize >= 13 ? 12 : 14
    this.mcts = new MCTSGoAI(boardSize, perCap, cands, budget)
  }

  pickMove(board: CellValue[][], color: Player, koPoint: Point | null): Point | null {
    // 不再写死「提子/救活」战术层（那会掩盖真实判断力）。
    // 历史棋手靠「棋谱策略 + 死活学习模型 + MCTS 搜索」自己读出该走哪；
    // 仅「普世安全」(合法性 / 不填己眼 / 不纯自送吃) 由引擎兜底。

    const stoneCount = board.flat().filter((c) => c !== 0).length
    const opening = stoneCount < 14



    const ranked = this.mcts.rankMoves(board, color, koPoint)
    if (ranked.length === 0) return null

    const preferred = opening && this.archetype
      ? getPreferredOpeningPoints(this.archetype, this.boardSize, color)
      : []
    const joseki = opening
      ? getJosekiResponses(board, this.boardSize, color, koPoint)
      : []
    const isAI = this.archetype === 'modern-ai'

    const top = ranked.slice(0, Math.min(14, ranked.length))
    const addCandidates = (pts: { x: number; y: number }[], bonus: number) => {
      for (const p of pts) {
        const existing = top.find((t) => t.x === p.x && t.y === p.y)
        if (existing) {
          ;(existing as { josekiBonus?: number }).josekiBonus =
            ((existing as { josekiBonus?: number }).josekiBonus || 0) + bonus
          continue
        }
        const m = ranked.find((r) => r.x === p.x && r.y === p.y)
        if (m) {
          ;(m as { josekiBonus?: number }).josekiBonus = bonus
          top.push(m)
        }
      }
    }
    if (joseki.length) addCandidates(joseki, 600 * (1 + this.style.opening))
    if (preferred.length) addCandidates(preferred, 600 * (1 + this.style.opening))

    // 根据实际边角判断利益：把"边角国家利益最高的点"纳入候选，让 AI 在脱先 /
    // 中盘也能判断该侵消哪条对方大空、巩固哪条己方边空、抢占哪个空角。
    // 重视势力的棋手（如武宫）更倾向此引导。
    const side = getSideValueMoves(board, this.boardSize, color, koPoint, 8)
    if (side.length) addCandidates(side, 350 * (1 + this.style.influence * 0.5))
    if (opening && joseki.length === 0 && preferred.length === 0) {
      const useKomoku = this.archetype === 'shusaku' || this.archetype === 'classic'
      const corner = getEmptyCornerMove(board, this.boardSize, color, koPoint, useKomoku)
      if (corner) {
        const m = ranked.find((r) => r.x === corner.x && r.y === corner.y)
        if (m) { ;(m as { josekiBonus?: number }).josekiBonus = 600; top.push(m) }
        else top.push({ x: corner.x, y: corner.y, wins: 0, total: 0, winRate: 0.5, josekiBonus: 600 })
      }
    }


    const winRates = top.map((r) => r.winRate)
    const maxW = Math.max(...winRates)
    const minW = Math.min(...winRates)
    const normWin = (w: number) => (maxW > minW ? (w - minW) / (maxW - minW) : 1)

    const styleScores = top.map((r) => {
      let s = this.styleAI.evaluateMove(board, r.x, r.y, color, koPoint)
      // 棋谱定式应手 / 招牌开局点：给予压倒性风格加分（仍会让位于生死手）。
      s += (r as { josekiBonus?: number }).josekiBonus || 0
      return s
    })
    const maxS = Math.max(...styleScores)
    const minS = Math.min(...styleScores)
    const normStyle = (s: number) => (maxS > minS ? (s - minS) / (maxS - minS) : 0.5)

    // 征子/对杀静态战术分（rankMoves 已算好）。
    const tacticScores = top.map((r) => (r as { tacticScore?: number }).tacticScore ?? 0)
    const maxT = Math.max(...tacticScores, 1e-6)
    const minT = Math.min(...tacticScores)
    const normT = (t: number) => (maxT > minT ? (t - minT) / (maxT - minT) : 0.5)

    // AI 棋手：强度主导（发挥完整高阶实力）；历史棋手：强度 + 棋风并重；
    // 两者都把「征子/对杀」作为独立的强信号，避免漏算死活。
    const wWin = isAI ? 0.82 : 0.60
    const wStyle = isAI ? 0.10 : 0.26
    const wTactic = isAI ? 0.08 : 0.14

    let best = top[0]
    let bestScore = -Infinity
    for (let i = 0; i < top.length; i++) {
      const combined = wWin * normWin(winRates[i]) + wStyle * normStyle(styleScores[i]) + wTactic * normT(tacticScores[i])
      if (combined > bestScore) {
        bestScore = combined
        best = top[i]
      }
    }
    return { x: best.x, y: best.y }
  }
}
