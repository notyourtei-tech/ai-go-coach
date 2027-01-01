# Go Sensei AI · 围棋对弈与复盘

[English](README.md)  ·  [日本語](README.ja.md)  ·  **简体中文**

和电脑下一盘棋，回到自己拿不准的那一手，再针对薄弱棋形做练习。棋盘支持 9 路、13 路和 19 路。浏览器可以直接搜索下一手，配好引擎的服务器还能用 KataGo 或 Leela Zero 做深度分析。

**[在线体验](https://ai-go-coach-xi.vercel.app)**　·　Next.js 16 · TypeScript · Zustand · Web Workers · Vitest

## 三手棋看懂提子

选择**双人对弈**和 9 路棋盘，点击**开始对局**。在左上角，黑棋先下在角点右边一格，白棋占角，黑棋再下在白棋正下方。第三手填掉了白棋最后一口气。

```text
2 1 ·       · ● ·
3 · ·   →   ● · ·
· · ·       · · ·
```

左边是落子顺序，右边是提子后留下的两颗黑棋。点击**悔棋**，就能回到提子前的局面。

## 试着回放一盘让二子棋

保存 [handicap.sgf](examples/handicap.sgf)，在棋谱库点击 **导入 SGF**。把回放退到第 0 手，盘面上已经有两颗黑子。向前走一步，白棋落在右上角。两颗让子不计入手数，整份棋谱共三手。

[SGF 解析器](lib/sgf/parser.ts)支持摆黑子、摆白子、清空交叉点、矩形范围和指定行棋方。[回放](lib/sgf/replay.ts)沿每处分支的第一条变化进行，从棋谱库导出时保留原文件中的其他分支。含摆子的棋谱使用基于实际盘面的启发式评估。

## 落子之后发生了什么

1. [围棋规则模块](lib/game/rules.ts)判断落子是否合法，处理提子并记录劫点。
2. [对局状态模块](stores/useGameStore.ts)把选点任务交给 [Web Worker](lib/game/ai.worker.ts)，让蒙特卡洛树搜索在常规对弈时离开界面主线程运行。
3. 棋盘先提供快速启发式估值。需要深入复盘时，[分析接口](app/api/analysis/stream/route.ts)用逐行 JSON 推送 KataGo 的搜索进度，单独报告引擎不可用和超时情况。

## 运行搜索测试

使用 Node.js 22.12 或更高版本及 npm。下面的测试覆盖开局选点、提子机会和中盘着法的合法性。

```sh
git clone https://github.com/notyourtei-tech/ai-go-coach.git
cd ai-go-coach
npm ci
npm test -- tests/mcts-quality.test.ts tests/sgf-setup.test.ts
```

## 本地服务

- **棋盘。** 运行 `npm run dev`，打开 [localhost:3000/play](http://localhost:3000/play)。[启动前脚本](scripts/download-models.ts)会尝试下载缺失的人类棋风模型，浏览器本地搜索无需该模型。
- **原生引擎。** 在服务器上准备对应的可执行文件和模型，启用深度分析前先查看[引擎策略](lib/katago/engine-config.ts)和 `/api/engine-status`。
- **账号与联机。**[网页端](lib/prisma.ts)、[WebSocket 服务](server/realtime.ts)和 [Prisma 模型](prisma/schema.prisma)统一使用 PostgreSQL。通过环境变量或仓库根目录不提交到 Git 的 `.env` 设置 `DATABASE_URL`。以下步骤请使用新建的本地测试库。

```sh
npx prisma generate
npx prisma migrate deploy
npm run dev
```

在第二个终端使用同一数据库配置运行 `npm run dev:ws`。在空测试库里体验访客共享棋谱时，可运行 `npx tsx prisma/seed-sample-game.ts` 创建示例对局，再次运行会替换该示例。将 `TEST_DATABASE_URL` 指向已迁移的测试库，运行 `npm test` 即可包含数据库测试。

[训练课程](lib/game/training-curriculum.ts) · [搜索测试](tests/mcts-quality.test.ts) · MIT License
