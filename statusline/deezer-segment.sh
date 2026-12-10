#!/usr/bin/env bash
# Prints "▶ Title — Artist" for the status line, or nothing when the player is off.
here=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
line=$(timeout 2 node "$here/bin/dz" status --short 2>/dev/null) || exit 0
max=${DEEZER_SEGMENT_MAX:-50}
(( ${#line} > max )) && line="${line:0:max-1}…"
printf '%s' "$line"
