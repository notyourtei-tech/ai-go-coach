'use client'

import { useEffect, useState } from 'react'
import { loadRankCache } from '@/lib/game/ranking'
import { cn } from '@/lib/utils'

/**
 * 当前段位徽章：从 localStorage 缓存即时读取（保存对局或统计页会刷新缓存）。
 * 缓存为空时显示「未定级」。
 */
export default function RankBadge({ className }: { className?: string }) {
  const [rank, setRank] = useState<string | null>(null)

  useEffect(() => {
    const c = loadRankCache()
    // 从 localStorage（外部系统）读取后同步到 state，属有意行为
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRank(c ? c.rank : null)
  }, [])

  if (!rank) {
    return (
      <span
        className={cn(
          'px-2 py-0.5 rounded-full text-[11px] font-semibold bg-muted text-muted-foreground border border-border',
          className,
        )}
      >
        未定级
      </span>
    )
  }

  const isDan = rank.includes('d')
  return (
    <span
      className={cn(
        'px-2 py-0.5 rounded-full text-[11px] font-semibold',
        isDan
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
          : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
        className,
      )}
    >
      {rank.replace('k', '级').replace('d', '段')}
    </span>
  )
}
