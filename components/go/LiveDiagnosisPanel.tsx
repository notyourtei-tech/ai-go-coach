'use client'

import { useState, type CSSProperties } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  AlertCircle, Lightbulb, BookOpen, ArrowRight, Target,
  TrendingUp, ChevronDown, ChevronUp, Activity, Zap, SkipForward
} from 'lucide-react'
import type { LiveDiagnosis, LiveIssue, PracticeSuggestion, WeaknessSummary } from '@/lib/game/live-analyzer'
import { getCategoryIcon } from '@/lib/game/live-analyzer'

interface LiveDiagnosisPanelProps {
  diagnosis: LiveDiagnosis | null
  recentIssues: LiveIssue[]
  isAnalyzing: boolean
  onPracticeCategory: (category: string) => void
  onSwitchDifficulty: () => void
  currentDifficulty: string
  currentPhase: string
  playerMoveCount: number
}

const GRADE_STYLES: Record<string, { bg: string; shadow: string }> = {
  'A': { bg: 'linear-gradient(135deg,#16a34a,#22c55e)', shadow: 'rgba(22,163,74,0.4)' },
  'B': { bg: 'linear-gradient(135deg,#2563eb,#3b82f6)', shadow: 'rgba(37,99,235,0.4)' },
  'C': { bg: 'linear-gradient(135deg,#d97706,#f59e0b)', shadow: 'rgba(217,119,6,0.4)' },
  'D': { bg: 'linear-gradient(135deg,#dc2626,#ef4444)', shadow: 'rgba(220,38,38,0.4)' },
  '—': { bg: 'linear-gradient(135deg,#6b7280,#9ca3af)', shadow: 'rgba(0,0,0,0.3)' },
}

const ISSUE_ICONS: Record<string, React.ReactNode> = {
  warning: <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />,
  mistake: <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />,
  suggestion: <Lightbulb className="w-4 h-4 text-blue-500 shrink-0" />,
}

const SEVERITY_COLORS: Record<string, string> = {
  high: 'border-l-red-400 bg-red-50/60 dark:bg-red-950/20',
  medium: 'border-l-amber-400 bg-amber-50/60 dark:bg-amber-950/20',
  low: 'border-l-blue-400 bg-blue-50/60 dark:bg-blue-950/20',
}

const SEVERITY_BADGE: Record<string, string> = {
  high: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  medium: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  low: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
}

const SEVERITY_LABEL: Record<string, string> = {
  high: '严重', medium: '中等', low: '轻微',
}

export default function LiveDiagnosisPanel({
  diagnosis,
  recentIssues,
  isAnalyzing,
  onPracticeCategory,
  onSwitchDifficulty,
  currentDifficulty,
  currentPhase,
  playerMoveCount,
}: LiveDiagnosisPanelProps) {
  const [expandedIssues, setExpandedIssues] = useState(true)
  const [expandedWeakness, setExpandedWeakness] = useState(true)
  const [expandedPractice, setExpandedPractice] = useState(true)


  const difficultyLabel = currentDifficulty === 'easy' ? '简单' : currentDifficulty === 'medium' ? '中等' : '困难'
  const phaseLabel = currentPhase === 'opening' ? '布局' : currentPhase === 'midgame' ? '中盘' : '收官'
  const maxWeakness = diagnosis && diagnosis.accumulatedWeaknesses.length > 0
    ? Math.max(...diagnosis.accumulatedWeaknesses.map(w => w.count))
    : 1

  if (!diagnosis && recentIssues.length === 0 && !isAnalyzing) {
    return (
      <div className="glass-card rounded-xl p-4 panel-fade">
        <div className="flex items-center gap-2 mb-2">
          <Activity className="w-4 h-4 text-amber-500" />
          <span className="font-semibold text-sm">AI 实时诊断</span>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          下几步棋后，AI 将开始分析你的着法，并给出实时建议与练习推荐。
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 panel-fade">
      {/* Header Card */}
      <div className="glass-card rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border/50">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-500" />
            <span className="font-semibold text-sm">AI 实时诊断</span>
            {isAnalyzing && (
              <span className="ml-auto flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                分析中
              </span>
            )}
          </div>
        </div>
        <div className="p-4 space-y-3">
          {/* Grade + Phase + Move Count */}
          <div className="flex items-center gap-3">
            {diagnosis && (
              <div
                className="grade-badge text-2xl font-extrabold w-14 h-14 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: (GRADE_STYLES[diagnosis.currentGrade] || GRADE_STYLES['—']).bg,
                  '--gb-shadow': (GRADE_STYLES[diagnosis.currentGrade] || GRADE_STYLES['—']).shadow,
                } as CSSProperties}
              >
                {diagnosis.currentGrade}
              </div>
            )}
            <div className="flex-1 space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="chip">{phaseLabel}阶段</span>
                <span className="chip">已走 {playerMoveCount} 手</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {diagnosis?.overallAssessment || '正在分析你的棋风...'}
              </p>
            </div>
          </div>

          {/* Difficulty switch */}
          <div className="flex items-center justify-between pt-3 border-t border-border/50">
            <span className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-500" />AI 棋力
            </span>
            <Button onClick={onSwitchDifficulty} variant="outline" size="sm" className="h-7 text-xs gap-1 hover:border-amber-400 transition-colors">
              <span className={`w-1.5 h-1.5 rounded-full ${
                currentDifficulty === 'easy' ? 'bg-green-500'
                : currentDifficulty === 'medium' ? 'bg-amber-500' : 'bg-red-500'
              }`} />
              {difficultyLabel}
              <ArrowRight className="w-3 h-3" />
            </Button>
          </div>
        </div>
      </div>

      {/* Recent Issues */}
      {recentIssues.length > 0 && (
        <div className="glass-card rounded-xl overflow-hidden">
          <div
            className="px-4 py-2.5 flex items-center justify-between cursor-pointer select-none"
            onClick={() => setExpandedIssues(!expandedIssues)}
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              <span className="text-sm font-medium">最新发现</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                {recentIssues.length}
              </span>
            </div>
            {expandedIssues ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
          {expandedIssues && (
            <div className="px-3 pb-3 space-y-2">
              {recentIssues.map((issue) => (
                <div
                  key={issue.id}
                  className={`issue-in p-2.5 rounded-lg border-l-2 text-xs ${SEVERITY_COLORS[issue.severity] || ''}`}
                >
                  <div className="flex items-start gap-2">
                    {ISSUE_ICONS[issue.type]}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{issue.categoryLabel}</span>
                        <span className="text-gray-600 dark:text-gray-300">· 第{issue.moveNumber}手</span>
                      </div>
                      <p className="text-gray-700 dark:text-gray-300 leading-relaxed">{issue.message}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Accumulated Weaknesses */}
      {diagnosis && diagnosis.accumulatedWeaknesses.length > 0 && (
        <div className="glass-card rounded-xl overflow-hidden">
          <div
            className="px-4 py-2.5 flex items-center justify-between cursor-pointer select-none"
            onClick={() => setExpandedWeakness(!expandedWeakness)}
          >
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-red-500" />
              <span className="text-sm font-medium">需改进</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300">
                {diagnosis.accumulatedWeaknesses.length}
              </span>
            </div>
            {expandedWeakness ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
          {expandedWeakness && (
            <div className="px-3 pb-3 space-y-2">
              {diagnosis.accumulatedWeaknesses.map((w, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-muted/40">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base">{getCategoryIcon(w.category)}</span>
                      <span className="font-medium text-xs truncate">{w.categoryLabel}</span>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${SEVERITY_BADGE[w.severity] || SEVERITY_BADGE.low}`}>
                      {SEVERITY_LABEL[w.severity] || '轻微'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="progress-track flex-1">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.max(12, (w.count / maxWeakness) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground w-12 text-right shrink-0">
                      {w.count} 次
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Practice Suggestions */}
      {diagnosis && diagnosis.suggestedPractice.length > 0 && (
        <div className="glass-card rounded-xl overflow-hidden">
          <div
            className="px-4 py-2.5 flex items-center justify-between cursor-pointer select-none"
            onClick={() => setExpandedPractice(!expandedPractice)}
          >
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-blue-500" />
              <span className="text-sm font-medium">推荐练习</span>
            </div>
            {expandedPractice ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
          {expandedPractice && (
            <div className="px-3 pb-3 space-y-2">
              {diagnosis.suggestedPractice.map((p, i) => (
                <Button
                  key={i}
                  onClick={() => onPracticeCategory(p.category)}
                  variant="outline"
                  size="sm"
                  className="w-full justify-between h-auto py-2.5 text-xs group hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/20 hover-lift transition-all"
                >
                  <div className="flex items-center gap-2 text-left min-w-0">
                    <span className="text-lg shrink-0">{p.icon}</span>
                    <div className="min-w-0">
                      <div className="font-medium">{p.categoryLabel}练习</div>
                      <div className="text-muted-foreground text-[10px] truncate">{p.description}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] text-muted-foreground">{p.problemCount}题</span>
                    <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </Button>
              ))}

              {/* Interrupt game button */}
              <div className="pt-2 border-t border-border/50">
                <Button
                  onClick={() => onPracticeCategory('interrupt')}
                  variant="ghost"
                  size="sm"
                  className="w-full text-xs text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 gap-2"
                >
                  <SkipForward className="w-3 h-3" />
                  暂停对局，去练习中心
                  <ArrowRight className="w-3 h-3" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
