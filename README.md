# Go Sensei AI - 智能围棋教学平台

一个基于Next.js、TypeScript和KataGo的现代化围棋AI教学平台。

## 🎯 项目目标

打造一个智能化的围棋学习平台,通过AI导师模式提供专业级对局分析、个性化学习建议和智能练习系统。

## ✨ 核心功能

- **在线对弈**: 支持19路/13路/9路棋盘,悔棋、SGF导入导出
- **AI分析**: KataGo引擎分析,标记关键失误,自然语言解释
- **个性化学习**: 基于历史数据识别弱点,生成学习建议
- **智能练习**: 死活题、手筋题、官子题,智能推荐难度

## 🛠️ 技术栈

- **前端**: Next.js 14 (App Router), React, TypeScript
- **样式**: TailwindCSS, shadcn/ui组件库
- **状态管理**: Zustand
- **数据库**: PostgreSQL + Prisma ORM
- **认证**: NextAuth.js v5
- **AI引擎**: KataGo (神经网络 + MCTS，与 AlphaGo/AlphaZero 同源思路)

## 🧠 引擎模式与 GPU 开关

对弈页的「AI 分析」采用**两段式交互**，兼顾流畅与深度：

| 模式 | 实现 | 速度 | 数据来源 |
|---|---|---|---|
| 快速评估（默认） | 启发式（影响力/子数） | 即时（~60ms） | 近似评估 |
| 深度神经网络（可选） | 真实 KataGo 引擎 | 纯 CPU 约 30s / GPU 即时 | 真实胜率·选点·目差 |

- **默认走快速评估**，保证对局流畅、不卡顿。
- 面板内点「🧠 深度神经网络」调用**真实 KataGo** 得到神经网络胜率与选点；纯 CPU 上较慢（约 30 秒），结果会标注「神经网络真实分析」。
- 保存对局后的逐手复盘默认用快速评估（即时可用）；如需真实逐手神经网络分析，设置环境变量 `REAL_ANALYSIS=1` 后重启服务（**GPU 机器推荐**，纯 CPU 不现实）。
- 接口：`GET /api/engine-status` 返回当前引擎可用性；`POST /api/analysis/quick` 用 `mode: 'fast' | 'deep'` 选择两段。

```bash
# 在 GPU / 有耐心的机器上开启真实神经网络逐手分析
REAL_ANALYSIS=1 npm run dev
```

### 常驻引擎进程池（零重复加载）

深度分析 / 神经网络落子不再每次冷启动引擎：KataGo 以**单例常驻**于服务端，请求经队列串行化，空闲数分钟后自动退出，崩溃即重建。省掉每次约 2–3 秒的模型加载。实现见 `lib/katago/pool.ts`。

### 自动 GPU / CPU 探测（野狐式自动切换）

`GET /api/engine-status` 在运行时探测 NVIDIA GPU（`nvidia-smi` / `CUDA_VISIBLE_DEVICES`）。命中 GPU 时 `defaultDeep` 自动为 `true`——深度神经网络默认开启、即时可用；纯 CPU 则保持快速评估默认，无需手动设环境变量。

### Leela Zero 备选引擎（AlphaGo 同源）

对局/分析的深度面板内置 **KataGo / Leela Zero** 双引擎切换（野狐式）。Leela Zero 是 DeepMind AlphaGo/AlphaZero 思路的开源复现；其引擎二进制已随包提供，放入权重文件 `katago/leela-zero/weights.txt.gz` 后即作为第二种真实引擎可选（状态接口会显示 `leelaAvailable`）。

### 深度分析进度流（SSE/流式）

点「深度神经网络」后，`POST /api/analysis/stream` 以 NDJSON 流式返回：`status → progress(已搜索 N visits / 当前最佳 X / 胜率) → done(完整结果)`。面板**实时显示搜索进度**，不再干等；纯 CPU 上约 30 秒的等待也全程可见。

### 复盘胜率曲线（野狐式）

复盘报告页新增**胜率曲线图**（黑方视角）：贯穿全局的胜率折线 + 50% 参考线 + **失误点高亮**（红=严重、橙=一般），点击圆点可直接定位到该手分析。自定义 SVG 实现，零额外依赖。

## 📦 已完成的功能

### ✅ Phase 1: 基础架构 (已完成)

1. **项目初始化**
   - Next.js 14项目搭建
   - TypeScript配置
   - TailwindCSS集成
   - 深色模式支持

2. **数据库设计**
   - Prisma Schema定义(7个模型)
   - 用户、对局、落子、分析、评论、练习题、进度追踪

3. **认证系统**
   - NextAuth.js配置
   - 邮箱密码登录/注册
   - JWT会话管理
   - 路由保护

4. **围棋核心逻辑**
   - 完整的规则引擎(提子、打劫、禁着点)
   - 坐标转换(SGF格式)
   - Canvas棋盘渲染
   - 响应式设计

5. **状态管理**
   - Zustand全局状态
   - 落子、悔棋、停一手、重置
   - 提子计数

6. **UI组件**
   - 登录/注册页面
   - 主页(带功能介绍)
   - 对弈页面(三栏布局)
   - 棋盘组件(Canvas绘制)
   - shadcn/ui基础组件(Button, Card, Input)

## 🚀 快速开始

### 前置要求

- Node.js 18+
- PostgreSQL 15+
- npm或yarn

### 安装步骤

1. **克隆项目**
```bash
cd c:\Users\t\Desktop\ai-go-coach
```

2. **安装依赖**
```bash
npm install
```

3. **配置环境变量**
```bash
cp .env.example .env
# 编辑.env文件,设置DATABASE_URL和NEXTAUTH_SECRET
```

4. **初始化数据库**
```bash
npx prisma generate
npx prisma db push
```

5. **运行开发服务器**
```bash
npm run dev
```

6. **访问应用**
打开浏览器访问 http://localhost:3000

## 📁 项目结构

```
go-sensei-ai/
├── app/                    # Next.js App Router
│   ├── (auth)/            # 认证页面
│   │   ├── login/
│   │   └── register/
│   ├── (main)/            # 主应用页面
│   │   ├── play/          # 对弈页面
│   │   └── page.tsx       # 主页
│   ├── api/               # API路由
│   │   └── auth/
│   └── layout.tsx         # 根布局
├── components/            # React组件
│   ├── ui/                # shadcn/ui组件
│   ├── go/                # 围棋组件
│   │   └── GoBoard.tsx    # 棋盘
│   └── auth/              # 认证组件
├── lib/                   # 工具函数
│   ├── game/
│   │   └── rules.ts       # 围棋规则引擎
│   ├── prisma.ts          # Prisma客户端
│   └── utils.ts           # 工具函数
├── stores/                # Zustand状态
│   └── useGameStore.ts    # 游戏状态
├── types/                 # TypeScript类型
│   └── game.ts            # 游戏相关类型
├── prisma/
│   └── schema.prisma      # 数据库模型
└── public/                # 静态资源
```

## 🎮 使用说明

### 注册/登录

1. 访问首页,点击"注册"创建账号
2. 使用邮箱和密码登录

### 开始对局

1. 登录后点击"开始对局"
2. 选择棋盘大小(9/13/19路)
3. 点击棋盘落子
4. 使用右侧控制面板:
   - **悔棋**: 撤销上一步
   - **停一手**: 跳过当前回合
   - **重新开始**: 清空棋盘
   - **保存棋谱**: 保存对局(开发中)

## 🔧 待开发功能

### Phase 2: AI分析 (进行中)
- [ ] KataGo WASM集成
- [ ] 对局分析API
- [ ] 胜率曲线图表
- [ ] 关键点标记
- [ ] 自然语言解释生成

### Phase 3: 个性化学习
- [ ] 用户数据统计
- [ ] 弱点分析算法
- [ ] 学习建议生成
- [ ] 个人中心页面

### Phase 4: 练习题系统
- [ ] 题库导入
- [ ] 题目展示组件
- [ ] 答题交互
- [ ] 智能推荐算法

### Phase 5: 优化与完善
- [ ] SGF导入/导出完整实现
- [ ] 移动端适配优化
- [ ] 性能优化
- [ ] 单元测试
- [ ] 部署文档

## 📝 API接口

### 认证相关
- `POST /api/auth/register` - 用户注册
- `POST /api/auth/signin` - 用户登录
- `GET /api/auth/session` - 获取会话

### 对局相关 (待实现)
- `POST /api/games` - 创建对局
- `GET /api/games/[id]` - 获取对局详情
- `POST /api/games/[id]/moves` - 添加落子

### 分析相关 (待实现)
- `POST /api/analysis/quick` - 快速分析
- `POST /api/analysis/deep` - 深度分析

## 🤝 贡献指南

欢迎提交Issue和Pull Request!

## 📄 许可证

MIT License

## 👥 联系方式

如有问题或建议,请提交Issue。

---

**注意**: 这是一个正在开发中的项目,部分功能可能尚未完成。
