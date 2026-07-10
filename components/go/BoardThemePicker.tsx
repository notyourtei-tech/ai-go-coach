'use client'

import { BOARD_THEMES } from '@/lib/game/board-themes'
import { useGameStore } from '@/stores/useGameStore'
import { Check } from 'lucide-react'

export default function BoardThemePicker({ compact = false }: { compact?: boolean }) {
  const boardTheme = useGameStore(s => s.boardTheme)
  const setBoardTheme = useGameStore(s => s.setBoardTheme)

  return (
    <div className={compact ? 'grid grid-cols-4 gap-2' : 'grid grid-cols-2 gap-2'}>
      {BOARD_THEMES.map((theme) => {
        const active = boardTheme === theme.id
        return (
          <button
            key={theme.id}
            type="button"
            onClick={() => setBoardTheme(theme.id)}
            title={theme.desc}
            className={`relative group flex flex-col items-stretch rounded-lg overflow-hidden border transition-all duration-200 ${
              active
                ? 'border-amber-500 ring-2 ring-amber-500/40 shadow-md'
                : 'border-border hover:border-amber-400/60 dark:border-gray-700 dark:hover:border-amber-400/50'
            }`}
          >
            {/* Swatch preview */}
            <div
              className="h-9 w-full"
              style={{
                background: `linear-gradient(135deg, ${theme.bgFrom}, ${theme.bgTo})`,
              }}
            />
            <div className="px-1.5 py-1 text-center bg-card/70 dark:bg-gray-900/90">
              <div className="text-[11px] font-semibold leading-tight truncate dark:text-gray-100">{theme.name}</div>
              {!compact && (
                <div className="text-[9px] text-muted-foreground leading-tight truncate dark:text-gray-400">{theme.desc}</div>
              )}
            </div>
            {active && (
              <span className="absolute top-1 right-1 flex items-center justify-center w-4 h-4 rounded-full bg-amber-500 text-white shadow">
                <Check className="w-3 h-3" />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
