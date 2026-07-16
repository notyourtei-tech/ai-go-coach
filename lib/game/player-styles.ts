import { CellValue, Player, Point } from '@/types/game'
import { GoRules } from './rules'

export interface PlayerStyle {
  id: string
  name: string
  nameEn: string
  era: string
  title: string
  description: string
  avatar: string // emoji placeholder
  traits: string[]
  style: {
    aggression: number      // 0-1, 保守↔激进
    influence: number       // 0-1, 实地↔势力
    reading: number         // 0-1, 计算深度
    flexibility: number     // 0-1, 固定↔灵活
    endgame: number         // 0-1, 收官精度
    opening: number         // 0-1, 布局创新
  }
}

const RAW_PLAYER_STYLES: PlayerStyle[] = [
  {
    id: 'wqy',
    name: '吴清源',
    nameEn: 'Go Seigen',
    era: '1930s-1960s',
    title: '昭和棋圣',
    description: '革新布局理论，开创「新布石」时代。棋风自由奔放，不拘一格，追求棋盘上的和谐。',
    avatar: '🏔️',
    traits: ['新布石', '自由奔放', '均衡感', '全局和谐'],
    style: { aggression: 0.5, influence: 0.6, reading: 0.9, flexibility: 0.95, endgame: 0.8, opening: 0.95 }
  },
  {
    id: 'lch',
    name: '李昌镐',
    nameEn: 'Lee Changho',
    era: '1980s-2010s',
    title: '石佛',
    description: '以精准的官子和极少的失误著称。不追求华丽，只追求最正确的着法。被称为「半目胜者」。',
    avatar: '🗿',
    traits: ['官子精准', '极少失误', '冷静沉着', '半目胜负'],
    style: { aggression: 0.2, influence: 0.3, reading: 0.95, flexibility: 0.5, endgame: 0.98, opening: 0.6 }
  },
  {
    id: 'lss',
    name: '李世石',
    nameEn: 'Lee Sedol',
    era: '2000s-2010s',
    title: '飞禽',
    description: '以犀利的攻击力和天马行空的想象力著称。擅长乱战和逆转，被称为「不死鸟」。',
    avatar: '🦅',
    traits: ['强力攻击', '逆转大师', '想象力', '乱战高手'],
    style: { aggression: 0.95, influence: 0.4, reading: 0.9, flexibility: 0.85, endgame: 0.7, opening: 0.7 }
  },
  {
    id: 'twz',
    name: '武宫正树',
    nameEn: 'Takemiya Masaki',
    era: '1970s-2000s',
    title: '宇宙流',
    description: '以宏大的势力经营著称，追求中腹的广阔天地。棋风壮丽，被称为「宇宙流」。',
    avatar: '🌌',
    traits: ['宇宙流', '势力经营', '中腹控制', '壮丽棋风'],
    style: { aggression: 0.6, influence: 0.98, reading: 0.75, flexibility: 0.7, endgame: 0.6, opening: 0.8 }
  },
  {
    id: 'chx',
    name: '曹薰铉',
    nameEn: 'Cho Hunhyun',
    era: '1970s-2000s',
    title: '柔风',
    description: '棋风轻快灵活，擅长快速布局和转换。与李昌镐师徒对决是围棋史上的经典。',
    avatar: '🌬️',
    traits: ['轻快灵活', '快速布局', '转换大师', '师徒传承'],
    style: { aggression: 0.6, influence: 0.5, reading: 0.8, flexibility: 0.9, endgame: 0.75, opening: 0.8 }
  },
  {
    id: 'nie',
    name: '聂卫平',
    nameEn: 'Nie Weiping',
    era: '1970s-1990s',
    title: '棋圣',
    description: '中日围棋擂台赛英雄，以大局观和气势著称。棋风厚实有力，布局宏大。',
    avatar: '🏛️',
    traits: ['大局观', '厚实有力', '布局宏大', '擂台英雄'],
    style: { aggression: 0.55, influence: 0.7, reading: 0.8, flexibility: 0.6, endgame: 0.7, opening: 0.75 }
  },
  {
    id: 'changh',
    name: '常昊',
    nameEn: 'Chang Hao',
    era: '1990s-2010s',
    title: '韧圣',
    description: '以坚韧不拔的意志和均衡的棋风著称。攻守兼备，擅长持久战。',
    avatar: '🪨',
    traits: ['坚韧不拔', '攻守兼备', '均衡棋风', '持久战'],
    style: { aggression: 0.45, influence: 0.5, reading: 0.85, flexibility: 0.7, endgame: 0.8, opening: 0.7 }
  },
  {
    id: 'kew',
    name: '柯洁',
    nameEn: 'Ke Jie',
    era: '2010s-present',
    title: '八冠王',
    description: '当代最强棋手之一，棋风全面多变。能攻能守，布局创新，官子精准。',
    avatar: '👑',
    traits: ['全面多变', '布局创新', '攻守兼备', '年轻气盛'],
    style: { aggression: 0.7, influence: 0.55, reading: 0.9, flexibility: 0.85, endgame: 0.85, opening: 0.85 }
  },
  {
    id: 'pjh',
    name: '朴廷桓',
    nameEn: 'Park Junghwan',
    era: '2010s-present',
    title: '第一人',
    description: '以精准的计算和稳定的发挥著称。棋风类似AI，几乎没有明显弱点。',
    avatar: '🤖',
    traits: ['精准计算', '稳定发挥', 'AI风格', '全面均衡'],
    style: { aggression: 0.5, influence: 0.5, reading: 0.95, flexibility: 0.8, endgame: 0.9, opening: 0.8 }
  },
  {
    id: 'alphago',
    name: 'AlphaGo',
    nameEn: 'AlphaGo',
    era: '2016-2017',
    title: 'AI先驱',
    description: 'DeepMind开发的AI程序，以3:0战胜李世石和4:1战胜柯洁。开创了围棋AI新纪元。',
    avatar: '🧠',
    traits: ['AI计算', '无情感波动', '全局最优', '颠覆性'],
    style: { aggression: 0.55, influence: 0.6, reading: 1.0, flexibility: 0.95, endgame: 0.95, opening: 0.9 }
  },
  // 日本古代
  {
    id: 'honinbo',
    name: '本因坊道策',
    nameEn: 'Honinbo Dosaku',
    era: '1645-1702',
    title: '棋圣',
    description: '日本围棋史上最伟大的棋手之一，奠定了现代围棋理论基础。被称为「前圣」。',
    avatar: '⛩️',
    traits: ['理论奠基', '全局观', '深远计算', '古典美学'],
    style: { aggression: 0.4, influence: 0.5, reading: 0.95, flexibility: 0.6, endgame: 0.85, opening: 0.9 }
  },
  {
    id: 'shusaku',
    name: '本因坊秀策',
    nameEn: 'Honinbo Shusaku',
    era: '1829-1862',
    title: '棋圣',
    description: '日本江户时代最强棋手，以「秀策流」小目布局闻名。一生正式比赛仅败一局。',
    avatar: '🌸',
    traits: ['秀策流', '不败传说', '坚实布局', '深远计算'],
    style: { aggression: 0.35, influence: 0.45, reading: 0.98, flexibility: 0.5, endgame: 0.9, opening: 0.95 }
  },
  {
    id: 'shuei',
    name: '本因坊秀荣',
    nameEn: 'Honinbo Shuei',
    era: '1852-1907',
    title: '名人',
    description: '明治时代围棋巨匠，以柔风快晴的棋风著称。将日本围棋推向新高度。',
    avatar: '🍃',
    traits: ['柔风快晴', '轻妙灵动', '转换大师', '明治巨匠'],
    style: { aggression: 0.45, influence: 0.55, reading: 0.9, flexibility: 0.85, endgame: 0.85, opening: 0.85 }
  },
  // 日本近现代
  {
    id: 'kitani',
    name: '木谷实',
    nameEn: 'Kitani Minoru',
    era: '1909-1975',
    title: '革命者',
    description: '新布局理论的倡导者，与吴清源共同开创「新布石」时代。培养了大批一流棋手。',
    avatar: '🌲',
    traits: ['新布局', '木谷门下', '革命先驱', '教育大师'],
    style: { aggression: 0.55, influence: 0.7, reading: 0.85, flexibility: 0.8, endgame: 0.75, opening: 0.95 }
  },
  {
    id: 'sakata',
    name: '坂田荣男',
    nameEn: 'Sakata Eio',
    era: '1920-2007',
    title: '剃刀',
    description: '以锐利的攻击和精准的计算著称。棋风犀利，擅长在复杂局面中找出最强手段。',
    avatar: '⚔️',
    traits: ['锐利攻击', '剃刀手段', '计算精准', '胜负师'],
    style: { aggression: 0.85, influence: 0.4, reading: 0.95, flexibility: 0.6, endgame: 0.85, opening: 0.7 }
  },
  {
    id: 'fujisawa',
    name: '藤泽秀行',
    nameEn: 'Fujisawa Hideyuki',
    era: '1925-2009',
    title: '棋圣',
    description: '大器晚成的代表，棋风豪放大气。多次获得棋圣头衔，以「秀行流」闻名。',
    avatar: '🌊',
    traits: ['豪放大气', '大器晚成', '秀行流', '厚势攻击'],
    style: { aggression: 0.7, influence: 0.65, reading: 0.85, flexibility: 0.75, endgame: 0.8, opening: 0.85 }
  },
  {
    id: 'rinsai',
    name: '林海峰',
    nameEn: 'Rin Kaiho',
    era: '1942-present',
    title: '二枚腰',
    description: '台湾出身的日本超一流棋手，以顽强的韧性和厚实行棋著称。多次获得名人头衔。',
    avatar: '🏔️',
    traits: ['二枚腰', '顽强韧性', '厚实行棋', '持久战'],
    style: { aggression: 0.4, influence: 0.6, reading: 0.9, flexibility: 0.65, endgame: 0.85, opening: 0.75 }
  },
  {
    id: 'kobayashi',
    name: '小林光一',
    nameEn: 'Kobayashi Koichi',
    era: '1952-present',
    title: '小林流',
    description: '以坚实的小林流布局闻名，官子功夫天下第一。棋风朴实但极其高效。',
    avatar: '🏯',
    traits: ['小林流', '官子天下第一', '坚实布局', '高效简洁'],
    style: { aggression: 0.35, influence: 0.4, reading: 0.92, flexibility: 0.5, endgame: 1.0, opening: 0.85 }
  },
  {
    id: 'choch',
    name: '赵治勋',
    nameEn: 'Cho Chikun',
    era: '1956-present',
    title: '斗魂',
    description: '韩国出身的日本棋圣，以激烈的战斗和顽强的逆转能力著称。获得头衔数历史第一。',
    avatar: '🔥',
    traits: ['斗魂', '激烈战斗', '逆转大师', '头衔王'],
    style: { aggression: 0.9, influence: 0.35, reading: 0.92, flexibility: 0.7, endgame: 0.85, opening: 0.7 }
  },
  {
    id: 'yoda',
    name: '依田纪基',
    nameEn: 'Yoda Norimoto',
    era: '1966-present',
    title: '力战派',
    description: '以强硬的力战棋风著称，擅长在复杂的中盘战中击溃对手。',
    avatar: '💪',
    traits: ['力战派', '强硬攻击', '中盘决胜', '斗志旺盛'],
    style: { aggression: 0.88, influence: 0.3, reading: 0.88, flexibility: 0.55, endgame: 0.75, opening: 0.65 }
  },
  {
    id: 'iyama',
    name: '井山裕太',
    nameEn: 'Iyama Yuta',
    era: '1989-present',
    title: '全冠王',
    description: '日本围棋史上第一位同时拥有全部七大头衔的棋手。棋风全面，攻守兼备。',
    avatar: '👑',
    traits: ['全冠王', '全面均衡', '日本最强', '年轻领袖'],
    style: { aggression: 0.6, influence: 0.55, reading: 0.9, flexibility: 0.8, endgame: 0.88, opening: 0.85 }
  },
  // 韩国
  {
    id: 'choh',
    name: '曹薰铉',
    nameEn: 'Cho Hunhyun',
    era: '1953-present',
    title: '柔风',
    description: '棋风轻快灵活，擅长快速布局和转换。与李昌镐师徒对决是围棋史上的经典。',
    avatar: '🌬️',
    traits: ['轻快灵活', '快速布局', '转换大师', '师徒传承'],
    style: { aggression: 0.6, influence: 0.5, reading: 0.8, flexibility: 0.9, endgame: 0.75, opening: 0.8 }
  },
  {
    id: 'leech',
    name: '李昌镐',
    nameEn: 'Lee Changho',
    era: '1975-present',
    title: '石佛',
    description: '以精准的官子和极少的失误著称。不追求华丽，只追求最正确的着法。被称为「半目胜者」。',
    avatar: '🗿',
    traits: ['官子精准', '极少失误', '冷静沉着', '半目胜负'],
    style: { aggression: 0.2, influence: 0.3, reading: 0.95, flexibility: 0.5, endgame: 0.98, opening: 0.6 }
  },
  {
    id: 'lees',
    name: '李世石',
    nameEn: 'Lee Sedol',
    era: '1983-present',
    title: '飞禽',
    description: '以犀利的攻击力和天马行空的想象力著称。擅长乱战和逆转，被称为「不死鸟」。',
    avatar: '🦅',
    traits: ['强力攻击', '逆转大师', '想象力', '乱战高手'],
    style: { aggression: 0.95, influence: 0.4, reading: 0.9, flexibility: 0.85, endgame: 0.7, opening: 0.7 }
  },
  {
    id: 'choi',
    name: '崔哲瀚',
    nameEn: 'Choi Cheolhan',
    era: '1985-present',
    title: '毒蛇',
    description: '以毒辣的攻击和精准的计算著称。擅长在复杂局面中制造混乱并取胜。',
    avatar: '🐍',
    traits: ['毒蛇攻击', '精准计算', '混乱制造', '胜负师'],
    style: { aggression: 0.92, influence: 0.35, reading: 0.93, flexibility: 0.7, endgame: 0.75, opening: 0.65 }
  },
  {
    id: 'kimji',
    name: '金志锡',
    nameEn: 'Kim Jiseok',
    era: '1989-present',
    title: '皇太子',
    description: '以全面的棋风和出色的大局观著称。韩国围棋中生代代表人物。',
    avatar: '👑',
    traits: ['全面均衡', '大局观', '中盘强', '稳定发挥'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.9, flexibility: 0.8, endgame: 0.85, opening: 0.85 }
  },
  {
    id: 'shin',
    name: '申真谞',
    nameEn: 'Shin Jinseo',
    era: '2000-present',
    title: '申工智能',
    description: '当代韩国最强棋手，被称为「申工智能」。棋风极其精准，近乎AI的完美。',
    avatar: '🤖',
    traits: ['AI级精准', '计算深', '全面完美', '年轻王者'],
    style: { aggression: 0.6, influence: 0.6, reading: 0.98, flexibility: 0.9, endgame: 0.95, opening: 0.92 }
  },
  {
    id: 'chou',
    name: '申旻埈',
    nameEn: 'Shin Minjun',
    era: '1999-present',
    title: '大申',
    description: '以强厚的棋风和出色的持久战能力著称。LG杯世界冠军。',
    avatar: '🛡️',
    traits: ['厚实行棋', '持久战', '世界冠军', '大器晚成'],
    style: { aggression: 0.45, influence: 0.65, reading: 0.88, flexibility: 0.7, endgame: 0.85, opening: 0.8 }
  },
  // 中国
  {
    id: 'gu',
    name: '顾水如',
    nameEn: 'Gu Shuiru',
    era: '1890s-1950s',
    title: '先驱',
    description: '中国现代围棋先驱之一，对围棋在中国的普及和发展做出了重要贡献。',
    avatar: '📜',
    traits: ['先驱者', '普及推广', '古典基础', '开拓者'],
    style: { aggression: 0.4, influence: 0.5, reading: 0.75, flexibility: 0.6, endgame: 0.7, opening: 0.7 }
  },
  {
    id: 'liu',
    name: '刘棣怀',
    nameEn: 'Liu Dihuai',
    era: '1890s-1950s',
    title: '南刘',
    description: '与过惕生并称「南刘北过」，中国现代围棋奠基人之一。',
    avatar: '🏛️',
    traits: ['南刘北过', '奠基人', '传统风格', '稳健扎实'],
    style: { aggression: 0.35, influence: 0.45, reading: 0.8, flexibility: 0.55, endgame: 0.75, opening: 0.7 }
  },
  {
    id: 'chenz',
    name: '陈祖德',
    nameEn: 'Chen Zude',
    era: '1944-2012',
    title: '开拓者',
    description: '中国围棋现代开拓者，首位战胜日本九段的中国棋手。推动了中国围棋的职业化。',
    avatar: '⚔️',
    traits: ['开拓者', '击败日本九段', '职业化推动', '顽强斗志'],
    style: { aggression: 0.65, influence: 0.5, reading: 0.85, flexibility: 0.65, endgame: 0.75, opening: 0.75 }
  },
  {
    id: 'nie',
    name: '聂卫平',
    nameEn: 'Nie Weiping',
    era: '1952-present',
    title: '棋圣',
    description: '中日围棋擂台赛英雄，以大局观和气势著称。棋风厚实有力，布局宏大。',
    avatar: '🏛️',
    traits: ['大局观', '厚实有力', '布局宏大', '擂台英雄'],
    style: { aggression: 0.55, influence: 0.7, reading: 0.8, flexibility: 0.6, endgame: 0.7, opening: 0.75 }
  },
  {
    id: 'ma',
    name: '马晓春',
    nameEn: 'Ma Xiaochun',
    era: '1964-present',
    title: '妖刀',
    description: '以轻灵飘逸的棋风著称，被称为「妖刀」。中国首位围棋世界冠军。',
    avatar: '🔪',
    traits: ['轻灵飘逸', '妖刀', '世界冠军', '妙手连发'],
    style: { aggression: 0.7, influence: 0.55, reading: 0.88, flexibility: 0.9, endgame: 0.8, opening: 0.85 }
  },
  {
    id: 'changh',
    name: '常昊',
    nameEn: 'Chang Hao',
    era: '1976-present',
    title: '韧圣',
    description: '以坚韧不拔的意志和均衡的棋风著称。攻守兼备，擅长持久战。',
    avatar: '🪨',
    traits: ['坚韧不拔', '攻守兼备', '均衡棋风', '持久战'],
    style: { aggression: 0.45, influence: 0.5, reading: 0.85, flexibility: 0.7, endgame: 0.8, opening: 0.7 }
  },
  {
    id: 'guo',
    name: '古力',
    nameEn: 'Gu Li',
    era: '1983-present',
    title: '力王',
    description: '以强力的攻击和激烈的战斗著称。中国围棋力战派代表，多次获得世界冠军。',
    avatar: '⚔️',
    traits: ['强力攻击', '力战派', '世界冠军', '激烈战斗'],
    style: { aggression: 0.92, influence: 0.4, reading: 0.9, flexibility: 0.75, endgame: 0.8, opening: 0.75 }
  },
  {
    id: 'kew',
    name: '柯洁',
    nameEn: 'Ke Jie',
    era: '1997-present',
    title: '八冠王',
    description: '当代最强棋手之一，棋风全面多变。能攻能守，布局创新，官子精准。',
    avatar: '👑',
    traits: ['全面多变', '布局创新', '攻守兼备', '年轻气盛'],
    style: { aggression: 0.7, influence: 0.55, reading: 0.9, flexibility: 0.85, endgame: 0.85, opening: 0.85 }
  },
  {
    id: 'dang',
    name: '党毅飞',
    nameEn: 'Dang Yifei',
    era: '1994-present',
    title: '世界冠军',
    description: '以全面的棋风和出色的大局观著称。LG杯世界冠军，中国围棋中生代代表。',
    avatar: '🏆',
    traits: ['全面均衡', '大局观', '世界冠军', '稳定'],
    style: { aggression: 0.5, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.85, opening: 0.8 }
  },
  {
    id: 'yang',
    name: '杨鼎新',
    nameEn: 'Yang Dingxin',
    era: '1998-present',
    title: '天元',
    description: '以精准的计算和出色的大局观著称。多次获得国内头衔，中国围棋新生代领军人物。',
    avatar: '⭐',
    traits: ['精准计算', '大局观', '天元', '新生代'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.92, flexibility: 0.8, endgame: 0.88, opening: 0.85 }
  },
  {
    id: 'ding',
    name: '丁浩',
    nameEn: 'Ding Hao',
    era: '2000-present',
    title: '三星杯冠军',
    description: '以强厚的棋风和出色的持久战能力著称。三星杯世界冠军，中国围棋新生代代表。',
    avatar: '🏆',
    traits: ['厚实行棋', '持久战', '世界冠军', '新生代'],
    style: { aggression: 0.45, influence: 0.6, reading: 0.9, flexibility: 0.75, endgame: 0.88, opening: 0.82 }
  },
  // 中国台湾
  {
    id: 'linch',
    name: '林海峰',
    nameEn: 'Lin Haifeng',
    era: '1942-present',
    title: '二枚腰',
    description: '台湾出身的日本超一流棋手，以顽强的韧性和厚实行棋著称。多次获得名人头衔。',
    avatar: '🏔️',
    traits: ['二枚腰', '顽强韧性', '厚实行棋', '持久战'],
    style: { aggression: 0.4, influence: 0.6, reading: 0.9, flexibility: 0.65, endgame: 0.85, opening: 0.75 }
  },
  {
    id: 'wangy',
    name: '王立诚',
    nameEn: 'Wang Licheng',
    era: '1958-present',
    title: '王座',
    description: '台湾出身的日本超一流棋手，以强力的攻击和精准的计算著称。多次获得王座头衔。',
    avatar: '👑',
    traits: ['强力攻击', '精准计算', '王座', '台湾棋手'],
    style: { aggression: 0.8, influence: 0.4, reading: 0.9, flexibility: 0.7, endgame: 0.8, opening: 0.75 }
  },
  {
    id: 'xuy',
    name: '许皓鋐',
    nameEn: 'Hsu Hao-hung',
    era: '2001-present',
    title: '亚运冠军',
    description: '台湾围棋新生代领军人物，杭州亚运会围棋冠军。棋风全面，潜力巨大。',
    avatar: '🥇',
    traits: ['亚运冠军', '全面均衡', '新生代', '潜力巨大'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.82, opening: 0.8 }
  },
  // 国际
  {
    id: 'fan',
    name: '范廷钰',
    nameEn: 'Fan Tingyu',
    era: '1996-present',
    title: '应氏杯冠军',
    description: '以沉稳扎实的棋风著称，16岁即获得应氏杯世界冠军。棋风类似李昌镐。',
    avatar: '🏆',
    traits: ['沉稳扎实', '少年冠军', '应氏杯', '石佛风格'],
    style: { aggression: 0.3, influence: 0.4, reading: 0.92, flexibility: 0.55, endgame: 0.92, opening: 0.75 }
  },
  {
    id: 'mi',
    name: '芈昱廷',
    nameEn: 'Mi Yuting',
    era: '1996-present',
    title: '梦百合杯冠军',
    description: '以天马行空的想象力和强力的攻击著称。被称为「芈氏飞刀」创造者。',
    avatar: '🔪',
    traits: ['想象力', '强力攻击', '芈氏飞刀', '世界冠军'],
    style: { aggression: 0.85, influence: 0.5, reading: 0.9, flexibility: 0.88, endgame: 0.78, opening: 0.85 }
  },
  {
    id: 'liq',
    name: '李轩豪',
    nameEn: 'Li Xuanhao',
    era: '1995-present',
    title: '春兰杯冠军',
    description: '以全面的棋风和出色的AI吻合度著称。春兰杯世界冠军，中国围棋顶尖棋手。',
    avatar: '🏆',
    traits: ['AI吻合度', '全面均衡', '世界冠军', '精准'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.93, flexibility: 0.85, endgame: 0.9, opening: 0.88 }
  },
  {
    id: 'xie',
    name: '谢科',
    nameEn: 'Xie Ke',
    era: '2000-present',
    title: '梦百合杯亚军',
    description: '以强力的攻击和精准的计算著称。中国围棋新生代代表棋手。',
    avatar: '⚔️',
    traits: ['强力攻击', '精准计算', '新生代', '潜力'],
    style: { aggression: 0.8, influence: 0.45, reading: 0.88, flexibility: 0.75, endgame: 0.8, opening: 0.78 }
  },
  {
    id: 'tuo',
    name: '屠晓宇',
    nameEn: 'Tu Xiaoyu',
    era: '2003-present',
    title: '新人王',
    description: '中国围棋新生代棋手，以全面的棋风和出色的计算能力著称。',
    avatar: '⭐',
    traits: ['全面均衡', '计算能力', '新生代', '潜力'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.85, opening: 0.82 }
  },
  {
    id: 'byun',
    name: '卞相壹',
    nameEn: 'Byun Sang-il',
    era: '1997-present',
    title: 'LG杯冠军',
    description: '韩国围棋顶尖棋手，以全面的棋风和出色的持久战能力著称。LG杯世界冠军。',
    avatar: '🏆',
    traits: ['全面均衡', '持久战', '世界冠军', 'LG杯'],
    style: { aggression: 0.5, influence: 0.55, reading: 0.9, flexibility: 0.8, endgame: 0.88, opening: 0.82 }
  },
  {
    id: 'parkj',
    name: '朴键昊',
    nameEn: 'Park Jaekeun',
    era: '2000-present',
    title: '新锐',
    description: '韩国围棋新生代棋手，以强力的攻击和精准的计算著称。',
    avatar: '⚔️',
    traits: ['强力攻击', '精准计算', '新生代', '韩国新锐'],
    style: { aggression: 0.82, influence: 0.4, reading: 0.88, flexibility: 0.75, endgame: 0.8, opening: 0.78 }
  },
  {
    id: 'won',
    name: '元晟溱',
    nameEn: 'Won Seong-jin',
    era: '1985-present',
    title: '官子专家',
    description: '韩国围棋棋手，以出色的官子功夫和精准的计算著称。',
    avatar: '🎯',
    traits: ['官子专家', '精准计算', '稳定', '韩国棋手'],
    style: { aggression: 0.4, influence: 0.45, reading: 0.9, flexibility: 0.65, endgame: 0.95, opening: 0.75 }
  },
  {
    id: 'an',
    name: '安国铉',
    nameEn: 'An Kukhyun',
    era: '1997-present',
    title: '新锐',
    description: '韩国围棋新生代棋手，以全面的棋风和出色的计算能力著称。',
    avatar: '⭐',
    traits: ['全面均衡', '计算能力', '新生代', '韩国新锐'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.85, opening: 0.82 }
  },
  // 欧洲/美国
  {
    id: 'redmond',
    name: '迈克尔·雷德蒙',
    nameEn: 'Michael Redmond',
    era: '1963-present',
    title: '九段',
    description: '美国出生的日本职业九段棋手，西方世界段位最高的围棋棋手。',
    avatar: '🌎',
    traits: ['西方九段', '日本职业', '跨文化', '围棋推广'],
    style: { aggression: 0.5, influence: 0.5, reading: 0.85, flexibility: 0.75, endgame: 0.8, opening: 0.8 }
  },
  {
    id: 'artem',
    name: '阿尔乔姆·卡恰诺夫',
    nameEn: 'Artem Kachanovsky',
    era: '1992-present',
    title: '欧洲冠军',
    description: '乌克兰职业棋手，多次获得欧洲围棋锦标赛冠军。欧洲最强棋手之一。',
    avatar: '🌍',
    traits: ['欧洲冠军', '乌克兰', '欧洲最强', '国际棋手'],
    style: { aggression: 0.55, influence: 0.5, reading: 0.85, flexibility: 0.75, endgame: 0.8, opening: 0.78 }
  },
  {
    id: 'ilya',
    name: '伊利亚·什克辛',
    nameEn: 'Ilya Shikshin',
    era: '1990-present',
    title: '欧洲冠军',
    description: '俄罗斯职业棋手，多次获得欧洲围棋锦标赛冠军。欧洲顶尖棋手之一。',
    avatar: '🌍',
    traits: ['欧洲冠军', '俄罗斯', '欧洲顶尖', '国际棋手'],
    style: { aggression: 0.6, influence: 0.55, reading: 0.85, flexibility: 0.8, endgame: 0.82, opening: 0.8 }
  },
  {
    id: 'mateusz',
    name: '马特乌什·苏尔玛',
    nameEn: 'Mateusz Surma',
    era: '1991-present',
    title: '欧洲冠军',
    description: '波兰职业棋手，多次获得欧洲围棋锦标赛冠军。欧洲顶尖棋手之一。',
    avatar: '🌍',
    traits: ['欧洲冠军', '波兰', '欧洲顶尖', '国际棋手'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.85, flexibility: 0.78, endgame: 0.82, opening: 0.8 }
  },
  {
    id: 'pavol',
    name: '帕沃尔·利兹',
    nameEn: 'Pavol Lisy',
    era: '1994-present',
    title: '欧洲冠军',
    description: '斯洛伐克职业棋手，欧洲围棋锦标赛冠军。欧洲顶尖棋手之一。',
    avatar: '🌍',
    traits: ['欧洲冠军', '斯洛伐克', '欧洲顶尖', '国际棋手'],
    style: { aggression: 0.5, influence: 0.5, reading: 0.85, flexibility: 0.75, endgame: 0.8, opening: 0.78 }
  },
  // 女性棋手
  {
    id: 'ruyi',
    name: '芮乃伟',
    nameEn: 'Rui Naiwei',
    era: '1963-present',
    title: '世界最强女棋手',
    description: '世界围棋史上最杰出的女棋手，曾击败多位男子顶尖棋手。棋风全面，战斗力强。',
    avatar: '👑',
    traits: ['世界最强女棋手', '击败男棋手', '全面', '战斗力强'],
    style: { aggression: 0.65, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.85, opening: 0.82 }
  },
  {
    id: 'feng',
    name: '丰云',
    nameEn: 'Feng Yun',
    era: '1966-present',
    title: '九段',
    description: '中国围棋职业九段女棋手，以全面的棋风和出色的大局观著称。',
    avatar: '⭐',
    traits: ['九段女棋手', '全面均衡', '大局观', '中国女棋手'],
    style: { aggression: 0.5, influence: 0.55, reading: 0.85, flexibility: 0.75, endgame: 0.85, opening: 0.8 }
  },
  {
    id: 'choiuj',
    name: '崔精',
    nameEn: 'Choi Jeong',
    era: '1996-present',
    title: '韩国最强女棋手',
    description: '韩国围棋史上最杰出的女棋手，多次在男女混合比赛中取得佳绩。棋风全面，计算精准。',
    avatar: '👑',
    traits: ['韩国最强女棋手', '计算精准', '全面', '男女混合赛'],
    style: { aggression: 0.6, influence: 0.55, reading: 0.88, flexibility: 0.82, endgame: 0.85, opening: 0.82 }
  },
  {
    id: 'yuka',
    name: '上野爱咲美',
    nameEn: 'Ueno Asami',
    era: '2001-present',
    title: '日本最强女棋手',
    description: '日本围棋新生代女棋手，以强力的攻击和出色的战斗力著称。日本女流本因坊。',
    avatar: '⭐',
    traits: ['日本最强女棋手', '强力攻击', '女流本因坊', '新生代'],
    style: { aggression: 0.75, influence: 0.5, reading: 0.85, flexibility: 0.78, endgame: 0.8, opening: 0.8 }
  },
  {
    id: 'zhou',
    name: '周泓余',
    nameEn: 'Zhou Hongyu',
    era: '2002-present',
    title: '中国最强女棋手',
    description: '中国围棋新生代女棋手，以全面的棋风和出色的计算能力著称。中国女子围棋领军人物。',
    avatar: '👑',
    traits: ['中国最强女棋手', '全面均衡', '计算能力', '新生代'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.85, opening: 0.82 }
  },
  // 传奇AI
  {
    id: 'alphazero',
    name: 'AlphaZero',
    nameEn: 'AlphaZero',
    era: '2017-present',
    title: '通用AI',
    description: 'DeepMind开发的通用强化学习AI，通过自我对弈从零学会围棋。棋风超越人类理解。',
    avatar: '🧠',
    traits: ['自我学习', '通用AI', '超越人类', '革新性'],
    style: { aggression: 0.6, influence: 0.65, reading: 1.0, flexibility: 1.0, endgame: 0.98, opening: 0.95 }
  },
  {
    id: 'kata',
    name: 'KataGo',
    nameEn: 'KataGo',
    era: '2019-present',
    title: '开源最强',
    description: '开源围棋AI中最强的程序之一，以精准的全盘判断和出色的收官著称。',
    avatar: '💻',
    traits: ['开源', '全盘判断', '精准收官', '社区驱动'],
    style: { aggression: 0.55, influence: 0.6, reading: 0.98, flexibility: 0.95, endgame: 0.98, opening: 0.92 }
  },
  {
    id: 'leela',
    name: 'Leela Zero',
    nameEn: 'Leela Zero',
    era: '2017-present',
    title: '开源先驱',
    description: '基于AlphaGo Zero论文实现的开源围棋AI。社区训练的分布式AI项目。',
    avatar: '💻',
    traits: ['开源', '分布式训练', '社区项目', 'AlphaGo风格'],
    style: { aggression: 0.55, influence: 0.6, reading: 0.95, flexibility: 0.9, endgame: 0.95, opening: 0.9 }
  },
  {
    id: '绝艺',
    name: '绝艺',
    nameEn: 'Jueyi',
    era: '2016-present',
    title: '腾讯AI',
    description: '腾讯开发的围棋AI，以强力的中盘战斗和精准的形势判断著称。',
    avatar: '🐧',
    traits: ['腾讯AI', '中盘战斗', '形势判断', '中国AI'],
    style: { aggression: 0.65, influence: 0.6, reading: 0.96, flexibility: 0.9, endgame: 0.95, opening: 0.9 }
  },
  {
    id: '星阵',
    name: '星阵',
    nameEn: 'Golaxy',
    era: '2018-present',
    title: '中国AI',
    description: '中国开发的围棋AI，以出色的全局规划和创新的布局著称。',
    avatar: '⭐',
    traits: ['中国AI', '全局规划', '创新布局', '星阵'],
    style: { aggression: 0.6, influence: 0.65, reading: 0.95, flexibility: 0.92, endgame: 0.94, opening: 0.93 }
  },
  {
    id: 'zen',
    name: 'Zen',
    nameEn: 'Zen',
    era: '2009-present',
    title: '日本AI先驱',
    description: '日本开发的围棋AI先驱，在深度学习时代之前最强的围棋程序之一。',
    avatar: '🧘',
    traits: ['日本AI', '先驱', '传统AI', '蒙特卡洛'],
    style: { aggression: 0.5, influence: 0.5, reading: 0.85, flexibility: 0.7, endgame: 0.85, opening: 0.8 }
  },
  // 古代中国
  {
    id: 'huang',
    name: '黄龙士',
    nameEn: 'Huang Longshi',
    era: '1651-1691',
    title: '棋圣',
    description: '清代围棋四大家之首，以深远的大局观和精妙的手段著称。',
    avatar: '🐉',
    traits: ['清代棋圣', '大局观', '精妙手段', '四大家之首'],
    style: { aggression: 0.55, influence: 0.6, reading: 0.92, flexibility: 0.75, endgame: 0.85, opening: 0.88 }
  },
  {
    id: 'fanxi',
    name: '范西屏',
    nameEn: 'Fan Xiping',
    era: '1709-1769',
    title: '棋圣',
    description: '清代围棋四大家之一，以出神入化的手段和深远的大局观著称。',
    avatar: '📜',
    traits: ['清代棋圣', '出神入化', '大局观', '四大家'],
    style: { aggression: 0.6, influence: 0.55, reading: 0.9, flexibility: 0.8, endgame: 0.85, opening: 0.88 }
  },
  {
    id: 'shi',
    name: '施襄夏',
    nameEn: 'Shi Xiangxia',
    era: '1710-1771',
    title: '棋圣',
    description: '清代围棋四大家之一，与范西屏并称。以稳健的棋风和深厚的功力著称。',
    avatar: '📜',
    traits: ['清代棋圣', '稳健', '深厚功力', '四大家'],
    style: { aggression: 0.45, influence: 0.55, reading: 0.9, flexibility: 0.7, endgame: 0.88, opening: 0.85 }
  },
  {
    id: 'cheng',
    name: '程兰如',
    nameEn: 'Cheng Lanru',
    era: '1690-1765',
    title: '棋圣',
    description: '清代围棋四大家之一，以精妙的手段和出色的计算著称。',
    avatar: '📜',
    traits: ['清代棋圣', '精妙手段', '计算', '四大家'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.9, flexibility: 0.75, endgame: 0.85, opening: 0.85 }
  },
  // 其他传奇
  {
    id: 'hashimoto',
    name: '桥本宇太郎',
    nameEn: 'Hashimoto Utaro',
    era: '1907-1994',
    title: '关西棋院之父',
    description: '日本围棋巨匠，关西棋院的创立者。以独特的关西风格和创新精神著称。',
    avatar: '⛩️',
    traits: ['关西棋院', '创新精神', '关西风格', '围棋巨匠'],
    style: { aggression: 0.55, influence: 0.6, reading: 0.88, flexibility: 0.8, endgame: 0.82, opening: 0.85 }
  },
  {
    id: 'go',
    name: '吴清源',
    nameEn: 'Go Seigen',
    era: '1914-2014',
    title: '昭和棋圣',
    description: '革新布局理论，开创「新布石」时代。棋风自由奔放，不拘一格，追求棋盘上的和谐。',
    avatar: '🏔️',
    traits: ['新布石', '自由奔放', '均衡感', '全局和谐'],
    style: { aggression: 0.5, influence: 0.6, reading: 0.9, flexibility: 0.95, endgame: 0.8, opening: 0.95 }
  },
  {
    id: 'ogawa',
    name: '大竹英雄',
    nameEn: 'Otake Hideo',
    era: '1942-present',
    title: '美学棋士',
    description: '以追求棋形美感和自然流棋风著称。日本围棋美学派的代表。',
    avatar: '🎨',
    traits: ['棋形美学', '自然流', '美学棋士', '日本代表'],
    style: { aggression: 0.45, influence: 0.6, reading: 0.88, flexibility: 0.85, endgame: 0.85, opening: 0.88 }
  },
  {
    id: 'kato',
    name: '加藤正夫',
    nameEn: 'Kato Masao',
    era: '1947-2004',
    title: '天煞星',
    description: '以强力的攻击和凌厉的杀棋著称。被称为「天煞星」，是日本力战派的代表。',
    avatar: '⭐',
    traits: ['天煞星', '强力攻击', '凌厉杀棋', '力战派'],
    style: { aggression: 0.95, influence: 0.3, reading: 0.92, flexibility: 0.6, endgame: 0.8, opening: 0.7 }
  },
  {
    id: 'takagi',
    name: '高尾绅路',
    nameEn: 'Takao Shinji',
    era: '1976-present',
    title: '本因坊',
    description: '以精准的计算和全面的棋风著称。多次获得本因坊头衔。',
    avatar: '🏆',
    traits: ['精准计算', '全面均衡', '本因坊', '日本棋手'],
    style: { aggression: 0.5, influence: 0.55, reading: 0.9, flexibility: 0.8, endgame: 0.88, opening: 0.85 }
  },
  {
    id: 'yamashita',
    name: '山下敬吾',
    nameEn: 'Yamashita Keigo',
    era: '1978-present',
    title: '棋圣',
    description: '以强力的攻击和出色的中盘战著称。多次获得棋圣头衔。',
    avatar: '⚔️',
    traits: ['强力攻击', '中盘战', '棋圣', '日本棋手'],
    style: { aggression: 0.8, influence: 0.45, reading: 0.88, flexibility: 0.75, endgame: 0.82, opening: 0.78 }
  },
  {
    id: 'murakawa',
    name: '村川大介',
    nameEn: 'Murakawa Daisuke',
    era: '1990-present',
    title: '十段',
    description: '以全面的棋风和出色的大局观著称。日本围棋中生代代表。',
    avatar: '🏆',
    traits: ['全面均衡', '大局观', '十段', '日本棋手'],
    style: { aggression: 0.55, influence: 0.55, reading: 0.88, flexibility: 0.8, endgame: 0.85, opening: 0.82 }
  },
  {
    id: 'shibano',
    name: '芝野虎丸',
    nameEn: 'Shibano Toramaru',
    era: '1999-present',
    title: '名人',
    description: '以强力的攻击和出色的中盘战著称。日本围棋新生代领军人物。',
    avatar: '🐯',
    traits: ['强力攻击', '中盘战', '名人', '新生代'],
    style: { aggression: 0.75, influence: 0.5, reading: 0.88, flexibility: 0.78, endgame: 0.82, opening: 0.8 }
  },
  {
    id: 'ichiriki',
    name: '一力辽',
    nameEn: 'Ichiriki Ryo',
    era: '1997-present',
    title: '棋圣',
    description: '以全面的棋风和出色的大局观著称。日本围棋新生代领军人物。',
    avatar: '⭐',
    traits: ['全面均衡', '大局观', '棋圣', '新生代'],
    style: { aggression: 0.55, influence: 0.6, reading: 0.9, flexibility: 0.82, endgame: 0.88, opening: 0.85 }
  },
  // 江户围棋四哲 / 中国历史名将
  {
    id: 'jowa',
    name: '本因坊丈和',
    nameEn: 'Honinbo Jowa',
    era: '1787-1847',
    title: '棋圣',
    description: '江户时代第十四世本因坊，被称为「后圣」。以厚实的棋风和精准的计算著称，确立了近代围棋的技术体系。',
    avatar: '🧱',
    traits: ['后圣', '厚实棋风', '精准计算', '技术体系'],
    style: { aggression: 0.5, influence: 0.6, reading: 0.95, flexibility: 0.55, endgame: 0.85, opening: 0.8 }
  },
  {
    id: 'wangjx',
    name: '王积薪',
    nameEn: 'Wang Jixin',
    era: '唐开元',
    title: '棋待诏',
    description: '唐代围棋第一国手，翰林院棋待诏。《围棋十诀》相传出自其手，奠定了东亚围棋的战略思想。',
    avatar: '📜',
    traits: ['唐代国手', '围棋十诀', '战略思想', '棋待诏'],
    style: { aggression: 0.45, influence: 0.55, reading: 0.95, flexibility: 0.7, endgame: 0.8, opening: 0.85 }
  },
  {
    id: 'gushy',
    name: '顾师言',
    nameEn: 'Gu Shiyan',
    era: '唐大中',
    title: '棋待诏',
    description: '晚唐国手，以「一子解双征」的妙手闻名于世，是围棋史上最著名的传奇棋局之一。',
    avatar: '🎯',
    traits: ['一子解双征', '唐代国手', '妙手', '传奇棋局'],
    style: { aggression: 0.65, influence: 0.5, reading: 0.92, flexibility: 0.75, endgame: 0.78, opening: 0.8 }
  },
  {
    id: 'liuzf',
    name: '刘仲甫',
    nameEn: 'Liu Zhongfu',
    era: '北宋',
    title: '棋待诏',
    description: '北宋围棋第一国手，翰林院棋待诏。著有《棋诀》四篇，与唐代王积薪并称古代棋艺双璧。',
    avatar: '🏯',
    traits: ['北宋国手', '棋诀', '古代双璧', '棋待诏'],
    style: { aggression: 0.5, influence: 0.55, reading: 0.9, flexibility: 0.65, endgame: 0.85, opening: 0.82 }
  },
  {
    id: 'guotx',
    name: '过惕生',
    nameEn: 'Guo Tisheng',
    era: '1900s-1980s',
    title: '北过',
    description: '与刘棣怀并称「南刘北过」的中国现代围棋奠基人之一，棋风扎实厚重，培养了大批国手。',
    avatar: '🏛️',
    traits: ['南刘北过', '奠基人', '扎实厚重', '围棋教育家'],
    style: { aggression: 0.35, influence: 0.5, reading: 0.85, flexibility: 0.55, endgame: 0.8, opening: 0.75 }
  },
]

const seenIds = new Set<string>()
const seenNames = new Set<string>()
export const PLAYER_STYLES: PlayerStyle[] = RAW_PLAYER_STYLES.filter((p) => {
  const id = p.id.trim()
  const name = p.name.trim()
  // Dedupe by both id and (normalized) name: several masters were
  // entered twice under different ids (e.g. 吴清源 wqy/go,
  // 李昌镐 lch/leech, 李世石 lss/lees, 曹薰铉 chx/choh,
  // 林海峰 rinsai/linch). Keep the first canonical entry.
  if (seenIds.has(id)) return false
  if (seenNames.has(name)) return false
  seenIds.add(id)
  seenNames.add(name)
  return true
})

/* ── 棋手开局原型（参考真实棋谱 / 棋史记载的招牌布局）──
 * 让对弈时棋手走出"招牌开局"，呈现真实棋手的思路，
 * 而非仅抽象的 6 维风格参数。 */

export type OpeningArchetype =
  | 'shusaku'      // 秀策流：对角小目，坚实
  | 'takemiya'     // 宇宙流：三连星 / 中国流，中腹
  | 'go-seigen'    // 新布局：三三 + 星位混搭
  | 'kobayashi'    // 小林流：低中国流，坚实实地
  | 'lee-changho'  // 实利稳健：错小目，官子
  | 'modern-ai'     // 现代 AI：星小目 / 双飞燕
  | 'aggressive'    // 力战：星位攻击型
  | 'classic'       // 古典：小目
  | 'chinese'       // 中国流：星 + 边星（四线）+ 小目
  | 'sanrensei'     // 三连星：三星连珠，气势流
  | 'shin-fuseki'   // 新布局（吴清源/木谷）：三三 + 星混搭
  | 'mukai-komoku'  // 向小目：对角相向小目
  | 'mini-chinese'   // 迷你中国流：星 + 边星紧凑型

export const AI_IDS = new Set([
  'alphago', 'alphazero', 'kata', 'leela', '绝艺', '星阵', 'zen',
])

/**
 * 依据棋手的 title / traits / name / style 推断其开局原型，
 * 使 MasterAI 在布局阶段优先落"招牌点"。
 */
export function getArchetype(p: PlayerStyle): OpeningArchetype {
  const title = p.title || ''
  const traits = (p.traits || []).join(' ')
  const name = p.name + p.nameEn

  if (AI_IDS.has(p.id) || title.includes('AI')) return 'modern-ai'
  if (name.includes('武宫') || title.includes('宇宙流') || traits.includes('宇宙流')) return 'sanrensei'
  if (name.includes('秀策') || title.includes('秀策流')) return 'shusaku'
  if (
    name.includes('吴清源') || name.includes('木谷') ||
    title.includes('新布') || traits.includes('新布石') || traits.includes('新布局')
  ) return 'shin-fuseki'
  if (name.includes('小林') || title.includes('小林流')) return 'kobayashi'
  if (name.includes('聂卫平') || name.includes('曹薰铉') || name.includes('曹薰鉉') || traits.includes('布局宏大'))
    return 'chinese'
  if (name.includes('柯洁') || name.includes('朴廷桓') || name.includes('申真谞') || name.includes('朴键昊'))
    return 'mini-chinese'
  if (name.includes('道策') || name.includes('丈和') || name.includes('黄龙士') || title.includes('棋圣'))
    return 'mukai-komoku'
  if (
    name.includes('李昌镐') || title.includes('石佛') || traits.includes('官子精准')
  ) return 'lee-changho'
  if (p.style.aggression >= 0.8) return 'aggressive'
  if (p.style.endgame >= 0.9 || (p.style.aggression <= 0.4 && p.style.influence <= 0.5)) return 'lee-changho'
  if (p.style.influence >= 0.7 && p.style.aggression < 0.7) return 'takemiya'
  return 'classic'
}

/** 各原型的招牌开局点（19 路原型坐标，0-indexed，x 左→右、y 下→上）。 */
const SHAPES: Record<OpeningArchetype, { x: number; y: number }[]> = {
  // 对角小目（秀策流核心）
  shusaku: [
    { x: 3, y: 15 }, { x: 15, y: 3 }, { x: 3, y: 3 },
  ],
  // 三连星 / 中国流（宇宙流）
  takemiya: [
    { x: 3, y: 15 }, { x: 3, y: 11 }, { x: 3, y: 7 }, { x: 15, y: 3 },
  ],
  // 三三 + 星（新布局）
  'go-seigen': [
    { x: 2, y: 2 }, { x: 3, y: 3 }, { x: 15, y: 15 }, { x: 15, y: 3 },
  ],
  // 低中国流（小林流，坚实）
  kobayashi: [
    { x: 3, y: 15 }, { x: 15, y: 3 }, { x: 9, y: 13 },
  ],
  // 错小目（李昌镐实利）
  'lee-changho': [
    { x: 3, y: 15 }, { x: 15, y: 4 }, { x: 3, y: 3 },
  ],
  // 星小目 / 双飞燕（现代 AI）
  'modern-ai': [
    { x: 3, y: 15 }, { x: 15, y: 3 }, { x: 3, y: 3 }, { x: 15, y: 15 },
  ],
  // 星位（力战）
  aggressive: [
    { x: 3, y: 3 }, { x: 15, y: 15 }, { x: 2, y: 2 }, { x: 15, y: 3 },
  ],
  // 小目（古典）
  classic: [
    { x: 3, y: 15 }, { x: 15, y: 3 },
  ],
  // 中国流：星 + 边星（四线）+ 小目，构成经典"中国流"阵型
  chinese: [
    { x: 3, y: 3 }, { x: 9, y: 3 }, { x: 3, y: 2 }, { x: 15, y: 15 },
  ],
  // 三连星：三星连珠，气势流布局
  sanrensei: [
    { x: 3, y: 3 }, { x: 3, y: 7 }, { x: 3, y: 11 }, { x: 15, y: 3 },
  ],
  // 新布局（吴清源/木谷实）：三三 + 星位混搭，打破传统小目垄断
  'shin-fuseki': [
    { x: 2, y: 2 }, { x: 3, y: 3 }, { x: 15, y: 15 }, { x: 15, y: 3 },
  ],
  // 向小目：对角相向小目（一为 3-4，一为 4-3）
  'mukai-komoku': [
    { x: 3, y: 2 }, { x: 15, y: 16 }, { x: 2, y: 3 },
  ],
  // 迷你中国流：紧凑型星 + 边星 + 相邻小目
  'mini-chinese': [
    { x: 3, y: 3 }, { x: 9, y: 3 }, { x: 9, y: 2 }, { x: 15, y: 15 },
  ],
}

/**
 * 生成该原型在当前棋盘上、AI 执 color 时的偏好开局点。
 * 执白时对所有点做对角镜像（白布局是黑的镜像）。
 */
export function getPreferredOpeningPoints(
  arch: OpeningArchetype,
  size: number,
  color: Player,
): { x: number; y: number }[] {
  const base = SHAPES[arch] || SHAPES.classic
  const mirror = color === 'white'
  const scale = (n: number) => Math.round((n * (size - 1)) / 18)
  return base.map(({ x, y }) => {
    let px = scale(x)
    let py = scale(y)
    if (mirror) {
      px = size - 1 - px
      py = size - 1 - py
    }
    return { x: px, y: py }
  })
}

/**
 * Style-based AI that adapts its play according to a player profile.
 */
export class StyleBasedAI {
  private boardSize: number
  private style: PlayerStyle['style']

  constructor(boardSize: number, style: PlayerStyle['style']) {
    this.boardSize = boardSize
    this.style = style
  }

  pickMove(board: CellValue[][], color: Player, koPoint: Point | null): Point | null {
    const rules = new GoRules(this.boardSize)
    rules.restoreBoard(board.map(r => [...r]), koPoint)

    const candidates: Array<{ x: number; y: number; score: number }> = []

    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (rules.isValidMove(x, y, color)) {
          const score = this.evaluateMove(board, x, y, color, koPoint)
          candidates.push({ x, y, score })
        }
      }
    }

    if (candidates.length === 0) return null

    candidates.sort((a, b) => b.score - a.score)

    // Style determines how deterministic vs random the pick is
    // High reading = more deterministic, high flexibility = more random
    const determinism = (this.style.reading + (1 - this.style.flexibility)) / 2
    const topN = determinism > 0.8 ? 3 : determinism > 0.5 ? 5 : 8
    const topCandidates = candidates.slice(0, Math.min(topN, candidates.length))

    // Weighted random
    const weights = topCandidates.map((c, i) => {
      const base = Math.pow(0.6, i)
      // High reading → prefer best move more
      return base * (0.5 + determinism * 0.5)
    })
    const totalWeight = weights.reduce((a, b) => a + b, 0)
    let rand = Math.random() * totalWeight

    for (let i = 0; i < topCandidates.length; i++) {
      rand -= weights[i]
      if (rand <= 0) {
        return { x: topCandidates[i].x, y: topCandidates[i].y }
      }
    }

    return { x: topCandidates[0].x, y: topCandidates[0].y }
  }

  // Public so MasterAI (in mcts-ai) can re-rank MCTS candidates by style.
  evaluateMove(
    board: CellValue[][],
    x: number, y: number,
    color: Player,
    koPoint: Point | null
  ): number {
    let score = 0
    const colorNum: CellValue = color === 'black' ? 1 : 2
    const opponentNum: CellValue = color === 'black' ? 2 : 1
    const stoneCount = this.countStones(board)
    const totalIntersections = this.boardSize * this.boardSize
    const gamePhase = stoneCount / totalIntersections

    // 1. Capture check
    const tempRules = new GoRules(this.boardSize)
    tempRules.restoreBoard(board.map(r => [...r]), koPoint)
    const result = tempRules.placeStone(x, y, color)
    if (result.captured.length > 0) {
      // Aggressive players value captures more
      score += result.captured.length * 100 * (0.5 + this.style.aggression * 0.5)
    }

    // 2. Territory vs Influence evaluation
    const centerInfluence = this.centerScore(x, y)
    const edgeValue = this.edgeValue(x, y)
    const cornerValue = this.cornerValue(x, y)

    // influence style: high → prefer center; low → prefer edges/corners
    score += centerInfluence * this.style.influence * 20
    score += edgeValue * (1 - this.style.influence) * 15
    score += cornerValue * (1 - this.style.influence) * 18

    // 3. Opening preferences (based on opening style)
    if (gamePhase < 0.1) {
      if (this.style.opening > 0.8) {
        // Creative opener: prefer unconventional but sound moves
        const distFromCenter = Math.sqrt((x - this.boardSize / 2) ** 2 + (y - this.boardSize / 2) ** 2)
        if (distFromCenter > this.boardSize * 0.3 && distFromCenter < this.boardSize * 0.45) {
          score += 20 // sanrensei-type moves
        }
      }
      // Standard opening: corners first
      if (cornerValue > 0.7) score += 25
      else if (edgeValue > 0.5) score += 15
    }

    // 4. Group safety (reading-based)
    const safety = this.evaluateSafety(board, x, y, colorNum)
    // High reading → value safety more
    score += safety * this.style.reading * 30

    // 5. Aggression: prefer moves that attack weak opponent groups
    if (this.style.aggression > 0.5) {
      const attackValue = this.evaluateAttack(board, x, y, colorNum, opponentNum)
      score += attackValue * this.style.aggression * 25
    }

    // 6. Flexibility: prefer moves that create multiple options
    if (this.style.flexibility > 0.7) {
      const flexibility = this.evaluateFlexibility(board, x, y)
      score += flexibility * 15
    }

    // 7. Connection: prefer connected moves
    const connection = this.evaluateConnection(board, x, y, colorNum)
    score += connection * 8

    // 8. Endgame precision
    if (gamePhase > 0.6) {
      const endgameValue = this.evaluateEndgame(board, x, y)
      score += endgameValue * this.style.endgame * 20
    }

    // 9. Random jitter (flexibility → more jitter)
    score += Math.random() * (5 + this.style.flexibility * 10)

    return score
  }

  private centerScore(x: number, y: number): number {
    const center = (this.boardSize - 1) / 2
    const dist = Math.sqrt((x - center) ** 2 + (y - center) ** 2)
    const maxDist = Math.sqrt(2) * center
    return 1 - (dist / maxDist)
  }

  private edgeValue(x: number, y: number): number {
    const dist = Math.min(x, y, this.boardSize - 1 - x, this.boardSize - 1 - y)
    if (dist === 0) return 1
    if (dist <= 2) return 0.8
    if (dist <= 4) return 0.5
    return 0.2
  }

  private cornerValue(x: number, y: number): number {
    const d = Math.min(
      Math.sqrt(x * x + y * y),
      Math.sqrt(x * x + (this.boardSize - 1 - y) ** 2),
      Math.sqrt((this.boardSize - 1 - x) ** 2 + y * y),
      Math.sqrt((this.boardSize - 1 - x) ** 2 + (this.boardSize - 1 - y) ** 2)
    )
    if (d < 3) return 1
    if (d < 5) return 0.7
    if (d < 8) return 0.3
    return 0
  }

  private evaluateSafety(board: CellValue[][], x: number, y: number, color: CellValue): number {
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    let liberties = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize) {
        if (board[ny][nx] === 0) liberties++
        if (board[ny][nx] === color) liberties += 0.5
      }
    }
    return Math.min(liberties / 4, 1)
  }

  private evaluateAttack(board: CellValue[][], x: number, y: number, color: CellValue, opponent: CellValue): number {
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    let attackScore = 0

    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize && board[ny][nx] === opponent) {
        // Count liberties of opponent group
        const libs = this.countGroupLiberties(board, nx, ny, opponent)
        if (libs <= 2) attackScore += 2 // Opponent in atari or near atari
        else if (libs <= 4) attackScore += 1
      }
    }

    return Math.min(attackScore, 1)
  }

  private evaluateFlexibility(board: CellValue[][], x: number, y: number): number {
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    let options = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize && board[ny][nx] === 0) {
        options++
      }
    }
    return Math.min(options / 4, 1)
  }

  private evaluateConnection(board: CellValue[][], x: number, y: number, color: CellValue): number {
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    let friendlyNeighbors = 0
    for (const [dx, dy] of dirs) {
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < this.boardSize && ny >= 0 && ny < this.boardSize && board[ny][nx] === color) {
        friendlyNeighbors++
      }
    }
    return Math.min(friendlyNeighbors / 2, 1)
  }

  private evaluateEndgame(board: CellValue[][], x: number, y: number): number {
    const dist = Math.min(x, y, this.boardSize - 1 - x, this.boardSize - 1 - y)
    // Endgame: edge moves are more valuable
    if (dist <= 1) return 1
    if (dist <= 3) return 0.7
    return 0.3
  }

  private countStones(board: CellValue[][]): number {
    let count = 0
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (board[y][x] !== 0) count++
      }
    }
    return count
  }

  private countGroupLiberties(board: CellValue[][], x: number, y: number, color: CellValue): number {
    const visited = new Set<string>()
    const liberties = new Set<string>()
    const queue: [number, number][] = [[x, y]]
    visited.add(`${x},${y}`)
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= this.boardSize || ny < 0 || ny >= this.boardSize) continue
        if (board[ny][nx] === 0) {
          liberties.add(`${nx},${ny}`)
        } else if (board[ny][nx] === color) {
          const key = `${nx},${ny}`
          if (!visited.has(key)) {
            visited.add(key)
            queue.push([nx, ny])
          }
        }
      }
    }
    return liberties.size
  }
}
