#!/bin/bash
# macOS 一键启动：双击本文件即可
# 首次若提示“无法打开，因为来自身份不明的开发者”，右键 → 打开，或在终端执行：
#   chmod +x "启动极光圣诞.command"
cd "$(dirname "$0")" || exit 1

URL="http://127.0.0.1:8083/"

echo "==============================================="
echo "  极光圣诞 · 本地版  (macOS)"
echo "==============================================="

# 若 8083 已被占用，说明已经在运行，直接打开浏览器
if curl -s -o /dev/null --max-time 1 "$URL"; then
  echo "服务已在运行，直接打开浏览器。"
  open "$URL"
  exit 0
fi

if command -v node >/dev/null 2>&1; then
  echo "使用 Node.js: $(node -v)"
  node serve.mjs --no-open &
  SERVER_PID=$!
  ENGINE="node"
elif command -v python3 >/dev/null 2>&1; then
  echo "未检测到 Node.js，改用系统自带 python3。"
  python3 serve.py --no-open &
  SERVER_PID=$!
  ENGINE="python3"
else
  echo "❌ 这台 Mac 既没有 Node.js 也没有 python3，无法启动本地服务。"
  echo "请安装 Node.js: https://nodejs.org/   然后重新双击本文件。"
  read -r -p "按回车键退出..."
  exit 1
fi

# 等待端口就绪（最多 10 秒）
for i in $(seq 1 50); do
  if curl -s -o /dev/null --max-time 1 "$URL"; then break; fi
  sleep 0.2
done

if ! curl -s -o /dev/null --max-time 1 "$URL"; then
  echo "❌ 启动失败：8083 端口没有响应。"
  kill $SERVER_PID 2>/dev/null
  read -r -p "按回车键退出..."
  exit 1
fi

echo ""
echo "✅ 已启动：$URL"
echo "   浏览器会自动打开。关闭这个窗口（或按 Ctrl+C）即停止服务。"
echo ""

open "$URL"

# 前台等待，保持服务运行；关闭窗口时结束进程
trap 'kill $SERVER_PID 2>/dev/null; exit 0' INT TERM EXIT
wait $SERVER_PID
