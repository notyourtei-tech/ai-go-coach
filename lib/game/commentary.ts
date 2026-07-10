// AI 同屏解说：把已有的逐手复盘/诊断数据（胜率、胜率变化、失误、AI 推荐）
// 转换成「直播解说员」的口播文案。复用 lib/api/games 落库的 analyses 字段。

export interface CommentaryMove {
  moveNumber: number
  x: number
  y: number
  color: 'black' | 'white'
}

export interface CommentaryAnalysis {
  moveNumber: number
  winrate: number | null // 落子方视角 0-1
  winrateChange: number | null // 相对上一手落子方的变化
  isMistake: boolean
  mistakeSeverity: string | null
  recommendation: string | null
  explanation: string | null
  source: string | null
}

export type CommentaryTone = 'good' | 'bad' | 'normal'

export interface CommentaryResult {
  title: string
  text: string
  tone: CommentaryTone
  /** 黑方视角胜率（0-1），用于进度提示；无数据时为 null */
  winrateBlack: number | null
}

const GTP_LETTERS = 'ABCDEFGHJKLMNOPQRST'

export function gtpCoord(x: number, y: number, boardSize: number): string {
  if (x < 0) return '停'
  return `${GTP_LETTERS[x] ?? '?'}${boardSize - y}`
}

interface BuildOpts {
  ended?: boolean
  totalMoves?: number
}

/**
 * 生成某一手的口播文案。
 * - 每一手都会产出一句自然语言讲解（类似直播解说）。
 * - 关键点（好棋 / 失误）会附加更明确的评语与 AI 推荐。
 * - 数据全部来自已保存的 analyses（复用复盘/诊断能力）。
 */
export function buildCommentary(
  move: CommentaryMove | null,
  analysis: CommentaryAnalysis | null,
  boardSize: number,
  opts: BuildOpts = {},
): CommentaryResult {
  // 终局收尾
  if (!move) {
    if (opts.ended && (opts.totalMoves ?? 0) > 0) {
      return {
        title: '讲解完毕',
        text: `本局共 ${opts.totalMoves} 手，AI 解说到此结束。可以回看任何一手，或用语音重听重点。`,
        tone: 'normal',
        winrateBlack: null,
      }
    }
    return {
      title: '准备开始',
      text: '对局即将开始，让我们跟着 AI 的视角，一步一步拆解这盘棋。',
      tone: 'normal',
      winrateBlack: null,
    }
  }

  const colorLabel = move.color === 'black' ? '黑' : '白'
  const n = move.moveNumber
  const coord = gtpCoord(move.x, move.y, boardSize)

  // 虚手（停手）
  if (move.x < 0) {
    return {
      title: `第${n}手 · ${colorLabel}方停手`,
      text: `第${n}手，${colorLabel}方选择停手（虚手），通常是在局势已定或准备数子收束时的策略。`,
      tone: 'normal',
      winrateBlack: analysis?.winrate != null
        ? (move.color === 'black' ? analysis.winrate : 1 - analysis.winrate)
        : null,
    }
  }

  // 开场白
  let intro = `第${n}手，${colorLabel}方落子 ${coord}。`
  if (n === 1) intro = `开局！${colorLabel}方第一手占据 ${coord}，布局就此展开。`
  else if (n <= 4) intro = `第${n}手，${colorLabel}方在 ${coord} 继续布阵。`

  let evalText = ''
  let tone: CommentaryTone = 'normal'
  let verdict = ''

  if (analysis) {
    const wr = analysis.winrate
    const change = analysis.winrateChange
    if (wr != null) {
      const pct = (wr * 100).toFixed(0)
      if (change != null && Math.abs(change) >= 0.02) {
        const dir = change >= 0 ? '上升' : '下降'
        evalText += `此手后${colorLabel}方胜率约 ${pct}%，较上一手${dir} ${(Math.abs(change) * 100).toFixed(1)}%。`
      } else {
        evalText += `此手后${colorLabel}方胜率约 ${pct}%，局面大致均势。`
      }
    }

    if (analysis.isMistake) {
      tone = 'bad'
      verdict = analysis.mistakeSeverity === 'critical'
        ? '这是一步严重失误，胜率大幅流失，需要重点复盘。'
        : '这是一步偏缓的失误，稍显勉强。'
    } else if ((analysis.winrateChange ?? 0) > 0.05) {
      tone = 'good'
      verdict = '这是一步好棋，进一步巩固了局势。'
    } else {
      verdict = '局面平稳推进，属于正常的行棋。'
    }

    if (analysis.recommendation) evalText += `AI 建议可参考 ${analysis.recommendation}。`
    if (analysis.explanation) evalText += ` ${analysis.explanation}`
  } else {
    verdict = '本手暂无 AI 评分数据，按形势平稳处理。'
  }

  const title =
    `第${n}手 · ${colorLabel}方 ${coord}` +
    (tone === 'good' ? ' · 好棋' : tone === 'bad' ? ' · 失误' : '')

  const text = intro + evalText + (verdict ? ' ' + verdict : '')
  const winrateBlack = analysis?.winrate != null
    ? (move.color === 'black' ? analysis.winrate : 1 - analysis.winrate)
    : null

  return { title, text, tone, winrateBlack }
}
