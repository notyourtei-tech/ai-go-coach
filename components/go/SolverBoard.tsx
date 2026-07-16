'use client'

import { CellValue, Point } from '@/types/game'

interface Props {
  size: number
  board: CellValue[][]
  cell?: number
  selected?: Point | null
  region?: Point[]
  bestMove?: Point | null
  onCellClick?: (x: number, y: number) => void
}

export default function SolverBoard({
  size,
  board,
  cell = 30,
  selected,
  region,
  bestMove,
  onCellClick,
}: Props) {
  const pad = cell
  const px = (size + 1) * cell
  const star = size >= 13
    ? [3, size - 4, Math.floor(size / 2)]
    : [2, size - 3, Math.floor(size / 2)]

  const regionSet = new Set((region ?? []).map((p) => `${p.x},${p.y}`))
  const isStar = (x: number, y: number) => star.includes(x) && star.includes(y)
  const cx = (x: number) => pad + x * cell
  const cy = (y: number) => pad + y * cell

  return (
    <svg
      viewBox={`0 0 ${px} ${px}`}
      // Responsive: scale to fit narrow screens via viewBox + w-full; the
      // click handler divides by the displayed rect width to recover
      // logical board coordinates (fixes mobile overflow + mis-clicks).
      className="w-full max-w-[min(92vw,560px)] mx-auto touch-none select-none rounded-lg bg-[#e9b96a] dark:bg-[#b9823c]"
      onClick={(e) => {
        const t = e.currentTarget as SVGSVGElement | null
        if (!t) return
        const rect = t.getBoundingClientRect()
        const scale = px / Math.max(rect.width, 1)
        const gx = Math.round(((e.clientX - rect.left) * scale - pad) / cell)
        const gy = Math.round(((e.clientY - rect.top) * scale - pad) / cell)
        if (gx >= 0 && gx < size && gy >= 0 && gy < size) onCellClick?.(gx, gy)
      }}
    >
      {/* region tint */}
      {[...regionSet].map((k) => {
        const [x, y] = k.split(',').map(Number)
        return (
          <rect
            key={`r${k}`}
            x={cx(x) - cell / 2}
            y={cy(y) - cell / 2}
            width={cell}
            height={cell}
            fill="rgba(217,70,239,0.18)"
          />
        )
      })}

      {/* grid lines */}
      {Array.from({ length: size }, (_, i) => (
        <line key={`h${i}`} x1={cx(0)} y1={cy(i)} x2={cx(size - 1)} y2={cy(i)} stroke="#5b3a17" strokeWidth={1} />
      ))}
      {Array.from({ length: size }, (_, i) => (
        <line key={`v${i}`} x1={cx(i)} y1={cy(0)} x2={cx(i)} y2={cy(size - 1)} stroke="#5b3a17" strokeWidth={1} />
      ))}

      {/* star points */}
      {Array.from({ length: size }, (_, x) =>
        Array.from({ length: size }, (_, y) =>
          isStar(x, y) ? (
            <circle key={`s${x}-${y}`} cx={cx(x)} cy={cy(y)} r={2.4} fill="#3b260f" />
          ) : null,
        ),
      )}

      {/* stones */}
      {board.map((row, y) =>
        row.map((c, x) =>
          c !== 0 ? (
            <g key={`b${x}-${y}`}>
              <circle cx={cx(x)} cy={cy(y)} r={cell * 0.44} fill={c === 1 ? '#111' : '#f4f4f5'} stroke="rgba(0,0,0,0.35)" strokeWidth={1} />
            </g>
          ) : null,
        ),
      )}

      {/* selected group ring */}
      {selected && board[selected.y]?.[selected.x] !== 0 && (
        <circle cx={cx(selected.x)} cy={cy(selected.y)} r={cell * 0.5} fill="none" stroke="#2563eb" strokeWidth={2.5} />
      )}

      {/* best move marker */}
      {bestMove && (
        <g>
          <circle cx={cx(bestMove.x)} cy={cy(bestMove.y)} r={cell * 0.34} fill="none" stroke="#dc2626" strokeWidth={2.5} />
          <line x1={cx(bestMove.x) - cell * 0.34} y1={cy(bestMove.y)} x2={cx(bestMove.x) + cell * 0.34} y2={cy(bestMove.y)} stroke="#dc2626" strokeWidth={2} />
          <line x1={cx(bestMove.x)} y1={cy(bestMove.y) - cell * 0.34} x2={cx(bestMove.x)} y2={cy(bestMove.y) + cell * 0.34} stroke="#dc2626" strokeWidth={2} />
        </g>
      )}
    </svg>
  )
}
