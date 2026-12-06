"""预处理：清洗、去重、去广告/过短、规则分类、排序。

规则优先、可解释；LLM 只负责后面的提炼，不负责筛掉垃圾。
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import Any

from .adapters.base import RawItem

CATEGORIES = ["AI 与科技", "商业与职场", "社会与公共", "科学与文化", "生活与健康", "杂项"]

_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("AI 与科技", (
        "ai", "人工智能", "大模型", "gpt", "llm", "deepseek", "openai", "算法", "芯片", "半导体",
        "编程", "代码", "程序员", "开发", "软件", "硬件", "机器人", "自动驾驶", "开源", "互联网",
        "手机", "电脑", "苹果", "华为", "小米", "英伟达", "算力", "数据", "网络安全", "电路",
        "嵌入式", "stm32", "usb", "显卡", "操作系统", "云", "vibe coding",
    )),
    ("商业与职场", (
        "公司", "创业", "融资", "股价", "市值", "经济", "市场", "消费", "就业", "职场", "工资",
        "裁员", "税", "房地产", "品牌", "商业", "生意", "利润", "营收", "上市", "投资", "基金",
        "外卖", "电商", "直播带货",
    )),
    ("社会与公共", (
        "政策", "政府", "法律", "法院", "警方", "医疗", "教育", "学校", "城市", "事件", "道歉",
        "争议", "网友", "维权", "女子", "男子", "乘客", "航班", "事故", "通报", "物业", "社区",
        "公共", "性别", "婚姻", "生育", "养老", "保险", "劳动",
        "世界杯", "决赛", "冠军", "球队", "球员", "奥运", "比赛", "运动员", "赛事",
    )),
    ("科学与文化", (
        "物理", "数学", "化学", "生物", "历史", "哲学", "文学", "电影", "读书", "艺术", "宇宙",
        "研究", "论文", "实验", "考古", "天文", "地理", "语言", "博物馆", "纪录片", "音乐",
    )),
    ("生活与健康", (
        "健康", "睡眠", "减肥", "心理", "情绪", "家庭", "恋爱", "育儿", "旅行", "美食", "猫",
        "狗", "健身", "习惯", "焦虑", "拖延", "装修", "租房", "生活",
        "饮食", "罐头", "发烧", "感冒", "睡眠", "作息",
    )),
]

_AD_PATTERNS = [
    r"关注公众号", r"加微信", r"扫码(关注|进群|领取)", r"私信(领取|回复)", r"优惠券",
    r"限时(特价|优惠|折扣)", r"课程(报名|上线|优惠)", r"训练营", r"点击(链接|购买)",
    r"下单", r"带货", r"广告", r"推广", r"领红包", r"返现",
    r"创业项目推荐", r"项目推荐\s*\d", r"副业(月入|赚钱)",
]

_NOISE_TITLE = [r"^[\W_]+$", r"^(test|测试)$"]
_WS = re.compile(r"\s+")
_TAGS = re.compile(r"<[^>]+>")
_ZERO = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")


def clean(text: str) -> str:
    if not text:
        return ""
    text = _TAGS.sub(" ", text)
    text = _ZERO.sub("", text)
    text = text.replace("&nbsp;", " ").replace("&amp;", "&").replace("&quot;", '"')
    return _WS.sub(" ", text).strip()


def classify(title: str, excerpt: str, source: str) -> str:
    blob = f"{title} {excerpt[:300]}".lower()
    scores: list[tuple[int, str]] = []
    for name, words in _KEYWORDS:
        score = sum(1 for w in words if w in blob)
        if score:
            scores.append((score, name))
    if not scores:
        return "杂项"
    scores.sort(reverse=True)
    return scores[0][1]


def _norm_title(t: str) -> str:
    return re.sub(r"[\s\W_]+", "", t.lower())


def _similar(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio()


def is_ad(item: RawItem) -> bool:
    blob = f"{item.title} {item.excerpt[:200]}"
    return any(re.search(p, blob) for p in _AD_PATTERNS)


def preprocess(items: list[RawItem], max_items: int = 12) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    stats: dict[str, Any] = {"raw": len(items), "dropped": {}, "kept": 0}
    dropped: dict[str, int] = {}

    def drop(reason: str):
        dropped[reason] = dropped.get(reason, 0) + 1

    kept: list[RawItem] = []
    for it in items:
        it.title = clean(it.title)
        it.excerpt = clean(it.excerpt)
        if not it.title or len(it.title) < 6 or any(re.match(p, it.title) for p in _NOISE_TITLE):
            drop("标题过短或无意义")
            continue
        if len(it.excerpt) < 20:
            drop("正文过短")
            continue
        if is_ad(it):
            drop("广告/导流")
            continue
        kept.append(it)

    # 去重：同 id、标题高度相似
    unique: list[RawItem] = []
    seen_ids: set[str] = set()
    seen_titles: list[str] = []
    for it in kept:
        if it.id in seen_ids:
            drop("重复 id")
            continue
        nt = _norm_title(it.title)
        if any(_similar(nt, x) >= 0.85 for x in seen_titles):
            drop("重复标题")
            continue
        seen_ids.add(it.id)
        seen_titles.append(nt)
        unique.append(it)

    # 排序：B 站优先有字幕/热评的；知乎按热度。两源交替，避免单一来源刷屏。
    def score(it: RawItem) -> tuple:
        if it.source == "bilibili":
            return (1 if it.extra.get("has_subtitle") else 0, len(it.comments), it.heat_value)
        return (2, it.heat_value, 0)

    bili = sorted([x for x in unique if x.source == "bilibili"], key=score, reverse=True)
    zhi = sorted([x for x in unique if x.source == "zhihu"], key=score, reverse=True)
    merged: list[RawItem] = []
    while (bili or zhi) and len(merged) < max_items:
        if bili:
            merged.append(bili.pop(0))
        if zhi and len(merged) < max_items:
            merged.append(zhi.pop(0))

    out = []
    for it in merged:
        out.append({
            "id": it.id,
            "source": it.source,
            "source_label": "B站" if it.source == "bilibili" else ("知乎" if it.source == "zhihu" else it.source),
            "title": it.title,
            "url": it.url,
            "author": it.author,
            "excerpt": it.excerpt,
            "published_at": it.published_at,
            "duration": it.duration,
            "heat": it.heat,
            "heat_value": it.heat_value,
            "comments": it.comments,
            "extra": it.extra,
            "category": classify(it.title, it.excerpt, it.source),
        })
    stats["kept"] = len(out)
    stats["dropped"] = dropped
    return out, stats
