#!/usr/bin/env bash
# 10,000-seed simulation (Gate 3, C-18): 4 shards of 2,500 seeds in parallel, then a merge
# into reports/logs/PHASE_3/simulation.json. Protocol: tests/tools/simulate.task.ts.
# Override with SIM_TOTAL (seeds 1..SIM_TOTAL) and SIM_SHARDS.
set -euo pipefail
cd "$(dirname "$0")/.."
total="${SIM_TOTAL:-10000}"
shards="${SIM_SHARDS:-4}"
config=tests/tools/vitest.config.ts
task=tests/tools/simulate.task.ts
rm -rf reports/logs/PHASE_3/simulation
mkdir -p reports/logs/PHASE_3  # Codex G3-02: shard logs are written here
size=$(( (total + shards - 1) / shards ))
pids=()
for ((i = 0; i < shards; i++)); do
  from=$(( 1 + i * size ))
  to=$(( from + size )); (( to > total + 1 )) && to=$(( total + 1 ))
  SIM_FROM=$from SIM_TO=$to npx vitest run --config "$config" "$task" -t "simulates seeds" \
    > "reports/logs/PHASE_3/sim-shard-$i.log" 2>&1 &
  pids+=($!)
done
status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
SIM_MERGE=1 SIM_FROM=1 SIM_TO=1 npx vitest run --config "$config" "$task" -t "merges shards" || status=1
exit $status
