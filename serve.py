#!/usr/bin/env python3
"""一条命令起前端 + 接口：静态日报页 + 只读 JSON API。

  python serve.py                 # http://127.0.0.1:8930
  python serve.py --port 9000 --host 0.0.0.0
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from distill import config, store

DIST = config.DEMO / "frontend" / "dist"
PUBLIC = config.DEMO / "frontend" / "public"


def _json(handler: BaseHTTPRequestHandler, obj, status: int = 200) -> None:
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)


class Handler(BaseHTTPRequestHandler):
    server_version = "Distill/1.0"

    def log_message(self, fmt: str, *args) -> None:
        print(f"{self.address_string()} {fmt % args}")

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0].rstrip("/") or "/"
        try:
            if path == "/api/health":
                days = store.list_days()
                _json(self, {
                    "ok": True,
                    "project": "情报蒸馏 · Distill",
                    "days": len(days),
                    "latest": days[0]["date"] if days else None,
                    "llm_model": config.LLM_MODEL,
                })
                return
            if path == "/api/days":
                _json(self, {"days": store.list_days()})
                return
            if path in ("/api/day/latest", "/api/latest"):
                day = store.latest_day()
                if day is None:
                    _json(self, {"error": "还没有日报，先跑 python run_daily.py --fixtures"}, 404)
                else:
                    _json(self, day)
                return
            if path.startswith("/api/day/"):
                date = path.rsplit("/", 1)[-1]
                day = store.load_day(date)
                if day is None:
                    _json(self, {"error": f"没有 {date} 的日报"}, 404)
                else:
                    _json(self, day)
                return
            if path.startswith("/api/"):
                _json(self, {"error": "not found"}, 404)
                return
            self._static(path)
        except BrokenPipeError:
            pass
        except Exception as exc:  # noqa: BLE001
            _json(self, {"error": f"{type(exc).__name__}: {exc}"}, 500)

    def _static(self, path: str) -> None:
        root = DIST if DIST.exists() else PUBLIC
        rel = "index.html" if path == "/" else path.lstrip("/")
        target = (root / rel).resolve()
        if root.resolve() not in target.parents and target != root.resolve():
            self.send_error(403)
            return
        if not target.is_file():
            # SPA：非资源请求回落到 index.html
            if "." not in Path(rel).name and (root / "index.html").exists():
                target = root / "index.html"
            else:
                self.send_error(404, "Not Found", f"missing static file: {rel} (run npm run build)")
                return
        data = target.read_bytes()
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if target.name == "index.html":
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8930)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--dist", help="静态目录（默认 frontend/dist）；换前端预览时指向新构建目录")
    args = ap.parse_args()
    global DIST
    if args.dist:
        DIST = Path(args.dist).expanduser().resolve()
    if not DIST.exists():
        print(f"!! {DIST} 不存在，页面会 404；先构建前端")
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    shown = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    print(f"情报蒸馏 · Distill  ->  http://{shown}:{args.port}  (dist: {DIST})")
    print(f"API: /api/day/latest · /api/days · /api/health")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
