'use client'

import { useMemo, useState } from 'react'

export interface VarStone {
  x: number
  y: number
  color: 'black' | 'white'
}

interface VariationBoardProps {
  size: number
  /** Position reached before the variation starts (read-only). */
  base: VarStone[]
  /** User's trial moves on top of `base`. */
  variation: VarStone[]
  nextColor: 'black' | 'white'
  onPlace: (x: number, y: number) => void
  disabled?: boolean
}

const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'
const STAR: Record<number, [number, number][]> = {
  19: [[3, 3], [3, 9], [3, 15], [9, 3], [9, 9], [9, 15], [15, 3], [15, 9], [15, 15]],
  13: [[3, 3], [3, 9], [6, 6], [9, 3], [9, 9]],
  9: [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]],
}

export default function VariationBoard({
  size,
  base,
  variation,
  nextColor,
  onPlace,
  disabled,
}: VariationBoardProps) {
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)

  const starSet = useMemo(() => {
    const s = new Set<string>()
    ;(STAR[size] || []).forEach(([x, y]) => s.add(`${x},${y}`))
    return s
  }, [size])

  const baseMap = useMemo(() => {
    const m = new Map<string, 'black' | 'white'>()
    base.forEach((st) => m.set(`${st.x},${st.y}`, st.color))
    return m
  }, [base])

  const varMap = useMemo(() => {
    const m = new Map<string, number>()
    variation.forEach((st, i) => m.set(`${st.x},${st.y}`, i + 1))
    return m
  }, [variation])

  const cell = (x: number, y: number) => {
    const key = `${x},${y}`
    const baseColor = baseMap.get(key)
    const varNum = varMap.get(key)
    const occupied = !!baseColor || varNum != null
    const isHover = hover?.x === x && hover?.y === y && !occupied && !disabled
    return (
      <button
        type="button"
        key={key}
        disabled={disabled || occupied}
        onClick={() => onPlace(x, y)}
        onMouseEnter={() => setHover({ x, y })}
        onMouseLeave={() => setHover(null)}
        className="relative flex items-center justify-center"
        style={{ aspectRatio: '1 / 1', padding: 0 }}
      >
        {/* grid lines */}
        <span className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 0 0.5px rgba(120,90,40,0.45)' }} />
        {starSet.has(key) && (
          <span
            className="pointer-events-none absolute rounded-full bg-amber-900/70"
            style={{ width: '14%', height: '14%' }}
          />
        )}
        {baseColor && (
          <span
            className={`rounded-full ${baseColor === 'black' ? 'bg-black' : 'bg-white border border-gray-400'}`}
            style={{ width: '78%', height: '78%' }}
          />
        )}
        {varNum != null && (
          <span className="relative flex items-center justify-center">
            <span
              className={`rounded-full ${variation[varNum - 1].color === 'black' ? 'bg-black' : 'bg-white border border-gray-500'}`}
              style={{ width: '78%', height: '78%' }}
            />
            <span
              className={`absolute text-[8px] font-bold ${variation[varNum - 1].color === 'black' ? 'text-white' : 'text-black'}`}
            >
              {varNum}
            </span>
          </span>
        )}
        {isHover && (
          <span
            className={`rounded-full opacity-40 ${nextColor === 'black' ? 'bg-black' : 'bg-white border border-gray-500'}`}
            style={{ width: '78%', height: '78%' }}
          />
        )}
      </button>
    )
  }

  return (
    <div className="inline-block rounded-lg overflow-hidden board-glow" style={{ background: '#DEB887' }}>
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
          width: 'min(70vw, 360px)',
          gap: 0,
        }}
      >
        {Array.from({ length: size * size }).map((_, i) => cell(i % size, Math.floor(i / size)))}
      </div>
      {/* coordinate labels */}
      <div className="flex justify-between px-1 pb-0.5 text-[9px] text-amber-900/70">
        <span>{GTP_LETTERS[0]}</span>
        <span>{GTP_LETTERS[size - 1]}</span>
      </div>
    </div>
  )
}
