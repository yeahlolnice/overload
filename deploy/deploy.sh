#!/usr/bin/env bash
# Copies Overload to the Pi and installs or updates it. Run in Git Bash from the repo folder:
#   bash deploy/deploy.sh
# Cloudflare rewrites Cache-Control on .js to max-age=14400, so browsers would keep old scripts
# for 4 hours. The staged index.html gets ?v=<content hash> on each script URL so every change
# is picked up at once (the HTML itself is not cached).
set -euo pipefail
PI=yeahlolnice@192.168.1.186
cd "$(dirname "$0")/.."
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp index.html game.js analytics.js favicon.svg "$STAGE/"
cp -r deploy "$STAGE/deploy"
for f in game.js analytics.js; do
  h=$(md5sum "$f" | cut -c1-8)
  sed -i "s#src=\"$f[^\"]*\"#src=\"$f?v=$h\"#" "$STAGE/index.html"
done
grep -o 'src="[a-z]*\.js?v=[0-9a-f]*"' "$STAGE/index.html"
tar -C "$STAGE" -czf - index.html game.js analytics.js favicon.svg deploy | ssh -o BatchMode=yes "$PI" \
  'rm -rf /tmp/overload-deploy && mkdir -p /tmp/overload-deploy && tar -xzf - -C /tmp/overload-deploy && sudo bash /tmp/overload-deploy/deploy/install.sh'
