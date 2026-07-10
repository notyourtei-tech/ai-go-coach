'use client'

import { useLayoutEffect, useRef, useState } from 'react'

export interface WinratePoint {
  move: number
  /** Black-perspective winrate, 0–1. */
  wr: number
}

interface Props {
  data: WinratePoint[]
  height?: number
}

/**
 * 野狐-style live winrate ribbon: a thin sparkline that grows as the game
 * progresses. Normalized to black perspective so the line direction is always
 * "up = good for black". Auto-fits its container width.
 */
export default function WinrateSparkline({ data, height = 40 }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(240)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setW(Math.max(120, el.clientWidth))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (data.length === 0) return null

  const H = height
  const padL = 3
  const padR = 3
  const padT = 6
  const padB = 6
  const innerW = Math.max(1, w - padL - padR)
  const innerH = H - padT - padB

  const xAt = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW)
  const yAt = (p: number) => padT + (1 - p / 100) * innerH

  const area =
    `M ${xAt(0).toFixed(1)} ${yAt(50).toFixed(1)} ` +
    data.map((d, i) => `L ${xAt(i).toFixed(1)} ${yAt(d.wr * 100).toFixed(1)}`).join(' ') +
    ` L ${xAt(data.length - 1).toFixed(1)} ${yAt(50).toFixed(1)} Z`

  const linePts = data.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.wr * 100).toFixed(1)}`).join(' ')

  const last = data[data.length - 1]
  const lastX = xAt(data.length - 1)
  const lastY = yAt(last.wr * 100)
  const lastColor = last.wr >= 0.5 ? '#2563eb' : '#dc2626'

  return (
    <div ref={ref} style={{ width: '100%', lineHeight: 0 }}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} style={{ display: 'block' }}>
        <defs>
          <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lastColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={lastColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* 50% reference */}
        <line
          x1={padL}
          x2={w - padR}
          y1={yAt(50)}
          y2={yAt(50)}
          stroke="#94a3b8"
          strokeWidth={0.6}
          strokeDasharray="4 3"
        />

        <path d={area} fill="url(#spark-fill)" />
        <polyline
          points={linePts}
          fill="none"
          stroke={lastColor}
          strokeWidth={1.6}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* live head */}
        <circle cx={lastX} cy={lastY} r={2.8} fill={lastColor} stroke="#fff" strokeWidth={1}>
          <animate attributeName="r" values="2.8;4.2;2.8" dur="1.4s" repeatCount="indefinite" />
        </circle>
      </svg>
    </div>
  )
}
