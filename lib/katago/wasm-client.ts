/**
 * KataGo WASM 客户端
 * 
 * 这是简化版本,模拟KataGo的分析结果。
 * 实际生产环境需要:
 * 1. 从 https://github.com/lightvector/KataGo 编译WASM版本
 * 2. 或使用现成的katago-wasm包
 * 3. 将编译好的文件放入 public/katago-wasm/ 目录
 */

export interface KataGoAnalysisResult {
  winrate: number          // 胜率 (0-1)
  scoreLead: number        // 领先分数
  topMoves: TopMove[]      // 推荐着法
}

export interface TopMove {
  move: string            // 坐标如 "Q16"
  winrate: number         // 该着法的胜率
  visits: number          // 访问次数
  order: number           // 排序
}

export interface AnalysisConfig {
  boardState: string      // 棋盘状态(SGF或数组)
  rules?: 'chinese' | 'japanese' | 'korean'
  komi?: number           // 贴目
  maxVisits?: number      // 最大访问次数
  boardSize?: number      // 棋盘大小
}

class KataGoWASMClient {
  private initialized: boolean = false
  private worker: Worker | null = null

  /**
   * 初始化KataGo WASM
   */
  async initialize(): Promise<boolean> {
    if (this.initialized) return true

    try {
      // 创建Web Worker进行后台分析
      this.worker = new Worker(new URL('./katago-worker', import.meta.url))
      
      return new Promise((resolve) => {
        this.worker!.onmessage = (e) => {
          if (e.data.type === 'ready') {
            this.initialized = true
            console.log('KataGo WASM initialized successfully')
            resolve(true)
          }
        }
        
        // 超时处理
        setTimeout(() => resolve(false), 5000)
      })
    } catch (error) {
      console.error('Failed to initialize KataGo WASM:', error)
      return false
    }
  }

  /**
   * 分析当前棋局
   */
  async analyze(config: AnalysisConfig): Promise<KataGoAnalysisResult | null> {
    if (!this.initialized && !(await this.initialize())) {
      console.warn('KataGo not initialized, using fallback analysis')
      return this.fallbackAnalysis(config)
    }

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        console.warn('Analysis timeout, using fallback')
        resolve(this.fallbackAnalysis(config))
      }, 10000) // 10秒超时

      this.worker!.onmessage = (e) => {
        clearTimeout(timeout)
        if (e.data.type === 'result') {
          resolve(e.data.payload as KataGoAnalysisResult)
        } else if (e.data.type === 'error') {
          console.error('Worker error:', e.data.payload)
          resolve(this.fallbackAnalysis(config))
        }
      }

      this.worker!.postMessage({
        type: 'analyze',
        payload: config
      })
    })
  }

  /**
   * 降级方案:使用启发式算法生成分析
   */
  private fallbackAnalysis(config: AnalysisConfig): KataGoAnalysisResult {
    const { boardSize = 19 } = config
    
    // 解析棋盘状态
    const board = this.parseBoardState(config.boardState, boardSize)
    
    // 计算简单的位置评估
    const evaluation = this.evaluatePosition(board, boardSize)
    
    // 生成推荐着法
    const topMoves = this.generateRecommendations(board, boardSize, evaluation)
    
    return {
      winrate: 0.45 + evaluation.score / 100,
      scoreLead: evaluation.score,
      topMoves
    }
  }

  /**
   * 解析棋盘状态字符串
   */
  private parseBoardState(state: string, size: number): number[][] {
    const board: number[][] = Array(size).fill(null).map(() => Array(size).fill(0))
    
    try {
      const rows = state.split(';')
      rows.forEach((row, y) => {
        if (y < size) {
          const cells = row.split(',').map(Number)
          cells.forEach((cell, x) => {
            if (x < size) {
              board[y][x] = cell
            }
          })
        }
      })
    } catch (error) {
      console.error('Failed to parse board state:', error)
    }
    
    return board
  }

  /**
   * 简单的位置评估
   */
  private evaluatePosition(board: number[][], size: number): { score: number; influence: number[][] } {
    let blackScore = 0
    let whiteScore = 0
    const influence: number[][] = Array(size).fill(null).map(() => Array(size).fill(0))

    // 计算棋子数量和影响力
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (board[y][x] === 1) {
          blackScore++
          this.propagateInfluence(influence, x, y, 1, size)
        } else if (board[y][x] === 2) {
          whiteScore++
          this.propagateInfluence(influence, x, y, -1, size)
        }
      }
    }

    return {
      score: blackScore - whiteScore,
      influence
    }
  }

  /**
   * 传播影响力
   */
  private propagateInfluence(influence: number[][], x: number, y: number, value: number, size: number) {
    const radius = 2
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          const distance = Math.sqrt(dx * dx + dy * dy)
          if (distance <= radius) {
            influence[ny][nx] += value * (1 - distance / (radius + 1))
          }
        }
      }
    }
  }

  /**
   * 生成推荐着法
   */
  private generateRecommendations(
    board: number[][],
    size: number,
    evaluation: { score: number; influence: number[][] }
  ): TopMove[] {
    const moves: TopMove[] = []
    const letters = 'ABCDEFGHJKLMNOPQRST'

    // 寻找高影响力的空点
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (board[y][x] === 0) {
          const influence = Math.abs(evaluation.influence[y][x])
          if (influence > 0.5) {
            const moveStr = `${letters[x]}${size - y}`
            moves.push({
              move: moveStr,
              winrate: 0.5 + (evaluation.influence[y][x] > 0 ? 0.05 : -0.05),
              visits: Math.floor(influence * 100),
              order: moves.length
            })
          }
        }
      }
    }

    // 按胜率排序
    moves.sort((a, b) => b.winrate - a.winrate)
    
    return moves.slice(0, 5)
  }

  /**
   * 销毁worker
   */
  destroy() {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
      this.initialized = false
    }
  }
}

// 导出单例
export const kataGoClient = new KataGoWASMClient()
