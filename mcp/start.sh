#!/bin/sh
# Plugin cache has no node_modules: install on first start, logs on stderr.
root=$(cd "$(dirname "$0")/.." && pwd)
[ -d "$root/node_modules" ] || npm install --prefix "$root" --omit=dev --no-audit --no-fund >&2 || exit 1
exec node "$root/mcp/server.mjs"
