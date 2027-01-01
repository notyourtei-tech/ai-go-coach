'use client'

import { useMemo } from 'react'
import { CellValue } from '@/types/game'

interface OnlineBoardProps {
  size: number
  board: CellValue[][]
  lastMove: { x: number; y: number } | null
  disabled?: boolean
  myTurn?: boolean
  onMove?: (x: number, y: number) => void
}

const STAR: Record<number, [number, number][]> = {
  19: [[3,3],[3,9],[3,15],[9,3],[9,9],[9,15],[15,3],[15,9],[15,15]],
  13: [[3,3],[3,9],[6,6],[9,3],[9,9]],
  9: [[2,2],[2,6],[4,4],[6,2],[6,6]],
}

export default function OnlineBoard({
  size, board, lastMove, disabled, myTurn, onMove,
}: OnlineBoardProps) {
  const cell = 32
  const pad = cell
  const dim = pad * 2 + cell * (size - 1)
  const stars = STAR[size] || []

  const handle = (e: React.MouseEvent<SVGSVGElement>) => {
    if (disabled || !onMove) return
    const t = e.currentTarget as SVGSVGElement | null
    if (!t) return
    const rect = t.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * dim
    const py = ((e.clientY - rect.top) / rect.height) * dim
    const x = Math.round((px - pad) / cell)
    const y = Math.round((py - pad) / cell)
    if (x < 0 || y < 0 || x >= size || y >= size) return
    onMove(x, y)
  }

  const lines = useMemo(() => {
    const arr: { x1: number; y1: number; x2: number; y2: number }[] = []
    for (let i = 0; i < size; i++) {
      const p = pad + i * cell
      arr.push({ x1: pad, y1: p, x2: dim - pad, y2: p })
      arr.push({ x1: p, y1: pad, x2: p, y2: dim - pad })
    }
    return arr
  }, [size, dim, pad])

  return (
    <svg
      viewBox={`0 0 ${dim} ${dim}`}
      className={`w-full max-w-[min(90vw,560px)] mx-auto touch-none select-none rounded-xl ${
        disabled ? 'opacity-70' : myTurn ? 'cursor-pointer' : 'cursor-not-allowed'
      }`}
      onClick={handle}
    >
      <rect x={0} y={0} width={dim} height={dim} rx={12} fill="#e7b96b" />
      {lines.map((l, i) => (
        <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#5b3a1a" strokeWidth={1} />
      ))}
      {stars.map(([sx, sy], i) => (
        <circle key={i} cx={pad + sx * cell} cy={pad + sy * cell} r={3.5} fill="#5b3a1a" />
      ))}
      {board.map((row, y) =>
        row.map((v, x) => {
          if (v === 0) return null
          const cx = pad + x * cell
          const cy = pad + y * cell
          const isLast = lastMove?.x === x && lastMove?.y === y
          return (
            <g key={`${x}-${y}`}>
              <circle cx={cx} cy={cy} r={cell * 0.46} fill={v === 1 ? '#1a1a1a' : '#fafafa'} stroke="#00000022" />
              {isLast && (
                <circle cx={cx} cy={cy} r={cell * 0.18} fill={v === 1 ? '#fafafa' : '#1a1a1a'} />
              )}
            </g>
          )
        }),
      )}
    </svg>
  )
}
