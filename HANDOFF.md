# 情报蒸馏 · Distill — 交接文件

> 更新：2026-12-08 12:35（Asia/Shanghai）
> 项目：情报蒸馏 · Distill
> 队伍：肥鱼蒸馏所（FishStill）
> 赛道：知乎黑客松 S3 · AI × 知识与探索

## 一句话

把每天 B 站「稍后再看」与知乎热榜的信息，过滤、分类、逐条 LLM 提炼，落成一份九条左右的日报；信源是适配器，日报只是默认视图。

## 现在能用的入口

| 入口 | 地址 | 状态 |
|---|---|---|
| 公网 Demo（推荐） | **https://distill.130219.xyz** | 200，9 条，HTTPS 证书有效，已验证 |
| 公网 Demo（备用） | http://142.11.225.232:18080 | 200，同一份数据，HTTP 无加密 |
| 本机页面 | http://127.0.0.1:8930 | 200 |
| 代码仓库 | https://github.com/WuZiyi521/distill | 公开 |
| 产品说明书 | 仓库根目录 `产品说明书-情报蒸馏-Distill.pdf` | 13 页，**PDF 内仍是旧 HTTP 链接，未重生成** |

> 域名入口走 VPS 443，和 `polaris.130219.xyz`（面板）共用 nginx 的 SNI 分流表。改那张表前先读下面「443 是共用的，别乱动」。

## 当前是怎么跑起来的

```
浏览器
  ↓ https://distill.130219.xyz   (A 记录 → 142.11.225.232，DNS 在 Spaceship)
VPS :443  nginx stream（按 SNI 分流，/etc/nginx/stream.d/00-sni.conf）
  ↓ distill.130219.xyz → 127.0.0.1:8443
VPS 127.0.0.1:8443  nginx TLS（/etc/nginx/sites-available/distill）
  ↓ 反代
VPS 127.0.0.1:18080  Python 反向代理（/root/distill-proxy.py）
  ↓
VPS 127.0.0.1:18930
  ↓ SSH 反向隧道（从 leonserver 发起）
家里服务器 127.0.0.1:8930
  ↓ serve.py
frontend/dist + /api/day/latest
```

备用入口（HTTP，不经 443，绕开 nginx 全部逻辑）：

```
http://142.11.225.232:18080 → 127.0.0.1:18930 → 家里 8930
```

四段都要在：

1. **本机后端**：`python3 serve.py --host 0.0.0.0 --port 8930`。
2. **SSH 反向隧道**：`ssh -R 127.0.0.1:18930:127.0.0.1:8930 root@142.11.225.232`。
3. **VPS 代理**：`/root/distill-proxy.py`，监听 `0.0.0.0:18080`，转发到 `127.0.0.1:18930`。
4. **VPS nginx**（仅域名入口需要）：443 的 SNI 表把 `distill.130219.xyz` 送到 8443，8443 的 vhost 再反代到 18080。这条挂了只影响域名，**备用 HTTP 入口仍然通**。

### 443 是共用的，别乱动

VPS 的 443 不是给 Demo 独占的，`/etc/nginx/stream.d/00-sni.conf` 里只有三条：

```
distill.130219.xyz  → 127.0.0.1:8443   （本项目）
polaris.130219.xyz  → 127.0.0.1:8443   （面板，另一套 vhost）
default             → 127.0.0.1:10443  （sing-box VLESS-Reality，VPN）
```

- `default` 那条是 VPN 的入口。**改它、删它、写错它，VPN 会静默连不上**（表现为「连不上」，不是报错）。
- 改完必须 `nginx -t` 通过再 `nginx -s reload`，**不要 restart**（restart 会把整台 nginx 拉黑，面板一起挂）。
- 改动前备份到 `/root/backups-YYYYMMDD-HHMM/`，还原就是 `cp` 回去 + `nginx -t` + `reload`。
- 本项目只依赖前两条，**任何时候都不该去碰 `default`**。

## 为什么不用 Cloudflare / localhost.run

- 服务器重启后，原来的 Cloudflare quick tunnel 已经失效；
- 重新申请 Cloudflare quick tunnel 连续返回 **429**（无账号 quick tunnel 被限流）；
- 临时退到 localhost.run，能拿到地址，但很快被限速，公网返回 **502**；
- 所以改用已有的 VPS 做 SSH 反向隧道 + Python 代理，绕开 quick tunnel 限流。

旧地址都已失效，不要再用：

- `west-traveling-gale-thereafter.trycloudflare.com`
- `ec6fdfc65c927c.app.lhr.life`
- `4bc6db8a2bf014.app.lhr.life`
- `scholarship-aka-fifty-visitors.trycloudflare.com`（03:45 拿到、03:46 就被杀，已作废）

**2026-12-08 补记**：临时隧道这条线已经彻底不用了。域名 HTTPS 入口 `distill.130219.xyz` 已上线，固定地址、不走 quick tunnel 配额。下面的 429 排障仅作历史参考。

## 挂了怎么修

### 1. 本机后端

```bash
cd ~/dafeiyu/projects/tiwo-shangwang-demo
setsid nohup python3 serve.py --host 0.0.0.0 --port 8930 \
  > data/logs/serve.log 2>&1 < /dev/null &
curl -s http://127.0.0.1:8930/api/health
```

### 2. SSH 反向隧道

```bash
cd ~/dafeiyu/projects/tiwo-shangwang-demo
setsid nohup ssh -fN -o BatchMode=yes -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=20 -o ServerAliveCountMax=3 \
  -R 127.0.0.1:18930:127.0.0.1:8930 \
  root@142.11.225.232 > data/logs/vps-tunnel.log 2>&1 < /dev/null

# 在 VPS 上确认
ssh root@142.11.225.232 'ss -ltnp | grep 18930'
```

### 3. VPS 代理

脚本在仓库 `scripts/vps-proxy.py`，服务器上是 `/root/distill-proxy.py`。

```bash
# 如果 VPS 上没有
scp scripts/vps-proxy.py root@142.11.225.232:/root/distill-proxy.py
ssh root@142.11.225.232 \
  'setsid nohup python3 /root/distill-proxy.py >/var/log/distill-proxy.log 2>&1 < /dev/null &'

# 确认监听
ssh root@142.11.225.232 'ss -ltnp | grep 18080'
```

### 4. VPS nginx（只有域名入口挂时才需要查）

域名入口挂、但备用 HTTP 入口还好 → 问题在 nginx，不在隧道。

```bash
ssh root@142.11.225.232 'nginx -t && systemctl is-active nginx'
ssh root@142.11.225.232 'grep -n distill /etc/nginx/stream.d/00-sni.conf'
ssh root@142.11.225.232 'ls -l /etc/letsencrypt/live/distill.130219.xyz/'
```

证书续期是 certbot.timer 自动的，验证方式：

```bash
ssh root@142.11.225.232 'certbot renew --cert-name distill.130219.xyz --dry-run'
```

### 5. 四层一起验

```bash
curl -s http://127.0.0.1:8930/api/health
curl -s https://distill.130219.xyz/api/health
curl -s http://142.11.225.232:18080/api/health
curl -s -o /dev/null -w '%{http_code}\n' https://distill.130219.xyz/
```

正常应为 `ok: true` / `200`。**域名那条和 18080 那条是两条独立路径**，可以拿这个快速定位是哪一层挂了：

| 域名 | 18080 | 判断 |
|---|---|---|
| 通 | 通 | 都正常 |
| 挂 | 通 | nginx（443/8443/证书）问题 |
| 挂 | 挂 | 隧道或本机 `serve.py` 问题 |

## 关键文件

| 路径 | 作用 |
|---|---|
| `frontend/` | M4 最终前端（暖纸、大衬线、左栏速览、漏斗、观点对照、⌘K、已读、夜读） |
| `frontend/dist/` | 构建产物，`serve.py` 直接托管；改前端后需 `npm ci && npm run build` |
| `distill/` | 抓取、预处理、LLM、存储、配置 |
| `run_daily.py` | 一条命令生成日报 |
| `serve.py` | 静态页 + 只读 API（8930） |
| `data/days/2026-12-07.json` | 真实日报（9 条，提交材料 PDF/截图对应的就是这份） |
| `data/days/2026-12-08.json` | 真实日报（11 条，2026-12-08 重跑，页面默认显示这份） |
| `data/cache/llm.json` | LLM 结果缓存 |
| `scripts/tunnel.sh` | 旧的 Cloudflare/lhr 隧道脚本，当前会踩 429/限速，不建议优先用 |
| `scripts/vps-proxy.py` | VPS 18080 反向代理源码 |
| `scripts/vps-distill-site.sh` | 在 VPS 上挂 8443 站点 + SNI 加一行的脚本（幂等） |
| VPS:`/etc/nginx/stream.d/00-sni.conf` | 443 的 SNI 分流表（demo / 面板 / VPN 三条） |
| VPS:`/etc/nginx/sites-available/distill` | 本项目的 80 跳转 + 8443 TLS vhost |
| VPS:`/etc/letsencrypt/live/distill.130219.xyz/` | 域名证书（certbot 自动续期） |
| VPS:`/root/backups-20261208-0428/` | 改 443 之前的 nginx 原件备份 |
| `产品说明书-情报蒸馏-Distill.pdf` | 13 页提交文档 |
| `SUBMISSION.md` | 提交清单、简介、演示脚本 |
| `screenshots/` | 首页/条目/移动端截图，以及项目封面和图标 |

## 数据与内容事实

- 2026-12-07：原始 14 → 过滤 5（正文过短 4、广告/导流 1）→ 保留 9；B 站 3 / 知乎 6；端到端 6.8s；0 降级；failures 空；9 条里 8 条有观点对照（乒乓球 08 为空）。
- **2026-12-08（当前默认页）**：原始 14 → 过滤 3（正文过短 2、广告/导流 1）→ 保留 11；B 站 3 / 知乎 8；live 模式、`offline_fallback: false`、0 降级、failures 空；端到端 11.2s。
- 两份都是真实抓取，页面按日期归档可切换；**PDF/截图是 12-07 那版（9 条），和当前默认页（11 条）数字不一致**，属已知偏差，PDF 已提交无法再改。
- 页面不显示「实时」标签；样例/离线时才显示「样例数据」。

## 已知问题

- **HTTPS 已解决**：`https://distill.130219.xyz`，Let's Encrypt 证书到 2027-03-08，certbot 自动续期；443 与 `polaris.130219.xyz` 共用 SNI 表，改动规则见上面「443 是共用的，别乱动」。
- **PDF 没重生成**：`产品说明书-情报蒸馏-Distill.pdf` 里印的还是旧的 HTTP 链接（已提交，改不回来了）。
- 本机 `serve.py`、SSH 隧道、VPS 的 18080 代理都不是 systemd（只有 nginx 是）；**服务器重启后要按上面第 1–3 步手动拉起**，nginx 会自己起来。
- Cloudflare quick tunnel 仍 429，**不要反复重试**：2026-12-08 实测，03:45 成功过一次、03:46 进程被杀后，03:52 / 03:54 / 12:09 三次全部 `provisioning failed with status 429`，间隔 8 小时仍未恢复。原因是无账号 quick tunnel 按出口 IP 限流，创建即计数，「建了又杀」最亏。现在有域名 HTTPS 入口，**不再需要临时隧道**。
- `localhost.run` 不可用：日志显示免费档主动拖慢（`slowed by 28s / 52s in the past minute`），表现为 502/超时。
- VPS 是生活/工程共用机器（1GB，洛杉矶），不要装重东西；nginx 由 systemd 管，**宁可 reload 也不要 restart**。
- 没有演示视频；提交以 Demo + 13 页 PDF 为主。
- **提交已锁死，改不了了**（2026-12-08 用登录态实测）：官方「作品提交」阶段写着 `12.05 10:00 — 12.07 10:00`、状态「已结束」，规则原文「截止后不再接受项目文件、演示视频或计划书的修改替换」；FAQ 那句「可以二次修改」只限「作品提交时间周期内」。项目页已无任何编辑入口，「已发布」只是状态标签。
  - 因此平台里存的仍是旧的 `http://142.11.225.232:18080`。**这条地址必须一直活着**，评委按提交材料访问用的就是它。
  - 新域名不是白做：提交材料里的「代码仓库链接」指向 GitHub，README/SUBMISSION 已写 `https://distill.130219.xyz`，评委点仓库能看到。

## 提交材料状态

- 项目名：情报蒸馏 · Distill
- 队伍名：肥鱼蒸馏所（FishStill）
- 代码：https://github.com/WuZiyi521/distill
- Demo：https://distill.130219.xyz（备用 http://142.11.225.232:18080）
- 产品说明书：13 页 PDF，**PDF 内仍是旧 HTTP 链接未重生成**；README/SUBMISSION 内的链接已同步为新域名
- 视频：不做
- 想法：已按「肥鱼蒸馏所」发布并同步「黑客松脑洞补给站」（如平台仍要求填链接，用已发布那条）

## 接手时先做

```bash
cd ~/dafeiyu/projects/tiwo-shangwang-demo
curl -s http://127.0.0.1:8930/api/health
curl -s https://distill.130219.xyz/api/health
curl -s http://142.11.225.232:18080/api/health
git status
```

如果都 ok，先不要动；只观察。不要重启服务器、不要杀 `serve.py`、不要 `systemctl restart nginx`、不要动 443 分流表里的 `default`（VPN）。
