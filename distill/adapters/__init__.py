"""信源注册表。

新增信源 = 在 adapters/ 下新增一个文件，实现 Adapter.fetch，然后 import 进来。
"""
from __future__ import annotations

from .base import Adapter, AdapterError, RawItem
from . import bilibili, zhihu

_REGISTRY: dict[str, Adapter] = {
    bilibili.adapter.name: bilibili.adapter,
    zhihu.adapter.name: zhihu.adapter,
}


def all_adapters() -> dict[str, Adapter]:
    return dict(_REGISTRY)


def get_adapters(names: list[str] | None = None) -> list[Adapter]:
    if not names:
        return list(_REGISTRY.values())
    return [_REGISTRY[n] for n in names if n in _REGISTRY]


__all__ = ["Adapter", "AdapterError", "RawItem", "all_adapters", "get_adapters"]
