#!/bin/bash
# Type the request into Claude Code three characters at a time, so the recording shows typing.
# usage: type-request.sh ['<request>']
SESSION=${DEMO_SESSION:-hldemo}
P=${1:-/pstack:poteto-mode docs/specs/free-shipping.md 기획서대로 구현하고, 인계할 때 탐침으로 전후 동작도 확인해줘}
for ((i=0;i<${#P};i+=3)); do tmux send-keys -t "$SESSION" -l "${P:i:3}"; sleep 0.12; done
sleep 1.5
tmux send-keys -t "$SESSION" Enter
