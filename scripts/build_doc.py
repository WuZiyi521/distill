#!/usr/bin/env python3
"""把 docs/product.html 渲染成 A4 PDF（字体从 frontend 的 @fontsource 包里内联）。"""
from pathlib import Path
import re
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "product.html"
OUT = ROOT / "产品说明书-情报蒸馏-Distill.pdf"
FONT_PKGS = ["noto-serif-sc", "noto-sans-sc", "source-serif-4", "space-grotesk"]


def font_css() -> str:
    chunks = []
    for pkg in FONT_PKGS:
        base = ROOT / "frontend" / "node_modules" / "@fontsource-variable" / pkg
        css = (base / "index.css").read_text(encoding="utf-8")
        css = css.replace("url(./files/", f"url(file://{base}/files/")
        chunks.append(f"/* {pkg} */\n" + css)
    return "\n".join(chunks)


def main() -> int:
    html = SRC.read_text(encoding="utf-8")
    if "/*__FONTS__*/" not in html:
        print("模板里找不到 /*__FONTS__*/ 占位", file=sys.stderr)
        return 1
    html = html.replace("/*__FONTS__*/", font_css())
    built = ROOT / "docs" / ".product.build.html"
    built.write_text(html, encoding="utf-8")

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 1600})
        page.goto(built.as_uri(), wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(1200)
        page.pdf(
            path=str(OUT),
            format="A4",
            print_background=True,
            prefer_css_page_size=True,
            display_header_footer=True,
            header_template=(
                '<div style="font-family:sans-serif;font-size:7px;color:#9a9285;width:100%;'
                'padding:0 17mm;display:flex;justify-content:space-between;">'
                "<span>DISTILL / PRODUCT BRIEF</span><span>v0.1 / 2026-12-07</span></div>"
            ),
            footer_template=(
                '<div style="font-family:sans-serif;font-size:7px;color:#9a9285;width:100%;'
                'padding:0 17mm;display:flex;justify-content:space-between;">'
                "<span>ZHIHU HACKATHON S3 / AI x KNOWLEDGE</span>"
                '<span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>'
            ),
            margin={"top": "15mm", "bottom": "14mm", "left": "17mm", "right": "17mm"},
        )
        browser.close()
    print(f"PDF: {OUT} ({OUT.stat().st_size/1024:.0f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
