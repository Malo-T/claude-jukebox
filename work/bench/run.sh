#!/bin/sh
# One measurement: run.sh <before|after> <label> <seconds> <position ticks 0|1> <track change every N s, 0 = none> [no-player]
# A private session bus keeps the fake player away from the bands of the sessions already open.
B=$(cd "$(dirname "$0")" && pwd)
# The shims log the band's calls, then run the real binaries found here, before the shims enter PATH.
export REAL_NODE="$(command -v node)" REAL_BUSCTL="$(command -v busctl)"
exec dbus-run-session -- sh -c '
  B="$0"; v="$1"; label="$2"; secs="$3"; pos="$4"; every="$5"; noplayer="$6"
  export PATH="$B/shim:$PATH" BENCH_LOG="$B/logs/$v-$label.log"
  mkdir -p "$B/logs"; : > "$BENCH_LOG"
  fake=""
  if [ -z "$noplayer" ]; then "$REAL_NODE" "$B/fake-player.cjs" "$B/versions/$v/node_modules" $((secs + 5)) "$pos" "$every" & fake=$!; fi
  sleep 1
  t0=$(date +%s.%N)
  cd "$B" && claude -p "Run this exact shell command with the Bash tool, nothing else, then answer ok: timeout $secs tail -f /dev/null" \
    --model haiku --plugin-dir "$B/versions/$v" --settings "{\"enabledPlugins\":{\"jukebox@jukebox\":false}}" \
    --allowedTools "Bash(timeout $secs tail -f /dev/null)" < /dev/null > "$B/logs/$v-$label.out" 2>&1
  echo "$t0 $(date +%s.%N)" > "$B/logs/$v-$label.time"
  [ -n "$fake" ] && kill "$fake" 2>/dev/null; true
' "$B" "$@"
