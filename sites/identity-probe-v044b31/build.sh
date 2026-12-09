#!/usr/bin/env bash
set -euo pipefail
mkdir -p dist/server
{
  cat tools.mjs
  sed 's/^export default {/const mockWorker = {/' worker.mjs
  cat identity-probe.mjs
  echo 'export default createProbeWorker(mockWorker);'
} > dist/server/index.js
