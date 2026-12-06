"""主流程：抓取 → 预处理 → LLM → 落盘。

单信源失败只记录，不影响其它信源；全部失败时自动回落到 fixtures（若存在）。
"""
from __future__ import annotations

import datetime as dt
import logging
import time
from typing import Any

from . import config, llm, preprocess, store
from .adapters import AdapterError, RawItem, get_adapters

TZ = dt.timezone(dt.timedelta(hours=8))
SOURCE_LABEL = {"bilibili": "B站", "zhihu": "知乎"}
log = logging.getLogger("distill")


def today() -> str:
    return dt.datetime.now(tz=TZ).strftime("%Y-%m-%d")


def _setup_log(date: str) -> None:
    config.LOG_DIR.mkdir(parents=True, exist_ok=True)
    path = config.LOG_DIR / f"{date}.log"
    root = logging.getLogger("distill")
    root.setLevel(logging.INFO)
    if not any(isinstance(h, logging.FileHandler) and str(getattr(h, "baseFilename", "")).endswith(path.name)
               for h in root.handlers):
        fh = logging.FileHandler(path, encoding="utf-8")
        fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        root.addHandler(fh)


def _fetch_source(adapter, date: str, limit: int, use_fixtures: bool, record_fixtures: bool):
    if use_fixtures:
        items = store.load_fixture(adapter.name)
        if items is None:
            raise AdapterError(f"没有 {adapter.name} 的离线样例：fixtures/raw-{adapter.name}.json")
        log.info("%s 使用 fixtures：%d 条", adapter.name, len(items))
        return [RawItem.from_dict(x) for x in items]

    started = time.time()
    items = adapter.fetch(date, limit)
    log.info("%s 抓取 %d 条，用时 %.1fs", adapter.name, len(items), time.time() - started)
    if record_fixtures and items:
        store.save_fixture(adapter.name, date, [x.to_dict() for x in items])
    return items


def _auto_fixtures(adapters, failures: list[dict], max_items: int) -> list[RawItem]:
    if not store.has_fixtures():
        return []
    out: list[RawItem] = []
    for a in adapters:
        items = store.load_fixture(a.name)
        if not items:
            continue
        log.warning("%s 实时抓取失败，改用离线样例兜底（%d 条）", a.name, len(items))
        out.extend(RawItem.from_dict(x) for x in items)
        if len(out) >= max_items * 2:
            break
    if out:
        failures.append({
            "source": "pipeline",
            "label": "离线兜底",
            "error": "实时抓取失败，本次日报使用离线样例（上方为各信源原始错误）",
        })
    return out


def run(
    date: str | None = None,
    *,
    max_items: int | None = None,
    use_fixtures: bool = False,
    record_fixtures: bool = False,
    sources: list[str] | None = None,
) -> dict[str, Any]:
    date = date or today()
    max_items = max_items or config.MAX_ITEMS
    _setup_log(date)
    started = time.time()
    adapters = get_adapters(sources or config.sources())
    if not adapters:
        raise SystemExit(f"没有匹配的信源：{sources}")

    raw: list[RawItem] = []
    failures: list[dict[str, str]] = []
    offline_fallback = False

    for a in adapters:
        limit = config.BILI_LIMIT if a.name == "bilibili" else config.ZHIHU_LIMIT
        try:
            got = _fetch_source(a, date, limit, use_fixtures, record_fixtures)
            raw.extend(got)
            print(f"[{a.label}] 抓到 {len(got)} 条")
        except AdapterError as exc:
            failures.append({"source": a.name, "label": a.label, "error": str(exc)[:300]})
            log.error("%s 失败：%s", a.name, exc)
            print(f"[{a.label}] 失败：{exc}")
        except Exception as exc:  # noqa: BLE001
            failures.append({"source": a.name, "label": a.label, "error": f"{type(exc).__name__}: {exc}"[:300]})
            log.exception("%s 未预期异常", a.name)
            print(f"[{a.label}] 异常：{type(exc).__name__}: {exc}")

    if not raw and not use_fixtures:
        raw = _auto_fixtures(adapters, failures, max_items)
        offline_fallback = bool(raw)

    if not raw:
        raise SystemExit("所有信源都失败了，且没有可用的离线样例。详情见 data/logs/")

    items, stats = preprocess.preprocess(raw, max_items=max_items)
    if not items:
        raise SystemExit("预处理后没有剩余条目（全被判为广告/过短/重复）。")

    print(f"预处理：{stats['raw']} → {len(items)} 条")
    started_llm = time.time()
    summaries = llm.summarize_many(items, allow_network=not use_fixtures)
    print(f"LLM 提炼完成，用时 {time.time() - started_llm:.1f}s")

    for it, summ in zip(items, summaries):
        it.update(summ)

    ov = llm.overview(items, date, allow_network=not use_fixtures)
    top_pick = ov.get("top_pick") or items[0]["id"]

    tags = {it["category"] for it in items}
    day = {
        "project": "情报蒸馏 · Distill",
        "date": date,
        "generated_at": dt.datetime.now(tz=TZ).isoformat(timespec="seconds"),
        "source_mode": "fixtures" if use_fixtures else ("offline-fallback" if offline_fallback else "live"),
        "offline_fallback": offline_fallback,
        "headline": ov.get("headline"),
        "overview": ov.get("overview"),
        "top_pick": top_pick,
        "stats": {
            **stats,
            "sources": {
                name: sum(1 for it in items if it["source"] == name)
                for name in {it["source"] for it in items}
            },
            "categories": sorted(tags),
            "elapsed_sec": round(time.time() - started, 1),
        },
        "llm": {
            "model": config.LLM_MODEL,
            "degraded": sum(1 for it in items if it.get("degraded")),
            "overview_degraded": bool(ov.get("degraded")),
            "usage": llm.usage(),
        },
        "failures": failures,
        "items": items,
    }
    path = store.save_day(day)
    log.info("日报已保存：%s（%d 条）", path, len(items))
    print(f"已保存：{path}")
    return day
