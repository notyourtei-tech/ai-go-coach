# Go Sensei AI

**English**  ·  [日本語](README.ja.md)  ·  [简体中文](README.zh-CN.md)

Play against a computer opponent, revisit a move and practise the shapes that gave you trouble. The board supports 9×9, 13×13 and 19×19 games. Local move search runs in the browser, with deeper analysis available on servers configured for KataGo or Leela Zero.

**[Open the app](https://ai-go-coach-xi.vercel.app)**　·　Next.js 16 · TypeScript · Zustand · Web Workers · Vitest

## Capture a stone in three moves

Choose **双人对弈** (local two-player), select 9×9 and press **开始对局**. In the top-left corner, play Black one point to the right of the corner, White in the corner, then Black directly below White. The third move takes White's last liberty.

```text
2 1 ·       · ● ·
3 · ·   →   ● · ·
· · ·       · · ·
```

The numbers show move order. The right diagram shows the two remaining black stones. Try **悔棋** (Undo) to see the position just before the capture.

## Replay a two-stone handicap

Save [handicap.sgf](examples/handicap.sgf) and use **导入 SGF** in the game library. Rewind to move zero. Two black stones are already on the board. Step forward once to see White play in the upper right. The full record has three moves.

The [SGF reader](lib/sgf/parser.ts) handles black and white setup stones, empty points, rectangular ranges and the player to move. [Replay](lib/sgf/replay.ts) follows the first variation. Library exports retain the original file, including side variations. Setup games use the board-based heuristic for analysis.

## What happens after a move?

1. [Go rules](lib/game/rules.ts) check legality, resolve captures and track ko.
2. The [game store](stores/useGameStore.ts) delegates move selection to a [Web Worker](lib/game/ai.worker.ts). This keeps Monte Carlo tree search off the UI thread during normal play.
3. The board can show a quick heuristic estimate. For deeper review the [analysis endpoint](app/api/analysis/stream/route.ts) streams KataGo search progress as newline-delimited JSON. It reports unavailable engines and timeouts separately from evaluation results.

## Run the search tests

Use Node.js 22.12+ and npm. The focused tests cover opening choices, captures and legal moves in the middlegame.

```sh
git clone https://github.com/notyourtei-tech/ai-go-coach.git
cd ai-go-coach
npm ci
npm test -- tests/mcts-quality.test.ts tests/sgf-setup.test.ts
```

## Local services

- **Board.** `npm run dev` starts Next.js at [localhost:3000/play](http://localhost:3000/play). The [predev script](scripts/download-models.ts) attempts to fetch missing human-style weights. Browser search can run without them.
- **Native engines.** Provide the appropriate executable and model files on the host. Review the [engine policy](lib/katago/engine-config.ts) and check `/api/engine-status` before enabling deep analysis.
- **Accounts and multiplayer.** The [web app](lib/prisma.ts), [WebSocket server](server/realtime.ts) and [schema](prisma/schema.prisma) all use PostgreSQL. Set `DATABASE_URL` in your environment or an untracked `.env` at the repository root. Use a new local database for the following steps.

```sh
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Start `npm run dev:ws` in a second terminal with the same database settings. To try the shared guest history on an empty test database, run `npx tsx prisma/seed-sample-game.ts` once. It replaces the sample game. For the database test, set `TEST_DATABASE_URL` to a migrated test database and run `npm test`.

[Practice curriculum](lib/game/training-curriculum.ts) · [Search tests](tests/mcts-quality.test.ts) · MIT License
