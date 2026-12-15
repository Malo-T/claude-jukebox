#!/bin/sh
# The three scenarios, before and after side by side: about 4 minutes, six claude -p sessions on Haiku.
B=$(cd "$(dirname "$0")" && pwd)
[ -d "$B/versions/before" ] && [ -d "$B/versions/after" ] || { echo "run prepare.sh <before-rev> <after-rev> first" >&2; exit 1; }
for s in "idle 60 0 0 no-player" "tracks 60 0 10" "ticks 60 1 10"; do
  set -- $s
  "$B/run.sh" before "$@" & "$B/run.sh" after "$@" & wait
done
