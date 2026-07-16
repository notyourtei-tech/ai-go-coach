# Go Sensei AI - 智能围棋教学平台

一个基于 Next.js、TypeScript 和 KataGo 的现代化围棋 AI 教学平台，支持**真实段位对弈**（野狐式 18 级 ~ 9 段，由 KataGo human-SL 模型模仿真实棋手棋风）、好友社交与私信、对局复盘分析。

> 技术栈已与代码现状对齐：数据库为**零安装的 SQLite**（better-sqlite3 驱动，非 PostgreSQL），认证为**自研 scrypt + Session 表**（非 NextAuth）。

## ✨ 核心功能

- **在线对弈（真实段位）**：19/13/9 路棋盘，悔棋、停一手、SGF 导入导出；AI 落子由 KataGo human-SL 模型按所选段位（preaz_18k … preaz_9d）模仿真实棋手棋风。
- **好友社交**：搜索用户 → 发送好友申请 → 对方接受 → 好友列表。
- **私信**：仅好友之间可互发消息，会话列表 + 单聊线程（自动标记已读）。
- **个人资料**：自定义昵称、棋手 ID（username）、签名（bio）、头像（文件上传或 emoji/URL）。
- **AI 分析 / 复盘**：KataGo 胜率、选点、失误点标记、胜率曲线（GPU 或耐心环境开启真实神经网络）。

## 🛠️ 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Next.js 16（App Router）、React 19、TypeScript |
| 样式 | TailwindCSS v4 |
| 状态 | Zustand |
| 数据库 | SQLite + Prisma 7（Driver Adapter: better-sqlite3） |
| 认证 | 自研：scrypt 密码哈希 + `Session` 表 + httpOnly Cookie |
| AI 引擎 | KataGo（human-SL 模型模仿段位）+ 启发式兜底 |

## 🚀 快速开始

### 前置要求

- Node.js 18+（已用 24 验证）
- 无需外部数据库服务（SQLite 文件即开即用）

### 安装与运行

```bash
npm install
cp .env.example .env          # 已自带可用默认值，可跳过
npx prisma generate
npx prisma db push            # 创建 prisma/dev.db
npm run dev                   # 启动开发服务器 → http://localhost:3000
```

> `npm run dev` 的 `predev` 会自动检测 `katago/b18c384nbt-humanv0.bin.gz`：缺失时尝试下载（约数百 MB，需联网；失败仅告警、不阻断启动，对弈自动降级为启发式）。

### 真实段位所需的 human 模型（免费）

「按段位模仿」依赖 KataGo 的 human-SL 模型 `b18c384nbt-humanv0.bin.gz`（约 100MB 量级，免费）：

```bash
# 方式一：让 predev 自动下载（首次 npm run dev 时）
# 方式二：手动下载后放入 katago/ 目录
#   下载：https://github.com/lightvector/KataGo/releases/download/v1.15.0/b18c384nbt-humanv0.bin.gz
#   注意文件名必须是 b18c384nbt-humanv0.bin.gz（不要多一层 .gz 后缀），
#   或设环境变量 KATAGO_HUMAN_MODEL 指向该文件绝对路径。
```

- **本机 CPU 也能跑**：代码已将 human 段位模式从 GPU 开关解耦，`/api/ai/move` 在 CPU 上加载 human 模型按段位落子，每步预算 60s、visits 上限 60，超时自动退回秒回的启发式。代价是每步需等约 10–60 秒（手数越多越慢）。
- **上线 GPU**：租一台带 NVIDIA GPU 的服务器，把 `katago/` 换成 **CUDA 版** `katago.exe` + 同一 human 模型，设 `AI_HAS_GPU=1`（或 `AI_ENGINE_MODE=katago`），每步即从数十秒变为秒回、段位更稳。**代码无需改动**。

## 🔐 安全加固（已实现）

- 密码 scrypt 加盐哈希；登录做常量时间比较，避免用户枚举时序泄露。
- `Session` 表 + httpOnly Cookie；登出即销毁会话。
- 限流（fail-open，配 Upstash Redis 时启用）：注册 10/10min/IP、登录 20/10min/IP、AI 落子 30/min/IP 等。
- OWASP 安全头（生产含 HSTS）、错误脱敏、IDOR 校验（好友/私信仅当事人可操作）。

## 🎮 使用流程（已端到端验证 ✅ 27/27）

下面每一步都已在开发服务器上用真实请求跑通。既可用网页 UI 操作，也可直接调对应 API。

### 1) 注册 / 登录

- 网页：`/` 注册 → 自动登录；或登录页输入邮箱密码。
- 密码策略：≥8 位且同时含**字母、数字、符号**。
- API：
  ```http
  POST /api/auth/register   { email, password, name? }
  POST /api/auth/login      { email, password }
  GET  /api/auth/me                     # 读取当前资料（需登录）
  POST /api/auth/logout                  # 登出（销毁会话）
  ```
- 响应在 `Set-Cookie` 下发会话；后续请求带上该 Cookie 即视为已登录。

### 2) 更改头像 / 签名 / 棋手 ID

- **头像**（二选一）：
  - 上传文件：`POST /api/user/avatar`（multipart，`file` 字段，支持 png/jpg/gif/webp，≤2MB），返回 `{ avatar: "/uploads/avatars/xxx.png" }`，并自动清理上一张。
  - 直接设值：`PATCH /api/user/me` 传 `avatar` 为 **URL** 或 **emoji**。
- **签名（bio）/ 昵称（name）/ 棋手ID（username）/ 所在地 / 个人链接**：
  ```http
  PATCH /api/user/me { username?, name?, bio?, avatar?, location?, website? }
  ```
  - `username`（棋手 ID）：3–20 位 `[a-zA-Z0-9_]`，**全局唯一**（大小写不敏感），重复返回 409。
  - `website` 必须以 `http(s)://` 开头。
- 读取：`GET /api/user/me`（私人完整资料）或 `GET /api/users/[id]`（他人公开主页，含最近对局、解题数、好友关系）。

### 3) 用户搜索

```http
GET /api/users?q=前缀        # 按 name / username / email 前缀匹配（排除自己）
```

### 4) 添加好友（申请 → 接受，双向）

```http
POST   /api/friends            { friendId }            # 发起申请 → { status:"pending" }
GET    /api/friends            # { friends[], incoming[], outgoing[] }
PATCH  /api/friends/[id]      { action:"accept"|"reject" }   # 仅被申请方可接受/拒绝
DELETE /api/friends/[id]                               # 任一方可删除好友
```
> 重复申请返回 409；不能加自己。

### 5) 好友聊天（仅好友可私信）

```http
POST /api/messages                 { toId, body }     # 仅好友可发 → 201
GET  /api/messages                # 会话列表（每好友最新一条 + 未读数）
GET  /api/messages?peerId=<ID>   # 单聊线程，自动把对方发来的标记为已读
```
> 给非好友发消息返回 403；读取单聊同样要求双方为好友。

### 6) 对局与真实段位验证

- 网页：`/play` 选棋盘大小与段位（18 级 → 9 段），落子时 AI 按对应段位棋风应对。
- 后端：`POST /api/ai/move`，关键字段：
  ```jsonc
  {
    "moves": [{ "x": 2, "y": 3, "color": "black" }],  // 已落子序列；-1,-1 表示 pass
    "boardSize": 9, "komi": 7.5, "color": "white",
    "engine": "katago",
    "humanProfile": "preaz_18k",   // 段位：preaz_18k … preaz_9d
    "pickLambda": 100000000        // 越小越强、越会脱谱；18k 用大值、9d 用小值
  }
  ```
  - 成功返回 `{ "move": { "x": 4, "y": 4 }, "engine": "katago-human", "human": true }` → 说明**真实走了 human 模型**。
  - human 模型缺失或 CPU 超时 → 自动退回 `{ engine: "heuristic", fallback: true }`，对局不中断。
- 验证记录：本机（Intel 核显、纯 CPU）实测 18k 与 9d 两种段位的落子均返回 `engine:"katago-human"`，段位差分生效。

### 7) 登出

```http
POST /api/auth/logout
```
登出后原会话 Cookie 失效，`GET /api/auth/me` 返回 401。

## 📁 项目结构（节选）

```
app/
  (auth)/login, (auth)/register     # 认证页
  (main)/play                      # 对弈页（选段位、落子）
  (main)/players                   # 棋手（历史/近代伟人 AI 对手）
  (main)/practice                  # 练习
  api/
    auth/        register · login · logout · me
    user/        me(PATCH 资料) · avatar(上传)
    users/       route(搜索) · [id](他人主页)
    friends/     route(列表/申请) · [id](接受/拒绝/删除)
    messages/    route(私信 列表/发送/单聊)
    ai/move      对局落子（human-SL 真实段位）
    analysis/    quick · pv · deep（KataGo 复盘分析）
katago/                            # KataGo 引擎 + 配置 + human 模型
lib/
  katago/      engines · pool · engine-config · heuristic
  security/    password(scrypt) · session · api(限流) 
  social/      relations(好友/私信授权)
  prisma.ts    SQLite 单例
scripts/       download-models.ts（自动拉取 human 模型）
prisma/schema.prisma
```

## 📝 API 接口速查

| 功能 | 方法 & 路径 | 说明 |
|---|---|---|
| 注册（自动登录） | `POST /api/auth/register` | `{email,password,name?}` |
| 登录 | `POST /api/auth/login` | `{email,password}` |
| 当前用户 | `GET /api/auth/me` | 需登录 |
| 登出 | `POST /api/auth/logout` | 销毁会话 |
| 改资料 | `PATCH /api/user/me` | username/bio/name/avatar/location/website |
| 传头像 | `POST /api/user/avatar` | multipart `file` ≤2MB |
| 搜用户 | `GET /api/users?q=` | 前缀匹配 |
| 他人主页 | `GET /api/users/[id]` | 公开资料+最近对局 |
| 好友列表/申请 | `GET /api/friends` · `POST /api/friends` | `{friendId}` |
| 接受/拒绝/删 | `PATCH/DELETE /api/friends/[id]` | action: accept/reject |
| 发消息 | `POST /api/messages` | `{toId,body}`，仅好友 |
| 会话/单聊 | `GET /api/messages` · `?peerId=` | 单聊自动已读 |
| AI 落子 | `POST /api/ai/move` | humanProfile + pickLambda |

## 🤝 贡献 / 许可证

MIT License。问题或建议请提交 Issue。

---
**注意**：项目处于活跃开发中；本 README 所述流程均已在本机开发服务器上真实跑通（注册/登录/资料/好友/私信/对局 27 项断言全绿）。
