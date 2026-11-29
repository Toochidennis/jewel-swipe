#!/usr/bin/env bash
# CR-004 WU9 simulation runs (§11.4 + 2026-11-29 amendment, ADR-0021). Run in your own terminal
# with other heavy apps closed; the machine must stay otherwise idle (generator timing gate).
# Order matters: the 2.1 greedy baseline runs immediately before the 2.2 greedy base-0 run.
# Needs the 2.1 baseline worktree ../prismline-sim21 (branch claude/sim21-baseline).
# Progress: reports/logs/CR004/wu9-timeline.txt. About 1.5-2 h.
set -uo pipefail
cd "$(dirname "$0")/.."
main=$(pwd)
baseline="$main/../prismline-sim21"
out="$main/reports/logs/CR004"
timeline="$out/wu9-timeline.txt"
[[ -f "$baseline/scripts/simulate-seeds.sh" ]] || { echo "missing 2.1 worktree: $baseline" >&2; exit 2; }
mkdir -p "$out"
: > "$timeline"
run() { # name dir env...
  local name=$1 dir=$2 status started
  shift 2
  echo "$(date -u +%FT%TZ) start $name" | tee -a "$timeline"
  started=$(date +%s)
  (cd "$dir" && env "$@" SIM_SHARDS=4 SIM_OUT="$out/$name" bash scripts/simulate-seeds.sh) \
    >> "$timeline" 2>&1
  status=$?
  echo "$(date -u +%FT%TZ) end $name status=$status wall=$(( $(date +%s) - started ))s" \
    | tee -a "$timeline"
}
echo "engine 2.2 at $(git rev-parse --short HEAD); 2.1 baseline at $(git -C "$baseline" rev-parse --short HEAD)" \
  | tee -a "$timeline"
run greedy1-2.1-base0 "$baseline" SIM_POLICY=greedy1 SIM_FROM=1 SIM_TO=1001
run greedy1-2.2-base0 "$main" SIM_POLICY=greedy1 SIM_BASE_ROWS=0 SIM_FROM=1 SIM_TO=1001
run greedy1-2.2-base27 "$main" SIM_POLICY=greedy1 SIM_BASE_ROWS=27 SIM_FROM=1 SIM_TO=1001
run random-2.2-base0 "$main" SIM_POLICY=random SIM_BASE_ROWS=0
run random-2.2-base27 "$main" SIM_POLICY=random SIM_BASE_ROWS=27
echo "$(date -u +%FT%TZ) ALL DONE" | tee -a "$timeline"
