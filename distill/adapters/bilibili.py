"""B 站适配器：选择性复用已有 bili 流水线的取数层（code/scripts/fetch.py）。

不重写、不改原件；只 import 它的函数：
  - 稍后再看列表（需要本机 cookie）
  - 字幕、热评

这是「情报蒸馏」的第一个真实信源测试。取不到就抛 AdapterError，
由 pipeline 记录并继续跑其它信源。
"""
from __future__ import annotations

import datetime as dt
import importlib.util
import time
from pathlib import Path

from .base import Adapter, AdapterError, RawItem
from .. import config

# 与 bili 流水线保持一致的粗筛规则（见 projects/bili/code/rules.md）
MIN_SEC, MAX_SEC = 180, 1800
SKIP_TNAME = {"音乐", "鬼畜", "舞蹈", "影视", "动画", "时尚", "健身"}
SKIP_WORDS = ("翻唱", "K歌", "Hi-res", "HiRes", "纯音乐", "合集", "直播回放", "混剪", "MV", "预告")
SUB_LIMIT = 3000
REPLY_LIMIT = 5
# 已知坑：player/v2 会返回别的视频的字幕（见 projects/bili/AGENTS.md）。
# Demo 默认不取字幕，用简介 + 热评保证事实准确；需要时用环境变量打开研究。
USE_SUBTITLE = __import__("os").environ.get("DISTILL_BILI_SUBTITLE", "0") == "1"

_fetch_mod = None


def _load_fetch():
    global _fetch_mod
    if _fetch_mod is not None:
        return _fetch_mod
    path = config.BILI_SCRIPT_DIR / "fetch.py"
    if not path.exists():
        raise AdapterError(f"找不到 bili 取数层：{path}")
    spec = importlib.util.spec_from_file_location("distill_bili_fetch", path)
    if spec is None or spec.loader is None:
        raise AdapterError(f"无法加载 bili 取数层：{path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if config.BILI_COOKIE_FILE.exists():
        mod.COOKIE_FILE = str(config.BILI_COOKIE_FILE)
    _fetch_mod = mod
    return mod


def _fmt_dur(sec: int) -> str:
    sec = int(sec or 0)
    return f"{sec // 60}:{sec % 60:02d}"


def _subtitle_text(mod, jar, aid: int, cid: int) -> str:
    subs = mod.fetch_subtitles(jar, aid, cid)
    for s in subs:
        if s.get("lan") not in ("zh-CN", "ai-zh"):
            continue
        url = s.get("url") or ""
        if url.startswith("//"):
            url = "https:" + url
        if not url:
            continue
        try:
            raw = mod.get(url, {})
        except Exception as exc:  # noqa: BLE001 - 单条字幕失败不影响整条
            print(f"  [warn] 字幕下载失败 {aid}: {exc}")
            continue
        body = "".join(x.get("content", "") for x in raw.get("body") or [])
        if body:
            return body[:SUB_LIMIT]
    return ""


def _hot_replies(mod, jar, aid: int) -> list[dict]:
    try:
        r = mod.get(f"{mod.REPLY}?type=1&oid={aid}&sort=2&ps={REPLY_LIMIT}", jar)
    except Exception:
        return []
    out = []
    if (r.get("code") or 0) != 0:
        return out
    for it in (r.get("data") or {}).get("replies") or []:
        msg = (it.get("content") or {}).get("message") or ""
        msg = " ".join(msg.split())[:160]
        if msg:
            out.append({"like": it.get("like", 0), "text": msg})
    return out


class BilibiliAdapter(Adapter):
    name = "bilibili"
    label = "B站"

    def fetch(self, date: str, limit: int) -> list[RawItem]:
        mod = _load_fetch()
        try:
            jar = mod.load_cookies()
        except SystemExit as exc:
            raise AdapterError(f"B 站 cookie 不可用：{exc}") from exc
        except Exception as exc:  # noqa: BLE001
            raise AdapterError(f"读取 B 站 cookie 失败：{exc}") from exc

        pool: list[dict] = []
        for pn in range(1, 5):
            try:
                d = mod.get(f"{mod.TOVIEW}?pn={pn}&ps=20", jar, timeout=20)
            except Exception as exc:  # noqa: BLE001
                if pool:
                    print(f"  [warn] B 站第 {pn} 页失败，用已有 {len(pool)} 条继续：{exc}")
                    break
                raise AdapterError(f"拉稍后再看失败：{exc}") from exc
            if (d.get("code") or 0) != 0:
                raise AdapterError(
                    f"稍后再看返回 {d.get('code')} {d.get('message')}（cookie 可能过期）"
                )
            batch = (d.get("data") or {}).get("list") or []
            if not batch:
                break
            pool.extend(batch)
            if len(pool) >= 60:
                break
            time.sleep(0.4)

        picked: list[dict] = []
        seen: set[str] = set()
        for it in pool:
            bvid = it.get("bvid") or ""
            if not bvid or bvid in seen:
                continue
            dur = int(it.get("duration") or 0)
            if not (MIN_SEC <= dur <= MAX_SEC):
                continue
            title = (it.get("title") or "").strip()
            if any(w in title for w in SKIP_WORDS):
                continue
            if (it.get("tname") or "") in SKIP_TNAME:
                continue
            seen.add(bvid)
            picked.append(it)
            if len(picked) >= limit:
                break

        if not picked:
            raise AdapterError("稍后再看里没有符合条件（3–30 分钟、非娱乐）的视频")

        items: list[RawItem] = []
        for it in picked:
            aid, cid = it.get("aid"), it.get("cid")
            sub = ""
            replies: list[dict] = []
            if aid and cid:
                if USE_SUBTITLE:
                    try:
                        sub = _subtitle_text(mod, jar, aid, cid)
                    except Exception as exc:  # noqa: BLE001
                        print(f"  [warn] 取字幕失败 {it.get('bvid')}: {exc}")
                    time.sleep(0.6)
                replies = _hot_replies(mod, jar, aid)
                time.sleep(0.5)
            stat = it.get("stat") or {}
            # 简介优先：标题与简介同源，比串号字幕可靠
            excerpt = " ".join((it.get("desc") or "").split())
            if len(excerpt) < 40:
                excerpt = " ".join((it.get("dynamic") or "").split())
            if len(excerpt) < 40 and sub:
                excerpt = sub
            pub = it.get("pubdate") or it.get("ctime") or 0
            items.append(
                RawItem(
                    id=f"bilibili:{it['bvid']}",
                    source=self.name,
                    title=it.get("title") or "",
                    url=f"https://www.bilibili.com/video/{it['bvid']}",
                    author=(it.get("owner") or {}).get("name") or "",
                    excerpt=excerpt,
                    published_at=dt.datetime.fromtimestamp(
                        int(pub), tz=dt.timezone(dt.timedelta(hours=8))
                    ).isoformat() if pub else "",
                    duration=int(it.get("duration") or 0),
                    heat=f"{int(stat.get('view') or 0)} 播放",
                    heat_value=float(stat.get("view") or 0),
                    comments=replies,
                    extra={
                        "duration_text": _fmt_dur(it.get("duration") or 0),
                        "tname": it.get("tname") or "",
                        "has_subtitle": bool(sub),
                        "desc": " ".join((it.get("desc") or "").split())[:400],
                        "stat": {
                            "view": stat.get("view"),
                            "reply": stat.get("reply"),
                            "favorite": stat.get("favorite"),
                            "like": stat.get("like"),
                        },
                        "added_at": it.get("add_at"),
                    },
                )
            )
        return items


adapter = BilibiliAdapter()
