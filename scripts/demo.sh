#!/usr/bin/env bash
# 断网演示：用已缓存的真实样例生成日报，然后起服务。
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v npm >/dev/null 2>&1 && [ -d "$HOME/node/bin" ]; then
  export PATH="$HOME/node/bin:$PATH"
fi

if [ ! -f frontend/dist/index.html ]; then
  echo ">> 构建前端（首次）"
  (cd frontend && npm ci --no-audit --no-fund && npm run build)
fi
echo ">> 用离线样例生成日报"
python3 run_daily.py --fixtures
python3 scripts/sync_sample.py
echo ">> 启动服务"
exec python3 serve.py --host "${HOST:-127.0.0.1}" --port "${PORT:-8930}"
