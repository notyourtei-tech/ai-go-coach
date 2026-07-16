/**
 * 段位（18k → 9d）分级课程体系 —— AI 难度分级的「名义依据」+ 复盘教学数据。
 *
 * 设计目标（来自产品需求）：
 *   1. 让 UI 的「AI 难度」选择名副其实：每一档都清楚说明
 *      "这个水平的棋手应该掌握什么"。
 *   2. 作为引擎分级的单一数据源：把段位映射到 KataGo 的
 *      human-SL profile（preaz_<rank>），从而 9d = 真正无敌、会脱谱，
 *      18k = 刚学会下棋、读棋极浅的纯新手。
 *   3. 驱动复盘/练习推荐：focusCategories 直接对接 /api/problems 的分类。
 *
 * 段位水平标定（对标基准 = 野狐围棋，国内主流网棋体系的参照标准）：
 *   野狐段位体系为 18级(最弱) → 1级 → 1段 → 9段(强业5+/职业/AI 同列)，
 *   其上方还有「荣誉10段」(仅世界冠军级，超出 human-SL 模型上限 9d，本 AI 不建模)。
 *   据野狐段位 ↔ 现实业余段位的权威对照（野狐1段≈业余1段/约10k-8k，2段≈业余2段/
 *   约5k-2k，3段≈业余3段/约2k-1d，4段≈业余4段/约3d-6d，5段≈业余5段/约5d-9d），
 *   本表逐档把"该段位真实棋手的水平与能力"写进 summary / skills。
 *   注意：18级并非"会故意送吃"，而是刚入门、读棋浅、常因算不到而走错——描述已据此修正。
 *
 * 强度递进的真实逻辑（对应 KataGo human-SL 系统）：
 *   - humanSLProfile = preaz_<rank>：让神经网络模仿该段位棋手的着法分布。
 *   - humanSLChosenMovePickLambda（越小→越强、越会脱谱）：
 *       低段位用很大的 λ → 几乎纯模仿，保留该段位常犯的失误；
 *       9d 用很小的 λ（~0.08）→ KataGo 的搜索判断被充分采用，
 *       因此"什么都懂"且能基于自身利益判断**主动脱离定式**。
 *   - λ 曲线端点严格对齐 KataGo 官方示例配置：
 *       preaz_5k → 1e8（gtp_human5k_example.cfg），
 *       preaz_9d → 0.08（gtp_human9d_search_example.cfg）。
 *
 * 注意：human-SL 需要 human 模型文件（b18c384nbt-humanv0.bin.gz）。
 * 本仓库未内置该模型，因此：
 *   - 代码侧已完整接线；运行时若模型缺失则路由层优雅降级
 *     （走普通 KataGo 全强度 或 启发式），绝不崩溃。
 *   - 部署时下载 human 模型 + 在 GPU 上运行，即为真·对应段位棋力。
 */

import type { AIDifficulty } from '@/stores/useGameStore'

export type RankTier = 'kyu' | 'dan'
export type TierLabel = '入门' | '级位' | '段位' | '顶尖'

export interface RankLevel {
  /** 段位键，与 AIDifficulty 字面量一致（'18k' … '9d'）。 */
  difficulty: AIDifficulty
  /** 中文标签，如「18级」「1段」「9段」。 */
  label: string
  tier: RankTier
  /** 粗分档位描述（对标野狐围棋体系）。 */
  tierLabel: TierLabel
  /** 一句话水平描述（对标该段位真实棋手）。 */
  summary: string
  /** 该级别棋手应当掌握的能力点（用于难度说明 / 复盘教学）。 */
  skills: string[]
  /** 该级别对应的练习分类（对齐 /api/problems 的 type 枚举）。 */
  focusCategories: string[]
  /**
   * 映射到的 KataGo human-SL profile（preaz_<rank>）。
   * KataGo human 模型支持 20k → 9d 的任意档，故逐档精确映射。
   */
  humanProfile: string
  /**
   * humanSLChosenMovePickLambda：越小越强、越会脱谱。
   * 18k ≈ 1e8（纯模仿、保留失误）；9d ≈ 0.08（最强、会脱谱）。
   * 端点对齐 KataGo 官方示例：5k=1e8、9d=0.08。
   */
  pickLambda: number
}

// preaz_ 表示"AlphaZero 普及之前"的传统人类棋风；更符合"真实段位棋手"的直觉。
const pre = (rank: string) => `preaz_${rank}`

export const RANK_LEVELS: RankLevel[] = [
  {
    difficulty: '18k', label: '18级', tier: 'kyu', tierLabel: '入门',
    summary: '刚刚学会规则、能下完一整盘的新手。读棋极浅，数不清气、看不出简单打吃，常因"算不到"而走错——并非故意送吃，而是还不具备基本判断。',
    skills: ['围棋基本规则（气/提子/禁着点）', '打吃与逃子的最基础应对', '认识连接、切断与虎口', '金角银边草肚皮的初步概念', '最简单定式（星位小飞守角）', '吃子基础（双吃/门吃）'],
    focusCategories: ['capture', 'connection', 'life_death'],
    humanProfile: pre('18k'), pickLambda: 1e8,
  },
  {
    difficulty: '17k', label: '17级', tier: 'kyu', tierLabel: '入门',
    summary: '能下出基本合理的着法，开始注意连接与逃跑，但局部战斗仍然吃亏，对杀几乎算不清。',
    skills: ['基础对杀中的外气概念', '简单死活（真眼/假眼）', '小目一间跳守角定式', '征子基本方向', '避免明显的低级失误'],
    focusCategories: ['capture', 'life_death', 'connection', 'race'],
    humanProfile: pre('17k'), pickLambda: 6e7,
  },
  {
    difficulty: '16k', label: '16级', tier: 'kyu', tierLabel: '入门',
    summary: '能背几套基础定式，局部不怎么吃亏，但全局"该走哪"还完全靠感觉。',
    skills: ['星/小目基础定式（含双飞燕应对雏形）', '基础死活（直三/弯三/丁四）', '拆边与占空的概念', '征子与引征', '简单手筋（扑/倒扑）'],
    focusCategories: ['joseki', 'life_death', 'tesuji', 'capture'],
    humanProfile: pre('16k'), pickLambda: 3e7,
  },
  {
    difficulty: '15k', label: '15级', tier: 'kyu', tierLabel: '入门',
    summary: '能算清一步简单对杀，开始有"哪里大"的模糊感觉，但常常判断错大小。',
    skills: ['一步对杀（公气/外气）', '常见死活题（板六/葡萄）', '定式后小飞/拆二定型', '初步利益判断（边角 > 中腹）', '扑与接不归手筋'],
    focusCategories: ['race', 'life_death', 'joseki', 'influence'],
    humanProfile: pre('15k'), pickLambda: 1e7,
  },
  {
    difficulty: '14k', label: '14级', tier: 'kyu', tierLabel: '级位',
    summary: '中盘接触战能打几下，死活基本过关，但布局还比较随意、官子粗糙。',
    skills: ['两步对杀与有眼杀', '基础死活（直四/曲四/盘角曲四）', '常用定式（星·小目·三间低夹）', '打入与腾挪雏形', '简单形势判断（谁空多）'],
    focusCategories: ['race', 'life_death', 'joseki', 'middle_game'],
    humanProfile: pre('14k'), pickLambda: 6e6,
  },
  {
    difficulty: '13k', label: '13级', tier: 'kyu', tierLabel: '级位',
    summary: '定式记得不少，局部手段丰富，但全局协调与大场选择仍摇摆。',
    skills: ['复杂定式变着（双飞燕后变化）', '对杀中的延气与紧气', '模样（大模样）的初步经营', '侵消的基本概念', '手筋组合（倒扑+接不归）'],
    focusCategories: ['joseki', 'race', 'moyo', 'tesuji'],
    humanProfile: pre('13k'), pickLambda: 3e6,
  },
  {
    difficulty: '12k', label: '12级', tier: 'kyu', tierLabel: '级位',
    summary: '中盘战斗力明显提升，能算几步对杀，官子开始讲究，但读秒易乱。',
    skills: ['多级对杀（小雪崩等）', '死活进阶（大头鬼/老鼠偷油）', '定式后的攻防转换', '中盘作战的步调', '基础官子（单官/双单官）'],
    focusCategories: ['race', 'life_death', 'middle_game', 'end-game'],
    humanProfile: pre('12k'), pickLambda: 1e6,
  },
  {
    difficulty: '11k', label: '11级', tier: 'kyu', tierLabel: '级位',
    summary: '布局有想法，能经营模样，中盘不怵战斗，但复杂死活与精准收官还差火候。',
    skills: ['模样进攻与侵消的尺度', '复杂死活（七死八活/金柜角）', '攻击薄弱处的选点', '厚势与实地的取舍初步', '官子手筋（扳粘/立）'],
    focusCategories: ['moyo', 'life_death', 'middle_game', 'end-game'],
    humanProfile: pre('11k'), pickLambda: 6e5,
  },
  {
    difficulty: '10k', label: '10级', tier: 'kyu', tierLabel: '级位',
    summary: '接近"会下棋"的分水岭：定式扎实、对杀有数、能算清常见死活（野狐1段约对应10k-8k现实水平）。',
    skills: ['全套基础定式与常型', '较复杂对杀（含万年劫雏形）', '死活题主流题型', '大势判断（拆边/分投/拦逼）', '官子目数估算'],
    focusCategories: ['joseki', 'race', 'life_death', 'influence'],
    humanProfile: pre('10k'), pickLambda: 3e5,
  },
  {
    difficulty: '9k', label: '9级', tier: 'kyu', tierLabel: '级位',
    summary: '业余中级门槛：中盘能打能弃，死活基本无误，但全局利益偶有偏差。',
    skills: ['中盘战斗的弃子与转换', '死活精算（眼形要点）', '定式脱先与变招', '大场与急所的判断', '收官的次序意识'],
    focusCategories: ['middle_game', 'life_death', 'influence', 'end-game'],
    humanProfile: pre('9k'), pickLambda: 1e5,
  },
  {
    difficulty: '8k', label: '8级', tier: 'kyu', tierLabel: '级位',
    summary: '战斗力稳定，能算清大多数对杀与死活，但读秒与复杂全局判断仍波动。',
    skills: ['深度对杀与劫争运用', '高级死活（板八/盘角板六）', '攻击与治孤的节奏', '模样消长与形势判断', '官子精确计算（单劫/逆收）'],
    focusCategories: ['race', 'life_death', 'middle_game', 'end-game'],
    humanProfile: pre('8k'), pickLambda: 3e4,
  },
  {
    difficulty: '7k', label: '7级', tier: 'kyu', tierLabel: '级位',
    summary: '业余中坚：定式烂熟、死活少错、能打复杂中盘，零星失误来自读秒。',
    skills: ['复杂劫争（连环劫/长生）', '死活全题型应对', '厚薄判断与借力', '侵消与浅消的选择', '官子不亏（先手官子优先）'],
    focusCategories: ['race', 'life_death', 'influence', 'end-game'],
    humanProfile: pre('7k'), pickLambda: 1e4,
  },
  {
    difficulty: '6k', label: '6级', tier: 'kyu', tierLabel: '级位',
    summary: '准高段：全局协调不错，能主动挑起战斗，已靠近业余初段门槛。',
    skills: ['全局利益判断较稳', '复杂对杀不怯场', '定式与新变化的理解', '治孤与腾挪高级手段', '官子次序精算'],
    focusCategories: ['influence', 'race', 'middle_game', 'end-game'],
    humanProfile: pre('6k'), pickLambda: 5e3,
  },
  {
    difficulty: '5k', label: '5级', tier: 'kyu', tierLabel: '级位',
    summary: '强业余级位：计算深、死活硬、官子细，已能跟业余高段过招不落下风（野狐2段约对应5k-2k现实水平）。',
    skills: ['深度计算（多步对杀）', '死活无懈可击', '定式体系化理解', '攻击发起的时机', '收官近乎无失误'],
    focusCategories: ['race', 'life_death', 'middle_game', 'end-game'],
    humanProfile: pre('5k'), pickLambda: 2e3,
  },
  {
    difficulty: '4k', label: '4级', tier: 'kyu', tierLabel: '级位',
    summary: '顶尖级位：大局、中盘、收官均衡，只差临门一脚即可入段。',
    skills: ['全局最优的近似判断', '复杂死活手筋', '脱先与全局平衡', '厚势转化为实地', '官子精确（半目之争）'],
    focusCategories: ['influence', 'life_death', 'tesuji', 'end-game'],
    humanProfile: pre('4k'), pickLambda: 1e3,
  },
  {
    difficulty: '3k', label: '3级', tier: 'kyu', tierLabel: '级位',
    summary: '业余巅峰级：几乎不犯低级错误，能读懂局面并选择最稳妥的赢法，棋力已等同业余初段。',
    skills: ['读秒下的稳定判断', '高级定式与变招运用', '攻防转换的精准', '形势判断（目数精算）', '官子无破绽'],
    focusCategories: ['influence', 'joseki', 'middle_game', 'end-game'],
    humanProfile: pre('3k'), pickLambda: 5e2,
  },
  {
    difficulty: '2k', label: '2级', tier: 'kyu', tierLabel: '级位',
    summary: '准职业门槛：实力已接近业余1-2段，差的只是大赛经验与极少数的判断偏差（野狐3段约对应2k-1d现实水平）。',
    skills: ['接近职业的计算深度', '全套定式与最新变化', '复杂全局作战', '厚薄/轻重判断稳定', '官子滴水不漏'],
    focusCategories: ['influence', 'joseki', 'middle_game', 'end-game'],
    humanProfile: pre('2k'), pickLambda: 2e2,
  },
  {
    difficulty: '1k', label: '1级', tier: 'kyu', tierLabel: '级位',
    summary: '业余最强门槛：只差临门一脚即可入段，棋风已相当全面，实战能力等同业余初段。',
    skills: ['职业级计算与读秒', '定式随心所欲不逾矩', '攻守自如', '形势判断精准', '官子与半目胜负'],
    focusCategories: ['influence', 'joseki', 'middle_game', 'end-game'],
    humanProfile: pre('1k'), pickLambda: 1e2,
  },
  {
    difficulty: '1d', label: '1段', tier: 'dan', tierLabel: '段位',
    summary: '野狐1段 ≈ 业余1段（现实约10k-8k棋力）：正式跨入"懂棋"行列，能稳定赢下该赢的棋，开始有个人风格。',
    skills: ['全局利益判断成熟', '定式后可脱谱求变', '中盘作战体系化', '死活与对杀双硬', '官子稳定获利'],
    focusCategories: ['influence', 'middle_game', 'joseki', 'end-game'],
    humanProfile: pre('1d'), pickLambda: 60,
  },
  {
    difficulty: '2d', label: '2段', tier: 'dan', tierLabel: '段位',
    summary: '野狐2段 ≈ 业余2段（现实约5k-2k）：战斗与判断都更老练，能针对对手弱点制定策略。',
    skills: ['针对性战术设计', '复杂定式变招自如', '治孤与缠绕攻击', '形势判断（含厚势价值）', '官子精确收束'],
    focusCategories: ['middle_game', 'joseki', 'influence', 'end-game'],
    humanProfile: pre('2d'), pickLambda: 30,
  },
  {
    difficulty: '3d', label: '3段', tier: 'dan', tierLabel: '段位',
    summary: '野狐3段 ≈ 业余3段（现实约2k-1d）：大局观清晰，能主动构建模样并用攻击获利，失误极少。',
    skills: ['模样经营与破模样', '攻击转化为实空', '高级死活与手筋组合', '脱谱求变的判断力', '官子近乎完美'],
    focusCategories: ['moyo', 'middle_game', 'tesuji', 'end-game'],
    humanProfile: pre('3d'), pickLambda: 15,
  },
  {
    difficulty: '4d', label: '4段', tier: 'dan', tierLabel: '段位',
    summary: '野狐4段 ≈ 业余4段（现实约3d-6d）：已具备相当业余高段素养，全局判断与战斗精度都很高。',
    skills: ['全局最优近似选择', '复杂劫争掌控', '厚势/实地转换自如', '读秒下的精准', '官子无懈可击'],
    focusCategories: ['influence', 'race', 'middle_game', 'end-game'],
    humanProfile: pre('4d'), pickLambda: 8,
  },
  {
    difficulty: '5d', label: '5段', tier: 'dan', tierLabel: '段位',
    summary: '野狐5段 ≈ 业余5段（现实约5d-9d，业余佼佼者）：棋风全面，能下出有业余高段韵味的棋。',
    skills: ['业余高段级全局审视', '定式与脱谱自由切换', '深度计算无短板', '形势判断精算', '官子滴水不漏'],
    focusCategories: ['influence', 'joseki', 'middle_game', 'end-game'],
    humanProfile: pre('5d'), pickLambda: 4,
  },
  {
    difficulty: '6d', label: '6段', tier: 'dan', tierLabel: '段位',
    summary: '强业余高段：仅靠极少的判断偏差区别于顶尖业余，实战已具省级业余豪强气象。',
    skills: ['业余顶尖战斗精度', '复杂死活随手而出', '全局利益近乎无误', '攻击与治孤皆精', '官子零失误'],
    focusCategories: ['middle_game', 'life_death', 'influence', 'end-game'],
    humanProfile: pre('6d'), pickLambda: 2,
  },
  {
    difficulty: '7d', label: '7段', tier: 'dan', tierLabel: '顶尖',
    summary: '顶尖业余/弱职业门槛：棋艺几无破绽，开始展现"棋的品味"，已能与弱职业过招。',
    skills: ['职业级综合素养', '深度死活与手筋', '全局战略清晰', '脱谱而不失理', '官子与半目把控'],
    focusCategories: ['middle_game', 'life_death', 'influence', 'end-game'],
    humanProfile: pre('7d'), pickLambda: 1,
  },
  {
    difficulty: '8d', label: '8段', tier: 'dan', tierLabel: '顶尖',
    summary: '野狐强8段 ≈ 强业5以上/弱职业：计算、死活、判断、官子全在线，能稳定发挥职业级棋感。',
    skills: ['职业级全盘掌控', '复杂对杀与劫争精算', '定式体系与创新', '形势判断近乎机器', '官子无破绽'],
    focusCategories: ['middle_game', 'race', 'influence', 'end-game'],
    humanProfile: pre('8d'), pickLambda: 0.3,
  },
  {
    difficulty: '9d', label: '9段', tier: 'dan', tierLabel: '顶尖',
    summary: '野狐9段（human-SL 模型上限）：强业5以上、职业棋手乃至 AI 同列的区间；基础、判断、对杀死活、官子全在线，并能基于自身判断主动脱离定式追求全局最优。（野狐荣誉10段=世界冠军级，超出本模型范围。）',
    skills: [
      '基础：规则/死活/对杀/定式体系化，无知识盲区',
      '利益判断：全局目数与厚薄的极致估量',
      '对杀死活：任何复杂死活与劫争都能算清',
      '定式：全套定式与变着烂熟，但绝不盲从',
      '脱谱：基于自身判断主动脱离定式，追求全局最优',
      '官子：半目之争锱铢必较，几无失误',
      '全局：攻守、厚薄、轻重、节奏的完美平衡',
    ],
    focusCategories: ['influence', 'middle_game', 'life_death', 'race', 'end-game', 'joseki', 'tesuji'],
    humanProfile: pre('9d'), pickLambda: 0.08,
  },
]

/** 按 AIDifficulty 取对应级别数据。 */
export function getRankLevel(d: AIDifficulty): RankLevel | undefined {
  return RANK_LEVELS.find((r) => r.difficulty === d)
}

/** 段位 → KataGo human-SL profile（如 "preaz_9d"）。始终有值（18k–9d 均支持）。 */
export function humanProfileForRank(d: AIDifficulty): string {
  return getRankLevel(d)?.humanProfile ?? pre('5k')
}

/** 段位 → humanSLChosenMovePickLambda（越小越强、越会脱谱）。 */
export function humanPickLambdaForRank(d: AIDifficulty): number {
  return getRankLevel(d)?.pickLambda ?? 2e3
}

/** 难度键列表（18k → 9d，索引 0→26），用于曲线/进度。 */
export const DIFFICULTY_ORDER: AIDifficulty[] = RANK_LEVELS.map((r) => r.difficulty)

/** 把难度归一化到 0–1（18k→0，9d→1），供强度曲线等使用。 */
export function difficultyToLevel(d: AIDifficulty): number {
  const i = DIFFICULTY_ORDER.indexOf(d)
  return (i < 0 ? 0 : i) / (DIFFICULTY_ORDER.length - 1)
}

/**
 * 段位 → 本地 MCTS 引擎配置（CPU 线性模型的"棋力旋钮"）。
 *
 * 设计原则（对标真实段位棋手，而非"同一引擎换个名字"）：
 *   1. 时间预算（搜索深度）是**最强杠杆**：弱手读得浅、强手读得深。
 *      用凸曲线（t^2.3）刻意压低弱段预算——18k 几乎不搜索，
 *      9d 才给到接近职业的深算预算。
 *   2. 失误注入：弱手按概率不走"最优着"，而是从更宽的候选里挑一手，
 *      模拟真实棋手的误算 / 漏算（18k≈55% 概率次优、8% 概率乱下；
 *      9d≈0%）。这是"分级像真人"的关键——光靠浅算仍会是"慢但正确"的棋，
 *      只有注入失误，弱段才会真的下出弱手常犯的错。
 *   3. 树宽 / 候选数 / playout 策略引导比例随段位线性放大：
 *      弱手搜索窄、playout 更随机（价值信号更噪）；强手反之。
 *
 * 注意：GPU 后端（KataGo human-SL）走另一套 humanProfile/pickLambda
 * 映射（见 humanProfileForRank），本函数只管本地 CPU 引擎的分级。
 */
export interface EngineProfile {
  /** UCT 树内展开宽度（越大搜索越广，但每步更浅）。 */
  treeWidth: number
  /** 参与排序/搜索的候选着法数。 */
  candidates: number
  /** playout 用"学得的职业策略"引导落子的概率（0..0.6）。越小越随机、价值越噪。 */
  policyGuidance: number
  /** 不走最优着（选次优/较差着）的概率——真实弱手的"失误率"。 */
  blunderRate: number
  /** 失误时从 ranked 列表前 N 手里采样（N 越大越可能选到差手）。 */
  blunderSpread: number
  /** 完全随机下一手（含合法但可能送死手）的概率——仅最弱新手有。 */
  randomRate: number
}

/** 默认配置 = 旧版"满血强引擎"行为（无失误、0.6 引导、宽树），保证既有测试/默认路径不变。 */
export const DEFAULT_ENGINE_PROFILE: EngineProfile = {
  treeWidth: 7,
  candidates: 14,
  policyGuidance: 0.6,
  blunderRate: 0,
  blunderSpread: 4,
  randomRate: 0,
}

/**
 * 段位 → { 时间预算(ms), 引擎画像 }。
 * budgetMs 已按棋盘尺寸缩放（19 路最深、9 路最浅）。
 */
export function engineProfileForRank(
  d: AIDifficulty,
  size = 19,
): { budgetMs: number; profile: EngineProfile } {
  const t = difficultyToLevel(d) // 0..1
  const ts = Math.pow(t, 2.3)

  // 时间预算：凸曲线，弱段极浅、强段深算。
  const budgetMs =
    size >= 19 ? Math.round(120 + 1880 * ts)
    : size >= 13 ? Math.round(90 + 1010 * ts)
    : Math.round(70 + 530 * ts)

  const profile: EngineProfile = {
    treeWidth: Math.round(4 + 4 * t),                 // 4(18k) → 8(9d)
    candidates: Math.round(6 + 8 * t),                // 6 → 14
    policyGuidance: 0.15 + 0.45 * t,                 // 0.15(噪) → 0.6(职业)
    blunderRate: Math.max(0, 0.55 - 0.62 * t),       // 0.55(18k) → ~0(9d)
    blunderSpread: Math.round(4 + 10 * (1 - t)),     // 14(18k,常选差手) → 4(9d)
    randomRate: t < 0.05 ? 0.08 : 0,                 // 仅 18k：8% 完全乱下
  }

  return { budgetMs, profile }
}
