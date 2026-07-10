/**
 * Handicap (让子) helpers.
 *
 * Standard Go handicap placement uses the board's star points. For board size
 * n (odd), star points sit `edge` lines from the border (3 for 19/13, 2 for 9)
 * plus the center (tengen) for 5+ stones. The order below matches the
 * widely-used KGS/AGA convention so the resulting positions look familiar.
 */

export interface HandicapStone {
  x: number
  y: number
  color: 'black' | 'white'
}

function starCoords(size: number): { lo: number; hi: number; mid: number } {
  const lo = size >= 13 ? 3 : 2
  return { lo, hi: size - 1 - lo, mid: (size - 1) / 2 }
}

/**
 * Returns the ordered list of handicap stones for `count` (2–9).
 * `count` of 0/1 returns an empty array (1 stone is not a handicap; black
 * simply starts, which is the default).
 */
export function getHandicapStones(size: number, count: number): HandicapStone[] {
  if (count <= 1 || count > 9) return []
  const { lo, hi, mid } = starCoords(size)
  // Order: two diagonal corners → remaining corners → tengen → four side mids.
  const order: [number, number][] = [
    [lo, hi], [hi, lo],
    [hi, hi],
    [lo, lo],
    [mid, mid],
    [mid, lo], [lo, mid], [mid, hi], [hi, mid],
  ]
  return order.slice(0, count).map(([x, y]) => ({ x, y, color: 'black' as const }))
}

/** Standard komi for a handicap game is a single point (0.5). */
export const HANDICAP_KOMI = 0.5
