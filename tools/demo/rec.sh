#!/bin/bash
# Record the tmux pane: every 0.4 s, save the pane (with colours) as <epoch ms>.ans when it changed.
# Stops when the session ends or <work dir>/stop exists.
# usage: rec.sh <work dir>
W=${1:?usage: rec.sh <work dir>}
SESSION=${DEMO_SESSION:-hldemo}
out=$W/frames; prev=""
mkdir -p "$out"
while tmux has-session -t "$SESSION" 2>/dev/null && [ ! -f "$W/stop" ]; do
  cur=$(tmux capture-pane -t "$SESSION" -e -p)
  if [ "$cur" != "$prev" ]; then printf '%s' "$cur" > "$out/$(date +%s%3N).ans"; prev=$cur; fi
  sleep 0.4
done
