'use client'

interface WinrateBarProps {
  /** Black-perspective winrate (0–1). */
  blackWR: number
  /** Score lead in points (positive = black ahead). Optional. */
  scoreLead?: number
}

/**
 * Persistent dual-color winrate HUD (野狐-style). Black and white shares are
 * shown as a single horizontal bar whose divider animates smoothly between
 * moves; the current 目差 (score lead) is displayed in the middle.
 */
export default function WinrateBar({ blackWR, scoreLead }: WinrateBarProps) {
  const black = Math.max(0, Math.min(1, blackWR))
  const white = 1 - black
  const blackPct = black * 100
  const whitePct = white * 100
  const lead = scoreLead ?? (black - 0.5) * 15

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="flex items-center gap-1 font-semibold text-slate-900">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-800 inline-block" />
          黑 {(black * 100).toFixed(1)}%
        </span>
        <span className="text-muted-foreground tabular-nums">
          目差 {lead >= 0 ? '+' : ''}{lead.toFixed(1)}
        </span>
        <span className="flex items-center gap-1 font-semibold text-slate-600">
          <span className="w-2.5 h-2.5 rounded-full bg-white border border-gray-400 inline-block" />
          白 {(white * 100).toFixed(1)}%
        </span>
      </div>
      <div className="relative w-full h-3 rounded-full overflow-hidden flex bg-gray-200 dark:bg-gray-700">
        <div
          className="h-full bg-gradient-to-r from-slate-800 to-slate-600 transition-all duration-500 ease-out"
          style={{ width: `${blackPct}%` }}
        />
        <div
          className="h-full bg-gradient-to-r from-gray-100 to-white transition-all duration-500 ease-out"
          style={{ width: `${whitePct}%` }}
        />
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-md transition-all duration-500 ease-out"
          style={{ left: `${blackPct}%` }}
        />
      </div>
    </div>
  )
}
