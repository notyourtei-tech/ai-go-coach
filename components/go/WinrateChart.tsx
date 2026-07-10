'use client'

import { useState } from 'react'
import { TrendingUp } from 'lucide-react'

export interface ChartAnalysis {
  moveNumber: number | null
  winrate: number | null
  isMistake: boolean
  mistakeSeverity: string | null
}

export interface ChartMove {
  moveNumber: number
  color: string
}

interface Props {
  analyses: ChartAnalysis[]
  moves: ChartMove[]
  selected?: number | null
  onSelect?: (moveNumber: number) => void
}

/**
 * 野狐-style 胜率曲线: a single black-perspective winrate line over the whole
 * game, a 50% reference, and mistake points highlighted (red=critical,
 * amber=moderate). Points are clickable to jump to that move's analysis.
 */
export default function WinrateChart({ analyses, moves, selected, onSelect }: Props) {
  const [hover, setHover] = useState<number | null>(null)

  const colorByNum = new Map<number, string>()
  moves.forEach((m) => colorByNum.set(m.moveNumber, m.color))

  const rows = analyses
    .filter((a) => a.moveNumber != null)
    .map((a) => {
      const num = a.moveNumber as number
      const color = colorByNum.get(num) || 'black'
      const wr = a.winrate == null ? 0.5 : a.winrate
      const blackPct = color === 'black' ? wr * 100 : (1 - wr) * 100
      return {
        num,
        pct: Math.max(0, Math.min(100, blackPct)),
        isMistake: a.isMistake,
        severity: a.mistakeSeverity,
      }
    })
    .sort((x, y) => x.num - y.num)

  if (rows.length === 0) return null

  const N = rows.length
  const padL = 40
  const padR = 14
  const padT = 18
  const padB = 30
  const W = Math.max(640, N * 20)
  const H = 240
  const innerW = W - padL - padR
  const innerH = H - padT - padB

  const xAt = (i: number) => padL + (N <= 1 ? innerW / 2 : (i / (N - 1)) * innerW)
  const yAt = (p: number) => padT + (1 - p / 100) * innerH

  const linePts = rows.map((r, i) => `${xAt(i).toFixed(1)},${yAt(r.pct).toFixed(1)}`).join(' ')
  const areaPath =
    `M ${xAt(0).toFixed(1)} ${yAt(rows[0].pct).toFixed(1)} ` +
    rows.map((r, i) => `L ${xAt(i).toFixed(1)} ${yAt(r.pct).toFixed(1)}`).join(' ') +
    ` L ${xAt(N - 1).toFixed(1)} ${yAt(50).toFixed(1)} L ${xAt(0).toFixed(1)} ${yAt(50).toFixed(1)} Z`

  const xTicks: number[] = []
  const step = Math.max(1, Math.ceil(N / 10))
  for (let i = 0; i < N; i += step) xTicks.push(i)

  const hovered = hover != null ? rows.find((r) => r.num === hover) : null
  const hoveredIdx = hovered ? rows.findIndex((r) => r.num === hover) : -1

  return (
    <div className="glass-card rounded-xl shadow-lg overflow-hidden animate-slide-up">
      <div className="px-4 py-2.5 border-b border-border/50">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-amber-600" />胜率曲线
          <span className="text-[11px] font-normal text-muted-foreground">黑方视角</span>
        </h3>
      </div>
      <div className="p-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          className="min-w-[640px] select-none"
          style={{ display: 'block' }}
        >
          <defs>
            <linearGradient id="wr-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* y grid + labels */}
          {[0, 25, 50, 75, 100].map((p) => (
            <g key={p}>
              <line
                x1={padL}
                x2={W - padR}
                y1={yAt(p)}
                y2={yAt(p)}
                stroke={p === 50 ? '#94a3b8' : '#e2e8f0'}
                strokeWidth={p === 50 ? 1 : 0.6}
                strokeDasharray={p === 50 ? '5 4' : undefined}
              />
              <text x={padL - 6} y={yAt(p) + 3} textAnchor="end" fontSize="10" fill="#94a3b8">
                {p}%
              </text>
            </g>
          ))}

          {/* x labels */}
          {xTicks.map((i) => (
            <text
              key={i}
              x={xAt(i)}
              y={H - 10}
              textAnchor="middle"
              fontSize="10"
              fill="#94a3b8"
            >
              {rows[i].num}
            </text>
          ))}

          {/* area + line */}
          <path d={areaPath} fill="url(#wr-fill)" />
          <polyline
            points={linePts}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* mistake points + clickable nodes */}
          {rows.map((r, i) => {
            const cx = xAt(i)
            const cy = yAt(r.pct)
            const isSel = selected === r.num
            const fill = r.severity === 'critical' ? '#dc2626' : r.severity === 'moderate' ? '#f59e0b' : '#2563eb'
            const r2 = r.isMistake ? 5 : 3
            return (
              <g key={r.num} className="cursor-pointer" onClick={() => onSelect?.(r.num)}>
                <circle cx={cx} cy={cy} r={r2 + 3} fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={r2}
                  fill={fill}
                  stroke={isSel ? '#0f172a' : '#fff'}
                  strokeWidth={isSel ? 2 : 1}
                  onMouseEnter={() => setHover(r.num)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            )
          })}

          {/* hover tooltip */}
          {hovered && hoveredIdx >= 0 && (
            <g pointerEvents="none">
              <rect
                x={Math.min(W - padR - 96, Math.max(padL, xAt(hoveredIdx) - 48))}
                y={Math.max(2, yAt(hovered.pct) - 34)}
                width={96}
                height={26}
                rx={6}
                fill="#0f172a"
                opacity={0.92}
              />
              <text
                x={Math.min(W - padR - 48, Math.max(padL + 48, xAt(hoveredIdx)))}
                y={yAt(hovered.pct) - 16}
                textAnchor="middle"
                fontSize="11"
                fill="#fff"
              >
                第{hovered.num}手 · {hovered.pct.toFixed(1)}%
              </text>
            </g>
          )}
        </svg>
        <div className="flex items-center gap-4 mt-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-blue-600" />黑方胜率</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-600" />严重失误</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />一般失误</span>
          <span>点击圆点或拖动回放可定位到该手</span>
        </div>
      </div>
    </div>
  )
}
