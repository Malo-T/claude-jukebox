#!/bin/sh
# Extracts two commits to compare: prepare.sh <before-rev> <after-rev> (for instance 3f40d18 4cea0cb).
set -e
B=$(cd "$(dirname "$0")" && pwd)
ROOT=$(git -C "$B" rev-parse --show-toplevel)
[ -d "$ROOT/node_modules" ] || { echo "run npm install at the repository root first" >&2; exit 1; }
for pair in "before $1" "after $2"; do
  set -- $pair
  rm -rf "$B/versions/$1"; mkdir -p "$B/versions/$1"
  git -C "$ROOT" archive "$2" | tar -x -C "$B/versions/$1"
  ln -s "$ROOT/node_modules" "$B/versions/$1/node_modules"
  echo "$1 = $(git -C "$ROOT" rev-parse --short "$2")"
done
