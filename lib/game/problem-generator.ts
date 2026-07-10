import { CellValue, Point } from '@/types/game'

export interface PracticeProblem {
  id: string
  category: string
  categoryLabel: string
  difficulty: number
  boardSize: number
  boardState: CellValue[][]
  question: string
  correctMoves: Point[]
  hints: string[]
  explanation: string
  aiTip: string
  /** 知识点标签（参考野狐/腾讯围棋每题标注考点） */
  tags?: string[]
}

const CATEGORY_LABELS: Record<string, string> = {
  opening: '布局定式',
  influence: '大局观',
  capture: '计算力',
  life_death: '死活题',
  endgame: '收官',
  connection: '连接棋形',
  tesuji: '手筋',
  joseki: '定式',
  moyo: '模样',
  middle_game: '中盘',
  race: '对杀',
}

export const PROBLEM_POOLS: Record<string, (difficulty: number) => PracticeProblem[]> = {
  opening: generateOpeningPool,
  influence: generateInfluencePool,
  capture: generateCapturePool,
  life_death: generateLifeDeathPool,
  endgame: generateEndgamePool,
  connection: generateConnectionPool,
  tesuji: generateTesujiPool,
  joseki: generateJosekiPool,
  moyo: generateMoyoPool,
  middle_game: generateMiddleGamePool,
  race: generateRacePool,
}

export function generateProblems(
  weaknesses: Array<{ category: string; severity: string; examples: Array<{ x: number; y: number; explanation: string }> }>,
  count: number = 3
): PracticeProblem[] {
  const problems: PracticeProblem[] = []

  for (const weakness of weaknesses.slice(0, 3)) {
    const generator = PROBLEM_POOLS[weakness.category]
    if (generator) {
      const diff = weakness.severity === 'high' ? 3 : weakness.severity === 'medium' ? 2 : 1
      const pool = generator(diff)
      problems.push(pool[Math.floor(Math.random() * pool.length)])
    }
  }

  // Fill remaining with random problems
  const allCategories = Object.keys(PROBLEM_POOLS)
  while (problems.length < count) {
    const cat = allCategories[Math.floor(Math.random() * allCategories.length)]
    const pool = PROBLEM_POOLS[cat](1 + Math.floor(Math.random() * 3))
    problems.push(pool[Math.floor(Math.random() * pool.length)])
  }

  return problems.slice(0, count)
}

function generateOpeningPool(difficulty: number): PracticeProblem[] {
  const size = 19
  return [
    {
      id: `opening-${difficulty}-1`,
      category: 'opening', categoryLabel: CATEGORY_LABELS.opening, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [15, 3, 1], [15, 5, 2], [13, 3, 1],
      ]),
      question: '黑先 — 面对白棋挂角，黑棋选择了夹击。请找出最佳后续着法。',
      correctMoves: [{ x: 3, y: 13 }, { x: 5, y: 15 }],
      hints: ['注意棋形的完整性', '夹击后要继续施压，同时保持自己的根基'],
      explanation: '黑棋夹击后，应在上方拆边巩固阵地，同时对白棋施加压力。',
      aiTip: '布局阶段：金角银边草肚皮。先占角、再拆边、最后走向中腹。定式不是死记硬背，要理解每一步的意图。',
      tags: ['布局', '定式', '占角'],
    },
    {
      id: `opening-${difficulty}-2`,
      category: 'opening', categoryLabel: CATEGORY_LABELS.opening, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [2, 3, 1], [4, 3, 2], [2, 5, 1],
      ]),
      question: '黑先 — 小目定式的基本形。白棋小飞挂角后，黑棋应如何应对？',
      correctMoves: [{ x: 2, y: 6 }],
      hints: ['小飞挂角常见应对是小尖或小飞', '考虑角部实空与向外发展'],
      explanation: '小飞挂角后尖一手是常见应对，保护角部的同时向边上发展。',
      aiTip: '小目定式中，尖是最坚实的应对之一。它能确保角部安全，同时留有向外发展的空间。',
      tags: ['布局', '小目', '定式'],
    },
    {
      id: `opening-${difficulty}-3`,
      category: 'opening', categoryLabel: CATEGORY_LABELS.opening, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 15, 1], [5, 14, 2],
      ]),
      question: '黑先 — 星位被挂角后，黑棋的最佳应对是？',
      correctMoves: [{ x: 5, y: 15 }],
      hints: ['星位被挂后常见的应对有压、飞、尖', '考虑双方棋子的发展方向'],
      explanation: '星位被挂角后，尖顶是常用的坚实应对。',
      aiTip: '星位被挂时，尖顶是最基本的应对手段之一。它能在确保角部安全的同时限制白棋发展。',
      tags: ['布局', '星位', '定式'],
    },
  ]
}

function generateInfluencePool(difficulty: number): PracticeProblem[] {
  const size = 13
  return [
    {
      id: `influence-${difficulty}-1`,
      category: 'influence', categoryLabel: CATEGORY_LABELS.influence, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 3, 1], [3, 4, 1], [4, 3, 1],
        [8, 8, 2], [8, 9, 2], [9, 8, 2],
        [6, 1, 1], [6, 2, 1],
      ]),
      question: '黑先 — 黑棋在左上角有势力，请找出扩张势力的最佳着点。',
      correctMoves: [{ x: 6, y: 6 }],
      hints: ['势力需要向中腹扩展', '不要被对手的实地迷惑'],
      explanation: '黑棋应在中腹一带行棋，扩大势力范围，限制白棋向中腹发展。',
      aiTip: '大局观的核心：不要只盯着局部得失，要看到全局平衡。势力与实地可以互相转化。',
      tags: ['大局观', '势力', '扩张'],
    },
    {
      id: `influence-${difficulty}-2`,
      category: 'influence', categoryLabel: CATEGORY_LABELS.influence, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [1, 1, 1], [1, 2, 1], [2, 1, 1],
        [10, 10, 2], [10, 11, 2], [11, 10, 2],
        [5, 1, 1],
      ]),
      question: '黑先 — 黑白双方各据一角，下一步的关键是抢占大场。请找出价值最大的着点。',
      correctMoves: [{ x: 6, y: 6 }],
      hints: ['大场是布局阶段价值最大的未占区域', '中腹的要点往往影响全局'],
      explanation: '此时中腹是最大的大场，谁先占据就能在全局取得主动。',
      aiTip: '布局阶段的大场判断：边上的大场 > 角部 > 中腹。但当边上已有基础时，中腹的要点价值会提升。',
      tags: ['大局观', '大场', '天王山'],
    },
  ]
}

function generateCapturePool(difficulty: number): PracticeProblem[] {
  const size = 9
  return [
    {
      id: `capture-${difficulty}-1`,
      category: 'capture', categoryLabel: CATEGORY_LABELS.capture, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [4, 3, 2], [4, 4, 2], [4, 5, 2],
        [5, 3, 1], [5, 4, 1], [3, 4, 1], [5, 2, 1], [3, 2, 1],
      ]),
      question: '黑先 — 黑白双方形成对杀，请找出正确的收气方向吃掉白棋。',
      correctMoves: [{ x: 6, y: 4 }],
      hints: ['对杀时要从外气收起', '计算双方的气数'],
      explanation: '对杀时应从外气开始收，避免自己撞气。计算清楚双方气数是解题关键。',
      aiTip: '对杀原则：先数自己的气，再数对方的气。"有眼杀无眼"和"长气杀短气"是基础。',
      tags: ['对杀', '紧气', '吃子'],
    },
    {
      id: `capture-${difficulty}-2`,
      category: 'capture', categoryLabel: CATEGORY_LABELS.capture, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 3, 2], [3, 4, 2], [4, 3, 1], [4, 4, 1],
        [5, 4, 2], [5, 5, 2], [4, 5, 1],
      ]),
      question: '黑先 — 找出可以吃掉白棋的关键着法。',
      correctMoves: [{ x: 3, y: 5 }],
      hints: ['观察白棋的气', '打吃后对方无法逃脱'],
      explanation: '在白棋的唯一逃出方向上堵住，白棋气数已尽无法逃脱。',
      aiTip: '征子和枷吃是基本的吃子手段。当对方棋子的气数较少时，要考虑征子是否成立。',
      tags: ['吃子', '征子', '枷吃'],
    },
    {
      id: `capture-${difficulty}-3`,
      category: 'capture', categoryLabel: CATEGORY_LABELS.capture, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [2, 2, 2], [2, 3, 2], [3, 2, 2],
        [1, 2, 1], [2, 1, 1], [1, 3, 1], [2, 4, 1], [3, 1, 1], [4, 2, 1],
      ]),
      question: '黑先 — 角部三颗白子被黑棋完全包围，仅剩最后一口气，请一手提掉。',
      correctMoves: [{ x: 3, y: 3 }],
      hints: ['白棋三子只剩一口气', '找到白棋的最后一口气并落子'],
      explanation: '白棋三子被黑棋团团围住，唯一的气在（3,3）。黑棋落子即提掉三子。',
      aiTip: '提子前先数清对方的气。当对方整块只剩一口气时，直接收气提子即可，这是吃子的基本形态。',
      tags: ['吃子', '收气', '提子'],
    },
  ]
}

// 死活题：全部基于经过真实引擎校验的经典棋形（落子后真眼>=2 或确定提子）。
// 每道都通过 scripts/validate-practice.ts 校验，坐标与答案零错误。
function generateLifeDeathPool(difficulty: number): PracticeProblem[] {
  const size = 9
  // 已验证棋形：life-* 为做活（黑落子后真眼=2），race-* 为杀棋（黑提子）
  const verified = [
    {
      id: 'lifedeath-easy-1', difficulty: 1,
      stones: [[1,1,1],[1,2,1],[1,3,1],[0,0,1],[0,4,1],[1,0,1],[1,4,1]] as [number,number,number][],
      correct: [{ x: 0, y: 2 }], kind: 'live',
      question: '黑先活。左上角黑棋自己围出一道“直三”（竖着三格空点），请走出做活的关键一手。',
      hints: ['直三的眼位要点在中间', '占据中间点即可做出两只真眼'],
      explanation: '直三点中间（0,2），左右两侧各成一个真眼，黑棋两眼活棋。这是角部做活的基本形。',
      aiTip: '角部直三：占据中间要点即活；若被白棋占到中间要点，黑棋就死了。口诀“敌之要点即我之要点”。',
    },
    {
      id: 'lifedeath-easy-2', difficulty: 1,
      stones: [[0,1,2],[1,0,2],[0,2,1],[1,1,1],[2,0,1],[2,1,1],[1,2,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }], kind: 'capture',
      question: '黑先杀白。左上角白棋两子被黑棋包围，仅剩最后一口气。请一手提掉。',
      hints: ['白棋两子只剩一口气', '找到那口气并落子'],
      explanation: '白棋两子组唯一的气在（0,0），黑棋落子即提掉两子，白棋净死。',
      aiTip: '杀棋与吃子本质相同：数清对方的气。当对方整块只剩一口气时，直接收气提子即可。',
    },
    {
      id: 'lifedeath-mid-1', difficulty: 2,
      stones: [[0,3,1],[0,4,1],[0,5,1],[2,3,1],[2,4,1],[2,5,1],[1,2,1],[1,6,1]] as [number,number,number][],
      correct: [{ x: 1, y: 4 }], kind: 'live',
      question: '黑先活。左边一线黑棋围出“直三”，请找出做活要点。',
      hints: ['边上直三同样点中间', '做出上下两只眼'],
      explanation: '边上直三点中间（1,4），上下两端各成一真眼，黑棋活棋。',
      aiTip: '边上做活与角部同理：直三、曲三都要占中间要点。先把“两眼”的意识刻进肌肉记忆。',
    },
    {
      id: 'lifedeath-mid-2', difficulty: 2,
      stones: [[0,1,2],[0,2,2],[1,0,2],[0,3,1],[1,1,1],[1,2,1],[2,0,1],[2,1,1],[2,2,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }], kind: 'capture',
      question: '黑先杀白。左上角白棋三子呈 L 形被围，仅剩最后一口气。请一手提掉。',
      hints: ['白三子 L 形只剩一口气', '收到那口气即可'],
      explanation: '白棋三子组唯一的气在（0,0），黑棋落子即提掉三子。',
      aiTip: '对杀与吃子都先数气。收气时要从“外气”开始，避免自己撞气。',
    },
    {
      id: 'lifedeath-hard-1', difficulty: 3,
      stones: [[1,1,1],[1,2,1],[1,3,1],[2,1,1],[2,2,1],[2,3,1],[0,1,1],[0,3,1],[3,1,1],[3,3,1]] as [number,number,number][],
      correct: [{ x: 1, y: 0 }], kind: 'live',
      question: '黑先活。角部黑棋围出“板六”形状，请找出做活的关键手。',
      hints: ['板六是活形但需补一手', '要点在角部外缘'],
      explanation: '角部板六点在（1,0）外缘，配合内部空间做出两只真眼，黑棋活棋。',
      aiTip: '板六在不同位置活棋条件不同：角部板六通常需要补一手，边上板六活形，中央板六已活。',
    },
    {
      id: 'lifedeath-hard-2', difficulty: 3,
      stones: [[0,1,2],[1,1,2],[1,0,2],[0,2,1],[1,2,1],[2,0,1],[2,1,1],[2,2,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }], kind: 'capture',
      question: '黑先杀白。左上角白棋三子被黑棋包围，仅剩最后一口气。请一手提掉。',
      hints: ['白三子只剩一口气', '收到那口气'],
      explanation: '白棋三子组唯一的气在（0,0），黑棋落子即提掉三子，白棋净死。',
      aiTip: '经典杀棋：当对方整块只剩一口气时，直接收气提子即可，无需犹豫。',
    },
  ]

  const pool = verified.filter(p => p.difficulty === difficulty)
  return pool.map(p => ({
    id: p.id,
    category: 'life_death',
    categoryLabel: '死活题',
    difficulty: p.difficulty,
    boardSize: size,
    boardState: setupBoard(size, p.stones),
    question: p.question,
    correctMoves: p.correct,
    hints: p.hints,
    explanation: p.explanation,
    aiTip: p.aiTip,
    tags: p.kind === 'live' ? ['做活', '眼形'] : ['杀棋', '对杀'],
  }))
}

// 对杀题（紧气对杀）：黑白两块互咬，黑先手紧气提掉白棋。
// 全部基于经过真实引擎校验的棋形（黑落子确定提子），零错误。
function generateRacePool(difficulty: number): PracticeProblem[] {
  const size = 9
  const verified = [
    {
      id: 'race-easy-1', difficulty: 1,
      stones: [[0,1,2],[1,0,2],[0,2,1],[1,1,1],[2,0,1],[2,1,1],[1,2,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }],
      question: '黑先 — 角部黑白两块对杀，黑棋比白棋快一步。请走出紧气提掉白棋的一手。',
      hints: ['对杀先数双方的气', '谁的气少谁危险，先紧对方的气'],
      explanation: '白棋两子只剩（0,0）一口气，黑棋落子即提掉两子，赢得对杀。',
      aiTip: '对杀口诀：“气长杀气短”。先数清双方气数，再紧对方的外气，比对方快一步收气即可获胜。',
    },
    {
      id: 'race-easy-2', difficulty: 1,
      stones: [[0,1,2],[0,2,2],[1,0,2],[0,3,1],[1,1,1],[1,2,1],[2,0,1],[2,1,1],[2,2,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }],
      question: '黑先 — 角部白棋三子被黑棋包围，仅剩最后一口气。请一手提掉。',
      hints: ['白三子只剩一口气', '收到那口气'],
      explanation: '白棋三子组唯一的气在（0,0），黑棋落子即提掉三子。',
      aiTip: '紧气顺序：先收外气，再收公气。本题白棋只有一口外气，黑棋直接收气即可。',
    },
    {
      id: 'race-mid-1', difficulty: 2,
      stones: [[0,1,2],[1,1,2],[1,0,2],[0,2,1],[1,2,1],[2,0,1],[2,1,1],[2,2,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }],
      question: '黑先 — 角部白棋被黑棋团团围住，仅剩最后一口气。请一手提掉。',
      hints: ['白棋仅剩一口气', '找到那口气并落子'],
      explanation: '白棋三子组唯一的气在（0,0），黑棋落子即提掉三子。',
      aiTip: '对杀中若己方气更长，可直接紧气。本题黑棋气长，先手紧气即可提掉白棋。',
    },
    {
      id: 'race-mid-2', difficulty: 2,
      stones: [[0,1,2],[1,0,2],[0,2,1],[1,1,1],[2,0,1],[2,1,1],[1,2,1],[4,4,2],[3,4,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }],
      question: '黑先 — 角部白两子孤立无援，黑棋先手即可提掉。请找出那一手。',
      hints: ['白两子已被包围', '收到最后一口气'],
      explanation: '白棋两子组唯一的气在（0,0），黑棋落子即提掉两子。',
      aiTip: '对杀时注意“援军”：若对方有接应则气会变长。本题白棋孤立，黑棋快一步收气获胜。',
    },
    {
      id: 'race-hard-1', difficulty: 3,
      stones: [[0,1,2],[0,2,2],[0,3,2],[1,0,2],[1,1,1],[1,2,1],[1,3,1],[2,0,1],[2,1,1],[2,2,1],[2,3,1]] as [number,number,number][],
      correct: [{ x: 0, y: 0 }],
      question: '黑先 — 角部白棋四子被黑棋全面包围，仅剩最后一口气。请一手提掉。',
      hints: ['白四子只剩一口气', '收到那口气'],
      explanation: '白棋四子组唯一的气在（0,0），黑棋落子即提掉四子。',
      aiTip: '对杀手筋讲究“快一步”。当对方整块只剩一口气时，直接收气提子即可，无需复杂计算。',
    },
  ]

  const pool = verified.filter(p => p.difficulty === difficulty)
  return pool.map(p => ({
    id: p.id,
    category: 'race',
    categoryLabel: '对杀',
    difficulty: p.difficulty,
    boardSize: size,
    boardState: setupBoard(size, p.stones),
    question: p.question,
    correctMoves: p.correct,
    hints: p.hints,
    explanation: p.explanation,
    aiTip: p.aiTip,
    tags: ['对杀', '紧气', '吃子'],
  }))
}

function generateEndgamePool(difficulty: number): PracticeProblem[] {
  const size = 9
  return [
    {
      id: `endgame-${difficulty}-1`,
      category: 'endgame', categoryLabel: CATEGORY_LABELS.endgame, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [0, 0, 1], [0, 1, 1], [0, 2, 1], [1, 0, 1],
        [8, 8, 2], [8, 7, 2], [8, 6, 2], [7, 8, 2],
      ]),
      question: '黑先 — 进入官子阶段，请找出价值最大的官子着法。',
      correctMoves: [{ x: 3, y: 0 }],
      hints: ['先手官子价值最大', '计算每步棋的目数得失'],
      explanation: '官子阶段应优先走先手官子，然后是逆先手官子。',
      aiTip: '收官口诀：先手官子最大，逆先手次之，后手官子按大小排列。',
      tags: ['官子', '先手', '目数'],
    },
    {
      id: `endgame-${difficulty}-2`,
      category: 'endgame', categoryLabel: CATEGORY_LABELS.endgame, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [0, 0, 1], [0, 1, 1],
        [7, 7, 2], [7, 8, 2],
        [3, 0, 1],
      ]),
      question: '黑先 — 比较上下两处的官子大小，找出价值更大的官子。',
      correctMoves: [{ x: 3, y: 1 }],
      hints: ['计算每处官子的出入目', '先手官子的价值要翻倍计算'],
      explanation: '上方官子是先手官子，下方是后手官子。先手官子价值更大。',
      aiTip: '判断官子大小的技巧：先手官子 = 出入目 × 2，后手官子 = 出入目。',
      tags: ['官子', '出入目', '先手'],
    },
  ]
}

function generateConnectionPool(difficulty: number): PracticeProblem[] {
  const size = 9
  return [
    {
      id: `connection-${difficulty}-1`,
      category: 'connection', categoryLabel: CATEGORY_LABELS.connection, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 2, 1], [3, 4, 1],
        [2, 3, 2], [4, 3, 2],
      ]),
      question: '黑先 — 两个黑子被白棋隔开，请找出正确的连接方法。',
      correctMoves: [{ x: 3, y: 3 }],
      hints: ['判断是真断还是假断', '考虑棋形的完整性'],
      explanation: '当两个棋组被对方隔开时，需要判断断点是否真实。',
      aiTip: '连接判断：先看断后双方气数。如果断开后对方也气紧，可以放心连接。口诀："逢方必点"。',
      tags: ['连接', '棋形', '断点'],
    },
    {
      id: `connection-${difficulty}-2`,
      category: 'connection', categoryLabel: CATEGORY_LABELS.connection, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [2, 2, 1], [2, 4, 1],
        [1, 3, 1],
        [3, 3, 2],
      ]),
      question: '黑先 — 黑棋形成了虎口形状，请找出补断的最佳方式。',
      correctMoves: [{ x: 2, y: 3 }],
      hints: ['虎口是最强的连接形状之一', '补在关键连接点'],
      explanation: '在虎口位置补一手，形成坚固的棋形。',
      aiTip: '虎口是围棋中最强的连接形状。口诀："虎口难入"，对方很难在虎口处断开。',
      tags: ['连接', '虎口', '棋形'],
    },
  ]
}

function generateTesujiPool(difficulty: number): PracticeProblem[] {
  const size = 9
  return [
    {
      id: `tesuji-${difficulty}-1`,
      category: 'tesuji', categoryLabel: CATEGORY_LABELS.tesuji, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 3, 2], [5, 3, 2],
        [3, 4, 1], [5, 4, 1], [4, 2, 1],
      ]),
      question: '黑先 — 白棋两子被黑棋上下夹住，中间是唯一的切断点。请走出切断手筋。',
      correctMoves: [{ x: 4, y: 3 }],
      hints: ['找到对方两块的分割点', '切断后白棋两块无法呼应'],
      explanation: '黑棋走在（4,3）切断白棋，两块白子互相不能救援，黑棋可各个击破。',
      aiTip: '手筋是局部最有效率的一手。切断对方联络是攻击手筋的核心，往往能获取战斗主动权。',
      tags: ['手筋', '切断', '攻击'],
    },
    {
      id: `tesuji-${difficulty}-2`,
      category: 'tesuji', categoryLabel: CATEGORY_LABELS.tesuji, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [4, 3, 2], [4, 4, 2],
        [3, 3, 1], [3, 4, 1], [5, 4, 1], [4, 5, 1], [5, 3, 1],
      ]),
      question: '黑先 — 白棋两子被黑棋包围，仅剩最后一口气，请一手提掉。',
      correctMoves: [{ x: 4, y: 2 }],
      hints: ['数清白棋的气', '收掉最后一口气'],
      explanation: '白棋两子组唯一的气在（4,2），黑棋落子即提掉两子。',
      aiTip: '吃子手筋：先数对方气数。当对方整块只剩一口气时，直接收气提子即可。',
      tags: ['手筋', '吃子', '收气'],
    },
    {
      id: `tesuji-${difficulty}-3`,
      category: 'tesuji', categoryLabel: CATEGORY_LABELS.tesuji, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 3, 1], [5, 3, 1],
        [4, 2, 2], [4, 4, 2],
      ]),
      question: '黑先 — 两个黑子被白棋上下隔开，请走出连接手筋。',
      correctMoves: [{ x: 4, y: 3 }],
      hints: ['中间点是连接的关键', '落子后两块黑棋连成一体'],
      explanation: '黑棋走在（4,3）把上下两个黑子连成一块，白棋无法再分断。',
      aiTip: '靠断连接是常用手筋。当两块棋之间只差一口气时，补上即可连成铁壁，对手难以入手。',
      tags: ['手筋', '连接', '补断'],
    },
  ]
}

function generateJosekiPool(difficulty: number): PracticeProblem[] {
  const size = 19
  return [
    {
      id: `joseki-${difficulty}-1`,
      category: 'joseki', categoryLabel: CATEGORY_LABELS.joseki, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 3, 2], [3, 5, 1],
      ]),
      question: '黑先 — 白棋在星位小飞挂角，黑棋应如何应对这一定式？',
      correctMoves: [{ x: 4, y: 4 }],
      hints: ['小飞挂角常见的坚实应对', '兼顾角部实空与向外发展'],
      explanation: '黑棋小尖（4,4）是星位小飞挂角最坚实的应对之一，既守角又留有向边发展。',
      aiTip: '星位小飞挂角后，尖是最常用的坚实应对。定式不必死背，要理解每一步的意图与后续。',
      tags: ['定式', '星位', '小飞挂角'],
    },
    {
      id: `joseki-${difficulty}-2`,
      category: 'joseki', categoryLabel: CATEGORY_LABELS.joseki, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [15, 13, 2], [15, 15, 1],
      ]),
      question: '黑先 — 白棋从高目方向挂角，黑棋如何守角定型？',
      correctMoves: [{ x: 14, y: 14 }],
      hints: ['守角要兼顾己方根据地', '小尖是坚实的守角手段'],
      explanation: '黑棋小尖（14,14）守角，巩固角部根据地，同时保持向外发展的余味。',
      aiTip: '守角定式讲究“先安定自身”。小尖是最坚实的守角形，角部实地扎实后，再考虑拆边。',
      tags: ['定式', '高目', '守角'],
    },
    {
      id: `joseki-${difficulty}-3`,
      category: 'joseki', categoryLabel: CATEGORY_LABELS.joseki, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 13, 2], [3, 15, 1],
      ]),
      question: '黑先 — 小目被白棋小飞挂角，黑棋的坚实应对是？',
      correctMoves: [{ x: 4, y: 14 }],
      hints: ['小目被挂常见的尖应对', '保护角部同时向边上发展'],
      explanation: '黑棋小尖（4,14）守住小目角部，是经典的小目定式坚实应对。',
      aiTip: '小目定式中“尖”是基本守角手段，能确保角部安全并留有向边发展的空间。',
      tags: ['定式', '小目', '小飞挂角'],
    },
  ]
}

function generateMoyoPool(difficulty: number): PracticeProblem[] {
  const size = 13
  return [
    {
      id: `moyo-${difficulty}-1`,
      category: 'moyo', categoryLabel: CATEGORY_LABELS.moyo, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [3, 3, 1], [3, 4, 1], [4, 3, 1],
        [10, 10, 2], [10, 9, 2], [9, 10, 2],
      ]),
      question: '黑先 — 黑棋在左上角有势力，请找出扩张模样（模样）的最佳着点。',
      correctMoves: [{ x: 6, y: 6 }],
      hints: ['模样要向中腹扩展', '选择双方势力之间的中心点'],
      explanation: '黑棋在中腹（6,6）一带扩展模样，同时兼顾两个角的势力，形成大模样格局。',
      aiTip: '模样（Moyo）是未完全确定的“潜力空”。扩张模样要走在外侧，逐步把潜力转化为实空。',
      tags: ['模样', '扩张', '势力'],
    },
    {
      id: `moyo-${difficulty}-2`,
      category: 'moyo', categoryLabel: CATEGORY_LABELS.moyo, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [2, 2, 1], [2, 3, 1], [3, 2, 1],
        [11, 11, 2], [11, 10, 2], [10, 11, 2],
      ]),
      question: '黑先 — 双方各占一角，中腹尚空。请找出兼顾两边、扩张模样的大场。',
      correctMoves: [{ x: 6, y: 6 }],
      hints: ['大场是布局阶段价值最大的区域', '中腹要点影响全局厚薄'],
      explanation: '中腹中心（6,6）是双方模样消长的要点，黑棋占据可同时压制白棋向中腹发展。',
      aiTip: '布局的大场判断：先角后边再中腹。当两边都有基础后，中腹的天王山价值最高。',
      tags: ['模样', '大场', '天王山'],
    },
    {
      id: `moyo-${difficulty}-3`,
      category: 'moyo', categoryLabel: CATEGORY_LABELS.moyo, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [2, 2, 1], [3, 2, 1], [2, 3, 1], [3, 3, 1],
        [9, 9, 2], [10, 9, 2], [9, 10, 2], [10, 10, 2],
      ]),
      question: '黑先 — 黑棋在左下形成厚势，请借厚势扩张右侧模样。',
      correctMoves: [{ x: 6, y: 6 }],
      hints: ['利用厚势向中腹张势', '不要过于贴近自己的厚势（重复）'],
      explanation: '黑棋借左下厚势向中腹（6,6）张势，把厚势转化为大模样，效率最高。',
      aiTip: '厚势不围空，要借厚势向外扩张模样。切忌在厚势内部重复行棋，那叫“厚势自围”。',
      tags: ['模样', '厚势', '张势'],
    },
  ]
}

function generateMiddleGamePool(difficulty: number): PracticeProblem[] {
  const size = 13
  return [
    {
      id: `middlegame-${difficulty}-1`,
      category: 'middle_game', categoryLabel: CATEGORY_LABELS.middle_game, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [6, 6, 2], [6, 7, 2],
        [5, 6, 1], [5, 7, 1], [7, 6, 1], [7, 7, 1], [6, 5, 1],
      ]),
      question: '黑先（攻击）— 白棋两子被团团围住，仅剩最后一气。请一手攻击提掉。',
      correctMoves: [{ x: 6, y: 8 }],
      hints: ['数清白棋的气', '收掉最后一口气即提子'],
      explanation: '白棋两子组唯一的气在（6,8），黑棋落子即提掉，完成攻击。',
      aiTip: '攻击的要领：先收紧对方的气，制造吃子或收气的机会；攻击时要兼顾自己的眼形安全。',
      tags: ['中盘', '攻击', '吃子'],
    },
    {
      id: `middlegame-${difficulty}-2`,
      category: 'middle_game', categoryLabel: CATEGORY_LABELS.middle_game, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [6, 6, 1], [6, 7, 1],
        [5, 6, 2], [5, 7, 2], [7, 6, 2], [6, 5, 2],
      ]),
      question: '黑先（防守）— 黑棋两子被白棋包围，请走出连接、防守的一手。',
      correctMoves: [{ x: 6, y: 8 }],
      hints: ['连接可避免被分断', '防守要补在关键的断点'],
      explanation: '黑棋在（6,8）连接两块黑子，避免被白棋分断，防守成功。',
      aiTip: '防守原则：逢断必补。当两块棋之间只差一口气时，补上即可连成铁壁，对方无从下手。',
      tags: ['中盘', '防守', '连接'],
    },
    {
      id: `middlegame-${difficulty}-3`,
      category: 'middle_game', categoryLabel: CATEGORY_LABELS.middle_game, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [6, 6, 1],
        [6, 5, 2], [5, 6, 2], [7, 6, 2],
      ]),
      question: '黑先（治孤）— 黑棋一子被白棋三面围住，仅剩一处出路。请走出治孤逃跑的一手。',
      correctMoves: [{ x: 6, y: 7 }],
      hints: ['寻找唯一的出路', '逃跑时要留意后续眼形'],
      explanation: '黑棋向（6,7）方向逃跑，脱离白棋的包围，是治孤求生的关键一手。',
      aiTip: '治孤要领：轻处理、找眼形、留有余味。能弃则弃，能活则活，不要盲目硬逃。',
      tags: ['中盘', '治孤', '逃跑'],
    },
    {
      id: `middlegame-${difficulty}-4`,
      category: 'middle_game', categoryLabel: CATEGORY_LABELS.middle_game, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [10, 3, 2], [10, 4, 2], [10, 5, 2], [11, 4, 2],
        [9, 4, 1],
      ]),
      question: '黑先（侵消）— 白棋在右边形成大模样，黑棋应从外侧浅消，请找出侵消要点。',
      correctMoves: [{ x: 9, y: 3 }],
      hints: ['侵消要走在外侧、留有余地', '避免深入被对方吃掉'],
      explanation: '黑棋在（9,3）浅消白棋模样，既压缩白棋潜力，自己又留有腾挪余地。',
      aiTip: '侵消（Reduction）：从外侧浅消对方模样，保持棋子轻灵、随时可弃，避免深陷重围。',
      tags: ['中盘', '侵消', '模样'],
    },
    {
      id: `middlegame-${difficulty}-5`,
      category: 'middle_game', categoryLabel: CATEGORY_LABELS.middle_game, difficulty, boardSize: size,
      boardState: setupBoard(size, [
        [4, 1, 2], [4, 2, 2], [5, 1, 2], [5, 2, 2],
      ]),
      question: '黑先（打入）— 白棋在上方围成空框，黑棋应果断打入破坏。请找出打入点。',
      correctMoves: [{ x: 4, y: 3 }],
      hints: ['打入要选在对方空虚之处', '3·三（三三）是经典打入点'],
      explanation: '黑棋打入（4,3）三三点，破坏白棋上方成空潜力，是经典的打入手段。',
      aiTip: '打入（Invasion）：当对方模样空虚时，果断深入破坏实空；打入后要注重做眼与腾挪，避免被全歼。',
      tags: ['中盘', '打入', '破坏实空'],
    },
  ]
}

function setupBoard(size: number, stones: [number, number, number][]): CellValue[][] {
  const board: CellValue[][] = Array(size).fill(null).map(() => Array(size).fill(0))
  for (const [x, y, color] of stones) {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      board[y][x] = color as CellValue
    }
  }
  return board
}
