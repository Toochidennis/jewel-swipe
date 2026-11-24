# Deadlock / Advance Row Analysis (audit C-07, ADR-0009)

**Status:** analysis complete; **owner decision: Option A** (ADR-0009, 2026-11-24): canonical rules kept; frequency evaluated at Gate 3. No gameplay rule or contract action has been removed or changed.
**Inputs:** `02_CANONICAL_RULES_V2.md` R01, R02, R06, R08, R09, R11; `03` C. **Evidence:** `tests/integration/deadlock-analysis.test.ts` (exhaustive, executed at Gate 0).

## 1. Definitions used (quoted from the canon)
- **Legal slide** (02 R02, R08): a bar moves to integer `newX` on the same row with `0 ≤ newX ≤ W−length`, `newX ≠ x`, and "the **entire swept path** must be unoccupied by all other bars".
- **Deadlock** (02 R08): "**zero** legal slides across all bars in the settled ready board"; Advance Row is "**only** allowed during true no-move deadlock".
- **READY board** (02 R01, R11): "no overlap, no unsupported bars, no full rows and no occupied top row".

## 2. Formal argument
**Lemma.** In any row that contains at least one bar and at least one empty cell, some bar has a legal 1-cell slide.

*Proof.* Walk the row from left to right. Because it contains both bar cells and empty cells, some bar cell is horizontally adjacent to an empty cell. Since bars are contiguous, that bar cell is an end cell of its bar *B*, and the empty cell `e` is immediately left of B's left end (`e = x−1`) or right of its right end (`e = x+length`). Moving *B* one cell toward `e` gives `newX = x−1 ≥ 0` or `newX = x+1 ≤ W−length`. The swept path is B's own cells (ignored, per R02) plus `e`, which is empty. So the slide is legal. ∎

**Theorem.** A READY board is deadlocked **if and only if it contains no bars.**

*Proof.* (⇐) No bars means no slides. (⇒) A READY board has no full row (R01, R11). So every row containing a bar also contains an empty cell, and by the Lemma that row has a legal slide. Legality depends only on the moving bar's own row (R02: target "on the same y", path within that row), so one row's slide is a legal slide of the board. A deadlocked board therefore has no row containing a bar. ∎

**Corollary (after Advance).** An Advance on an empty board inserts one previewed row. Under the grammar (02 R06, 03 C), that row has 1–3 empty cells and at least one bar. Two things can follow:
- The row stays. It then has a bar and an empty cell, so the board is not deadlocked.
- The row disappears. That would require a full-row clear, but nothing is above it to fill its gaps, so this can't happen.

So **"still deadlocked after advancing" (02 R08 last bullet) is unreachable**, and 06 E's "multiple deadlock advances" can't be constructed from valid states.

## 3. Exhaustive bounded evidence (executed)
`tests/integration/deadlock-analysis.test.ts` uses a test-only oracle of R02 legality. It doesn't implement gravity or clears. It enumerates **every** tiling of an 8-cell row by empty cells and bars of length 1–4:

| Row class | Count | Rows with zero legal slides |
|---|---|---|
| All rows (cross-checked by the independent recurrence t(n)=2t(n−1)+t(n−2)+t(n−3)+t(n−4), t(8)=1532; no duplicates) | 1,532 | 109 |
| Full rows (no empty cell; never present in READY) | 108 | 108 |
| All-empty row | 1 | 1 |
| Mixed rows (≥1 bar, ≥1 empty) | 1,423 | **0** |
| Grammar-valid incoming rows (1–3 empty, ≥1 bar of length 1–2) | 1,039 | **0** |

The test also checks the Lemma's witness: in every mixed row, some bar can move exactly one cell into an adjacent empty cell. The test also asserts every count in this table. **Result: 6/6 tests pass** (Gate 0, contract 0.2.1).

**Limits of this evidence:**
- It is exhaustive for single rows, which is the whole state space that matters for legality, since R02 is row-local. The board-level step is the argument in §2, not an enumeration of all boards.
- It reads R02 as written. If the rules allowed something else to block a slide (they don't in v1), the result would change.
- It says nothing about how often an empty board occurs in real play (§4).

## 4. Is Advance Row reachable?
**An empty READY board is reachable from a valid READY state in one legal turn.** Traced by hand against 02 R04–R09, in the same way as the R12 example; not executed (the engine doesn't exist yet):
1. READY state S: one bar P (length 2) at y=9, x=3. It is supported by the floor. Row 9 isn't full, and the top row is empty. S has a locked preview R = `[bar len 2 at x=0][empty x=2–3][bar len 4 at x=4]` (2 empty cells, includes a length-2 bar: grammar-valid).
2. The player slides P from x=3 to x=2 (legal: cell 2 is free). Gravity: nothing moves. Row 9 has 2/8 cells, so no clear.
3. Shift up: P → y=8. Insert R at y=9.
4. Post-insertion gravity (R06: "settle gravity unconditionally before checking"): P's cells below, (2,9) and (3,9), are empty, so P falls to y=9. Row 9 is now 0–1 R, 2–3 P, 4–7 R, i.e. **8/8**.
5. Wave 1 clears row 9 (+100). The board is empty. Final top row is empty → READY.
6. The next preview is locked. The board has no bars, so **DeadlockDetected** fires and Advance Row is offered.

**What is not established:**
- Whether a real run ever reaches a state like S *with* a preview like R. That depends on the curated start (03 D.8, chosen during implementation) and the generator (03 D, Gate 3), which favors survivable and clearing candidates and so could make this more likely. Incidence can only be measured with `simulate:seeds` at Gate 3 (03 F metric: "Deadlock/Advance Row incidence").
- Gameplay value: Advance Row then appears only after a **complete board clear**.

**Is it voluntarily available?** No. R08 allows it "**only** during true no-move deadlock", which by §2 means "only on an empty board".

## 5. Consequences for the spec (no changes made)
| Item | Effect |
|---|---|
| 02 R08 "After advancing, if still deadlocked … remains available" | Unreachable (§2 corollary); harmless as written |
| 06 E "multiple deadlock advances" seeded-QA case | Cannot be constructed from valid states; it can only be a negative/unreachable test |
| 11 INS-05 "no reachable legal moves" | Constructible only with an **empty board** fixture |
| 01 / 05 B.9 player copy "No blocks can slide." | Would show over an empty board; the wording may confuse |
| 04 F `DeadlockCleared` | Emitted after an Advance (the board then always has a legal slide) |

## 6. Decision needed from the owner (ADR-0009)
The engine will implement R08 exactly as written whichever option is chosen. The contract keeps `AdvanceRow`.
- **Option A — Keep as specified.** Advance Row is a rare state after a full board clear. INS-05 uses an empty-board fixture; 06 E's multiple-advance case is recorded as unreachable. The player copy may be reviewed at Gate 5 (a copy change in 01/05 would be a spec text change, so it needs a CR).
- **Option B — Change the design** (for example, make Advance voluntary, or redefine deadlock). This **changes gameplay**: it needs a CR, a `rulesVersion` bump and updated golden tests (02 R14). Not proposed by Claude. Listed only for completeness.

**Gate 0 impact:** none on Gate 1. Needed before Gate 2's INS-05 fixture.
