/**
 * KataGo Web Worker
 * 在后台线程中运行分析,避免阻塞UI
 */

interface WorkerMessage {
  type: 'analyze' | 'init'
  payload?: unknown
}

interface WorkerResponse {
  type: 'result' | 'error' | 'ready'
  payload?: unknown
}

// 模拟初始化
self.postMessage({ type: 'ready' } as WorkerResponse)

// 处理消息
self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  const { type, payload } = e.data

  if (type === 'analyze') {
    try {
      // 这里应该调用真实的KataGo WASM
      // 目前返回模拟数据
      const result = simulateAnalysis(payload as { boardSize?: number })
      
      self.postMessage({
        type: 'result',
        payload: result
      } as WorkerResponse)
    } catch (error) {
      self.postMessage({
        type: 'error',
        payload: (error as Error).message
      } as WorkerResponse)
    }
  }
}

function simulateAnalysis(config: { boardSize?: number }) {
  const baseWinrate = 0.45 + Math.random() * 0.1
  const letters = 'ABCDEFGHJKLMNOPQRST'
  const boardSize = config.boardSize || 19
  
  const topMoves = []
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(Math.random() * boardSize)
    const y = Math.floor(Math.random() * boardSize)
    topMoves.push({
      move: `${letters[x]}${boardSize - y}`,
      winrate: baseWinrate - (i * 0.02),
      visits: 1000 / (i + 1),
      order: i + 1
    })
  }

  return {
    winrate: baseWinrate,
    scoreLead: (baseWinrate - 0.5) * 20,
    topMoves
  }
}
