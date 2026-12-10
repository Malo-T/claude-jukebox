#!/usr/bin/env bash
# Prints "▶ Title — Artist" for the status line, or nothing when the player is off.
# Reads MPRIS with busctl rather than bin/dz: no Node start on every refresh.
get() {
	timeout 1 busctl --user --json=short get-property org.mpris.MediaPlayer2.deezer \
		/org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player "$1" 2>/dev/null
}
meta=$(get Metadata) || exit 0
state=$(get PlaybackStatus) || exit 0
line=$(jq -rn --argjson m "$meta" --argjson s "$state" '
	$m.data["xesam:title"].data // empty as $t
	| "\(if $s.data == "Playing" then "▶" else "⏸" end) \($t) — \($m.data["xesam:artist"].data // [] | join(", "))"
') || exit 0
[[ -z $line ]] && exit 0
max=${DEEZER_SEGMENT_MAX:-50}
(( ${#line} > max )) && line="${line:0:max-1}…"
printf '%s' "$line"
