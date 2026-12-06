#!/usr/bin/env python3
"""把最新一天的日报复制进前端，作为 API 不可用时的兜底样例。"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = ROOT / "data" / "days"
days = sorted(src.glob("*.json"))
if not days:
    sys.exit("没有日报，先跑 python run_daily.py")
latest = days[-1]
dst = ROOT / "frontend" / "src" / "digest" / "sample-day.json"
shutil.copyfile(latest, dst)
d = json.loads(dst.read_text(encoding="utf-8"))
print(f"已同步 {d['date']}（{len(d['items'])} 条）→ {dst.relative_to(ROOT)}")
