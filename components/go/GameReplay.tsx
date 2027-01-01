'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Play, Pause, SkipBack, SkipForward, ChevronLeft, ChevronRight,
  RotateCcw
} from 'lucide-react'
import type { Move } from '@/types/game'
import { replayGame } from '@/lib/sgf/replay'
import type { RecordSetup } from '@/lib/sgf/parser'

interface GameReplayProps {
  moves: Move[]
  recordSetup?: RecordSetup
  boardSize: number
  currentMoveIndex: number
  onMoveIndexChange: (index: number) => void
  /** 是否显示内置走子控制条；解说页用自己的「直播解说」控制台时传 false */
  controls?: boolean
}

const STAR_POINTS: Record<number, [number, number][]> = {
  19: [[3, 3], [3, 9], [3, 15], [9, 3], [9, 9], [9, 15], [15, 3], [15, 9], [15, 15]],
  13: [[3, 3], [3, 9], [6, 6], [9, 3], [9, 9]],
  9: [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]]
}

const CELL_SIZE = 24

export default function GameReplay({ moves, recordSetup, boardSize, currentMoveIndex, onMoveIndexChange, controls = true }: GameReplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState(1) // moves per second
  const playTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const starPoints = useMemo(() => STAR_POINTS[boardSize] || [], [boardSize])

  const snapshots = useMemo(
    () => replayGame(moves, boardSize, recordSetup).boardSnapshots,
    [moves, boardSize, recordSetup],
  )
  const boardState = snapshots[currentMoveIndex] ?? snapshots[0]

  // Get the last move
  const lastMove = useMemo(() => {
    if (currentMoveIndex <= 0) return null
    return moves[currentMoveIndex - 1]
  }, [moves, currentMoveIndex])

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const padding = CELL_SIZE
    const boardPixelSize = (boardSize - 1) * CELL_SIZE + padding * 2
    const dpr = window.devicePixelRatio || 1

    canvas.width = boardPixelSize * dpr
    canvas.height = boardPixelSize * dpr
    // Responsive: internal resolution stays boardPixelSize*dpr (crisp),
    // while the displayed size fills the (max-width-constrained) wrapper
    // so the replay board never overflows on narrow phones.
    canvas.style.width = '100%'
    canvas.style.height = 'auto'
    canvas.style.aspectRatio = '1 / 1'
    ctx.scale(dpr, dpr)

    // Background
    ctx.fillStyle = '#DEB887'
    ctx.fillRect(0, 0, boardPixelSize, boardPixelSize)

    // Grid
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 0.8
    for (let i = 0; i < boardSize; i++) {
      ctx.beginPath()
      ctx.moveTo(padding + i * CELL_SIZE, padding)
      ctx.lineTo(padding + i * CELL_SIZE, padding + (boardSize - 1) * CELL_SIZE)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(padding, padding + i * CELL_SIZE)
      ctx.lineTo(padding + (boardSize - 1) * CELL_SIZE, padding + i * CELL_SIZE)
      ctx.stroke()
    }

    // Star points
    ctx.fillStyle = '#000'
    starPoints.forEach(([x, y]) => {
      ctx.beginPath()
      ctx.arc(padding + x * CELL_SIZE, padding + y * CELL_SIZE, 2.5, 0, Math.PI * 2)
      ctx.fill()
    })

    // Stones
    boardState.forEach((row, y) => {
      row.forEach((cell, x) => {
        if (cell !== 0) {
          const cx = padding + x * CELL_SIZE
          const cy = padding + y * CELL_SIZE
          const radius = CELL_SIZE * 0.44

          const gradient = ctx.createRadialGradient(
            cx - radius * 0.3, cy - radius * 0.3, radius * 0.1,
            cx, cy, radius
          )
          if (cell === 1) {
            gradient.addColorStop(0, '#555')
            gradient.addColorStop(1, '#000')
          } else {
            gradient.addColorStop(0, '#fff')
            gradient.addColorStop(1, '#ccc')
          }

          ctx.fillStyle = gradient
          ctx.beginPath()
          ctx.arc(cx, cy, radius, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = cell === 1 ? '#000' : '#999'
          ctx.lineWidth = 0.8
          ctx.stroke()
        }
      })
    })

    // Last move marker
    if (lastMove && lastMove.x >= 0 && boardState[lastMove.y]?.[lastMove.x] === (lastMove.color === 'black' ? 1 : 2)) {
      const cx = padding + lastMove.x * CELL_SIZE
      const cy = padding + lastMove.y * CELL_SIZE
      ctx.fillStyle = lastMove.color === 'black' ? '#fff' : '#000'
      ctx.beginPath()
      ctx.arc(cx, cy, CELL_SIZE * 0.13, 0, Math.PI * 2)
      ctx.fill()
    }

    // Move numbers for last few moves
    const lastMoves = moves.slice(Math.max(0, currentMoveIndex - 5), currentMoveIndex)
    lastMoves.forEach((m, i) => {
      if (m.x < 0 || boardState[m.y]?.[m.x] !== (m.color === 'black' ? 1 : 2)) return
      const cx = padding + m.x * CELL_SIZE
      const cy = padding + m.y * CELL_SIZE
      ctx.fillStyle = m.color === 'black' ? '#ccc' : '#333'
      ctx.font = `${CELL_SIZE * 0.35}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(currentMoveIndex - lastMoves.length + i + 1), cx, cy)
    })
  }, [boardState, boardSize, lastMove, moves, currentMoveIndex, starPoints])

  // Auto-play
  useEffect(() => {
    if (!isPlaying) return
    playTimerRef.current = setInterval(() => {
      if (currentMoveIndex >= moves.length - 1) {
        onMoveIndexChange(moves.length)
        setIsPlaying(false)
      } else {
        onMoveIndexChange(currentMoveIndex + 1)
      }
    }, 1000 / speed)
    return () => {
      if (playTimerRef.current) clearInterval(playTimerRef.current)
    }
  }, [isPlaying, speed, currentMoveIndex, moves.length, onMoveIndexChange])

  const togglePlay = () => setIsPlaying(!isPlaying)
  const stepBack = () => onMoveIndexChange(Math.max(0, currentMoveIndex - 1))
  const stepForward = () => onMoveIndexChange(Math.min(moves.length, currentMoveIndex + 1))
  const goToStart = () => onMoveIndexChange(0)
  const goToEnd = () => onMoveIndexChange(moves.length)

  const currentMove = currentMoveIndex > 0 ? moves[currentMoveIndex - 1] : null
  const moveLabel = currentMove && currentMove.x >= 0
    ? `${currentMove.color === 'black' ? '黑' : '白'} ${String.fromCharCode(65 + currentMove.x)}${boardSize - currentMove.y}`
    : currentMoveIndex === 0 ? '开始' : '停手'

  return (
    <Card className="animate-scale-in">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center justify-between">
          <span>棋谱回放</span>
          <span className="text-sm font-normal text-muted-foreground">
            第 {currentMoveIndex} / {moves.length} 手
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Mini board — max-width caps it at native size, w-full lets it shrink on phones */}
        <div className="flex justify-center">
          <div
            className="w-full rounded-lg shadow-md overflow-hidden board-glow"
            style={{ maxWidth: (boardSize - 1) * CELL_SIZE + CELL_SIZE * 2 }}
          >
            <canvas ref={canvasRef} style={{ display: 'block' }} />
          </div>
        </div>

        {/* Current move info */}
        <div className="text-center text-sm text-muted-foreground">
          {moveLabel}
        </div>

        {controls && (
          <>
            {/* Controls */}
            <div className="flex items-center justify-center gap-1">
              <Button variant="ghost" size="icon" onClick={goToStart} disabled={currentMoveIndex === 0}>
                <SkipBack className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={stepBack} disabled={currentMoveIndex === 0}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="default" size="icon" onClick={togglePlay} className="mx-1">
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={stepForward} disabled={currentMoveIndex >= moves.length}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={goToEnd} disabled={currentMoveIndex >= moves.length}>
                <SkipForward className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onMoveIndexChange(0)}
                disabled={currentMoveIndex === 0}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>

            {/* Speed control */}
            <div className="flex items-center justify-center gap-2">
              <span className="text-xs text-muted-foreground">速度:</span>
              {[0.5, 1, 2, 4].map(s => (
                <Button
                  key={s}
                  variant={speed === s ? 'default' : 'outline'}
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSpeed(s)}
                >
                  {s}x
                </Button>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
