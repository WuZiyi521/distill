# NOTES · 情报蒸馏 Distill（黑客松 Demo）勘察记录

> 勘察时间：2026-12-07 02:40–03:00（Asia/Shanghai）
> 目标：3 小时内交一个能跑、能演示、能提交的最小 Demo。

## 一、现场勘察结果

### 1. Bilibili 现有流水线（`~/dafeiyu/projects/bili`）
- 入口 `code/pipeline/run.py`，取数层 `code/scripts/fetch.py`；cookie 在 `~/private/bili-main-cookies.txt`。
- 取数不用 WBI 签名：`x/v2/history/toview` + `x/web-interface/view` + `x/player/v2` + `x/v2/reply`，`fetch.py` 里已有现成函数（`load_cookies / get / fetch_subtitles`）。
- 实测：稍后再看 **981 条**，能正常拉到；字幕、热评接口正常。
- 公开的 `x/web-interface/popular` 从服务器 IP 返回 `-352`（风控），**不能依赖**。→ 主链路用「稍后再看」，只做选择性复用，不重写。
- 已知坑（来自 `AGENTS.md`）：`player/v2` 会串字幕，靠时长 + 内容判断；本次 Demo 只取字幕文本做摘要，不做精修，风险可接受。

### 2. Helm 前端（`~/dafeiyu/projects/helm/frontend`）
- React 18 + Vite 7 + TypeScript；已有完整设计令牌（暖纸、墨色、朱砂强调 `--accent #c96545`）、思源宋/黑字体包。
- 结构是「标签工作台」，与本项目不匹配；**复制一份到 `frontend/`，保留 tokens/base 等样式与字体依赖，替换壳与页面**，原目录不动。
- 构建：`npm run build`，`base: './'`，产物 `dist/` 可直接静态托管。

### 3. 知乎 skill
- 任务里写的 ZIP 路径是占位符 `<ZIP路径>`，服务器上（全盘 find）**没有找到 zhihu-cli-skill**，也没有任何 zhihu 相关配置/凭证。
- 改为直连知乎公开 Web 接口，并封装成可替换的 adapter：
  - 可用：`https://www.zhihu.com/api/v3/feed/topstory/hot-list-web?limit=50`（热榜，含标题、摘要、热度、问题链接）——实测 200。
  - 不可用：`search_v3`、`questions/{id}/answers`、问题页 HTML，均要求登录，返回 401/403/40362。
  - `api.zhihu.com/topstory/hot-list` 同样可用，作为备用域名。
  - 若以后拿到 `zhihu-cli-skill` 或 `ZHIHU_COOKIE`（z_c0），只需在 `distill/adapters/zhihu.py` 的 `fetch_answers()` 里接上，其余链路不用改。
- **因此知乎能力范围**：热榜 + 摘要（够演示）。「观点对照」只能基于热榜摘要里出现的不同立场做抽取；抓不到回答原文时**不编造**，该字段留空或只给「争议焦点」，前端会显式标注。

## 二、方案

```
adapters (bilibili / zhihu)
   → preprocess（清洗 / 去重 / 去广告 / 规则分类）
   → LLM（逐条：一句话摘要 / 为什么值得看 / 影响 / 观点对照；整批：今日一句话 + 综述）
   → 按天 JSON（data/days/YYYY-MM-DD.json）
   → Python 静态 + API 服务（:8930）
   → React 日报页（复制自 helm）
```

- **适配器接口统一**：`fetch(date, limit) -> list[RawItem]`，`@register` 自动注册；新增信源 = 新增一个文件 + import。
- **单源隔离**：每个 adapter 独立 try/except，失败写入 `day.failures`，前端页脚展示。
- **断网/限流兜底**：真实跑一次后把原始抓取与成品落 `fixtures/`；`run_daily.py --fixtures` 完全离线可跑。
- **凭证**：只从环境变量或 `~/.dsh/.credentials.yaml` 读取，仓库里只留 `.env.example`。
- **LLM**：DeepSeek（`deepseek-chat`），`DISTILL_LLM_BASE / _MODEL / _KEY` 可换；结果按条目哈希缓存，避免重复烧钱。
- 节流：B 站每条间隔 ~0.8s，知乎一次请求；单次日报最多 ~12 条。

## 三、风险与取舍

| 风险 | 处置 |
|---|---|
| 知乎无登录态，抓不到回答 | 只做热榜；观点对照留给有摘要支撑的条目，其余明确留空 |
| B 站字幕串号 | Demo 只做文本摘要，标题/时长做基本校验；不宣称逐字准确 |
| 稍后再看是「当前列表」不是按日期 | 日报以抓取日期归档，条目标注「来自稍后再看」，不伪造时间 |
| 单次 LLM 调用多、超时 | 并发 4、每条约 15s、90s 总预算；失败降级为规则摘要，不阻塞 |
| 3 小时不够 | 砍掉：知识沉淀、反馈、视频生产、登录/多用户、定时任务（写进路线图） |

## 四、验收（M1/M2/M3）

- [ ] `python run_daily.py --date 2026-12-07` 一条命令跑完抓取→清洗→LLM→落盘
- [ ] `python serve.py` 起页面，日报可见、可切日期
- [ ] `run_daily.py --fixtures` 断网也能跑
- [ ] B 站 / 知乎各失败一次，另一源仍出日报
- [ ] 3 张截图 + README + 提交材料草稿

## 五、最终落地状态（2026-12-07 04:20 左右）

- **M1/M2/M3 全部跑通**：B 站稍后再看 + 知乎热榜 → 清洗/去重/过滤/分类 → DeepSeek 逐条提炼 + 综述 → `data/days/2026-12-07.json`（9 条 live）→ 日报页（`serve.py :8930`）。
- **与初版方案的两处关键偏离**：
  1. **B 站默认不取字幕**。实测 `player/v2` 返回的是别条视频的字幕（例如 USB-C 视频拿到 JK 闲聊字幕），会导致摘要整体错位。改用视频简介 + 热评，保留 `DISTILL_BILI_SUBTITLE=1` 供以后修好再开；这是「宁可少给，不给错」。
  2. **知乎只做热榜**。交接里的 zhihu-cli-skill ZIP 实际不存在；知乎搜索/回答/问题页都要登录（401/403/40362）。`fetch_answers()` 留了 cookie 接口，但当前环境抓不到回答；观点对照只从摘要里已有立场抽取，材料只有一种声音时输出空数组。
- **验证**：`--fixtures` 真正零网络（0.1s、LLM calls=0，只读缓存，缺缓存则规则降级）；单源失败隔离；全部信源失败自动回落样例；前端 API 不可用回落到内置 `sample-day.json`；桌面 1440 / 移动 390 无横向滚动、无 console error。
- **样例**：`fixtures/raw-bilibili.json`（6 条）、`fixtures/raw-zhihu.json`（8 条）为真实抓取（字幕关闭后的版本），不含凭证。
- **未做**：知识沉淀、反馈/个性化、视频生产、登录多用户、定时任务——按原计划写进 README 路线图 4/5/6。
