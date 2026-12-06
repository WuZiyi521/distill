# QA-REPORT · 情报蒸馏 Distill

- 被测目录：`/home/leon/dafeiyu/projects/tiwo-shangwang-demo`
- 时间：2026-12-07 02:40–02:48（Asia/Shanghai）
- 范围：只读 QA；未重启/kill 8930；未做 git 操作；未主动向 B站/知乎发外部请求；测试用的 2026-12-06 产物已全部清理。
- **清单结论：9 项中 8 项通过、1 项失败**（第 4 项「离线无网络」不成立）；另发现 2 个非清单缺陷。**无阻塞级 bug**。
- 演示日报：QA 期间另一进程按最终演示决定把 07 从「10 条 fixtures」更新为「9 条 live」（02:44:23）；本次 QA 未写该文件。当前 07 sha256 `b0c740ac…f31e`，API/前端已按 9 条 live 复测。
- `data/cache/llm.json` 全程 hash `8bc35918…8546` 未变。

## 最严重的 3 个问题

### 1. `--fixtures` 并非真正离线：仍会调用 LLM（高）

**现象**：`--fixtures` 只跳过 B站/知乎的抓取，不跳过 LLM。`pipeline.run()` 无条件调用 `llm.overview()`；若 `data/cache/llm.json` 不存在（该目录被 `.gitignore` 的 `data/cache/` 忽略），10 条会逐条再调 10 次 LLM。

**证据**：

- 本机有缓存时：`python3 run_daily.py --fixtures --date 2026-12-06` → exit 0、10 条，但 `llm.usage.calls=1`、耗时 1.0s，headline 为 LLM 输出「从PE格式到AI审稿，技术黑箱正在被拆开」。
- 用本地黑洞代理禁网后跑同一命令：strace 捕获到 1 次 `connect(… 127.0.0.1:9 …)`（LLM 请求），B站/知乎适配器未被调用。
- 在 `/tmp` 的无缓存副本中跑 `--fixtures`：10 条全部 `[降级]`，`llm.degraded=10`，共尝试 10 条 + 1 次综述调用；若真实断网且等待 90s 超时，演示会被拖住。
- 文档自相矛盾：`README.md:46`、`README.md:129`、`run_daily.py:21` 写「不发任何网络请求」；`README.md:255` 又写「LLM 仍会调用/命中缓存」。

**影响**：断网演示可能卡在 LLM 超时；干净检出（无 cache）时整份日报全部降级，质量明显下降。

**建议修法**：在 `use_fixtures` 模式彻底跳过 LLM（或随包提供 `data/cache/llm.json` 并明确不清理），同时统一 README/`--help` 的措辞。

### 2. 缺失静态资源返回 500 `UnicodeEncodeError`，而不是 404（中）

**现象**：任何带扩展名但不存在的静态资源都会返回 500，而不是 404。

**证据**：

```bash
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8930/nope.js        # 500
curl -sS http://127.0.0.1:8930/nope.js
# {"error": "UnicodeEncodeError: 'latin-1' codec can't encode characters ..."}
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8930/favicon.ico   # 500
```

根因：`serve.py:90` 把中文写进了 `self.send_error(404, f"missing static file: {rel}（先 npm run build）")` 的 reason，标准库按 latin-1 编码响应头时抛异常。

**影响**：资源缺失/缓存过期时监控看到 500，错误被误判为服务端故障；不影响进程存活。

**建议修法**：reason 改为纯 ASCII，或直接用 `_json(self, {"error": "not found"}, 404)` 返回 UTF-8 JSON。

### 3. 失败/降级元数据会误导：同一信源两条 failures，综述降级不计入（中低）

**现象**：全失败自动兜底时，`failures` 同时保留原始错误和「实时抓取失败，本次日报使用离线样例」，同一信源出现两条；页面右栏会渲染两个同源失败块。同时 `llm.degraded` 只统计逐条降级，综述降级仍显示 0。

**证据**：

- 双源全失败 + fixtures 兜底：06 日报 `failures` 长度 4（B站×2、知乎×2），exit 0、10 条、无 traceback。
- 同一份 06：headline 是规则兜底「2026-12-06：10 条值得读完的信息」，但 `llm.degraded=0`、`llm.usage.calls=0`。
- `--fixtures` 叠加 `DISTILL_SOURCES=bilibili BILI_COOKIE_FILE=/nonexistent` 时 exit 0、`failures=[]`——fixtures 分支根本不调用适配器，所以这条命令并不能模拟「全失败」。

**建议修法**：`_auto_fixtures` 只补一条合并后的 failure；`llm.overview()` 的 `degraded` 单独写入 `day.llm.overview_degraded`；文档说明 `--fixtures` 会绕过信源失败逻辑。

## 清单实测

| # | 项 | 命令（复现） | 结果 | 证据 |
|---|---|---|---|---|
| 1 | 环境 | `python3 --version`；`PATH=/home/leon/node/bin:$PATH node -v && npm -v`；`python3 -S run_daily.py --fixtures --date 2026-12-06` | 通过 | Python 3.12.3；Node v22.23.3；npm 10.9.9；`-S`（禁用 site-packages）下 fixtures 跑通，运行时仅用 stdlib。注意 `frontend/scripts/make-icons.py` 是可选的 Pillow 依赖；若要求全仓库零第三方，则不算成立。 |
| 2 | API | `curl /api/health /api/days /api/day/latest /api/day/2026-12-07 /api/day/1999-01-01` | 通过 | health 200：`{ok:true,days:1,latest:"2026-12-07",llm_model:"deepseek-chat"}`；days 200（当前 `item_count=9`）；latest 与 07 均 200、9 条、`source_mode=live`、字段齐全；1999 返回 404 `{"error":"没有 1999-01-01 的日报"}`；未知 API 404；`/api/latest` 和日期尾斜杠均 200。更早的 10 条 fixtures 版本也通过同样校验；临时存在 06 时 `/api/days` 返回 `["2026-12-07","2026-12-06"]`，降序正确。 |
| 3 | 前端 | `python3 /tmp/qa_frontend.py`（Playwright + Chromium，1440/375 两档） | 通过 | 按最终 9 条 live 复测：桌面 1440×900，0 console error、0 pageerror，9 个条目，状态「实时数据」；375×812 下 `documentElement.scrollWidth=375`、`innerWidth=375`，页面无横向滚动。截图：`/tmp/qa-desktop.png`、`/tmp/qa-mobile.png`。筛选条在 375 下自身可横向滚动（`.ds-toolbar {overflow-x:auto}`），不是页面溢出。 |
| 4 | 离线跑 | `python3 run_daily.py --fixtures --date 2026-12-06` | **失败**（「无网络」不成立） | exit 0、14→10 条、3 B站 + 7 知乎、无 traceback；但 `llm.usage.calls=1`，实际调用了 DeepSeek 综述。禁网代理下仍尝试 1 次连接；无缓存副本 10/10 条降级。详见问题 1。 |
| 5 | 单源失败隔离 | `DISTILL_SOURCES=bilibili BILI_COOKIE_FILE=/nonexistent python3 run_daily.py --date 2026-12-06`；知乎用 `DISTILL_SOURCES=zhihu` + 本地代理黑洞模拟断网 | 通过 | B站：exit 0，6→3 条，`source_mode=offline-fallback`，`offline_fallback=true`，failures 含原错误 + 兜底提示，无 traceback。知乎：exit 0，8→7 条，同样自动兜底；为避免外部请求，用 `HTTPS_PROXY=http://127.0.0.1:9` 使请求仅打到本机。06 已清理。 |
| 6 | 全失败 | `DISTILL_SOURCES=bilibili BILI_COOKIE_FILE=/nonexistent python3 run_daily.py --fixtures --date 2026-12-06`；另在 `/tmp/qa-distill-nofixtures` 副本做无 fixtures 全失败 | 通过（有 caveat） | 带 `--fixtures`：exit 0、3 条、`failures=[]`，因为 fixtures 绕过适配器，不能算「全失败」。无 fixtures 副本：exit 1，stderr「失败：所有信源都失败了，且没有可用的离线样例。详情见 data/logs/」，无 traceback、不生成日报。双源全失败但 fixtures 存在：exit 0、10 条、`offline_fallback=true`、4 条 failures、无 traceback。 |
| 7 | 安全 | `grep -rn "sk-[A-Za-z0-9]" --exclude-dir=node_modules --exclude-dir=dist .`；另查 `SESSDATA/z_c0/bili_jct/Cookie/Bearer` 与 `.env*` | 通过 | 仅 `.env.example:5` 的 `sk-xxxxxxxx`、`:11` 的 `z_c0=xxxx` 占位符；无真实 key/cookie；无 `.env` 文件。`serve.log` 中的 `space-grotesk`、CSS 的 `mask-image` 是 grep 假阳性。 |
| 8 | 前端兜底 | Playwright `page.route("**/api/**", abort)` 后刷新 | 通过 | 页面回落到 `sample-day.json`（已与当前 07 同步）：h1 一致、9 条、状态「离线样例」、root innerHTML 约 18.7KB，无白屏；2 条 console error 是 aborted API 的预期资源错误，0 pageerror。截图：`/tmp/qa-offline.png`。 |
| 9 | 构建 | `cd frontend && PATH=/home/leon/node/bin:$PATH npm run build` | 通过 | 本次 02:42 执行 exit 0；Vite 7.3.7，36 modules transformed，1.17s；无 TS/Vite 报错。02:45 并发进程又构建一次以纳入新的 9 条 sample；当前 `dist` 与页面复测正常。构建更新了 `frontend/dist`（允许项）及 `tsconfig.*.tsbuildinfo`。 |

## 清理与保护项

- 所有测试用 `data/days/2026-12-06.json`、`data/logs/2026-12-06.log` 已删除；`find data -name '*2026-12-06*'` 无结果，`data/days` 只剩 `2026-12-07.json`。
- `data/days/2026-12-07.json` 当前为 9 条 live，sha256 `b0c740ac737cb0b7b363d83489fa91d4db6b3b4b87d18c20ed336f4a8a87f31e`；它由另一进程在 02:44:23 按演示决定更新（原 10 条 fixtures 版本 hash 为 `6bac3ada…2823d`），本次 QA 未写该文件。`frontend/src/digest/sample-day.json` 与当前 07 完全一致。
- `data/cache/llm.json` hash 未变：`8bc35918b81630f6a9105bae0e093805c9fddcffcfd8495c5ab33f7483ea8546`。
- 8930 服务未重启/未 kill；测试后 `/api/health` 仍 200。
- 本次仅新增 `QA-REPORT.md`、`/tmp/qa-*` 证据文件；`frontend/dist` 由允许的 build 更新；未手改任何代码/配置。`data/logs/serve.log` 因测试请求有追加（运行日志，未清理）。

## 限制与说明

- **并发改动**：QA 期间另一进程在 02:41–02:45 修改了 `README.md`、`NOTES.md`、`SUBMISSION.md`、`frontend/src/digest/DigestPage.tsx`、`run_daily.py`，并把 07 更新为最终 9 条 live、同步 sample、重构建 dist。最终 API/前端/build 结论均按 02:45 之后状态复测；若后续再改代码或数据，需要重跑。
- **未发外部请求**：B站用坏 cookie 路径在 `load_cookies()` 阶段失败，未发请求；知乎失败用本地代理黑洞模拟，未请求知乎；fixtures 首次精确命令只访问了 DeepSeek（不属于 B站/知乎风控范围）。
- **无 fixtures 全失败** 在 `/tmp/qa-distill-nofixtures` 代码副本中验证，未改动仓库 `fixtures/`。
- 未覆盖真实知乎/ B站成功抓取、真实断网 DNS 超时、多用户/并发访问、跨年日期显示；这些属于演示范围外。

## 修复后复测（02:50 左右，主代理）

QA 指出的 3 个问题已修，并按原复现路径复测：

| 问题 | 修复 | 复测结果 |
|---|---|---|
| `--fixtures` 仍调用 LLM | fixtures 模式给 `summarize_item / overview` 传 `allow_network=False`；只读 `data/cache/llm.json`，缺失则规则降级且不写缓存；综述也纳入缓存 | `time python3 run_daily.py --fixtures --date 2026-12-06` → **0.109s**，`llm.usage.calls=0`，`degraded=0`，`overview_degraded=true`；无网络请求 |
| 缺失静态资源 500 | `serve.py` 的 `send_error` 改 ASCII reason + ASCII explain | 重启后 `/nope.js` → **404**，`/api/nope` → 404，`/` 与 `/api/health` → 200 |
| 同源 failures 重复 / 综述降级不计 | `_auto_fixtures` 只追加一条合并提示；日报新增 `llm.overview_degraded` | 代码路径核对；`2026-12-07` 仍为 live 9 条，未被改动 |

另：`data/cache/llm.json` 已改为随仓库提供（16 KB，仅摘要文本，无凭证），保证断网演示拿到与在线一致的 headline；`data/days/2026-12-06.json` 与日志已再次清理。
