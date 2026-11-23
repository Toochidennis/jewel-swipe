# 02 — CANONICAL PUZZLE RULES v2.0 (HIGHEST GAMEPLAY AUTHORITY)
**Scope:** Original Prismline Classic Survival. **Status:** Decided rules to implement and verify, not reverse-engineered proprietary source.  
**Major change from v1:** CR-001 — normal slide cannot directly fill a previously incomplete row without changing row occupancy; clears follow gravity/incoming-row effects.  
**Coordinates:** x increases rightward, y increases downward. Top y=0, bottom y=9.

## R01 — Board and entities
- Fixed dimensions **W=8, H=10**. Coordinates `x∈[0,7]`, `y∈[0,9]` are integers.
- Each normal block is a **single rigid horizontal bar** `{id, x, y, length, styleId}`, length ∈ {1,2,3,4}; footprint occupies `(x+i,y)` for `i=0..length-1`.
- IDs unique throughout a run; a sprite is **not** a logical block. Occupancy map is DERIVED from bars and must be recomputable. Adjacent different bars must retain separate IDs, even if same style.
- All bars remain one cell high. No vertical player movement, swaps, rotation, split/merge by gravity, portals, color matches, or special blocks in v1. Visual styles do not affect gameplay.
- Ready state is stable: no overlap, no unsupported bars, no full rows and **no occupied top row**.

## R02 — Move legality / player input
- A player selects an existing bar and submits integer target `newX` on **the same y**.
- Destination obeys `0 ≤ newX ≤ W-length` and the **entire swept path** must be unoccupied by all other bars (ignore the moving bar's original cells). No crossing/teleporting through blockers.
- Moving more than one cell is allowed for **one** turn if the entire path is free. A target behind a blocker is rejected, **not** silently transported through it; the presentation may preview the clamped nearest legal location while dragging, and submits only that legal target.
- No-op, cancel, invalid ID, illegal target, stale `expectedTurn`, wrong `runId`, and interrupted input must NOT change board, score, preview, RNG, or turn count.
- Only one committed action per turn. Disable further commands while event playback is running; independently guard duplicate submissions by optimistic turn/run IDs.
- No automatic move on pointer-down; dragging/tapping builds a preview, confirmation commits exactly once.

## R03 — Mathematical conservation (CR-001)
- A horizontal move of a normal one-row bar keeps the **occupied-cell count in its row constant**, since it neither creates nor destroys occupied cells.
- A ready state has no completed rows; therefore **a normal slide alone cannot create a full row** from an incomplete row.
- Correct response to a slide is to update bar X, apply gravity, then test for complete rows. The engine may run a redundant defensive check at the turn start, but must not award a fabricated slide-only clear.
- Actual row-completing events come from **vertical gravity** after a support bar moves, or **post-insertion** gravity. Later special blocks would need separately authorized semantics.

## R04 — Support and gravity (rigid bars)
- A bar at `y=9` rests on the floor. A bar above the floor is **supported if ANY single cell** immediately beneath any footprint cell belongs to a DIFFERENT bar.
- A bar can fall one grid row if **every immediately lower cell** along its footprint is empty and it is not on the bottom.
- Gravity runs in **synchronous one-cell ticks**: take a snapshot; gather all eligible bars; perform exactly one downward cell movement per eligible bar simultaneously; emit an ordered canonical event; repeat until no bar can descend.
- To be eligible, the bar's destination must be free **in the tick-start snapshot** (no moving into a cell vacated by another bar during that same tick). This avoids order dependence. Bars in the same tick may be presented as a group; deterministic event ordering uses sorted block IDs.
- Partial support always holds the full bar, even if it is otherwise overhanging. Gravity never changes X, length or ID.
- Since each fall monotonically increases y and height is finite, gravity must terminate. Add assertions to detect accidental endless loops.

## R05 — Full rows and cascades
- Row complete means **all eight** of its cells are occupied, regardless of style, number of bars, or color.
- Detect all currently full rows at a **stable state**. Clear all such rows **simultaneously as one wave**, removing the bars in those rows completely. Bars are one row tall so never partially straddle a row.
- After the wave, run gravity to a stable state; then detect/clear again. Continue until no full row remains.
- Do **not** inspect transient mid-tick gravity snapshots for row completion, so frame rate or animation speed never changes outcomes.
- A wave is an elimination event of one or multiple rows at the same stable-state step. A cascade is a later wave in the **same** committed action.

## R06 — Incoming row and preview
- A settled `READY` state includes an **immutable, already-generated `nextRow`** preview with exact eight-cell geometry and appearance. Its ID and serialized definition remain fixed during the player's decision.
- After slide/gravity/clear stabilization, shift every remaining old bar up by one row (`y -= 1`), insert **exactly one** previewed row at y=9 and assign deterministic unique bar IDs.
- Every normal incoming row contains **1–3 empty cells**, and at least one bar of length 1 or 2. It is not fully empty or full; contiguous bars may touch other bars but keep separate identity.
- **After insertion:** settle gravity unconditionally **before** checking for completed lines. Then perform full-row clear waves and gravity until stable. Thus upper bars can drop into gaps of the new row and complete rows.
- Only after the final board is resolved, compute/lock the next preview for a surviving run using the deterministic PRNG and selected generator. Cosmetic randomness is separate.
- Never generate a surprise second row for one accepted action, regardless of combos.

## R07 — Score / progress (see 03 for exact model)
- Wave index starts at 1 each accepted action and does **not** reset between pre-insertion and post-insertion waves of that same action.
- `wavePoints = 100 * rowsInWave * min(waveIndex,5) + 50 * max(0,rowsInWave-1)`.
- Sum every wave in the turn; zero clears = zero points. No extra award for moving or using Advance Row.
- Level `= 1 + floor(totalRowsClearedInCurrentRun/10)`; display-only, no hidden difficulty increase.
- **Score is an engine-state fact**, never calculated from a tweened number.

## R08 — Loss, no moves, and Advance Row
- Evaluate loss **only after all automatic post-insertion gravity and clears**.
- If **any** bar occupies top row y=0 in the final resolved state, game ends: `TOP_ROW_OCCUPIED`. The final board remains inspectable; current run cannot resume; Retry creates a new run.
- Temporarily occupying y=0 during an unresolved turn does NOT end the game if automatic clearing removes the bar before final checking.
- A legal slide is a reachable `newX != oldX`. If there are **zero** legal slides across all bars in the settled ready board, present **Advance Row** explicitly. Do not silently pass or show a false move hint.
- Advance Row is **only** allowed during true no-move deadlock; it increments turn once, skips player slide and pre-insertion gravity/clear, inserts the locked preview, then follows the same post-insertion resolution, score, loss and next-preview rules. No extra pass bonus.
- After advancing, if still deadlocked and not over, Advance Row remains available; never auto-run it repeatedly.

## R09 — Canonical full-turn transaction
1. Validate `{runId, expectedTurn, blockId, targetX}` or deadlock-only Advance Row **without mutation**.
2. Invalid/no-op -> return equivalent state and RNG (ideally the same immutable state), with rejection explanation. No turn event.
3. Accepted -> increment turn exactly once; emit `TurnStarted` and `MoveCommitted` (or `RowAdvanced`).
4. On **slide**, change X; perform complete synchronous gravity to rest; clear full rows in simultaneous waves; settle and repeat until stable. On **Advance**, skip slide and pre-insertion stages.
5. Shift surviving old bars up one row and insert **exactly one** locked preview at y=9.
6. Run full synchronous gravity to rest; clear completed rows, then repeat gravity/clear until fixed point.
7. Award ordered wave scores; update rowsClearedTotal/level and best-score presentation delta. (The engine may compute scores as waves occur; final emitted totals must match.)
8. Evaluate **final** y=0 contact -> GAME_OVER or READY.
9. If surviving, generate/lock one next preview using the committed PRNG state; calculate `DeadlockDetected` if no reachable moves.
10. Emit ordered immutable `events[]`; persist the **fully resolved** state. Renderer may animate/skip events but never change outcome.

## R10 — Determinism, replay, and serialization
- Canonical PRNG explicitly stored and versioned; visual random effects never use the gameplay PRNG.
- Same `runId` + seed + rules version + balance version + command sequence => byte-identical canonical state and deterministic event transcript after consistent serialization. The browser shell provides `runId` once; do not derive it from nondeterministic wall-clock calls inside the pure core.
- State includes `{schemaVersion, rulesVersion, balanceVersion, runId, seed, prngState, turnNumber, bars, nextRow, score, rowsClearedTotal, level, phase, gameOverReason?}`.
- IDs stable within a run; event IDs unique and ordered deterministically. All snapshots validated before restore. Unknown future versions fail with a recoverable message, not corrupted gameplay.
- Rejected/no-op commands are **referentially and semantically non-mutating** (no PRNG consumption).

## R11 — Mandatory invariants
- No off-board/overlapping bars, invalid lengths, duplicate bar IDs or mismatch between bars and recomputed occupancy.
- No unsupported or full rows in any `READY` snapshot.
- Top row empty in `READY`; game over is terminal.
- Exactly one rising row **per accepted** action; none per rejected action.
- No bar length or ID changes through normal gravity or sliding; cleared bars are removed only on row-clear waves.
- RNG consumption and event order independent of machine performance or render frame rate.
- A browser reload mid-tween restores resolved logical state, never half-animated geometry.

## R12 — One fully specified causal example (corrected)
Starting ready board:
- Bottom y=9: bar A `(x=0, len=2)` occupies 0–1; bar B `(x=2, len=2)` occupies 2–3; bar C `(x=6, len=2)` occupies 6–7. Gaps at 4–5.
- Above y=8: bar D `(x=2, len=2)`, supported by B directly below. All other nearby cells are empty.
- Player slides **B from x=2 to x=4** on row 9. This is legal because cells x=4–5 are empty (B's traversed path does not intersect C at x=6).
- B moves; now y=9 gap is x=2–3, beneath D. D loses all support and falls into that gap. Row 9 becomes occupied in all eight cells: A(0–1), D(2–3), B(4–5), C(6–7).
- **Only at this point is row 9 full**, and it clears in wave 1, earning 100 points; any other gravity/cascade resolves before the one previewed bottom row inserts.
- This is a valid proof-case for unit tests. A claim that B's horizontal slide itself created eight occupied cells would be incorrect.

## R13 — Unknown original-game behavior versus our locked rules
The original Jewel Sliding source code and precise scoring/PRNG are unavailable. Exact original partial-support, extra-row, level and special-block semantics remain partly unverified. Our rules are a consciously specified original variation and must not be described as a literal clone of proprietary internals.

## R14 — Changes require versioning
Any change to movement, gravity, clear timing, insertion, loss or score rules must update `rulesVersion` or `balanceVersion` as appropriate, update this document, the decision register and golden tests, then re-run affected phase gates before proceeding.
