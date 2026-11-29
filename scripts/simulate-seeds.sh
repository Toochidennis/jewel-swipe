#!/usr/bin/env bash
# Seed simulation (Gate 3 C-18; CR-004 §11.4): SIM_SHARDS shards (default 4) in parallel, then a
# merge into <SIM_OUT>/simulation.json. Protocol and parameters: tests/tools/simulate.task.ts.
# Passes through SIM_POLICY (random|greedy1), SIM_BASE_ROWS, SIM_OUT and SIM_TURN_CAP. Seeds are
# the half-open range SIM_FROM..SIM_TO (default 1..SIM_TOTAL+1, SIM_TOTAL default 10000), split
# into shards. SIM_OUT defaults to reports/logs/CR004/<policy>-<rules>-base<rows>.
set -euo pipefail
cd "$(dirname "$0")/.."
total="${SIM_TOTAL:-10000}"
first="${SIM_FROM:-1}"
end="${SIM_TO:-$(( total + 1 ))}"
(( end > first )) || { echo "empty seed range $first..$end" >&2; exit 2; }
shards="${SIM_SHARDS:-4}"
policy="${SIM_POLICY:-random}"
base="${SIM_BASE_ROWS:-0}"
rules=$(sed -n "s/^export const RULES_VERSION = '\(.*\)';/\1/p" packages/game-contracts/src/constants.ts)
out="${SIM_OUT:-reports/logs/CR004/${policy}-${rules}-base${base}}"
export SIM_POLICY="$policy" SIM_BASE_ROWS="$base" SIM_OUT="$out"
[[ -n "${SIM_TURN_CAP:-}" ]] && export SIM_TURN_CAP
config=tests/tools/vitest.config.ts
task=tests/tools/simulate.task.ts
rm -rf "$out"
mkdir -p "$out"
size=$(( (end - first + shards - 1) / shards ))
pids=()
for ((i = 0; i < shards; i++)); do
  from=$(( first + i * size ))
  (( from >= end )) && break
  to=$(( from + size )); (( to > end )) && to=$end
  SIM_FROM=$from SIM_TO=$to npx vitest run --config "$config" "$task" -t "simulates seeds" \
    > "$out/sim-shard-$i.log" 2>&1 &
  pids+=($!)
done
status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
SIM_MERGE=1 SIM_FROM=1 SIM_TO=1 npx vitest run --config "$config" "$task" -t "merges shards" \
  > "$out/merge.log" 2>&1 || status=1
echo "simulation: $out/simulation.json (status $status)"
exit $status
