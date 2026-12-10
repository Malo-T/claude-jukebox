#!/usr/bin/env bash
# Prints "⏮ ▶ ⏭ Title — Artist" for the status line, or nothing when the player is off.
# Reads MPRIS with busctl rather than bin/dz: no Node start on every refresh.
# The icons are OSC 8 links to dz:// (bin/dz-url); DEEZER_SEGMENT_BUTTONS=0 prints the plain "▶ Title — Artist".
get() {
	timeout 1 busctl --user --json=short get-property org.mpris.MediaPlayer2.deezer \
		/org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player "$1" 2>/dev/null
}
meta=$(get Metadata) || exit 0
state=$(get PlaybackStatus) || exit 0
text=$(jq -rn --argjson m "$meta" '
	$m.data["xesam:title"].data // empty as $t
	| "\($t) — \($m.data["xesam:artist"].data // [] | join(", "))"
') || exit 0
[[ -z $text ]] && exit 0
[[ $(jq -rn --argjson s "$state" '$s.data') == Playing ]] && icon="▶" || icon="⏸"
max=${DEEZER_SEGMENT_MAX:-50}
(( ${#text} > max - 2 )) && text="${text:0:max-3}…"
if [[ ${DEEZER_SEGMENT_BUTTONS:-1} == 0 ]]; then
	printf '%s %s' "$icon" "$text"
	exit 0
fi
link() { printf '\e]8;;dz://%s\e\\%s\e]8;;\e\\' "$1" "$2"; }
printf '%s %s %s %s' "$(link prev ⏮)" "$(link toggle "$icon")" "$(link next ⏭)" "$text"
