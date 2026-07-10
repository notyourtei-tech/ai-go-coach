'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Lightbulb, CheckCircle, ArrowRight, RotateCcw } from 'lucide-react'
import BackButton from '@/components/BackButton'
import type { PracticeProblem } from '@/lib/game/problem-generator'

interface PracticeModeProps {
  problems: PracticeProblem[]
  currentIndex: number
  onNext: () => void
  onBack: () => void
}

const CELL_SIZE = 36
const BOARD_PADDING = 28

export default function PracticeMode({ problems, currentIndex, onNext, onBack }: PracticeModeProps) {
  const [showHint, setShowHint] = useState(false)
  const [showAnswer, setShowAnswer] = useState(false)
  const [placedStone, setPlacedStone] = useState<{ x: number; y: number } | null>(null)
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const problem = problems[currentIndex]

  // Helper: convert grid coords to display label
  const coordLabel = (x: number, y: number) => {
    const letters = 'ABCDEFGHJKLMNOPQRST'
    return `${letters[x]}${problem.boardSize - y}`
  }

  // Draw board
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!problem) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const size = problem.boardSize
    const padding = BOARD_PADDING
    const boardPixelSize = (size - 1) * CELL_SIZE + padding * 2
    const dpr = window.devicePixelRatio || 1

    canvas.width = boardPixelSize * dpr
    canvas.height = boardPixelSize * dpr
    canvas.style.width = `${boardPixelSize}px`
    canvas.style.height = `${boardPixelSize}px`
    ctx.scale(dpr, dpr)

    // Wood background
    ctx.fillStyle = '#DEB887'
    ctx.fillRect(0, 0, boardPixelSize, boardPixelSize)

    // Grid lines
    ctx.strokeStyle = '#333'
    ctx.lineWidth = 1
    for (let i = 0; i < size; i++) {
      ctx.beginPath()
      ctx.moveTo(padding + i * CELL_SIZE, padding)
      ctx.lineTo(padding + i * CELL_SIZE, padding + (size - 1) * CELL_SIZE)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(padding, padding + i * CELL_SIZE)
      ctx.lineTo(padding + (size - 1) * CELL_SIZE, padding + i * CELL_SIZE)
      ctx.stroke()
    }

    // Star points
    const starPoints: Record<number, [number, number][]> = {
      19: [[3, 3], [3, 9], [3, 15], [9, 3], [9, 9], [9, 15], [15, 3], [15, 9], [15, 15]],
      13: [[3, 3], [3, 9], [6, 6], [9, 3], [9, 9]],
      9: [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]]
    }
    ctx.fillStyle = '#333'
    ;(starPoints[size] || []).forEach(([x, y]) => {
      ctx.beginPath()
      ctx.arc(padding + x * CELL_SIZE, padding + y * CELL_SIZE, 3, 0, Math.PI * 2)
      ctx.fill()
    })

    // Stones
    problem.boardState.forEach((row, y) => {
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
            gradient.addColorStop(1, '#111')
          } else {
            gradient.addColorStop(0, '#fff')
            gradient.addColorStop(1, '#ccc')
          }

          ctx.fillStyle = gradient
          ctx.beginPath()
          ctx.arc(cx, cy, radius, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = cell === 1 ? '#111' : '#aaa'
          ctx.lineWidth = 0.8
          ctx.stroke()
        }
      })
    })

    // Draw placed stone if any
    if (placedStone) {
      const cx = padding + placedStone.x * CELL_SIZE
      const cy = padding + placedStone.y * CELL_SIZE
      const radius = CELL_SIZE * 0.44

      const gradient = ctx.createRadialGradient(
        cx - radius * 0.3, cy - radius * 0.3, radius * 0.1,
        cx, cy, radius
      )
      gradient.addColorStop(0, '#555')
      gradient.addColorStop(1, '#111')

      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#111'
      ctx.lineWidth = 0.8
      ctx.stroke()

      // Show correctness indicator
      if (isCorrect !== null) {
        ctx.fillStyle = isCorrect ? 'rgba(34,197,94,0.9)' : 'rgba(239,68,68,0.9)'
        ctx.beginPath()
        ctx.arc(cx, cy, 9, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 11px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(isCorrect ? '✓' : '✗', cx, cy)
      }
    }

    // Coordinate labels - only on edges, small and subtle
    const letters = 'ABCDEFGHJKLMNOPQRST'
    ctx.fillStyle = '#999'
    ctx.font = '10px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < size; i++) {
      // Column letters at top
      ctx.fillText(letters[i], padding + i * CELL_SIZE, padding - 14)
      // Row numbers at left
      ctx.fillText(String(size - i), padding - 14, padding + i * CELL_SIZE)
    }
  }, [problem, placedStone, isCorrect])

  // Handle click on board
  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (showAnswer) return

    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    const padding = BOARD_PADDING
    const gridX = Math.round((x - padding) / CELL_SIZE)
    const gridY = Math.round((y - padding) / CELL_SIZE)

    if (gridX >= 0 && gridX < problem.boardSize && gridY >= 0 && gridY < problem.boardSize) {
      setPlacedStone({ x: gridX, y: gridY })

      const correct = problem.correctMoves.some(m => m.x === gridX && m.y === gridY)
      setIsCorrect(correct)
    }
  }, [problem, showAnswer])

  const handleNext = () => {
    setShowHint(false)
    setShowAnswer(false)
    setPlacedStone(null)
    setIsCorrect(null)
    onNext()
  }

  const handleRetry = () => {
    setPlacedStone(null)
    setIsCorrect(null)
  }

  if (!problem) return null

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <BackButton onClick={onBack} label="返回诊断" />
        <div className="text-sm text-muted-foreground">
          第 {currentIndex + 1} / {problems.length} 题
        </div>
      </div>

      {/* Problem Card */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <span>{problem.categoryLabel}</span>
              <span className={`px-2 py-0.5 text-xs rounded-full font-normal ${
                problem.difficulty === 3 ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                : problem.difficulty === 2 ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
                : 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
              }`}>
                {problem.difficulty === 3 ? '★★★ 高级' : problem.difficulty === 2 ? '★★ 中级' : '★ 初级'}
              </span>
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Question */}
          <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800">
            <h3 className="font-semibold text-amber-900 dark:text-amber-200 mb-1.5 text-sm uppercase tracking-wide">📋 题目</h3>
            <p className="text-gray-800 dark:text-gray-200 leading-relaxed">{problem.question}</p>
            {problem.tags && problem.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {problem.tags.map((t, i) => (
                  <span
                    key={i}
                    className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Board */}
          <div className="flex justify-center">
            <div className="inline-block rounded-lg shadow-md overflow-hidden border border-gray-200 dark:border-gray-700">
              <canvas
                ref={canvasRef}
                onClick={handleClick}
                className="cursor-pointer"
                style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
              />
            </div>
          </div>

          {/* Feedback */}
          {isCorrect !== null && (
            <div className={`p-4 rounded-lg ${
              isCorrect
                ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800'
                : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
            }`}>
              {isCorrect ? (
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-green-600 shrink-0" />
                  <span className="font-medium">正确！你找到了做活/杀棋的要点。</span>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-red-600 font-bold text-lg">✗</span>
                    <span className="font-medium">不对，再想想。</span>
                  </div>
                  <p className="text-sm mt-1 ml-7">
                    正确答案{problem.correctMoves.length > 1 ? '之一' : ''}：
                    <span className="font-mono font-bold ml-1">
                      {problem.correctMoves.map(m => coordLabel(m.x, m.y)).join(' 或 ')}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Hint */}
          {showHint && problem.hints.length > 0 && (
            <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-800">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="w-5 h-5 text-yellow-600 mt-0.5 shrink-0" />
                <div>
                  <h4 className="font-semibold text-yellow-800 dark:text-yellow-200 mb-1.5">💡 提示</h4>
                  <ul className="text-sm text-yellow-800 dark:text-yellow-200 space-y-1">
                    {problem.hints.map((hint, i) => (
                      <li key={i} className="leading-relaxed">• {hint}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Answer */}
          {showAnswer && (
            <div className="space-y-3">
              <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
                <div className="flex items-start gap-2.5">
                  <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
                  <div>
                    <h4 className="font-semibold text-green-800 dark:text-green-200 mb-1">✅ 解答</h4>
                    <p className="text-sm text-green-700 dark:text-green-300 leading-relaxed">
                      {problem.explanation}
                    </p>
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1.5 font-mono">
                      正确位置：{problem.correctMoves.map(m => coordLabel(m.x, m.y)).join('、')}
                    </p>
                  </div>
                </div>
              </div>
              <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                <div className="flex items-start gap-2.5">
                  <span className="text-lg shrink-0">🤖</span>
                  <div>
                    <h4 className="font-semibold text-blue-800 dark:text-blue-200 mb-1">AI 教练建议</h4>
                    <p className="text-sm text-blue-700 dark:text-blue-300 leading-relaxed">
                      {problem.aiTip}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="flex gap-3 pt-2">
            {!showHint && (
              <Button onClick={() => setShowHint(true)} variant="outline" className="flex-1">
                <Lightbulb className="w-4 h-4 mr-2" />
                查看提示
              </Button>
            )}
            {!showAnswer && isCorrect !== null && !isCorrect && (
              <Button onClick={handleRetry} variant="outline" className="flex-1">
                <RotateCcw className="w-4 h-4 mr-2" />
                重新尝试
              </Button>
            )}
            {!showAnswer ? (
              <Button onClick={() => setShowAnswer(true)} className="flex-1">
                <CheckCircle className="w-4 h-4 mr-2" />
                查看答案
              </Button>
            ) : currentIndex < problems.length - 1 ? (
              <Button onClick={handleNext} className="flex-1">
                下一题
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            ) : (
              <BackButton onClick={onBack} label="返回诊断报告" className="flex-1 justify-center" />
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
