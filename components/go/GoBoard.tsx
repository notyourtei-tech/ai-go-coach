'use client'

import { useRef, useEffect, useMemo, useState, useCallback } from 'react'
import { useGameStore } from '@/stores/useGameStore'
import { CellValue } from '@/types/game'
import { playPlaceStone, playCapture, playInvalidMove } from '@/lib/audio'
import { getBoardTheme } from '@/lib/game/board-themes'

interface GoBoardProps {
  size?: number
  cellSize?: number
  onMove?: (x: number, y: number) => void
  disabled?: boolean
  showCoordinates?: boolean
}

const STAR_POINTS: Record<number, [number, number][]> = {
  19: [[3, 3], [3, 9], [3, 15], [9, 3], [9, 9], [9, 15], [15, 3], [15, 9], [15, 15]],
  13: [[3, 3], [3, 9], [6, 6], [9, 3], [9, 9]],
  9: [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]]
}

export default function GoBoard({ 
  size = 19, 
  cellSize = 30,
  onMove,
  disabled = false,
  showCoordinates = true
}: GoBoardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null)
  // Mobile: ghost preview of where the next stone will land while touching.
  const [touchGhost, setTouchGhost] = useState<{ x: number; y: number } | null>(null)
  const justTouchedRef = useRef(false)
  const [animatingStone, setAnimatingStone] = useState<{ x: number; y: number; color: CellValue; progress: number } | null>(null)
  const [isDark, setIsDark] = useState(false)
  const animFrameRef = useRef<number | null>(null)

  const board = useGameStore(s => s.board)
  const moveHistory = useGameStore(s => s.moveHistory)
  const capturedStones = useGameStore(s => s.capturedStones)
  const currentPlayer = useGameStore(s => s.currentPlayer)
  const aiThinking = useGameStore(s => s.aiThinking)
  const boardThemeId = useGameStore(s => s.boardTheme)

  const last = moveHistory.at(-1)
  const lastMove = last && board[last.y]?.[last.x] === (last.color === 'black' ? 1 : 2) ? last : null
  const starPoints = useMemo(() => STAR_POINTS[size] || [], [size])
  const boardPixelSize = (size - 1) * cellSize + cellSize * 2
  const boardTheme = useMemo(() => getBoardTheme(boardThemeId), [boardThemeId])
  const coordColor = boardTheme.id === 'classic'
    ? (isDark ? '#aab1b8' : '#6b7280')
    : boardTheme.coord

  // Slice board
  const displayBoard = useMemo(() => {
    return board.slice(0, size).map(row => row.slice(0, size))
  }, [board, size])

  // Listen for dark mode changes
  useEffect(() => {
    const el = document.documentElement
    const check = () => setIsDark(el.classList.contains('dark'))
    check()
    const obs = new MutationObserver(check)
    obs.observe(el, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])

  // Stone placement animation
  useEffect(() => {
    if (lastMove && lastMove.x >= 0 && lastMove.y >= 0) {
      const x = lastMove.x
      const y = lastMove.y
      const color: CellValue = lastMove.color === 'black' ? 1 : 2
      let start: number | null = null
      const duration = 150

      const animate = (timestamp: number) => {
        if (start === null) start = timestamp
        const progress = Math.min((timestamp - start) / duration, 1)

        setAnimatingStone({ x, y, color, progress })

        if (progress < 1) {
          animFrameRef.current = requestAnimationFrame(animate)
        } else {
          setAnimatingStone(null)
        }
      }

      animFrameRef.current = requestAnimationFrame(animate)
      return () => {
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
      }
    }
    // Clear any lingering animation when the last move is invalid/reset
    const raf = requestAnimationFrame(() => setAnimatingStone(null))
    return () => cancelAnimationFrame(raf)
  }, [lastMove])

  // Draw board
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const padding = cellSize
    const boardPixelSize = (size - 1) * cellSize + padding * 2

    const dpr = window.devicePixelRatio || 1
    canvas.width = boardPixelSize * dpr
    canvas.height = boardPixelSize * dpr
    // Responsive: scale down to fit narrow screens. Internal resolution
    // stays boardPixelSize (crisp); click/touch handlers divide by the
    // displayed rect width to recover logical coordinates.
    canvas.style.width = '100%'
    canvas.style.maxWidth = `${boardPixelSize}px`
    canvas.style.height = 'auto'
    canvas.style.aspectRatio = '1 / 1'
    canvas.style.display = 'block'
    ctx.scale(dpr, dpr)

    // Resolve board theme (wood / stone / classic)
    const theme = getBoardTheme(boardThemeId)
    const isClassic = theme.id === 'classic'

    // Background (wood/stone gradient)
    const bgGrad = ctx.createLinearGradient(0, 0, boardPixelSize, boardPixelSize)
    bgGrad.addColorStop(0, theme.bgFrom)
    bgGrad.addColorStop(1, theme.bgTo)
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, boardPixelSize, boardPixelSize)

    // Wood / stone grain (deterministic so it stays stable between renders)
    if (theme.grain !== 'transparent') {
      ctx.save()
      ctx.strokeStyle = theme.grain
      ctx.lineWidth = Math.max(0.6, cellSize * 0.035)
      const lines = Math.max(18, size * 2)
      for (let i = 0; i < lines; i++) {
        const baseX = (boardPixelSize * (i + 0.5)) / lines
        const amp = cellSize * (0.12 + 0.10 * Math.abs(Math.sin(i * 1.7)))
        ctx.beginPath()
        for (let y = 0; y <= boardPixelSize; y += 6) {
          const x = baseX + Math.sin(y * 0.02 + i) * amp
          if (y === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      ctx.restore()
    }

    // Grid lines
    ctx.strokeStyle = isClassic ? (isDark ? '#404040' : '#d1d5db') : theme.grid
    ctx.globalAlpha = isClassic ? 1 : theme.gridAlpha
    ctx.lineWidth = 0.6

    for (let i = 0; i < size; i++) {
      ctx.beginPath()
      ctx.moveTo(padding + i * cellSize, padding)
      ctx.lineTo(padding + i * cellSize, padding + (size - 1) * cellSize)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(padding, padding + i * cellSize)
      ctx.lineTo(padding + (size - 1) * cellSize, padding + i * cellSize)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.shadowColor = 'transparent'

    // Star points
    ctx.fillStyle = isClassic ? (isDark ? '#666666' : '#9ca3af') : theme.star
    starPoints.forEach(([x, y]) => {
      ctx.beginPath()
      ctx.arc(padding + x * cellSize, padding + y * cellSize, cellSize * 0.1, 0, Math.PI * 2)
      ctx.fill()
    })

    // Draw stones
    displayBoard.forEach((row, y) => {
      row.forEach((cell, x) => {
        if (cell !== 0) {
          drawStone(ctx, padding + x * cellSize, padding + y * cellSize, cellSize * 0.46, cell)
        }
      })
    })

    // Draw animating stone on top
    if (animatingStone) {
      const { x, y, color, progress } = animatingStone
      const cx = padding + x * cellSize
      const cy = padding + y * cellSize
      const maxRadius = cellSize * 0.46
      const radius = maxRadius * progress
      const alpha = progress

      ctx.save()
      ctx.globalAlpha = alpha
      drawStone(ctx, cx, cy, radius, color)
      ctx.restore()
    }

    // Draw last move marker (glowing ring)
    if (lastMove && lastMove.x >= 0 && lastMove.y >= 0) {
      const cx = padding + lastMove.x * cellSize
      const cy = padding + lastMove.y * cellSize
      const markerSize = cellSize * 0.13

      ctx.save()
      ctx.strokeStyle = isClassic
        ? (lastMove.color === 'black' ? '#fff' : '#111')
        : theme.marker
      ctx.globalAlpha = 0.9
      ctx.lineWidth = Math.max(1.5, cellSize * 0.045)
      ctx.beginPath()
      ctx.arc(cx, cy, markerSize, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    // Draw hover indicator
    if (hoverPos && !disabled && !aiThinking) {
      const cx = padding + hoverPos.x * cellSize
      const cy = padding + hoverPos.y * cellSize
      const colorNum: CellValue = currentPlayer === 'black' ? 1 : 2

      ctx.globalAlpha = 0.35
      drawStone(ctx, cx, cy, cellSize * 0.44, colorNum)
      ctx.globalAlpha = 1
    }

    // Draw touch ghost (mobile: where the stone will land on lift)
    if (touchGhost && !disabled && !aiThinking) {
      const cx = padding + touchGhost.x * cellSize
      const cy = padding + touchGhost.y * cellSize
      const colorNum: CellValue = currentPlayer === 'black' ? 1 : 2

      ctx.globalAlpha = 0.55
      drawStone(ctx, cx, cy, cellSize * 0.44, colorNum)
      ctx.globalAlpha = 1
      // landing reticle
      ctx.strokeStyle = colorNum === 1 ? '#fff' : '#111'
      ctx.globalAlpha = 0.9
      ctx.lineWidth = Math.max(1.5, cellSize * 0.045)
      ctx.beginPath()
      ctx.arc(cx, cy, cellSize * 0.12, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }, [displayBoard, size, cellSize, lastMove, starPoints, hoverPos, touchGhost, disabled, aiThinking, currentPlayer, showCoordinates, animatingStone, isDark, boardThemeId])

  // Handle click
  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (disabled || aiThinking) return
    // Ignore the synthetic click that fires right after a touch (mobile).
    if (justTouchedRef.current) return

    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const scale = boardPixelSize / Math.max(rect.width, 1)
    const x = (e.clientX - rect.left) * scale
    const y = (e.clientY - rect.top) * scale
    const padding = cellSize
    const gridX = Math.round((x - padding) / cellSize)
    const gridY = Math.round((y - padding) / cellSize)

    if (gridX >= 0 && gridX < size && gridY >= 0 && gridY < size) {
      const prevCaptured = { ...capturedStones }
      const success = useGameStore.getState().placeStone(gridX, gridY)
      if (success) {
        playPlaceStone()
        const newCaptured = useGameStore.getState().capturedStones
        if (newCaptured.black > prevCaptured.black || newCaptured.white > prevCaptured.white) {
          setTimeout(() => playCapture(), 100)
        }
        onMove?.(gridX, gridY)
      } else {
        playInvalidMove()
      }
    }
  }, [disabled, aiThinking, cellSize, size, boardPixelSize, onMove, capturedStones])

  // Touch support for mobile — show a ghost preview while touching, place on lift.
  const cellFromTouch = useCallback((clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const scale = boardPixelSize / Math.max(rect.width, 1)
    const x = (clientX - rect.left) * scale
    const y = (clientY - rect.top) * scale
    const padding = cellSize
    const gridX = Math.round((x - padding) / cellSize)
    const gridY = Math.round((y - padding) / cellSize)
    if (gridX >= 0 && gridX < size && gridY >= 0 && gridY < size) {
      return { x: gridX, y: gridY }
    }
    return null
  }, [cellSize, size, boardPixelSize])

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (disabled || aiThinking) return
    e.preventDefault()
    const touch = e.touches[0]
    setTouchGhost(cellFromTouch(touch.clientX, touch.clientY))
  }, [disabled, aiThinking, cellFromTouch])

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (disabled || aiThinking) return
    e.preventDefault()
    const touch = e.touches[0]
    setTouchGhost(cellFromTouch(touch.clientX, touch.clientY))
  }, [disabled, aiThinking, cellFromTouch])

  const handleTouchEnd = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (disabled || aiThinking) return
    e.preventDefault()
    const touch = e.changedTouches[0]
    const cell = cellFromTouch(touch.clientX, touch.clientY)
    setTouchGhost(null)
    if (!cell) return

    const prevCaptured = { ...useGameStore.getState().capturedStones }
    const success = useGameStore.getState().placeStone(cell.x, cell.y)
    if (success) {
      playPlaceStone()
      const newCaptured = useGameStore.getState().capturedStones
      if (newCaptured.black > prevCaptured.black || newCaptured.white > prevCaptured.white) {
        setTimeout(() => playCapture(), 100)
      }
      onMove?.(cell.x, cell.y)
      // Suppress the synthetic click that follows a tap (prevents double placement).
      justTouchedRef.current = true
      setTimeout(() => { justTouchedRef.current = false }, 600)
    } else {
      playInvalidMove()
    }
  }, [disabled, aiThinking, cellFromTouch, onMove])

  // Handle hover
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (disabled || aiThinking) {
      setHoverPos(null)
      return
    }
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const scale = boardPixelSize / Math.max(rect.width, 1)
    const x = (e.clientX - rect.left) * scale
    const y = (e.clientY - rect.top) * scale
    const padding = cellSize
    const gridX = Math.round((x - padding) / cellSize)
    const gridY = Math.round((y - padding) / cellSize)
    if (gridX >= 0 && gridX < size && gridY >= 0 && gridY < size && displayBoard[gridY][gridX] === 0) {
      setHoverPos({ x: gridX, y: gridY })
    } else {
      setHoverPos(null)
    }
  }, [disabled, aiThinking, cellSize, size, displayBoard, boardPixelSize])

  const handleMouseLeave = useCallback(() => {
    setHoverPos(null)
  }, [])

  const letters = useMemo(() => {
    const arr: string[] = []
    for (let i = 0; i < 26; i++) arr.push(String.fromCharCode(65 + i))
    return arr
  }, [])

  return (
    <div
      className="board-frame board-glow transition-all duration-300"
      style={{ background: boardTheme.frame, borderColor: boardTheme.frameBorder }}
    >
      <div className="rounded-lg overflow-hidden relative">
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={() => setTouchGhost(null)}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className={disabled || aiThinking ? 'cursor-not-allowed' : 'cursor-pointer'}
          style={{ display: 'block', touchAction: 'none' }}
        />

        {/* HTML coordinate labels — percentages track the responsive board */}
        {showCoordinates && (
          <>
            {/* Top labels */}
            {Array.from({ length: size }).map((_, i) => (
              <span
                key={`top-${i}`}
                className="absolute pointer-events-none select-none"
                style={{
                  top: '1.5%',
                  left: `${((cellSize + i * cellSize) / boardPixelSize) * 100}%`,
                  transform: 'translateX(-50%)',
                  fontSize: `${Math.max(11, cellSize * 0.4)}px`,
                  fontWeight: 700,
                  color: coordColor,
                  lineHeight: 1,
                  fontFamily: "'Segoe UI', Arial, sans-serif",
                }}
              >
                {letters[i]}
              </span>
            ))}
            {/* Left labels */}
            {Array.from({ length: size }).map((_, i) => (
              <span
                key={`left-${i}`}
                className="absolute pointer-events-none select-none"
                style={{
                  left: '1.5%',
                  top: `${((cellSize + i * cellSize) / boardPixelSize) * 100}%`,
                  transform: 'translateY(-50%)',
                  fontSize: `${Math.max(11, cellSize * 0.4)}px`,
                  fontWeight: 700,
                  color: coordColor,
                  lineHeight: 1,
                  fontFamily: "'Segoe UI', Arial, sans-serif",
                }}
              >
                {size - i}
              </span>
            ))}
          </>
        )}
      </div>
    </div>
  )
}

function drawStone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: CellValue
) {
  // Drop shadow on board
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.4)'
  ctx.shadowBlur = radius * 0.35
  ctx.shadowOffsetX = radius * 0.08
  ctx.shadowOffsetY = radius * 0.18

  const gradient = ctx.createRadialGradient(
    cx - radius * 0.35, cy - radius * 0.4, radius * 0.05,
    cx, cy, radius
  )

  if (color === 1) {
    gradient.addColorStop(0, '#6b6b6b')
    gradient.addColorStop(0.4, '#2c2c2c')
    gradient.addColorStop(0.85, '#0c0c0c')
    gradient.addColorStop(1, '#000')
    ctx.fillStyle = gradient
  } else {
    gradient.addColorStop(0, '#ffffff')
    gradient.addColorStop(0.45, '#f4f4f5')
    gradient.addColorStop(0.9, '#dcdce0')
    gradient.addColorStop(1, '#c4c4c9')
    ctx.fillStyle = gradient
  }

  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Rim light
  ctx.strokeStyle = color === 1 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.8)'
  ctx.lineWidth = Math.max(0.5, radius * 0.06)
  ctx.beginPath()
  ctx.arc(cx, cy, radius * 0.97, 0, Math.PI * 2)
  ctx.stroke()

  // Specular highlight
  ctx.save()
  ctx.globalAlpha = 0.55
  const hl = ctx.createRadialGradient(
    cx - radius * 0.38, cy - radius * 0.42, 0,
    cx - radius * 0.38, cy - radius * 0.42, radius * 0.5
  )
  hl.addColorStop(0, 'rgba(255,255,255,0.9)')
  hl.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = hl
  ctx.beginPath()
  ctx.ellipse(cx - radius * 0.34, cy - radius * 0.4, radius * 0.34, radius * 0.24, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
