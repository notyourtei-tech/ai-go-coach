# Go Sensei AI 升级说明

## 升级概览

本次对项目进行了全面升级，覆盖 UI/UX、AI 能力、用户体验、功能完善等多个维度。

## 一、UI/UX 全面美化

### 主题系统重构
- 全新暖色调主题系统（琥珀色系），亮/暗模式完整支持
- CSS 动画系统：fade-in、slide-up、slide-down、scale-in、bounce-gentle、shimmer
- 自定义滚动条样式
- 棋盘悬停光晕效果（board-glow）

### 导航系统
- 新增 `Navbar` 组件：固定顶部导航栏
- 支持桌面端和移动端（汉堡菜单）
- 毛玻璃效果背景（backdrop-blur）
- 当前页面高亮指示

### 组件美化
- Button：新增 `success` variant、`xl` size、active 缩放动画
- Card：统一圆角和阴影
- 页面渐变背景：从 amber-50 → orange-50 → yellow-50

## 二、AI 对弈能力提升

### MCTS 算法 (新增)
- 文件：`lib/game/mcts-ai.ts`
- 蒙特卡洛树搜索算法实现
- 包含 Selection（UCB1）、Expansion、Simulation（加权随机）、Backpropagation
- 2秒时间限制防止阻塞

### 难度等级系统
- Easy（简单）：300 iterations
- Medium（中等）：800 iterations  
- Hard（困难）：2000 iterations / MCTS
- 9路棋盘自动使用 MCTS
- Hard 难度在所有棋盘使用 MCTS

### AI 策略
- 小棋盘 + Hard 难度 → MCTS
- 风格化AI → StyleBasedAI（保持原有10位棋手风格）
- 大棋盘 Easy/Medium → 启发式 GoAI

## 三、音效系统 (新增)

- 文件：`lib/audio.ts`
- 基于 Web Audio API 合成音效，无需外部文件
- 支持音效：
  - `playPlaceStone()` - 落子点击音
  - `playCapture()` - 提子收集音
  - `playInvalidMove()` - 无效落子提示
  - `playGameOver()` - 对局结束（胜/负/平不同音效）
  - `playPass()` - 停手
  - `playAIThinking()` - AI思考中
  - `playClick()` - 按钮点击
  - `playUndo()` - 悔棋
  - `playCorrect()` / `playWrong()` - 练习正确/错误

## 四、棋谱回放系统 (新增)

- 文件：`components/go/GameReplay.tsx`
- 对局结束后可查看完整棋谱回放
- 播放/暂停、快进/快退、跳转到首尾
- 速度控制：0.5x / 1x / 2x / 4x
- 迷你棋盘显示 + 手数标签
- 最后一手标记 + 最近5手数字标注

## 五、移动端适配

- GoBoard 触摸支持（touch事件）
- 响应式布局：lg:flex-row, 默认 flex-col
- 自适应 cellSize
- 移动端导航（汉堡菜单）
- touch-action: manipulation 优化触摸响应

## 六、个人中心与统计 (新增)

- 文件：`app/(main)/stats/page.tsx`
- 统计数据仪表盘：
  - 总局数、胜率、平均手数、平均用时
  - 胜负分布可视化（柱状图）
  - 学习建议
  - 最近对局列表
- 数据来源：API `/api/games`

## 七、练习系统增强

- 题库扩充：6个类别各3道题，共18道练习题目
- 随机题目池选择
- 本地存储练习统计（正确率、连续正确数）
- 统计卡片：总做题数、正确数、正确率、连续正确

## 八、对局页面重设计

### 空闲页面（idle）
- Hero 区域（⚫⚪ 图标）
- 新增 AI 难度选择器（简单/中等/困难）
- 改进的卡片布局和动画

### 对局页面（playing）
- AI思考中的动画指示器（三个弹跳点）
- 移动端模式指示器
- 改进的三栏布局和动画

### 结算页面（ended）
- 更大的奖杯图标和弹跳动画
- 棋谱回放折叠面板
- 改进的分数显示

## 九、性能优化

- GoBoard 使用 zustand selector 减少重渲染
- Canvas DPR 支持高清显示
- 阴影优化（仅在需要时启用）
- 音效异常静默处理
- 棋盘绘制分离为独立 `drawStone` 函数

## 文件变更列表

### 新增文件
- `components/Navbar.tsx` - 导航栏
- `components/go/GameReplay.tsx` - 棋谱回放
- `lib/audio.ts` - 音效系统
- `lib/game/mcts-ai.ts` - MCTS AI
- `app/(main)/stats/page.tsx` - 统计页面

### 修改文件
- `app/globals.css` - 主题系统重写
- `app/layout.tsx` - 布局重写（导航栏+footer）
- `app/page.tsx` - 格式调整
- `app/(main)/play/page.tsx` - 对弈页面重写
- `app/(main)/players/page.tsx` - 棋手页面重写
- `app/(main)/practice/page.tsx` - 练习页面重写
- `app/(main)/analysis/[gameId]/page.tsx` - 分析页面重写
- `components/go/GoBoard.tsx` - 棋盘组件重写
- `components/ThemeToggle.tsx` - 主题切换优化
- `components/ui/button.tsx` - 按钮增强
- `components/ErrorBoundary.tsx` - 错误边界优化
- `stores/useGameStore.ts` - Store增强（难度、MCTS、音效）
- `lib/game/problem-generator.ts` - 题库扩充
- `types/game.ts` - 类型整理
