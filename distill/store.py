"""存储：按天一份 JSON，保持简单可读、可直接当 fixtures。"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from . import config


def _path(date: str) -> Path:
    return config.DAYS_DIR / f"{date}.json"


def save_day(day: dict[str, Any]) -> Path:
    path = _path(day["date"])
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(day, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)
    return path


def load_day(date: str) -> dict[str, Any] | None:
    path = _path(date)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def list_days() -> list[dict[str, Any]]:
    out = []
    for path in sorted(config.DAYS_DIR.glob("*.json"), reverse=True):
        try:
            d = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        out.append({
            "date": d.get("date") or path.stem,
            "headline": d.get("headline") or "",
            "item_count": len(d.get("items") or []),
            "generated_at": d.get("generated_at") or "",
            "offline_fallback": bool(d.get("offline_fallback")),
        })
    return out


def latest_day() -> dict[str, Any] | None:
    days = list_days()
    return load_day(days[0]["date"]) if days else None


def save_fixture(source: str, date: str, items: list[dict[str, Any]]) -> Path:
    path = config.FIXTURES_DIR / f"raw-{source}.json"
    payload = {
        "source": source,
        "date": date,
        "note": "真实抓取样例，供离线演示；不含任何凭证。",
        "items": items,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    return path


def load_fixture(source: str) -> list[dict[str, Any]] | None:
    path = config.FIXTURES_DIR / f"raw-{source}.json"
    if not path.exists():
        return None
    try:
        return (json.loads(path.read_text(encoding="utf-8")) or {}).get("items")
    except Exception:
        return None


def has_fixtures() -> bool:
    return any(config.FIXTURES_DIR.glob("raw-*.json"))
