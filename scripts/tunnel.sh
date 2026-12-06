#!/usr/bin/env bash
# 起一个 cloudflared 临时公网隧道，输出可提交的 Demo 链接。
# 用法：scripts/tunnel.sh [端口]
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${1:-8930}"
mkdir -p data/logs bin

if ! pgrep -x cloudflared >/dev/null 2>&1; then
  if [ ! -x bin/cloudflared ]; then
    echo ">> 下载 cloudflared"
    curl -sL -o bin/cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
    chmod +x bin/cloudflared
  fi
  echo ">> 启动隧道 -> 127.0.0.1:${PORT}"
  setsid nohup ./bin/cloudflared tunnel --url "http://127.0.0.1:${PORT}" --no-autoupdate \
    > data/logs/tunnel.log 2>&1 < /dev/null &
  for _ in $(seq 1 20); do
    sleep 1
    grep -qo 'https://[a-z0-9-]*\.trycloudflare\.com' data/logs/tunnel.log 2>/dev/null && break
  done
fi

URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' data/logs/tunnel.log | head -1 || true)
if [ -z "${URL}" ]; then
  echo "!! 没拿到隧道地址，看 data/logs/tunnel.log" >&2
  exit 1
fi
echo "$URL" > data/logs/tunnel.url
echo "Demo: $URL"
echo "说明：临时隧道，进程存活期间有效；重启服务器后重跑本脚本。"
