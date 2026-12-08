#!/bin/bash
# List recorded frames by seconds since the first frame, printing a line whenever the set of
# visible milestones changes. Use it to pick the --*-sec options of build-gif.py.
# usage: milestones.sh <work dir>
cd "${1:?usage: milestones.sh <work dir>}/frames" || exit 1
first=$(ls | head -1 | cut -d. -f1)
for f in $(ls); do
  t=${f%.ans}
  txt=$(sed 's/\x1b\[[0-9;]*m//g; s/\x1b\][^\x07\x1b]*\(\x07\|\x1b\\\)//g' "$f")
  key=$(printf '%s' "$txt" | grep -oE "Skill\(heirloom:[a-z-]+\)|Skill\(pstack[^)]*\)|pass [0-9]+|대시보드: http|Approval arrived|apply-approval|Wrote [0-9]+ lines to [^ ]*(src|test)[^ ]*|Update\([^)]*\)|Agent \"[^\"]*\"" | sort -u | tr '\n' ' ')
  echo "$(( (t-first)/1000 ))s $f $key"
done | awk '{k=$0; sub(/^[^ ]+ [^ ]+ /,"",k); if (k!=prev) print; prev=k}'
