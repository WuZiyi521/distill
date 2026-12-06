"""LLM 提炼层：逐条摘要 + 当日综述。

- 模型/接口全部走环境变量，默认 DeepSeek。
- 失败不阻塞：任何一条失败都降级为规则摘要，并标记 degraded。
- 按条目内容哈希缓存，重复跑不重复烧钱。
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any

from . import config

CACHE_FILE = config.CACHE_DIR / "llm.json"
_cache_lock = threading.Lock()
_cache: dict[str, Any] | None = None
_usage = {"prompt_tokens": 0, "completion_tokens": 0, "calls": 0}
_usage_lock = threading.Lock()

PROMPT_VERSION = "v1"
CATEGORIES = ["AI 与科技", "商业与职场", "社会与公共", "科学与文化", "生活与健康", "杂项"]

SYSTEM = (
    "你是《情报蒸馏 Distill》的编辑，为一位关注科技、商业与社会议题的中文读者写每日情报。"
    "你只能依据给出的材料，不补充材料之外的事实，不编造数字、引语和人物。"
    "语言克制、具体、有判断，不写空话，不用“首先/其次/综上”。"
    "只输出 JSON。"
)


def _load_cache() -> dict[str, Any]:
    global _cache
    if _cache is None:
        if CACHE_FILE.exists():
            try:
                _cache = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
            except Exception:
                _cache = {}
        else:
            _cache = {}
    return _cache


def _save_cache() -> None:
    if _cache is None:
        return
    CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(_cache, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(CACHE_FILE)


def _key(kind: str, payload: str) -> str:
    h = hashlib.sha1(payload.encode("utf-8")).hexdigest()[:16]
    return f"{PROMPT_VERSION}:{config.LLM_MODEL}:{kind}:{h}"


def _endpoint() -> str:
    base = config.LLM_BASE
    if base.endswith("/chat/completions"):
        return base
    return base + "/chat/completions"


def _chat(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.3,
    max_tokens: int = 1200,
    json_mode: bool = True,
) -> str:
    key = config.llm_key()
    if not key:
        raise RuntimeError("没有可用的 LLM key（DISTILL_LLM_KEY / DEEPSEEK_API_KEY）")
    body: dict[str, Any] = {
        "model": config.LLM_MODEL,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": False,
    }
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    req = urllib.request.Request(
        _endpoint(),
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=config.LLM_TIMEOUT) as r:
        data = json.loads(r.read().decode("utf-8", "replace"))
    usage = data.get("usage") or {}
    with _usage_lock:
        _usage["prompt_tokens"] += int(usage.get("prompt_tokens") or 0)
        _usage["completion_tokens"] += int(usage.get("completion_tokens") or 0)
        _usage["calls"] += 1
    return (data["choices"][0]["message"]["content"] or "").strip()


def _parse_json(text: str) -> dict[str, Any]:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start >= 0 and end > start:
            return json.loads(text[start : end + 1])
        raise


def _clip(text: str, n: int) -> str:
    text = " ".join((text or "").split())
    return text[:n]


def _material(item: dict[str, Any]) -> str:
    lines = [
        f"标题：{item['title']}",
        f"来源：{item['source']}（{item.get('author') or '未知作者'}）",
    ]
    if item.get("extra", {}).get("duration_text"):
        lines.append(f"时长：{item['extra']['duration_text']}")
    if item.get("heat"):
        lines.append(f"热度：{item['heat']}")
    if item.get("category"):
        lines.append(f"初步分类：{item['category']}")
    lines.append(f"正文/字幕（截断）：{_clip(item.get('excerpt', ''), 2000)}")
    comments = item.get("comments") or []
    if comments:
        lines.append("热评（仅供判断质量，可引用其中纠错/补充）：")
        for c in comments[:3]:
            lines.append(f"- [{c.get('like', 0)}赞] {_clip(c.get('text', ''), 180)}")
    answers = (item.get("extra") or {}).get("answers") or []
    if answers:
        lines.append("知乎回答摘录（观点对照素材）：")
        for a in answers[:3]:
            lines.append(f"- {a.get('author', '')}：{_clip(a.get('text', ''), 240)}")
    return "\n".join(lines)


ITEM_PROMPT = """请把下面这条信息蒸馏成 JSON，字段如下：
{{
  "one_liner": "一句话说清它讲了什么/发生了什么，≤45 字，不要复述标题",
  "why": "为什么值得看：读者能获得什么具体信息/判断，≤60 字",
  "impact": "影响分析：对行业、当事人或读者判断的影响，≤70 字；材料不足就写“影响有限”",
  "perspectives": [{{"stance": "立场/来源，如「当事人」「平台」「网友」「专家」", "point": "该立场要点，≤40 字"}}],
  "hot_comment": "如果热评里有纠错、补充或更好的例子，写一句 ≤50 字；没有就空字符串",
  "tags": ["2-4 个短标签"],
  "category": "从 {cats} 中选一个",
  "reading_minutes": 1
}}

perspectives 规则：
- 只在该条材料里确实出现了不同立场/说法时才填，2-3 条为宜；
- 知乎条目优先填「不同回答/立场的要点」；
- 材料里只有一种声音时给空数组 []，不要替网友编观点。

材料：
{material}
"""


def _fallback_item(item: dict[str, Any], err: str) -> dict[str, Any]:
    excerpt = _clip(item.get("excerpt", ""), 90)
    one = re.split(r"[。！？!?；;]", excerpt)[0] if excerpt else item["title"]
    return {
        "one_liner": _clip(one, 45) or item["title"][:45],
        "why": f"来自{item.get('author') or item['source']}，信息密度尚可，可作为今日背景补充。",
        "impact": "模型提炼暂不可用，本条为规则降级摘要。",
        "perspectives": [],
        "hot_comment": "",
        "tags": [item.get("category") or "杂项"],
        "category": item.get("category") or "杂项",
        "reading_minutes": max(1, round(len(item.get("excerpt", "")) / 500)),
        "degraded": True,
        "degraded_reason": err[:120],
    }


def summarize_item(item: dict[str, Any], allow_network: bool = True) -> dict[str, Any]:
    cache = _load_cache()
    key = _key("item", f"{item['id']}|{item['title']}|{item.get('excerpt', '')[:600]}")
    with _cache_lock:
        if key in cache:
            out = dict(cache[key])
            # 规则分类优先：缓存里可能存着旧分类，回填当前规则结果
            if item.get("category") and item.get("category") != "杂项":
                out["category"] = item["category"]
            return out

    if not allow_network:
        # 离线模式不联网，也不把降级结果写进缓存（避免污染下次真实运行）
        return _fallback_item(item, "离线模式：不发起 LLM 请求，使用规则摘要")

    prompt = ITEM_PROMPT.format(cats=" / ".join(CATEGORIES), material=_material(item))
    last_err = ""
    for attempt in range(2):
        try:
            raw = _chat(
                [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}],
                temperature=0.3 + attempt * 0.1,
                max_tokens=900,
            )
            data = _parse_json(raw)
            out = {
                "one_liner": _clip(str(data.get("one_liner") or ""), 60) or item["title"][:45],
                "why": _clip(str(data.get("why") or ""), 90),
                "impact": _clip(str(data.get("impact") or ""), 100),
                "perspectives": [
                    {
                        "stance": _clip(str(p.get("stance") or ""), 16),
                        "point": _clip(str(p.get("point") or ""), 60),
                    }
                    for p in (data.get("perspectives") or [])
                    if isinstance(p, dict) and p.get("point")
                ][:3],
                "hot_comment": _clip(str(data.get("hot_comment") or ""), 80),
                "tags": [str(t)[:12] for t in (data.get("tags") or []) if str(t).strip()][:4],
                # 规则分类优先（可解释、稳定）；规则判为“杂项”时才采纳模型判断
                "category": (
                    item.get("category")
                    if item.get("category") and item.get("category") != "杂项"
                    else (data.get("category") if data.get("category") in CATEGORIES else item.get("category"))
                ),
                "reading_minutes": int(data.get("reading_minutes") or 0) or max(
                    1, round(len(item.get("excerpt", "")) / 500)
                ),
            }
            with _cache_lock:
                _cache[key] = out
                _save_cache()
            return out
        except Exception as exc:  # noqa: BLE001
            last_err = f"{type(exc).__name__}: {exc}"
    out = _fallback_item(item, last_err)
    with _cache_lock:
        _cache[key] = out
        _save_cache()
    return out


def summarize_many(items: list[dict[str, Any]], allow_network: bool = True) -> list[dict[str, Any]]:
    results: dict[str, dict[str, Any]] = {}
    workers = max(1, min(config.LLM_CONCURRENCY, len(items) or 1))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(summarize_item, it, allow_network): it for it in items}
        for fut in as_completed(futures):
            it = futures[fut]
            try:
                res = fut.result()
            except Exception as exc:  # noqa: BLE001
                res = _fallback_item(it, str(exc))
            results[it["id"]] = res
            flag = "降级" if res.get("degraded") else "ok"
            print(f"  · [{flag}] {it['title'][:32]}")
    return [results[it["id"]] for it in items]


OVERVIEW_PROMPT = """下面是今天蒸馏出的条目（标题 + 一句话）。请写当日综述，JSON：
{{
  "headline": "今天的一句话，≤24 字，要有判断/问题感，不要写成‘今日要闻汇总’",
  "overview": "2-3 句综述，≤110 字，说清今天这批信息共同指向什么",
  "top_pick": "最值得先读的一条 id（从下面选，只写 id）"
}}

条目：
{items}
"""


def overview(items: list[dict[str, Any]], date: str, allow_network: bool = True) -> dict[str, Any]:
    lines = [f"- {it['id']}｜{it['title']}｜{it.get('one_liner', '')}" for it in items]
    key = _key("overview", f"{date}|" + "\n".join(lines))
    cache = _load_cache()
    with _cache_lock:
        if key in cache:
            return dict(cache[key])
    fallback = {
        "headline": f"{date}：{len(items)} 条值得读完的信息",
        "overview": "今天的信息集中在 "
        + "、".join(sorted({it.get("category") or "杂项" for it in items}))
        + "。每一条都给出了一句话摘要、值得看的理由和影响判断。",
        "top_pick": items[0]["id"] if items else "",
        "degraded": True,
    }
    if not allow_network:
        return fallback
    try:
        raw = _chat(
            [
                {"role": "system", "content": SYSTEM},
                {"role": "user", "content": OVERVIEW_PROMPT.format(items="\n".join(lines))},
            ],
            temperature=0.4,
            max_tokens=500,
        )
        d = _parse_json(raw)
        out = {
            "headline": _clip(str(d.get("headline") or ""), 40) or fallback["headline"],
            "overview": _clip(str(d.get("overview") or ""), 160) or fallback["overview"],
            "top_pick": d.get("top_pick") if any(i["id"] == d.get("top_pick") for i in items) else fallback["top_pick"],
        }
        with _cache_lock:
            _cache[key] = out
            _save_cache()
        return out
    except Exception as exc:  # noqa: BLE001
        fallback["degraded_reason"] = str(exc)[:120]
        return fallback


def usage() -> dict[str, int]:
    return dict(_usage)
