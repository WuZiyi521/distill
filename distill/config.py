"""全局配置：路径、凭证、可替换的 LLM 参数。

原则：仓库里不出现任何 key / cookie，全部来自环境变量或本机已有配置。
"""
from __future__ import annotations

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEMO = ROOT

DATA_DIR = ROOT / "data"
DAYS_DIR = DATA_DIR / "days"
CACHE_DIR = DATA_DIR / "cache"
FIXTURES_DIR = ROOT / "fixtures"
LOG_DIR = DATA_DIR / "logs"

for _d in (DATA_DIR, DAYS_DIR, CACHE_DIR, FIXTURES_DIR, LOG_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# ---- LLM ----
LLM_BASE = os.environ.get("DISTILL_LLM_BASE", "https://api.deepseek.com").rstrip("/")
LLM_MODEL = os.environ.get("DISTILL_LLM_MODEL", "deepseek-chat")
LLM_TIMEOUT = int(os.environ.get("DISTILL_LLM_TIMEOUT", "90"))
LLM_CONCURRENCY = int(os.environ.get("DISTILL_LLM_CONCURRENCY", "4"))


def _key_from_env() -> str:
    for name in ("DISTILL_LLM_KEY", "DEEPSEEK_API_KEY"):
        v = os.environ.get(name, "").strip()
        if v:
            return v
    return ""


def _key_from_credentials() -> str:
    """复用本机 dsh 已经配好的 DeepSeek key，仅个人使用。"""
    path = Path.home() / ".dsh" / ".credentials.yaml"
    if not path.exists():
        return ""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    m = re.search(r"DEEPSEEK_API_KEY:\s*(sk-[A-Za-z0-9_\-]+)", text)
    return m.group(1) if m else ""


def llm_key() -> str:
    return _key_from_env() or _key_from_credentials()


def llm_ready() -> bool:
    return bool(llm_key())


# ---- Bilibili ----
def _default_bili_project() -> Path:
    """本机可能把旧项目放在 ~/projects 或 ~/dafeiyu/projects，取第一个存在的。"""
    for cand in (Path.home() / "projects" / "bili", Path.home() / "dafeiyu" / "projects" / "bili"):
        if cand.exists():
            return cand
    return Path.home() / "projects" / "bili"


BILI_PROJECT = Path(os.environ.get("DISTILL_BILI_PROJECT") or _default_bili_project())
BILI_SCRIPT_DIR = BILI_PROJECT / "code" / "scripts"
BILI_COOKIE_FILE = Path(
    os.environ.get("BILI_COOKIE_FILE", str(Path.home() / "private" / "bili-main-cookies.txt"))
)

# ---- Zhihu ----
ZHIHU_COOKIE = os.environ.get("ZHIHU_COOKIE", "").strip()  # 可选：z_c0=...
ZHIHU_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

# ---- 抓取 ----
MAX_ITEMS = int(os.environ.get("DISTILL_MAX_ITEMS", "12"))
BILI_LIMIT = int(os.environ.get("DISTILL_BILI_LIMIT", "6"))
ZHIHU_LIMIT = int(os.environ.get("DISTILL_ZHIHU_LIMIT", "8"))
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"


def sources() -> list[str]:
    raw = os.environ.get("DISTILL_SOURCES", "bilibili,zhihu")
    return [s.strip() for s in raw.split(",") if s.strip()]
