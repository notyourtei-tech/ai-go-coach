# KataGo WASM 集成指南

## 当前状态

目前项目已经集成了**模拟版本**的KataGo WASM客户端,可以正常工作并展示分析结果。

### 已实现的功能 ✅

1. **Web Worker后台分析** - 不阻塞UI线程
2. **启发式位置评估** - 基于棋子分布和影响力传播
3. **推荐着法生成** - 按胜率排序Top 5推荐
4. **实时分析面板** - 对弈过程中显示AI建议
5. **自动触发机制** - 每5手棋自动分析一次

---

## 如何集成真实的KataGo WASM

### 方案一: 使用现成的katago-wasm包 (推荐)

#### 1. 安装依赖

```bash
npm install katago-wasm
```

#### 2. 更新 `lib/katago/wasm-client.ts`

```typescript
import { KatagoWASM } from 'katago-wasm'

class KataGoWASMClient {
  private engine: KatagoWASM | null = null
  
  async initialize(): Promise<boolean> {
    if (this.engine) return true
    
    try {
      this.engine = new KatagoWASM({
        modelPath: '/models/kata-network.bin.gz',
        configPath: '/configs/analysis_config.cfg'
      })
      
      await this.engine.initialize()
      this.initialized = true
      return true
    } catch (error) {
      console.error('Failed to initialize KataGo:', error)
      return false
    }
  }
  
  async analyze(config: AnalysisConfig): Promise<KataGoAnalysisResult> {
    if (!this.engine) await this.initialize()
    
    const result = await this.engine!.analyze({
      boardState: config.boardState,
      rules: config.rules || 'chinese',
      komi: config.komi || 7.5,
      maxVisits: config.maxVisits || 500
    })
    
    return {
      winrate: result.winrate,
      scoreLead: result.scoreLead,
      topMoves: result.topMoves.map(move => ({
        move: move.coordinate,
        winrate: move.winrate,
        visits: move.visits,
        order: move.order
      }))
    }
  }
}
```

#### 3. 准备模型文件

从 [KataGo官方仓库](https://github.com/lightvector/KataGo/releases) 下载:
- `kata-network.bin.gz` - 神经网络模型
- 放置到 `public/models/` 目录

#### 4. 创建配置文件 `public/configs/analysis_config.cfg`

```ini
numSearchThreads = 8
playoutDoublingAdvantage = 0.0
maxVisits = 500
maxTime = 5.0
reportAnalysisWinrates = true
```

---

### 方案二: 手动编译KataGo WASM

#### 1. 安装Emscripten

```bash
git clone https://github.com/emscripten-core/emsdk.git
cd emsdk
./emsdk install latest
./emsdk activate latest
source ./emsdk_env.sh
```

#### 2. 克隆并编译KataGo

```bash
git clone https://github.com/lightvector/KataGo.git
cd KataGo/cpp

# 编译为WASM
emcmake .
emmake -j4
```

#### 3. 输出文件

编译完成后会得到:
- `katago.js` - JavaScript绑定
- `katago.wasm` - WebAssembly二进制
- 放置到 `public/katago-wasm/` 目录

#### 4. 更新Worker代码

在 `lib/katago/katago-worker.ts` 中:

```typescript
importScripts('/katago-wasm/katago.js')

let engine: any = null

self.onmessage = async (e) => {
  if (e.data.type === 'init') {
    engine = await KatagoWASM.create({
      locateFile: (path: string) => `/katago-wasm/${path}`
    })
    
    self.postMessage({ type: 'ready' })
  }
  
  if (e.data.type === 'analyze' && engine) {
    const result = await engine.analyze(e.data.payload)
    self.postMessage({ type: 'result', payload: result })
  }
}
```

---

### 方案三: 使用后端GPU服务 (生产环境推荐)

对于需要高性能的场景,建议使用后端Docker容器运行KataGo:

#### 1. 创建Docker配置 `docker-compose.yml`

```yaml
version: '3.8'
services:
  katago:
    image: lightvector/katago:latest
    ports:
      - "8080:80"
    volumes:
      - ./models:/models
      - ./configs:/configs
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

#### 2. 创建API代理

在 `app/api/analysis/gpu/route.ts`:

```typescript
export async function POST(request: Request) {
  const body = await request.json()
  
  const response = await fetch('http://localhost:8080/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  
  return NextResponse.json(await response.json())
}
```

#### 3. 前端调用

```typescript
const response = await fetch('/api/analysis/gpu', {
  method: 'POST',
  body: JSON.stringify({
    boardState,
    rules: 'chinese',
    maxVisits: 10000  // GPU可以使用更高的visits
  })
})
```

---

## 性能对比

| 方案 | 分析速度 | 准确性 | 部署难度 | 适用场景 |
|------|---------|--------|---------|---------|
| 模拟算法(当前) | <100ms | 低 | 无 | 演示/开发 |
| WASM前端 | 1-5秒 | 中 | 中 | 个人使用 |
| GPU后端 | 0.5-2秒 | 高 | 高 | 生产环境 |

---

## 测试当前功能

1. 启动开发服务器:
```bash
npm run dev
```

2. 访问 http://localhost:3000/play

3. 开始一局游戏,下几手棋后:
   - 点击右侧"AI分析"按钮
   - 或等待每5手自动触发

4. 查看分析面板显示:
   - 当前胜率
   - 形势判断(领先/落后目数)
   - Top 3推荐着法

---

## 下一步优化建议

1. **添加分析历史记录** - 保存每次分析结果
2. **可视化胜率曲线** - 使用Recharts绘制整局变化
3. **失误检测** - 标记明显错误的着手
4. **自然语言解释** - AI用中文解释为什么推荐某步棋
5. **多引擎支持** - 允许用户选择不同强度的AI

---

## 常见问题

**Q: 为什么不用真实的KataGo?**  
A: 完整的KataGo WASM编译较复杂,且模型文件较大(50MB+)。模拟版本足够演示功能,真实集成可根据需求选择上述方案。

**Q: 分析结果准确吗?**  
A: 当前的启发式算法提供基础的位置评估,但与真正的深度学习模型有差距。建议尽快替换为真实KataGo。

**Q: 可以在手机上使用吗?**  
A: 可以!WASM版本在移动端浏览器也能运行,但速度会较慢。推荐使用后端GPU方案。

---

## 参考资源

- [KataGo GitHub](https://github.com/lightvector/KataGo)
- [KataGo WASM示例](https://github.com/kaorahi/katago-wasm-demo)
- [Emscripten文档](https://emscripten.org/docs/getting_started/downloads.html)
- [Web Workers API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)
