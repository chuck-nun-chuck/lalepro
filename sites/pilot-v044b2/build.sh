#!/usr/bin/env bash
set -euo pipefail
mkdir -p dist/server
cat tools.mjs worker.mjs > dist/server/index.js
# Site binding is intentionally excluded from the public source.
# For deployment, use the existing private Site's hosting configuration.
