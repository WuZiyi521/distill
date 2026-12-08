# 情报蒸馏 · Distill — 交接文件

> 更新：2026-12-08 12:10（Asia/Shanghai）
> 项目：情报蒸馏 · Distill
> 队伍：肥鱼蒸馏所（FishStill）
> 赛道：知乎黑客松 S3 · AI × 知识与探索

## 一句话

把每天 B 站「稍后再看」与知乎热榜的信息，过滤、分类、逐条 LLM 提炼，落成一份九条左右的日报；信源是适配器，日报只是默认视图。

## 现在能用的入口

| 入口 | 地址 | 状态 |
|---|---|---|
| 公网 Demo | **http://142.11.225.232:18080** | 200，9 条，已验证 |
| 本机页面 | http://127.0.0.1:8930 | 200 |
| 代码仓库 | https://github.com/WuZiyi521/distill | 公开 |
| 产品说明书 | 仓库根目录 `产品说明书-情报蒸馏-Distill.pdf` | 13 页，已同步新 Demo 链接 |

> 公网入口目前是 **HTTP**，没有 HTTPS。原因见下面「为什么不用 Cloudflare」。

## 当前是怎么跑起来的

```
浏览器
  ↓ http://142.11.225.232:18080
VPS 142.11.225.232 :18080
  ↓ Python 反向代理（/root/distill-proxy.py）
VPS 127.0.0.1:18930
  ↓ SSH 反向隧道（从 leonserver 发起）
家里服务器 127.0.0.1:8930
  ↓ serve.py
frontend/dist + /api/day/latest
```

三段都要在：

1. **本机后端**：`python3 serve.py --host 0.0.0.0 --port 8930`（当前 PID 4587）。
2. **SSH 反向隧道**：`ssh -R 127.0.0.1:18930:127.0.0.1:8930 root@142.11.225.232`（当前运行中）。
3. **VPS 代理**：`/root/distill-proxy.py`，监听 `0.0.0.0:18080`，转发到 `127.0.0.1:18930`。

VPS 上原有的 nginx / polaris / sing-box 没有动；临时加的 nginx demo 配置已删除。**不要碰 443 和 VPN 相关配置。**

## 为什么不用 Cloudflare / localhost.run

- 服务器重启后，原来的 Cloudflare quick tunnel 已经失效；
- 重新申请 Cloudflare quick tunnel 连续返回 **429**（无账号 quick tunnel 被限流）；
- 临时退到 localhost.run，能拿到地址，但很快被限速，公网返回 **502**；
- 所以改用已有的 VPS 做 SSH 反向隧道 + Python 代理，绕开 quick tunnel 限流。

旧地址都已失效，不要再用：

- `west-traveling-gale-thereafter.trycloudflare.com`
- `ec6fdfc65c927c.app.lhr.life`
- `4bc6db8a2bf014.app.lhr.life`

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

### 4. 三层一起验

```bash
curl -s http://127.0.0.1:8930/api/health
curl -s http://142.11.225.232:18080/api/health
curl -s -o /dev/null -w '%{http_code}\n' http://142.11.225.232:18080/
```

正常应为 `ok: true` / `200`。

## 关键文件

| 路径 | 作用 |
|---|---|
| `frontend/` | M4 最终前端（暖纸、大衬线、左栏速览、漏斗、观点对照、⌘K、已读、夜读） |
| `frontend/dist/` | 构建产物，`serve.py` 直接托管；改前端后需 `npm ci && npm run build` |
| `distill/` | 抓取、预处理、LLM、存储、配置 |
| `run_daily.py` | 一条命令生成日报 |
| `serve.py` | 静态页 + 只读 API（8930） |
| `data/days/2026-12-07.json` | 唯一一份真实日报（9 条） |
| `data/cache/llm.json` | LLM 结果缓存 |
| `scripts/tunnel.sh` | 旧的 Cloudflare/lhr 隧道脚本，当前会踩 429/限速，不建议优先用 |
| `scripts/vps-proxy.py` | VPS 18080 反向代理源码 |
| `产品说明书-情报蒸馏-Distill.pdf` | 13 页提交文档 |
| `SUBMISSION.md` | 提交清单、简介、演示脚本 |
| `screenshots/` | 首页/条目/移动端截图，以及项目封面和图标 |

## 数据与内容事实

- 2026-12-07：原始 14 → 过滤 5（正文过短 4、广告/导流 1）→ 保留 9；
- B 站 3 / 知乎 6；deepseek-chat；端到端 6.8s；0 降级；failures 空；
- 9 条里 8 条有观点对照（乒乓球 08 为空）；
- 页面不显示「实时」标签；样例/离线时才显示「样例数据」。

## 已知问题

- **HTTP，不是 HTTPS**；VPS 上 443 被现有 polaris/sing-box 占用，没继续动。
- 本机 `serve.py`、SSH 隧道、VPS Python 代理都不是 systemd；**服务器重启后要按上面三步手动拉起**。
- `localhost.run` 当前不可用（限速 502）；Cloudflare quick tunnel 仍可能 429，不要反复重试。
- VPS 是生活/工程共用机器（1GB，洛杉矶），不要在上面装重东西，不要改 VPN/nginx 443。
- 没有演示视频；提交以 Demo + 13 页 PDF 为主。
- 黑客松截止时间 2026-12-07 10:00 已过；如果平台还能改链接，把公网 Demo 换成当前 HTTP 地址。

## 提交材料状态

- 项目名：情报蒸馏 · Distill
- 队伍名：肥鱼蒸馏所（FishStill）
- 代码：https://github.com/WuZiyi521/distill
- Demo：http://142.11.225.232:18080
- 产品说明书：13 页 PDF，README/SUBMISSION 内的链接已同步为当前 Demo
- 视频：不做
- 想法：已按「肥鱼蒸馏所」发布并同步「黑客松脑洞补给站」（如平台仍要求填链接，用已发布那条）

## 接手时先做

```bash
cd ~/dafeiyu/projects/tiwo-shangwang-demo
curl -s http://127.0.0.1:8930/api/health
curl -s http://142.11.225.232:18080/api/health
git status
```

如果两个 health 都 ok，先不要动；只观察。不要重启服务器、不要杀 `serve.py`、不要动 VPS 的 443/VPN。
