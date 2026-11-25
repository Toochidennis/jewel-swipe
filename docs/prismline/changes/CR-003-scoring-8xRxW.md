# CR-003 — Scoring: 8 × rows × waves (match the reference scale)

**Status:** APPROVED BY OWNER (2026-11-25, questionnaire "Adopt 8 x rows x waves"); implemented on branch `claude/cr003-scoring` (Claude); independent Codex review and 10k simulation pending.
**Changes:** 02 R07 wave formula and 03 A examples (spec files stay byte-identical; this CR governs). Rules version **2.0 → 2.1**, balance **2.0 → 2.1**, contract **1.0.0 → 2.0.0** (validator semantics change). Generator, gravity, clears, insertion, loss, level formula, PRNG, event order and shapes: **unchanged**.

## Rule
- Turn points = **8 × R × W**, where R = rows cleared in the turn (all waves, pre- and post-insertion) and W = number of clear waves in the turn. Zero clears = zero points. Level stays `1 + floor(rowsClearedTotal / 10)`.
- Evidence: owner's Jewel Sliding recording — single-row clears +8 (6 observations); 2-row 2-wave cascades +32 (several); see `docs/prismline/design/REFERENCE_ANALYSIS_AND_IMPROVEMENT_PLAN.md` §1.7.

## Event reporting (contract shape unchanged)
Each wave keeps `RowsCleared.pointsAwarded` followed by its `ScoreChanged`. After wave w with R_w rows cleared so far in the turn, the turn total is T_w = 8 × R_w × w, so `pointsAwarded(w) = T_w − T_(w−1)` (T_0 = 0). The sum over the turn equals 8 × R × W. Examples: 1 row → 8; 2 rows in one wave → 16; 1 + 1 rows over two waves → 8, then 24 (total 32); 2 + 1 rows → 16, then 32 (total 48).

## State consistency (replaces F-03)
`score` is 0 iff `rowsClearedTotal` is 0; otherwise a multiple of 8 and ≥ 8 × rowsClearedTotal.

## Compatibility
Saves with rules/balance 2.0 are `UNSUPPORTED_VERSION` (start a new run). All golden replays are regenerated (physics proven unchanged by stripping score fields, as at Gate 3). The 10,000-seed simulation is rerun on the final candidate.

## Acceptance
TDD unit tests for the formula and per-wave deltas; validator tests; regenerated goldens; replay + save/restore suite; 10k-seed simulation (0 failures); Codex Sol medium independent review PASS; owner approval.
