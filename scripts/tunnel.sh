#!/usr/bin/env bash
# 注意（2026-12-08）：Cloudflare quick tunnel 常 429，localhost.run 会限速 502。
# 当前公网入口走 VPS 反向代理，恢复步骤见 HANDOFF.md；本脚本仅作旧备用。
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
  echo ">> 尝试 Cloudflare quick tunnel -> 127.0.0.1:${PORT}"
  setsid nohup ./bin/cloudflared tunnel --url "http://127.0.0.1:${PORT}" --no-autoupdate \
    > data/logs/tunnel.log 2>&1 < /dev/null &
  for _ in $(seq 1 15); do
    sleep 1
    grep -qo 'https://[a-z0-9-]*\.trycloudflare\.com' data/logs/tunnel.log 2>/dev/null && break
  done
fi

URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' data/logs/tunnel.log 2>/dev/null | head -1 || true)

# Cloudflare 对无账号 quick tunnel 会限流（常见 429）；回落 localhost.run。
if [ -z "${URL}" ]; then
  echo ">> Cloudflare 暂不可用，回落 localhost.run"
  if ! pgrep -f 'nokey@localhost.run' >/dev/null 2>&1; then
    setsid nohup ssh -T -o StrictHostKeyChecking=no -o ServerAliveInterval=30 \
      -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
      -R 80:localhost:${PORT} nokey@localhost.run > data/logs/lhr.log 2>&1 < /dev/null &
    sleep 6
  fi
  URL=$(grep -Eo 'https://[a-z0-9]+\.app\.lhr\.life' data/logs/lhr.log 2>/dev/null | head -1 || true)
fi

if [ -z "${URL}" ]; then
  echo "!! 没拿到隧道地址，看 data/logs/tunnel.log 或 data/logs/lhr.log" >&2
  exit 1
fi
echo "$URL" > data/logs/tunnel.url
echo "$URL" > data/logs/public-url.txt
echo "Demo: $URL"
echo "说明：临时隧道，进程存活期间有效；重启服务器后重跑本脚本。"
