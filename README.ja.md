# Go Sensei AI｜囲碁の対局と検討

[English](README.md)  ·  **日本語**  ·  [简体中文](README.zh-CN.md)

コンピューターと対局し、気になった一手を振り返り、苦手な形を問題で練習できます。盤の大きさは 9 路・13 路・19 路から選べます。着手の探索はブラウザで行い、対応サーバーでは KataGo や Leela Zero による詳しい検討もできます。

**[アプリを開く](https://ai-go-coach-xi.vercel.app)**　·　Next.js 16 · TypeScript · Zustand · Web Workers · Vitest

## 3 手で石を取ってみる

**双人对弈**（ローカル対局）で 9 路盤を選び、**开始对局** を押します。左上の隅から右に一路の点に黒、隅に白、白のすぐ下に黒と打ちます。3 手目で白の最後の呼吸点が埋まります。

```text
2 1 ·       · ● ·
3 · ·   →   ● · ·
· · ·       · · ·
```

左の数字は着手順、右は黒石が 2 個残った盤面です。**悔棋**（待った）を押すと、白石を取る直前の形に戻せます。

## 一手を打ってからの処理

1. [ルール処理](lib/game/rules.ts) が着手の可否を判定し、取った石とコウの状態を管理します。
2. [対局の状態管理](stores/useGameStore.ts) から [Web Worker](lib/game/ai.worker.ts) に次の一手の選択を委ねます。通常の対局ではモンテカルロ木探索を画面描画と別のスレッドで実行します。
3. 盤面では簡易評価をすぐに確認できます。詳細な検討では [解析 API](app/api/analysis/stream/route.ts) が KataGo の探索状況を改行区切りの JSON で逐次送信します。エンジンが使えない場合や時間切れの場合は、評価値と区別して通知します。

## 探索のテスト

Node.js 22.12 以上と npm を使います。序盤の着手、石を取れる局面、中盤の合法手を対象にしたテストです。

```sh
git clone https://github.com/notyourtei-tech/ai-go-coach.git
cd ai-go-coach
npm ci
npm test -- tests/mcts-quality.test.ts
```

## ローカル環境

- **対局画面。** `npm run dev` で [localhost:3000/play](http://localhost:3000/play) を開けます。[起動前のスクリプト](scripts/download-models.ts) が人間の棋風を再現するモデルの取得を試みます。ブラウザ内の探索はこのモデルがなくても動作します。
- **外部エンジン。** 実行ファイルとモデルをサーバーに配置し、[エンジンの設定](lib/katago/engine-config.ts) と `/api/engine-status` を確認します。
- **アカウントとオンライン対局。** [Prisma スキーマ](prisma/schema.prisma) は PostgreSQL を指定していますが、[実行時の接続](lib/prisma.ts) と [WebSocket サーバー](server/realtime.ts) は SQLite 用です。データベースの初期化や `npm run dev:ws` の実行前に接続先を統一してください。対局画面だけなら公開版ですぐに試せます。

[練習カリキュラム](lib/game/training-curriculum.ts) · [探索テスト](tests/mcts-quality.test.ts) · MIT License
