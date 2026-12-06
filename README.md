# 情报蒸馏 · Distill

> 把每天海量的信息蒸馏成一份值得读的精华。
>
> 小队：肥鱼蒸馏所（FishStill）

在线体验：<https://west-traveling-gale-thereafter.trycloudflare.com>（临时隧道，失效就按下面本地跑）
代码仓库：<https://github.com/WuZiyi521/distill>
产品说明书：[产品说明书-情报蒸馏-Distill.pdf](产品说明书-情报蒸馏-Distill.pdf)

![日报首页](screenshots/daily-hero.png)

## 为什么做这个

每天醒来会先刷一遍 B 站「稍后再看」和知乎热榜。刷的时候觉得每条都有用，关掉页面又什么都没记住。问题不是内容太少，是没人替我决定先看哪条、为什么看。

Distill 就是替我做这件事的小工具：默认抓这两个源（适配器可加），过滤掉广告和凑数的，剩下的逐条让模型写清楚三件事——讲了什么、为什么值得看、可能会影响什么，最后合成一份日报。一天就看这一份。

现在长这样：

![条目区](screenshots/daily-section.png)

![移动端](screenshots/daily-mobile.png)

## 能做什么

- **两个信源**：B 站「稍后再看」和知乎热榜。适配器是统一接口，加新源只需要新增一个文件并注册。
- **每条信息**：一句话摘要、为什么值得看、影响分析；知乎条目尽量给「观点对照」，材料里没有不同立场就留空，不硬编。
- **一份日报**：今日一句话、综述、编辑首选，按分类分组，支持日期归档和原文链接；分类栏吸顶并随滚动高亮，左侧速览可点击跳转。
- **首屏蒸馏漏斗**：原始条数 → 过滤（拆开显示正文过短/广告等具体原因）→ 保留条数，数据来自真实统计，不是装饰。
- **失败了也能出报**：单个信源失败只记录不阻塞，全部失败自动回落到真实抓取的 fixtures；模型失败降级成规则摘要；前端断 API 用内置样例，不白屏。

## 日报只是默认视图

一开始是给自己低成本获取信息：不想刷半小时，只想十分钟知道今天该看什么。后来发现，真正可复用的不是「新闻摘要」，而是「信源 → 蒸馏 → 按天记忆」这条管道。

同一个 adapter 换成显卡价格、Steam 愿望单、RSS、论文，输出的就是另一种日报。每天存一条价格/参数，长期记忆就能回答「这张卡过去三个月降了多少、现在值不值得等」——日报是入口，记忆才是资产。

## 跑起来

Python 3.10+，**没有 Python 第三方依赖**。前端需要 Node 22 构建一次（构建产物不进仓库）：

```bash
git clone https://github.com/WuZiyi521/distill.git
cd distill

# 构建前端（只需一次）
cd frontend && npm ci && npm run build && cd ..

python3 run_daily.py --date 2026-12-07
python3 serve.py
# 打开 http://127.0.0.1:8930
```

断网或接口挂了，用真实抓过的样例跑完整流程（不发任何网络请求）：

```bash
python3 run_daily.py --fixtures
```

其他常用参数：

```bash
python3 run_daily.py --record-fixtures   # 真实抓一次，同时更新 fixtures
python3 run_daily.py --sources zhihu     # 只跑一个信源
python3 run_daily.py --limit 8           # 最多保留 8 条
```

改完前端重新构建即可，产物进 `frontend/dist`，`serve.py` 直接托管。

如果只想看页面，也可以用上面的在线体验，不用本地构建。

### 配置

| 变量 | 默认值 | 说明 |
|---|---|---|
| `DISTILL_LLM_BASE` | `https://api.deepseek.com` | OpenAI 兼容接口 |
| `DISTILL_LLM_MODEL` | `deepseek-chat` | 模型名，改动会使缓存失效 |
| `DISTILL_LLM_KEY` | 空 | 也可用 `DEEPSEEK_API_KEY`，或复用本机 `~/.dsh/.credentials.yaml` |
| `BILI_COOKIE_FILE` | `~/private/bili-main-cookies.txt` | B 站 cookie 文件路径 |
| `ZHIHU_COOKIE` | 空 | 可选，有登录态才可能抓回答 |
| `DISTILL_SOURCES` | `bilibili,zhihu` | 启用的信源 |

仓库里没有 key、cookie 或账号信息。脚本也不会自动加载 `.env`，`export` 或 `set -a; . ./.env; set +a` 都行。

## 怎么工作的

```
adapters → preprocess → llm → data/days/*.json → serve.py → 前端
```

- **adapters**：唯一的约定是 `fetch(date, limit) -> list[RawItem]`。B 站复用了我另一条流水线里的取数函数（稍后再看、简介、热评），知乎直接调公开热榜接口。
- **preprocess**：清洗 HTML/零宽字符，去掉过短、广告导流的条目，按标题相似度去重，再用关键词分成六类；两个源交替排序，默认最多 12 条。
- **llm**：逐条输出固定 JSON（并发 4，单条失败重试 1 次，再失败降级），最后整批生成今日一句话、综述和编辑首选；结果按内容哈希缓存在 `data/cache/llm.json`，重跑不重复花钱。
- **store / serve**：每天一份 `data/days/YYYY-MM-DD.json`，先写临时文件再原子替换。`serve.py` 只做两件事：托管前端静态文件 + 提供只读 API（`/api/day/latest`、`/api/day/<date>`、`/api/days`）。

加一个信源大概是这样的：

```python
class RssAdapter(Adapter):
    name = "rss"
    label = "RSS"

    def fetch(self, date: str, limit: int) -> list[RawItem]:
        ...
```

然后把实例注册进 `distill/adapters/__init__.py`，主流程和前端都不用动。

## 几个取舍

**B 站不取字幕。** 它的 `player/v2` 会返回别的视频的字幕——我一开始拿它写摘要，结果整条错位。现在只用视频简介和热评，宁可少给，不给错。代码里留了 `DISTILL_BILI_SUBTITLE=1` 的开关，但得先解决串号问题。

**知乎只做热榜。** 搜索、回答列表、问题页都要登录，服务器 IP 拿不到。所以「观点对照」只在热榜摘要里确实出现不同立场时才写，没有就返回空数组，不替网友编。

**分类用规则，不用模型。** 关键词分类稳定、能解释、不烧钱；只有规则判成「杂项」时，才让模型补一个。

**失败要看得见。** 单源失败写进 `failures`，页面底部的「蒸馏记录」会显示；模型降级会在条目上标记；前端 API 挂了会回落到 `sample-day.json` 并标「离线样例」。

**存储按天 JSON。** 简单、能 diff、能直接当 fixtures，这个规模还用不上数据库。

## 已知问题

- 知乎只有热榜，没有回答原文，观点对照的覆盖面有限。
- 「稍后再看」是当前列表，不是按日期；日报只能按抓取日归档。
- 没有登录、多用户、定时任务；现在靠手动或 cron。
- 逐条调模型有成本，长文可能超时；靠缓存、并发和降级扛。

## 想去的地方

现在的 Distill 只是最小闭环：一天、两个信源、一份日报。它先验证一件很小的事——**每天有一个东西替你决定「今天先看什么」**。如果这件事成立，后面不该只是更多摘要，而应该是一层长在个人数据上的知识基础设施。

一句话：我想做的是 **personal knowledge OS 的入口**，不是又一个资讯 App。

早上打开它，知道今天值得看什么；一个月后，它知道你正在追哪条线；一年后，它记得你读过什么、为什么改过判断。

```
日报 → 主题时间线 → 个人知识库 → 研究助手 → 团队 / 社区情报室
```

### 第一阶段：从「一天」到「一条线」

日报只是入口，真正有用的是连续性：同一件事在不同天出现时，知道它从哪来、谁在改口、哪条其实是旧闻。接 RSS、Newsletter、播客、论文、知乎关注与收藏，把「稍后再看」变成「值得回头再看」；按主题建时间线，给每条结论留回原文的入口。

### 第二阶段：从「知道」到「用上」

只读不记，等于没读。下一步是把每天的条目沉淀成可检索的个人知识库：跨天聚类、主题档案、回顾与复习；写东西时能把几个月前的材料重新捞出来。再往后，观点对照升级成证据链——支持、反对、利益相关方、时间上的变化——材料不够就明确说不够。

### 第三阶段：从「一个人的日报」到「一群人的情报室」

同一份蒸馏能力，可以长成可分享的主题简报、共读房间、知乎圆桌/创作者的资料页，甚至一个团队的情报室：谁在关注什么、哪些判断变了、哪些证据被忽略了。最终形态可能是一个可审计、可追溯、长在个人或团队数据上的研究助手——它不替你下结论，但把下结论需要的材料、分歧和变化摆到桌上。

**不做什么**：不做无限下拉的信息流，不做搬运和洗稿，不用摘要替代原文，不把「AI 说得像」当成「事实成立」。如果最后只做成一份每天愿意打开的日报，它也成立；但既然要做大，就做大到能改变一个人处理信息的方式。

## 目录

```
distill/
├── run_daily.py            # 一条命令：抓取 → 清洗 → 提炼 → 落盘
├── serve.py                # 静态页 + 只读 JSON API
├── distill/
│   ├── adapters/           # base / bilibili / zhihu，注册表
│   ├── pipeline.py         # 主流程、单源隔离、离线兜底
│   ├── preprocess.py       # 清洗 / 过滤 / 去重 / 分类
│   ├── llm.py              # 逐条提炼 + 综述 + 缓存 + 降级
│   ├── store.py            # 按天 JSON / fixtures
│   └── config.py
├── data/
│   ├── days/2026-12-07.json
│   └── cache/llm.json
├── fixtures/               # 真实抓取样例，断网演示用
├── frontend/               # React + Vite 日报页
├── screenshots/
├── docs/                   # 产品说明书源文件、勘察与 QA 记录
├── scripts/                # 同步前端样例、生成 PDF、临时隧道
└── 产品说明书-情报蒸馏-Distill.pdf
```

## 说明

个人项目，参加知乎黑客松 S3「AI × 知识与探索」。数据来自 B 站「稍后再看」和知乎热榜，版权归原作者，样例只用于演示；仓库不含任何 API key、cookie 或账号凭证。提交材料见 [SUBMISSION.md](SUBMISSION.md)。
