'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { AlertCircle, CheckCircle, Target, BookOpen, ArrowRight } from 'lucide-react'
import type { GameAnalysisResult, Weakness } from '@/lib/game/game-analyzer'
import type { PracticeProblem } from '@/lib/game/problem-generator'
import { getRankLevel } from '@/lib/game/rank-curriculum'
import type { AIDifficulty } from '@/stores/useGameStore'
import PracticeMode from './PracticeMode'

function SectionCard({ title, icon, children, accent }: {
  title: string; icon: React.ReactNode; children: React.ReactNode; accent?: string
}) {
  return (
    <div className="glass-card rounded-xl overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/50 flex items-center gap-2">
        <span className={accent}>{icon}</span>
        <h3 className="font-semibold text-sm">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </div>
  )
}

interface GameDiagnosisProps {
  analysis: GameAnalysisResult
  problems: PracticeProblem[]
  onBackToGame: () => void
  /** 玩家当前段位（AIDifficulty），用于展示该段位应掌握的能力。 */
  difficulty?: AIDifficulty
}

export default function GameDiagnosis({ analysis, problems, onBackToGame, difficulty }: GameDiagnosisProps) {
  const [showPractice, setShowPractice] = useState(false)
  const [currentProblemIndex, setCurrentProblemIndex] = useState(0)

  if (showPractice) {
    return (
      <PracticeMode
        problems={problems}
        currentIndex={currentProblemIndex}
        onNext={() => setCurrentProblemIndex(prev => Math.min(prev + 1, problems.length - 1))}
        onBack={() => setShowPractice(false)}
      />
    )
  }

  const gradeGradients: Record<string, string> = {
    A: 'linear-gradient(135deg,#16a34a,#22c55e)',
    B: 'linear-gradient(135deg,#2563eb,#3b82f6)',
    C: 'linear-gradient(135deg,#d97706,#f59e0b)',
    D: 'linear-gradient(135deg,#dc2626,#ef4444)',
  }

  const severityIcons: Record<string, React.ReactNode> = {
    high: <AlertCircle className="w-5 h-5 text-red-500" />,
    medium: <AlertCircle className="w-5 h-5 text-orange-500" />,
    low: <AlertCircle className="w-5 h-5 text-yellow-500" />,
  }

  const severityLabels: Record<string, string> = {
    high: '严重',
    medium: '中等',
    low: '轻微',
  }

  return (
    <div className="space-y-5">
      {/* Overall Grade */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-6 py-6 text-center">
          <h2 className="text-2xl font-extrabold mb-4">AI 诊断报告</h2>
          <div
            className="grade-badge inline-flex items-center justify-center text-6xl font-extrabold w-24 h-24 rounded-2xl mx-auto"
            style={{ background: gradeGradients[analysis.overallGrade] || gradeGradients.D }}
          >
            {analysis.overallGrade}
          </div>
          <p className="mt-4 text-center text-muted-foreground leading-relaxed max-w-md mx-auto">
            {analysis.summary}
          </p>
        </div>
      </div>

      {/* Strengths */}
      {analysis.strengths.length > 0 && (
        <SectionCard title="你的优势" icon={<CheckCircle className="w-5 h-5" />} accent="text-green-600">
          <div className="flex flex-wrap gap-2">
            {analysis.strengths.map((s, i) => (
              <span key={i} className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 rounded-full text-sm">
                {s}
              </span>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Weaknesses */}
      {analysis.weaknesses.length > 0 && (
        <SectionCard title="需要改进" icon={<AlertCircle className="w-5 h-5" />} accent="text-red-600">
          <div className="space-y-3">
            {analysis.weaknesses.map((weakness, i) => (
              <WeaknessCard key={i} weakness={weakness} severityIcons={severityIcons} severityLabels={severityLabels} />
            ))}
          </div>
        </SectionCard>
      )}

      {/* Recommended Focus */}
      {analysis.recommendedFocus.length > 0 && (
        <SectionCard title="推荐训练方向" icon={<Target className="w-5 h-5" />} accent="text-blue-600">
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              根据你的对局分析，AI 为你准备了 {problems.length} 道针对性练习题。
            </p>
            <div className="flex flex-wrap gap-2">
              {analysis.recommendedFocus.map((cat, i) => (
                <span key={i} className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded-full text-sm font-medium">
                  {getCategoryLabel(cat)}
                </span>
              ))}
            </div>
          </div>
        </SectionCard>
      )}

      {/* Rank-level learning target (curriculum) */}
      {(() => {
        if (!difficulty) return null
        const lv = getRankLevel(difficulty)
        if (!lv) return null
        return (
          <SectionCard title={`段位学习目标 · ${lv.label}（${lv.tierLabel}）`} icon={<Target className="w-5 h-5" />} accent="text-amber-600">
            <p className="text-sm text-muted-foreground mb-2">{lv.summary}</p>
            <div className="flex flex-wrap gap-2">
              {lv.skills.map((s, i) => (
                <span key={i} className="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300">
                  {s}
                </span>
              ))}
            </div>
          </SectionCard>
        )
      })()}

      {/* Actions */}
      <div className="flex gap-3">
        <Button onClick={onBackToGame} variant="outline" className="flex-1">
          再来一局
        </Button>
        <Button onClick={() => setShowPractice(true)} className="flex-1 hover-lift">
          <BookOpen className="w-4 h-4 mr-2" />
          开始专项练习
          <ArrowRight className="w-4 h-4 ml-2" />
        </Button>
      </div>
    </div>
  )
}

function WeaknessCard({ weakness, severityIcons, severityLabels }: {
  weakness: Weakness
  severityIcons: Record<string, React.ReactNode>
  severityLabels: Record<string, string>
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="border border-border/60 rounded-lg p-4 hover:shadow-sm transition-shadow bg-muted/30">
      <div
        className="flex items-center justify-between cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          {severityIcons[weakness.severity]}
          <div>
            <div className="font-semibold">{weakness.label}</div>
            <div className="text-sm text-muted-foreground">{weakness.description}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">
            出现 {weakness.occurrences} 次
          </span>
          <span className={`px-2 py-0.5 text-xs rounded-full ${
            weakness.severity === 'high' ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
            : weakness.severity === 'medium' ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
            : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200'
          }`}>
            {severityLabels[weakness.severity]}
          </span>
        </div>
      </div>

      {expanded && weakness.examples.length > 0 && (
        <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
          {weakness.examples.map((ex, i) => (
            <div key={i} className="text-sm text-gray-700 dark:text-gray-300 pl-8 leading-relaxed">
              <span className="font-semibold text-gray-900 dark:text-gray-100">第{ex.moveNumber}手</span> ({String.fromCharCode(65 + ex.x)}{19 - ex.y})：{ex.explanation}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function getCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    opening: '布局定式',
    influence: '大局观',
    capture: '计算力',
    life_death: '死活',
    endgame: '收官',
    connection: '连接',
  }
  return labels[category] || category
}
