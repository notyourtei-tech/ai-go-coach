'use client'

import { useState } from 'react'
import { GitBranch, Sparkles } from 'lucide-react'

export interface PVCandidate {
  move: string
  winrate: number | null
  visits?: number
  pv: string[]
}

interface PVTreeProps {
  candidates: PVCandidate[]
  source?: string
  /** Whose turn it is at the root of this PV (colors the stones correctly). */
  toMove?: 'black' | 'white'
}

function colorForIndex(i: number, toMove: 'black' | 'white'): 'black' | 'white' {
  return i % 2 === 0 ? toMove : toMove === 'black' ? 'white' : 'black'
}

function PVSequence({ pv, toMove }: { pv: string[]; toMove: 'black' | 'white' }) {
  if (!pv || pv.length === 0) {
    return <div className="text-[11px] text-muted-foreground mt-1">（无后续变化）</div>
  }
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1 mt-1">
      {pv.map((v, i) => (
        <span key={i} className="inline-flex items-center gap-0.5">
          <span
            className={`w-4 h-4 rounded-full inline-block shrink-0 ${colorForIndex(i, toMove) === 'black' ? 'bg-black' : 'bg-white border border-gray-400'}`}
          />
          <span className="text-[11px] font-mono leading-none">{v}</span>
          {i < pv.length - 1 && <span className="text-[10px] text-muted-foreground mx-0.5">→</span>}
        </span>
      ))}
    </div>
  )
}

export default function PVTree({ candidates, source, toMove = 'black' }: PVTreeProps) {
  const [open, setOpen] = useState<Record<number, boolean>>({})
  if (!candidates || candidates.length === 0) return null

  const sorted = [...candidates].sort((a, b) => (b.winrate ?? 0) - (a.winrate ?? 0))
  const main = sorted[0]
  const branches = sorted.slice(1)

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <GitBranch className="w-3.5 h-3.5" />
        <span>AI 主线 + 候选分支</span>
        <span className="ml-auto px-1.5 py-0.5 rounded bg-muted text-[10px]">
          {source === 'neural' ? '真实 KataGo' : '启发式估算'}
        </span>
      </div>

      {/* Main line */}
      <div className="rounded-lg border border-amber-300 bg-amber-50/70 dark:bg-amber-950/25 p-2.5">
        <div className="flex items-center justify-between mb-0.5">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            主线 · {main.move}
          </span>
          <span className="text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {main.winrate != null ? `${(main.winrate * 100).toFixed(1)}%` : '—'}
          </span>
        </div>
        <PVSequence pv={main.pv} toMove={toMove} />
      </div>

      {/* Branches */}
      {branches.map((c, idx) => {
        const isOpen = !!open[idx]
        return (
          <div key={c.move} className="rounded-lg border border-border p-2.5">
            <button
              type="button"
              className="w-full flex items-center justify-between text-left hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
              onClick={() => setOpen((o) => ({ ...o, [idx]: !o[idx] }))}
            >
              <span className="text-sm font-medium">
                分支 {idx + 2} · {c.move}
              </span>
              <span className="flex items-center gap-2">
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {c.winrate != null ? `${(c.winrate * 100).toFixed(1)}%` : '—'}
                </span>
                <span className="text-[10px] text-muted-foreground">{isOpen ? '收起' : '展开'}</span>
              </span>
            </button>
            {isOpen && <PVSequence pv={c.pv} toMove={toMove} />}
          </div>
        )
      })}
    </div>
  )
}
