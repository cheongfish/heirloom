#!/bin/bash
# Start Claude Code in a 110x32 tmux session inside the demo shop, with this repo as the
# Heirloom plugin and a private HEIRLOOM_HOME, then trust the folder.
# usage: PSTACK_DIR=<pstack plugin dir> start-claude.sh <work dir>
set -euo pipefail
W=$(cd "${1:?usage: start-claude.sh <work dir>}" && pwd)
REPO=$(cd "$(dirname "$0")/../.." && pwd)
: "${PSTACK_DIR:?set PSTACK_DIR to the pstack plugin directory}"
SESSION=${DEMO_SESSION:-hldemo}
PORT=${HEIRLOOM_PORT:-17390}

tmux new-session -d -s "$SESSION" -x 110 -y 32 -c "$W/shop" \
  "env HEIRLOOM_HOME=$W/hlhome HEIRLOOM_PORT=$PORT claude --plugin-dir $REPO --plugin-dir $PSTACK_DIR --settings '{\"enabledPlugins\":{\"heirloom@heirloom\":false}}' --permission-mode auto; sleep 3600"
until tmux capture-pane -t "$SESSION" -p | grep -q "Yes, I trust this folder"; do sleep 1; done
tmux send-keys -t "$SESSION" Down Enter
sleep 5
tmux capture-pane -t "$SESSION" -p | grep -v '^\s*$' | tail -6
