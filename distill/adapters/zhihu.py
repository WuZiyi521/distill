"""知乎适配器。

原计划用 zhihu-cli-skill（ZIP 在交接里缺失），改为直接调知乎公开 Web 接口：
  - 热榜：/api/v3/feed/topstory/hot-list-web （实测可用，无需登录）
  - 搜索 / 回答列表：需要登录，服务器 IP 被拦（401/403/40362），当前不可用
    → 如果以后拿到 skill 或 ZHIHU_COOKIE，在 fetch_answers() 里接上即可。

对外接口不变：fetch(date, limit) -> list[RawItem]。
"""
from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request

from .base import Adapter, AdapterError, RawItem
from .. import config

HOTLIST = "https://www.zhihu.com/api/v3/feed/topstory/hot-list-web"
HOTLIST_FALLBACK = "https://api.zhihu.com/topstory/hot-list"


def _headers() -> dict[str, str]:
    h = {
        "User-Agent": config.ZHIHU_UA,
        "Referer": "https://www.zhihu.com/",
        "Accept": "application/json, text/plain, */*",
    }
    if config.ZHIHU_COOKIE:
        h["Cookie"] = config.ZHIHU_COOKIE
    return h


def _get_json(url: str, timeout: int = 20) -> dict:
    req = urllib.request.Request(url, headers=_headers())
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def _parse_heat(text: str) -> float:
    m = re.search(r"([\d.]+)\s*万", text or "")
    if m:
        return float(m.group(1)) * 10000
    m = re.search(r"([\d.]+)", text or "")
    return float(m.group(1)) if m else 0.0


def _first_text(node) -> str:
    if isinstance(node, dict):
        return node.get("text") or ""
    return node or ""


def fetch_answers(question_id: str, limit: int = 3) -> list[dict]:
    """需要登录态（ZHIHU_COOKIE 含 z_c0）。当前环境不可用，保留接口。"""
    if not config.ZHIHU_COOKIE:
        return []
    url = (
        f"https://www.zhihu.com/api/v4/questions/{question_id}/answers"
        f"?limit={limit}&offset=0&sort_by=default"
        "&include=data[*].content,voteup_count,author.name"
    )
    try:
        d = _get_json(url)
    except Exception:
        return []
    out = []
    for a in d.get("data") or []:
        content = re.sub(r"<[^>]+>", "", a.get("content") or "")
        content = " ".join(content.split())[:300]
        if content:
            out.append({"author": (a.get("author") or {}).get("name") or "", "text": content})
    return out


class ZhihuAdapter(Adapter):
    name = "zhihu"
    label = "知乎"

    def fetch(self, date: str, limit: int) -> list[RawItem]:
        data = None
        err = ""
        for base in (HOTLIST, HOTLIST_FALLBACK):
            url = f"{base}?limit=50" + ("&desktop=true" if base == HOTLIST else "")
            try:
                data = _get_json(url)
                break
            except Exception as exc:  # noqa: BLE001
                err = str(exc)
                time.sleep(1.0)
        if not data:
            raise AdapterError(f"知乎热榜请求失败：{err}")
        rows = data.get("data") or []
        if not rows:
            raise AdapterError("知乎热榜返回空列表（可能被限流）")

        items: list[RawItem] = []
        for row in rows[: limit * 2]:
            target = row.get("target") or {}
            title = _first_text(target.get("title_area")) or (target.get("title") or "")
            excerpt = _first_text(target.get("excerpt_area")) or (target.get("excerpt") or "")
            link = (target.get("link") or {}).get("url") or ""
            qid = str(target.get("id") or "")
            if not qid and link:
                m = re.search(r"/question/(\d+)", link)
                qid = m.group(1) if m else ""
            if not link and qid:
                link = f"https://www.zhihu.com/question/{qid}"
            title = " ".join(title.split())
            excerpt = " ".join(excerpt.split())
            if not title:
                continue
            heat_text = _first_text(target.get("metrics_area"))
            answer_count = (row.get("feed_specific") or {}).get("answer_count") or (
                (target.get("metrics_area") or {}).get("answer_count")
            )
            items.append(
                RawItem(
                    id=f"zhihu:{qid or len(items)}",
                    source=self.name,
                    title=title,
                    url=link,
                    author="知乎热榜",
                    excerpt=excerpt,
                    heat=heat_text,
                    heat_value=_parse_heat(heat_text),
                    extra={
                        "question_id": qid,
                        "answer_count": answer_count,
                        "image": (target.get("image_area") or {}).get("url") or "",
                        "answers": fetch_answers(qid) if config.ZHIHU_COOKIE else [],
                    },
                )
            )
            if len(items) >= limit:
                break
        if not items:
            raise AdapterError("知乎热榜没有解析出条目")
        return items


adapter = ZhihuAdapter()
