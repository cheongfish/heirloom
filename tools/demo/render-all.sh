#!/bin/bash
# Render every recorded .ans frame to PNG: the Claude session into png/, the intro into intro-png/.
# usage: PLAYWRIGHT_CORE=... CHROMIUM=... render-all.sh <work dir>
set -euo pipefail
W=$(cd "${1:?usage: render-all.sh <work dir>}" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$W/png" "$W/intro-png"
for f in $(ls "$W/frames"); do echo "$W/frames/$f $W/png/${f%.ans}.png"; done > "$W/list-main.txt"
for f in $(ls "$W/intro"); do echo "$W/intro/$f $W/intro-png/${f%.ans}.png"; done > "$W/list-intro.txt"
node "$HERE/render-term.mjs" "$W/list-main.txt"
node "$HERE/render-term.mjs" "$W/list-intro.txt" 'shop — bash'
ls "$W/png" | wc -l
