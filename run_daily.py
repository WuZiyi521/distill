#!/usr/bin/env python3
"""一条命令跑完整天流程。

  python run_daily.py --date 2026-12-07
  python run_daily.py --fixtures          # 断网演示：用已缓存的真实样例
  python run_daily.py --record-fixtures   # 真实跑一次，同时更新离线样例
  python run_daily.py --sources zhihu     # 只跑一个信源
"""
from __future__ import annotations

import argparse
import sys

from distill import pipeline, store


def main() -> int:
    ap = argparse.ArgumentParser(description="情报蒸馏 · 每日流水线")
    ap.add_argument("--date", help="日期 YYYY-MM-DD，默认今天（+08:00）")
    ap.add_argument("--limit", type=int, help="最多保留多少条（默认 12）")
    ap.add_argument("--fixtures", action="store_true", help="只读离线样例，不发网络请求")
    ap.add_argument("--record-fixtures", action="store_true", help="真实抓取后写入 fixtures/")
    ap.add_argument("--sources", help="逗号分隔：bilibili,zhihu（默认两个都跑）")
    args = ap.parse_args()

    if args.fixtures and args.record_fixtures:
        ap.error("--fixtures 与 --record-fixtures 不能同时用")

    sources = [s.strip() for s in args.sources.split(",")] if args.sources else None
    try:
        day = pipeline.run(
            date=args.date,
            max_items=args.limit,
            use_fixtures=args.fixtures,
            record_fixtures=args.record_fixtures,
            sources=sources,
        )
    except SystemExit as exc:
        print(f"失败：{exc}", file=sys.stderr)
        return 1

    print("\n" + "=" * 56)
    print(f"《情报蒸馏》{day['date']}  {day['headline']}")
    print(day["overview"])
    print("-" * 56)
    for i, it in enumerate(day["items"], 1):
        flag = " [降级]" if it.get("degraded") else ""
        print(f"{i:>2}. [{it['source_label'] if 'source_label' in it else it['source']}] {it['title'][:40]}{flag}")
        print(f"    {it['one_liner']}")
    if day["failures"]:
        print("-" * 56)
        for f in day["failures"]:
            print(f"!! {f['label']} 失败：{f['error'][:100]}")
    print("=" * 56)
    print(f"模式：{day['source_mode']} · 离线兜底：{'是' if day['offline_fallback'] else '否'} · LLM 降级 {day['llm']['degraded']} 条")
    print("下一步：python serve.py  → 打开 http://127.0.0.1:8930")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
