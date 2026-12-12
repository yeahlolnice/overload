#!/usr/bin/env bash
# Copies Overload to the Pi and installs or updates it. Run in Git Bash from the repo folder:
#   bash deploy/deploy.sh
set -euo pipefail
PI=yeahlolnice@192.168.1.186
cd "$(dirname "$0")/.."
tar -czf - index.html game.js analytics.js favicon.svg deploy | ssh -o BatchMode=yes "$PI" \
  'rm -rf /tmp/overload-deploy && mkdir -p /tmp/overload-deploy && tar -xzf - -C /tmp/overload-deploy && sudo bash /tmp/overload-deploy/deploy/install.sh'
