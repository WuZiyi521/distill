#!/bin/sh
# 给 distill.130219.xyz 挂上 8443 的 TLS 站点，并在 stream SNI 表里加一行。
# 幂等：重复执行不会重复追加。
#
# 前提（缺一不可）：
#   1. distill.130219.xyz 的 A 记录已指向 142.11.225.232
#   2. /etc/nginx/sites-available/distill 里已有 80 端口的 ACME 站点块
#      （见 HANDOFF.md「VPS nginx」一节；没有它 certbot 签不出证书）
#   3. 证书已存在：certbot certonly --webroot -w /var/www/html -d distill.130219.xyz
# 只会新增，不碰 443 分流表里的 default（VPN）。
set -eu

SNI=/etc/nginx/stream.d/00-sni.conf
SITE=/etc/nginx/sites-available/distill

# 1) 8443 的 ssl server（反代到现有 18080，即 serve.py 的对外代理）
if ! grep -q 'listen 127.0.0.1:8443 ssl' "$SITE"; then
cat >> "$SITE" <<'EOF'

# 443 入口：由 stream 按 SNI 转发到本机 8443，再反代到现有 18080
server {
    listen 127.0.0.1:8443 ssl;
    server_name distill.130219.xyz;

    ssl_certificate     /etc/letsencrypt/live/distill.130219.xyz/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/distill.130219.xyz/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    location / {
        proxy_pass http://127.0.0.1:18080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF
fi

# 2) SNI 分流表加一行；default → 10443 那条保持原样，不动 VPN
if ! grep -q 'distill\.130219\.xyz' "$SNI"; then
    sed -i '/map \$ssl_preread_server_name/a\    distill.130219.xyz  127.0.0.1:8443;' "$SNI"
fi

# 3) 先在测试阶段验证，再 reload（不用 restart）
nginx -t
nginx -s reload
sleep 1
echo "--- reload 完成 ---"
cat "$SNI"
