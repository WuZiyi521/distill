"""适配器公共类型与错误。"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any


class AdapterError(RuntimeError):
    """单个信源失败：必须可读、可展示、不能拖垮主流程。"""


@dataclass
class RawItem:
    id: str
    source: str
    title: str
    url: str = ""
    author: str = ""
    excerpt: str = ""
    published_at: str = ""
    duration: int = 0
    heat: str = ""
    heat_value: float = 0.0
    comments: list[dict[str, Any]] = field(default_factory=list)
    extra: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "RawItem":
        known = {k: d.get(k) for k in (
            "id", "source", "title", "url", "author", "excerpt",
            "published_at", "duration", "heat", "heat_value",
        )}
        known["comments"] = d.get("comments") or []
        known["extra"] = d.get("extra") or {}
        return cls(**known)


class Adapter:
    name = "base"
    label = "未知来源"

    def fetch(self, date: str, limit: int) -> list[RawItem]:
        raise NotImplementedError
