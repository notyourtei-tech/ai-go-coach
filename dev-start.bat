@echo off
cd /d c:\Users\t\Desktop\ai-go-coach
start "next" cmd /k "npm run dev"
start "ws" cmd /k "npm run dev:ws"
echo 已启动 Next (3000) + WebSocket (3001)。关闭这两个窗口即可停止。
