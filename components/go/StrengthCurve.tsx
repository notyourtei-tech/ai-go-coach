'use client'

import { useLayoutEffect, useRef, useState } from 'react'

export interface StrengthPoint {
  move: number
  /** Normalized AI strength 0–1 (0 = 18k, 1 = 9d). */
  level: number
}

interface Props {
  data: StrengthPoint[]
  height?: number
}

/**
 * 强度曲线: a small sparkline showing how the AI's strength (level) changes
 * over the course of the game when auto-adjust is enabled. Mirrors the
 * WinrateSparkline visual language.
 */
export default function StrengthCurve({ data, height = 28 }: Props) {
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
  const padT = 5
  const padB = 5
  const innerW = Math.max(1, w - padL - padR)
  const innerH = H - padT - padB

  const xAt = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW)
  const yAt = (p: number) => padT + (1 - p) * innerH

  const linePts = data.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.level).toFixed(1)}`).join(' ')
  const last = data[data.length - 1]
  const lastX = xAt(data.length - 1)
  const lastY = yAt(last.level)

  return (
    <div ref={ref} style={{ width: '100%', lineHeight: 0 }}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} style={{ display: 'block' }}>
        {/* low / high reference */}
        <line x1={padL} x2={w - padR} y1={yAt(0)} y2={yAt(0)} stroke="#94a3b8" strokeWidth={0.5} strokeDasharray="3 3" opacity={0.5} />
        <line x1={padL} x2={w - padR} y1={yAt(1)} y2={yAt(1)} stroke="#94a3b8" strokeWidth={0.5} strokeDasharray="3 3" opacity={0.5} />
        <polyline
          points={linePts}
          fill="none"
          stroke="#d946ef"
          strokeWidth={1.6}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={lastX} cy={lastY} r={2.8} fill="#d946ef" stroke="#fff" strokeWidth={1}>
          <animate attributeName="r" values="2.8;4.2;2.8" dur="1.4s" repeatCount="indefinite" />
        </circle>
      </svg>
    </div>
  )
}
