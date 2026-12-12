#!/usr/bin/env bash
# Runs ON THE PI as root (deploy.sh calls it). Safe to run again.
set -euo pipefail

SRC=/tmp/overload-deploy
APP=/var/www/overload.yeahlolnice.com

install -d -m 755 "$APP"
for f in index.html game.js analytics.js favicon.svg; do
  install -m 644 "$SRC/$f" "$APP/$f"
done
chown -R root:root "$APP"

install -m 644 "$SRC/deploy/nginx.conf" /etc/nginx/sites-available/overload.yeahlolnice.com
ln -sf /etc/nginx/sites-available/overload.yeahlolnice.com /etc/nginx/sites-enabled/overload.yeahlolnice.com

nginx -t
systemctl reload nginx
sleep 1

curl -s -o /dev/null -w 'site:    HTTP %{http_code}\n' http://127.0.0.1:8084/
curl -s -o /dev/null -w 'game.js: HTTP %{http_code}\n' http://127.0.0.1:8084/game.js
curl -s -o /dev/null -w 'ipv6:    HTTP %{http_code}\n' 'http://[::1]:8084/'
rm -rf "$SRC"
