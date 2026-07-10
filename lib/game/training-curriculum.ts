import type { LucideIcon } from 'lucide-react'
import {
  BookOpen, LayoutDashboard, Swords, Flag, Bot, Trophy,
} from 'lucide-react'

export interface SubCategory {
  id: string
  name: string
  desc: string
  /**
   * practice: 直接进入该子分类的专项练习（category 对应 problem-generator 的题型池）
   * link:     跳转到对应功能页（如 AI 复盘、对弈）
   */
  action: { type: 'practice'; category: string } | { type: 'link'; href: string }
}

export interface TrainingModule {
  id: string
  title: string
  icon: LucideIcon
  /** Tailwind 主题色，用于图标底色与强调 */
  color: string
  bg: string
  desc: string
  subCategories: SubCategory[]
}

export const TRAINING_CURRICULUM: TrainingModule[] = [
  {
    id: 'basic',
    title: '基础训练',
    icon: BookOpen,
    color: 'text-red-600',
    bg: 'bg-red-50 dark:bg-red-900/20',
    desc: '死活、手筋、棋形、眼形 —— 围棋基本功',
    subCategories: [
      { id: 'lifedeath', name: '死活', desc: '做活与杀棋的眼位判断', action: { type: 'practice', category: 'life_death' } },
      { id: 'tesuji', name: '手筋', desc: '局部最有效率的一手', action: { type: 'practice', category: 'tesuji' } },
      { id: 'shape', name: '棋形', desc: '棋形的好坏与连接要点', action: { type: 'practice', category: 'connection' } },
      { id: 'eyeshape', name: '眼形', desc: '真眼假眼与基本死活形', action: { type: 'practice', category: 'life_death' } },
      { id: 'race', name: '对杀', desc: '紧气对杀、有眼杀无眼', action: { type: 'practice', category: 'race' } },
    ],
  },
  {
    id: 'opening',
    title: '布局训练',
    icon: LayoutDashboard,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50 dark:bg-emerald-900/20',
    desc: '布局、大局方向、定式、模样 —— 开局体系',
    subCategories: [
      { id: 'layout', name: '布局', desc: '占角、拆边与节奏', action: { type: 'practice', category: 'opening' } },
      { id: 'direction', name: '大局方向', desc: '全局平衡与天王山', action: { type: 'practice', category: 'influence' } },
      { id: 'joseki', name: '定式', desc: '经典定式与应对', action: { type: 'practice', category: 'joseki' } },
      { id: 'moyo', name: '模样', desc: '大模样的扩张与张势', action: { type: 'practice', category: 'moyo' } },
    ],
  },
  {
    id: 'middlegame',
    title: '中盘训练',
    icon: Swords,
    color: 'text-orange-600',
    bg: 'bg-orange-50 dark:bg-orange-900/20',
    desc: '攻击、防守、治孤、侵消、打入 —— 战斗核心',
    subCategories: [
      { id: 'attack', name: '攻击', desc: '收紧对方的气与吃子', action: { type: 'practice', category: 'middle_game' } },
      { id: 'defense', name: '防守', desc: '补断与巩固根据地', action: { type: 'practice', category: 'middle_game' } },
      { id: 'rescue', name: '治孤', desc: '孤棋的做眼与腾挪', action: { type: 'practice', category: 'middle_game' } },
      { id: 'reduce', name: '侵消', desc: '浅消对方大模样', action: { type: 'practice', category: 'middle_game' } },
      { id: 'invade', name: '打入', desc: '深入敌空破坏实空', action: { type: 'practice', category: 'middle_game' } },
    ],
  },
  {
    id: 'endgame',
    title: '官子训练',
    icon: Flag,
    color: 'text-blue-600',
    bg: 'bg-blue-50 dark:bg-blue-900/20',
    desc: '收官技巧、官子计算、目数判断',
    subCategories: [
      { id: 'endgame-skill', name: '收官技巧', desc: '先手与逆先手的次序', action: { type: 'practice', category: 'endgame' } },
      { id: 'endgame-calc', name: '官子计算', desc: '出入目与价值排序', action: { type: 'practice', category: 'endgame' } },
      { id: 'endgame-count', name: '目数判断', desc: '局面目数的估算', action: { type: 'practice', category: 'endgame' } },
    ],
  },
  {
    id: 'ai',
    title: 'AI 训练',
    icon: Bot,
    color: 'text-violet-600',
    bg: 'bg-violet-50 dark:bg-violet-900/20',
    desc: 'AI 选点、胜率变化分析、实战复盘',
    subCategories: [
      { id: 'ai-point', name: 'AI 选点', desc: '看 AI 推荐的下一手', action: { type: 'link', href: '/play?focus=analysis' } },
      { id: 'ai-winrate', name: '胜率变化分析', desc: '每手对胜率的影响', action: { type: 'link', href: '/play?focus=analysis' } },
      { id: 'ai-review', name: '实战复盘', desc: '选一局用 AI 复盘（真实胜率）', action: { type: 'link', href: '/games' } },
    ],
  },
  {
    id: 'comprehensive',
    title: '综合实战',
    icon: Trophy,
    color: 'text-amber-600',
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    desc: '限时对局、专项闯关、残局训练、复盘分析',
    subCategories: [
      { id: 'timed', name: '限时对局', desc: '在时限压力下对弈', action: { type: 'link', href: '/play' } },
      { id: 'challenge', name: '专项闯关', desc: '随机混合各类题型', action: { type: 'link', href: '/practice' } },
      { id: 'endgame-life', name: '残局训练', desc: '经典残局死活特训', action: { type: 'practice', category: 'life_death' } },
      { id: 'review', name: '复盘分析', desc: '系统复盘找问题（选一局）', action: { type: 'link', href: '/games' } },
    ],
  },
]
