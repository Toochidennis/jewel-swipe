# 03 — SCORING, PROGRESSION, GENERATION & FAIRNESS v2.0

**Status:** Rule choices locked for initial balancing baseline; see v2 canonical game rules for the corrected order of gravity and clears. Numeric probabilities and measured target values require simulation + human tests before production release. These are original design decisions, not inferred Jewel Sliding source values.

## A. Score formula
Each distinct **wave** of simultaneous row eliminations in one committed turn receives:

```
waveMultiplier = min(waveIndex, 5)     // waves 1,2,3,4,5+ => 1x,2x,3x,4x,5x
wavePoints = 100 * rowsInWave * waveMultiplier + 50 * max(0, rowsInWave - 1)
turnPoints = sum(wavePoints for all waves in that turn)
```

- `waveIndex` starts at 1 for each committed turn and continues through pre-insertion cascades **and** post-insertion cascades. No resetting within the same turn.
- One row wave 1 = 100; two rows wave 1 = 250; one row wave 2 = 200; three rows wave 2 = 700. If wave 1 has 2 rows then wave 2 has 1, total is 250 + 200 = 450.
- A zero-clear move earns 0. A deadlock Advance Row may earn points **only** from full rows it causes, never for passing.
- No extra multiplier from consecutive successful turns, time taken, raw move length, jewel color or current level in first release.
- Score is computed immediately from logical events, not via the animated counter. Display count-up is cosmetic.
- High score is max of last locally stored best and the new authoritative run score; allow it to update mid-run.

## B. Level display (prestige only)
- `rowsClearedTotal` includes all simultaneous and cascade rows, across the current run only.
- `level = 1 + floor(rowsClearedTotal / 10)`.
- Progress indicator = `rowsClearedTotal mod 10` out of 10.
- Level change is visual/status only; it does NOT alter turn count, inserted-row count, block-size probabilities, scoring multiplier or game difficulty in v1.
- This avoids copying undocumented source thresholds and prevents unexplained difficulty spikes.

## C. Incoming-row grammar
- Exactly 8 cells total, partitioned into contiguous normal bars (length 1–4) and empty cells.
- Every row has **1–3 empty cells**, 2 gaps most common, and at least one normal bar with length 1 or 2.
- There is no full new row and no entirely empty row.
- Bars are distinguishable units with independent IDs. Adjacent bars may have different visual styles; two adjacent bars are still separate logical pieces.
- An incoming row is previewed **as an exact structured row** (IDs may be assigned at actual insertion, but length, horizontal slots and styles are fixed).
- Candidate generation must honor the grammar before fairness ranking.

### Initial weighted choices
**Number of empty cells per new row**: 1 with 15%, 2 with 55%, 3 with 30%.

**Bar lengths (target preference during construction, before grammar constraints):** 1-cell 35%, 2-cell 35%, 3-cell 20%, 4-cell 10%.

**Interpretation warning:** These weights are *proposal inputs*, not measured final bar-frequency outcomes; partitioning 8 cells under gap and bar constraints changes realized frequencies. Record observed frequencies from generated samples. Do not present them as Jewel Sliding's distribution.

- Initial generator never adds a second/third bonus pressure row, including after a combo.
- Exactly one row is inserted for each valid horizontal move or deadlock Advance Row.
- Cosmetic gem colors are uniform/cyclic as needed for readability; game logic never depends on color in v1.

## D. Candidate selection / anti-frustration policy
1. Use a saved seedable PRNG for gameplay generation; maintain an independent cosmetic PRNG.
2. Generate up to **24** structurally valid candidate rows per preview decision. This cap is a starting budget, subject to performance checks.
3. For each candidate, enumerate legal horizontal slides from the **current ready board**, then simulate up to **12** legal slides chosen under a documented deterministic move-ranking heuristic. Insert that candidate as the next locked row and resolve normally in each simulated result. (If the current board is deadlocked, simulate the Advance Row action instead.) This is an initial compute-budget choice, subject to mobile profiling.
4. Rank each candidate by **survivable one-turn choices**, then **how many of those clear a row**, then **lower resulting stack danger**, then deterministic row signature as tie-breaker. This is a transparent lexicographic rank, not an unexplained magic score. Reject any candidate with zero survivable choices **if at least one sampled candidate offers survival**. Do **not** promise perpetual solvability.
5. Among remaining candidates sorted from worst to best, choose candidate at 0-based index `floor(0.60 * (N-1))` (N≥1), i.e. **60th percentile** (round down) instead of always choosing the easiest. If no candidate permits survival, choose the highest-ranked candidate and allow the ordinary loss rules to apply.
6. All simulation must use copies of the board/PRNG and never consume the authoritative PRNG except for the documented candidate sampling and final selection. Candidate tie-breaks, move enumeration and percentile selection must be deterministic and covered by tests. Benchmark this method; if it is too slow, reduce caps with an explicit new balance version, not hidden ad-hoc code.
7. After a preview is locked, never reroll it in response to the player's next move or anticipated success. The visible row is authoritative.
8. The first tutorial uses handcrafted board states; a normal Classic run starts with a curated **three-row** arrangement (rows 7–9), whose actual seed/fixture must be selected and verified during implementation, not invented during planning so new players can discover a useful move. After that, the seeded generator operates normally.

## E. Fairness is measurable, not guaranteed
Evaluating whether one move exists is insufficient. Track:
- Legal horizontal moves by turn, categorized by bar length and travel distance.
- Number of row-completing moves within 1 and 2 turns (bounded search).
- Distribution of stack height and occupied cells over time.
- Rates of single-row, multi-row, and cascade clears.
- Deadlock/Advance Row incidence.
- Median, 10th and 90th percentile run length for several player policies.
- Frequency of 4-cell pieces and single-cell gaps in accepted rows.
- Cases where a near-optimal search policy dies unexpectedly within only a few turns.
- Human feedback: 'I understood why I lost', 'the upcoming row was predictable', and whether challenge felt fair.

## F. Proposed simulation protocol (not yet performed)
- Sample at least **10,000 deterministic seeds** for generator integrity and invariants (this is a research plan, not a result).
- Simulate random legal moves, greedy immediate-clear moves, and bounded lookahead policies separately.
- Identify and archive outlier seeds: early loss, repeated deadlocks, impossible-looking shapes, excessive 4-cell frequency, or suspiciously easy perpetual loops.
- Compare alternative weights and a candidate generator against a pure weighted-random baseline.
- Measure *both* fairness and interest: an engine that guarantees clears becomes trivial.
- Review at least 10 recorded human play sessions before assuming the difficulty curve is good.
- Tune values only with a new versioned balance sheet. Do not alter undocumented weights in production silently.

## G. Hints and undo policy
- No automatic hints. No hint solver or purchasable hints in v1.
- First-run tutorial can display guided arrows because it is curated training, not normal play.
- No Undo in v1 Classic because it complicates score comparability, replay, and save semantics. Revisit as a distinct Relaxed mode later, never as a hidden mid-run advantage in scored Classic.

## H. Risks and mitigations
- **Risk:** Two candidates with similar scores lead to very different player difficulty. **Response:** deterministic tie-breaks, multi-seed simulation and user tests.
- **Risk:** Candidate evaluation stalls old phones. **Response:** enforce 24 candidate cap, reduce lookahead, benchmark and precompute at safe turn boundaries; do not add an unnecessary network dependency.
- **Risk:** The algorithm quietly guarantees winnability, reducing agency. **Response:** accept a controlled range of outcomes, measure policy performance, be explicit that survival is not always guaranteed.
- **Risk:** Numeric score animations become mistaken for actual score changes. **Response:** separate immutable score delta events from UI counter tweening.

## I. Final tuning gates
Parameter baseline values are selected, but a commercial release needs: generated-row frequency audit; 10k seeded integration test pass; a multi-policy run-length comparison; a usability study; and reproducible balance rationale. If results are poor, revise the versioned balance parameters before public launch, preserving rule semantics and clear documentation.
