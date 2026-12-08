#!/bin/bash
# Record the intro scene: a plain shell in the shop that prints the spec, then types `claude`.
# One .ans frame per keystroke pair goes to <work dir>/intro.
# usage: intro.sh <work dir>
set -euo pipefail
W=$(cd "${1:?usage: intro.sh <work dir>}" && pwd)
R=$W/intro
mkdir -p "$R"
tmux new-session -d -s hlintro -x 110 -y 32 -c "$W/shop" "env PS1='\[\e[32m\]~/shop\[\e[0m\] \[\e[36m\](feat/free-shipping)\[\e[0m\] \$ ' bash --norc --noprofile"
sleep 1; tmux send-keys -t hlintro 'clear' Enter; sleep 0.5
n=0; cap(){ n=$((n+1)); tmux capture-pane -t hlintro -e -p > "$R/$(printf %03d $n).ans"; }
cap
C='cat docs/specs/free-shipping.md'
for ((i=0;i<${#C};i+=2)); do tmux send-keys -t hlintro -l "${C:i:2}"; sleep 0.1; cap; done
tmux send-keys -t hlintro Enter; sleep 0.5; cap
C='claude'
for ((i=0;i<${#C};i+=2)); do tmux send-keys -t hlintro -l "${C:i:2}"; sleep 0.1; cap; done
tmux kill-session -t hlintro
ls "$R" | wc -l
