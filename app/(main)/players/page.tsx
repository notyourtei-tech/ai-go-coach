'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Swords, Trophy, Target, Zap } from 'lucide-react'
import { PLAYER_STYLES, PlayerStyle } from '@/lib/game/player-styles'
import { useGameStore } from '@/stores/useGameStore'
import BackButton from '@/components/BackButton'
import type { GameMode } from '@/types/game'

const ERA_TAGS: Record<string, string> = {
  '1930s-1960s': '昭和时代',
  '1970s-2000s': '平成时代',
  '1980s-2010s': '石佛时代',
  '1990s-2010s': '韧圣时代',
  '2000s-2010s': '飞禽时代',
  '2010s-present': '当代最强',
  '2016-2017': 'AI先驱',
}

// ---- 分时代筛选 -----------------------------------------------------------
type EraCategory = 'ancient' | 'modern' | 'contemporary' | 'ai'

const AI_IDS = new Set(['alphago', 'alphazero', 'kata', 'leela', '绝艺', '星阵', 'zen'])

/** 依据棋手 era / title 归入四大时代分类，供筛选标签使用。 */
function getEraCategory(p: PlayerStyle): EraCategory {
  if (AI_IDS.has(p.id) || p.title.includes('AI')) return 'ai'
  const match = p.era.match(/\d{4}/) // 抽取起始年份；朝代名（唐/北宋…）无匹配
  if (!match) return 'ancient'
  const year = parseInt(match[0], 10)
  if (year < 1900) return 'ancient'
  if (year < 1970) return 'modern'
  return 'contemporary'
}

const ERA_FILTERS: { key: EraCategory | 'all'; label: string; icon: string }[] = [
  { key: 'all', label: '全部', icon: '🏆' },
  { key: 'ancient', label: '古代先贤', icon: '⛩️' },
  { key: 'modern', label: '近代宗师', icon: '🎴' },
  { key: 'contemporary', label: '当代顶尖', icon: '🔥' },
  { key: 'ai', label: 'AI 棋手', icon: '🤖' },
]

/** 每个时代分组的视觉标识：左侧色带渐变 + 分组徽标配色。 */
const ERA_META: Record<EraCategory, { label: string; icon: string; bar: string; badge: string }> = {
  ancient: {
    label: '古代先贤', icon: '⛩️',
    bar: 'bg-gradient-to-b from-amber-400 to-orange-600',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
  },
  modern: {
    label: '近代宗师', icon: '🎴',
    bar: 'bg-gradient-to-b from-indigo-400 to-purple-600',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200',
  },
  contemporary: {
    label: '当代顶尖', icon: '🔥',
    bar: 'bg-gradient-to-b from-rose-400 to-red-600',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200',
  },
  ai: {
    label: 'AI 棋手', icon: '🤖',
    bar: 'bg-gradient-to-b from-cyan-400 to-sky-600',
    badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/50 dark:text-cyan-200',
  },
}

export default function PlayersPage() {
  const router = useRouter()
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerStyle | null>(null)
  const [boardSize, setBoardSize] = useState(19)
  const [gameMode, setGameMode] = useState<GameMode>('pve-black')
  const [eraFilter, setEraFilter] = useState<EraCategory | 'all'>('all')
  const { initializeGame, setPlayerStyle } = useGameStore()

  // 预计算每个分类的人数（用于标签角标）与当前筛选结果
  const counts = ERA_FILTERS.reduce((acc, f) => {
    acc[f.key] = f.key === 'all'
      ? PLAYER_STYLES.length
      : PLAYER_STYLES.filter((p) => getEraCategory(p) === f.key).length
    return acc
  }, {} as Record<string, number>)

  const filteredPlayers = eraFilter === 'all'
    ? PLAYER_STYLES
    : PLAYER_STYLES.filter((p) => getEraCategory(p) === eraFilter)

  const startGame = () => {
    if (!selectedPlayer) return
    setPlayerStyle(selectedPlayer)
    initializeGame(boardSize, 7.5, 'chinese', gameMode)
    router.push('/play')
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-3 sm:p-4">
      <div className="max-w-6xl mx-auto page-enter">
        {/* Header */}
        <div className="mb-5 sm:mb-8 flex items-center gap-3 sm:gap-4">
          <BackButton label="返回首页" />
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-amber-900 dark:text-amber-100">
              与历史棋手对弈
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              选择一位围棋大师的AI分身，体验其独特棋风
            </p>
          </div>
        </div>

        {/* 分时代筛选标签 —— 移动端可横向滚动 */}
        <div className="mb-4 -mx-3 px-3 sm:mx-0 sm:px-0 overflow-x-auto scrollbar-hide">
          <div className="flex gap-2 w-max sm:w-auto sm:flex-wrap">
            {ERA_FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setEraFilter(f.key)}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all active:scale-95 ${
                  eraFilter === f.key
                    ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
                    : 'bg-white/70 dark:bg-gray-800/70 text-gray-700 dark:text-gray-200 border border-amber-200/60 dark:border-gray-700 hover:border-amber-400'
                }`}
              >
                <span>{f.icon}</span>
                <span>{f.label}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  eraFilter === f.key
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-100 dark:bg-gray-700 text-amber-700 dark:text-gray-300'
                }`}>
                  {counts[f.key]}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Player Grid - 2 columns */}
          <div className="lg:col-span-2">
            {filteredPlayers.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground text-sm">
                该时代暂无棋手
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredPlayers.map((player) => (
                  <PlayerCard
                    key={player.id}
                    player={player}
                    selected={selectedPlayer?.id === player.id}
                    onClick={() => setSelectedPlayer(player)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Selected Player Detail */}
          <div className="lg:col-span-1">
            {selectedPlayer ? (
              <Card className="animate-scale-in sticky top-20 shadow-lg border-amber-200/50 dark:border-amber-700/40 dark:bg-gray-900">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <span className="text-4xl">{selectedPlayer.avatar}</span>
                    <div>
                      <CardTitle>{selectedPlayer.name}</CardTitle>
                      <CardDescription>{selectedPlayer.nameEn} · {selectedPlayer.title}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed">
                    {selectedPlayer.description}
                  </p>

                  {/* Style Bars */}
                  <div>
                    <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
                      <Target className="w-4 h-4 text-amber-600" />棋风特征
                    </h4>
                    <div className="space-y-2">
                      <StyleBar label="攻击力" value={selectedPlayer.style.aggression} icon="⚔️" />
                      <StyleBar label="势力感" value={selectedPlayer.style.influence} icon="🌐" />
                      <StyleBar label="计算力" value={selectedPlayer.style.reading} icon="🧮" />
                      <StyleBar label="灵活度" value={selectedPlayer.style.flexibility} icon="🎯" />
                      <StyleBar label="收官力" value={selectedPlayer.style.endgame} icon="📐" />
                      <StyleBar label="布局力" value={selectedPlayer.style.opening} icon="🏗️" />
                    </div>
                  </div>

                  {/* Traits */}
                  <div>
                    <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-600" />招牌特质
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPlayer.traits.map((trait, i) => (
                        <span key={i} className="px-2.5 py-1 bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 rounded-full text-xs font-medium">
                          {trait}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Game Settings */}
                  <div className="border-t border-gray-200 dark:border-gray-700 pt-4 space-y-3">
                    <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-100">对局设置</h4>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1.5">棋盘大小</label>
                      <div className="flex gap-1.5">
                        {[9, 13, 19].map((size) => (
                          <button key={size}
                            onClick={() => setBoardSize(size)}
                            className={`flex-1 py-2 rounded-lg font-bold text-sm transition-all active:scale-95 ${
                              boardSize === size
                                ? 'bg-primary text-primary-foreground shadow-md shadow-primary/30 ring-2 ring-primary/30 ring-offset-2 ring-offset-background'
                                : 'border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-200 hover:border-primary/50 dark:hover:border-primary/50'
                            }`}
                          >
                            {size}路
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1.5">执子</label>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => setGameMode('pve-black')}
                          className={`flex-1 py-2 rounded-lg font-bold text-sm transition-all active:scale-95 ${
                            gameMode === 'pve-black'
                              ? 'bg-primary text-primary-foreground shadow-md shadow-primary/30 ring-2 ring-primary/30 ring-offset-2 ring-offset-background'
                              : 'border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-200 hover:border-primary/50 dark:hover:border-primary/50'
                          }`}
                        >
                          ⚫ 执黑
                        </button>
                        <button
                          onClick={() => setGameMode('pve-white')}
                          className={`flex-1 py-2 rounded-lg font-bold text-sm transition-all active:scale-95 ${
                            gameMode === 'pve-white'
                              ? 'bg-primary text-primary-foreground shadow-md shadow-primary/30 ring-2 ring-primary/30 ring-offset-2 ring-offset-background'
                              : 'border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-200 hover:border-primary/50 dark:hover:border-primary/50'
                          }`}
                        >
                          ⚪ 执白
                        </button>
                      </div>
                    </div>
                    <Button onClick={startGame} className="w-full" size="lg">
                      <Swords className="w-5 h-5 mr-2" />
                      挑战 {selectedPlayer.name}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card className="sticky top-20 border-dashed border-gray-300 dark:border-gray-600 dark:bg-gray-900">
                <CardContent className="py-12 text-center text-muted-foreground">
                  <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="text-sm">👈 选择一位棋手<br/>查看详细棋风分析</p>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function PlayerCard({ player, selected, onClick }: {
  player: PlayerStyle; selected: boolean; onClick: () => void
}) {
  const meta = ERA_META[getEraCategory(player)]
  return (
    <div onClick={onClick}
      className={`relative overflow-hidden cursor-pointer rounded-xl border-2 p-4 pl-5 transition-all duration-200 hover:shadow-md ${
        selected
          ? 'border-amber-500 bg-amber-50/90 dark:bg-amber-900/30 shadow-amber-200/50 dark:shadow-amber-900/20 ring-2 ring-amber-500/20'
          : 'border-gray-200 dark:border-gray-600 hover:border-amber-400 dark:hover:border-amber-500 bg-card'
      }`}>
      {/* 时代分组色带 */}
      <span aria-hidden className={`absolute left-0 top-0 bottom-0 w-1.5 ${meta.bar}`} />
      <div className="flex items-start gap-3">
        <span className="text-3xl">{player.avatar}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <h3 className="font-bold text-base text-gray-900 dark:text-gray-50">{player.name}</h3>
            {player.title && (
              <span className="px-1.5 py-0.5 text-[10px] bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 rounded-full font-medium">
                {player.title}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-200">{player.nameEn}</p>
          <div className="flex flex-wrap items-center gap-1 mt-1">
            <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded-full font-medium ${meta.badge}`}>
              {meta.icon} {meta.label}
            </span>
            <span className="inline-block px-1.5 py-0.5 text-[10px] bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-100 rounded-full font-medium">
              {ERA_TAGS[player.era] || player.era}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <MiniBar label="攻" value={player.style.aggression} />
        <MiniBar label="势" value={player.style.influence} />
        <MiniBar label="算" value={player.style.reading} />
      </div>
    </div>
  )
}

function StyleBar({ label, value, icon }: { label: string; value: number; icon: string }) {
  const pct = Math.round(value * 100)
  const color = value >= 0.8 ? 'bg-emerald-500' : value >= 0.6 ? 'bg-blue-500' : value >= 0.4 ? 'bg-amber-500' : 'bg-gray-400'
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs w-12 text-gray-800 dark:text-gray-100 font-medium shrink-0">{icon} {label}</span>
      <div className="flex-1 h-2 bg-gray-200 dark:bg-gray-600 rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-mono w-8 text-right text-gray-900 dark:text-gray-50 font-bold">{pct}</span>
    </div>
  )
}

function MiniBar({ label, value }: { label: string; value: number }) {
  const pct = Math.round(value * 100)
  return (
    <div className="text-center">
      <div className="text-[11px] font-semibold text-gray-800 dark:text-gray-50 mb-1">{label}</div>
      <div className="h-1.5 bg-gray-200 dark:bg-gray-600 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-blue-500' : 'bg-amber-500'}`}
          style={{ width: `${pct}%` }} />
      </div>
      <div className="text-[11px] font-bold mt-1 text-gray-900 dark:text-gray-50">{pct}</div>
    </div>
  )
}
