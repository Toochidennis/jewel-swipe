# CR-004 — Special blocks (ten types, main game)

**Status:** IMPLEMENTATION SPEC, awaiting Plan Review Gate and owner sign-off of the numbers. The decisions themselves are binding (ADR-0019). This CR replaces the "proposal" status of `docs/prismline/design/SPECIAL_BLOCKS_PROPOSAL.md`. Where they differ, this CR governs.
**Date:** 2026-11-25 · **Author:** planner (Opus 5.5) · **Engine owner:** Claude (TDD) · **Independent engine review:** Codex Sol medium · **UI/VFX:** Codex, reviewed by Claude.
**Inputs:** 02 R01–R14; CR-003 (8 × R × W); ADR-0014..0019; CONTRACT_V0.md (2.0.0); `packages/game-engine/src/{turn,physics,transcript,generator,engine,preview}.ts`; `packages/game-contracts/src/{types,validate,constants}.ts`.

**Changes:** 02 R01, R03 (note), R05/R09 (Effect Phase), R07 (bonus term on top of CR-003), R08 (Guardian), R10 (state fields), R11 (removal by effects); 03 C/D (decoration step). The spec files stay byte-identical; this CR governs, as CR-003 does.
**Versions:** `RULES_VERSION '2.1' → '2.2'`, `BALANCE_VERSION '2.1' → '2.2'`, `SCHEMA_VERSION 1 → 2`, `CONTRACTS_VERSION 2.0.0 → 3.0.0` (breaking: new state and bar fields, a new `RowsCleared` field, new events and grammar).
**Unchanged:** board, R02 move legality, R04 gravity, R05 row detection, R06 insertion order and preview grammar (1–3 gaps, a bar of length ≤ 2), CR-003 per-wave `pointsAwarded`, the level formula, the PRNG algorithm, the ADR-0014 candidate sampling, ranking and selection, the ADR-0015 start board, and the ADR-0016 colour formula.

Conventions: "MUST" is normative. All numbers are integers. "id order" means ascending `Bar.id`. `S_d` is the board snapshot at the start of depth `d` of an Effect Phase (§3.3).

---

## 1. Summary of the rule

1. A special is an **optional attribute on an ordinary bar**. The bar keeps all R01–R04 behaviour: rigid, one row, partial support holds it, never split.
2. **Removal is the only trigger.** A special activates when its bar is removed by a row-clear wave (depth 1) or by another special's removal effect (depth 2). Sliding, falling, shifting up, insertion and Magnet pulls never activate anything.
3. After **every** wave, pre- and post-insertion, an **Effect Phase** runs on the post-wave snapshot, **before** gravity. Effects remove **whole bars** or slide whole bars horizontally under R02 path rules. They never create a full row by themselves (§3.6). Gravity and normal row detection follow.
4. **Effect removals are not row clears.** They do not count toward R (rows) or W (waves) of CR-003, `rowsClearedTotal` or `level`. Specials add a separate **bonus term**: `turnScore = 8 × R × W + Σ bonuses`. Every bonus is a positive multiple of 8.
5. The chain depth is capped at 2. A special removed at depth 2 is removed inert and **fizzles** with an event.
6. **Owner decision 2026-11-25 (fast unlock):** the ten types unlock by **rows cleared in the run** (`rowsClearedTotal`) in this order: Spark 0, Beam 3, Surge 6, Nova 9, Comet 12, Drill 15, Bounty 18, Prism 21, Magnet 24, Guardian 27 (Guardian additionally needs turn ≥ 30 and its other gates). Throughout this CR, read "unlock level" as this rows threshold. Specials appear in incoming rows only (never on the fixed opening board), from preview id 4, at most 3 on board plus preview, and at most 1 per incoming row. The locked preview always shows them.
7. Guardian grants one banked charge, which is spent automatically at the R08 loss check to remove every row-0 bar once.

---

## 2. Data model (schema 2, contract 3.0.0)

### 2.1 Types (`packages/game-contracts/src/types.ts`)

```ts
export type SpecialKind =
  | 'spark' | 'beam' | 'surge' | 'nova' | 'comet'
  | 'drill' | 'bounty' | 'prism' | 'magnet' | 'guardian';

/** Canonical order: unlock order, weightedChoice order, and tie-break order nowhere else. */
export const SPECIAL_KINDS: readonly SpecialKind[] = [
  'spark','beam','surge','nova','comet','drill','bounty','prism','magnet','guardian'];

export interface Bar {
  readonly id: BarId; readonly x: number; readonly y: number;
  readonly length: BarLength; readonly styleId: number;
  readonly special?: SpecialKind;   // absent = plain bar
  readonly bountyAge?: number;      // present iff special === 'bounty'; 0..BOUNTY_AGE_CAP
}

export interface RowSegment {
  readonly x: number; readonly length: BarLength; readonly styleId: number;
  readonly special?: SpecialKind;   // at most one segment per RowDefinition carries it
}

export interface GameState {
  readonly schemaVersion: 2;
  /* … every 2.0.0 field, unchanged … */
  readonly guardianCharges: 0 | 1;  // always present under schema 2
}
```

- Absent means none. Canonical JSON already omits absent keys. `special: undefined` and `bountyAge` on a non-Bounty bar are **invalid** (the validator rejects them; the engine never builds them: copy the key only when present).
- `RowSegment` has no `bountyAge`. Insertion sets `bountyAge: 0` on a Bounty bar.
- The state stores no turn-local special data. Surge counters, resonance counts and depth sets live in the `Transcript` only, because a turn is atomic (contract §2).

### 2.2 Constants (`constants.ts`; balance `'2.2'` unless marked rules)

| Name | Value | Kind |
|---|---|---|
| `CONTRACTS_VERSION` / `SCHEMA_VERSION` | `'3.0.0'` / `2` | rep |
| `RULES_VERSION` / `BALANCE_VERSION` | `'2.2'` / `'2.2'` | rep |
| `MAX_CHAIN_DEPTH` | 2 | rules |
| `MAX_SPECIALS` (board + locked preview) | 3 | rules (validated invariant) |
| `UNLOCK_ROWS` | spark 0, beam 3, surge 6, nova 9, comet 12, drill 15, bounty 18, prism 21, magnet 24, guardian 27 (rowsClearedTotal ≥ value) | rules (ADR-0019, owner fast-unlock decision) |
| `SPECIALS_FROM_PREVIEW_ID` | 4 | balance |
| `SPECIAL_ROW_PERMILLE` by level 1..8+ | 110, 117, 124, 131, 138, 145, 152, 160 (`min(160, 110 + floor(50·(L−1)/7))`, L ≥ 8 → 160) | balance |
| `SPECIAL_WEIGHTS` | spark 24, beam 14, surge 10, nova 10, comet 8, drill 8, bounty 10, prism 6, magnet 8, guardian 2 | balance |
| `GUARDIAN_FROM_TURN` | 30 | balance |
| `BEAM_RANGE` | 4 | balance |
| `PRISM_CAP` / `PRISM_CAP_COMBO` | 4 / 6 | balance |
| `SPARK_UNIT`, `SPARK_WAVE_CAP` | 16, 3 → bonus `16 × min(k, 3)` | balance |
| `BOUNTY_BASE`, `BOUNTY_AGE_CAP` | 2, 8 → bonus `8 × (2 + age)`, so 16..80 | balance |
| `SURGE_MAX_PER_WAVE` | 2 (wave multiplier at most ×3) | balance |
| `RESONANCE_UNIT`, `RESONANCE_CAP` | 16, 4 → bonus `16 × min(n − 1, 4)` | balance |

`MAX_SPECIALS`, `UNLOCK_ROWS` and the scoring formulas are exported from contracts, because the validators check them. The others live in the engine's `SPECIALS` balance table next to `GENERATOR`.

### 2.3 State invariants (added to `validateGameState`)

| # | Invariant |
|---|---|
| S-1 | `guardianCharges ∈ {0, 1}`; the key is required. |
| S-2 | Every `bar.special`, if present, is a `SpecialKind`. `bountyAge` is present iff `special === 'bounty'`, and is an integer in `0..8`. |
| S-3 | `nextRow` has at most one segment with `special`. A segment never has `bountyAge`. |
| S-4 | In READY: (specials on board) + (specials in `nextRow`) ≤ 3. In GAME_OVER: specials on board ≤ 3. |
| S-5 | At most one Guardian across board and `nextRow`. If `guardianCharges = 1`, there is **no** Guardian on the board or in `nextRow`. |
| S-6 | F-03 (CR-003) is unchanged: `score` is 0 iff `rowsClearedTotal = 0`, otherwise a multiple of 8 and ≥ 8 × `rowsClearedTotal`. Bonuses keep it true: they are positive multiples of 8 and occur only after a wave. |

S-4 and S-5 are preserved by every turn: removals only lower the count, and decoration adds one special only when the board holds fewer than 3 and the Guardian gates pass (§7). `nextPreview` MUST throw `PreviewSourceError` when a source's row would break S-3, S-4 or S-5 against the resolved board. Fixture sources are bound by this too. Fixture sources are **not** bound by level unlocks or `SPECIALS_FROM_PREVIEW_ID`, so tutorials can show any type.

---

## 3. Turn algorithm

### 3.1 Where the Effect Phase sits

`settle(bars, t)` in `physics.ts` gains the Effect Phase. `playTurn` and `resolveTurn` call it exactly as today, so the generator's simulations use the same rules (ADR-0014).

```
settle(bars, t):
  current := fall(bars, t)                                   // R04, unchanged
  loop:
    rows := fullRows(current)                                // R05, stable state only
    if rows empty: return current
    cleared := bars of current with y in rows                // whole bars
    t.clearWave(rows, cleared)                               // RowsCleared(+specials) + ScoreChanged (CR-003)
    current := current minus cleared                         // = S_1, the post-wave snapshot
    current := effectPhase(current, cleared, t)              // §3.3; may emit nothing
    current := fall(current, t)                              // gravity after effects
```

The full turn (02 R09 with CR-004 additions marked ★):

1. Validate (unchanged). Rejections are non-mutating and consume no PRNG.
2. `TurnStarted`, then `MoveCommitted` or `RowAdvanced`.
3. Slide: `settle` (waves and ★Effect Phases). Advance: skip.
4. `BoardShiftedUp`, then `RowInserted`. ★Inserted bars copy `special` from their segment; a Bounty gets `bountyAge: 0`.
5. `settle` (waves and ★Effect Phases).
6. ★**Bounty ageing** (§5.7): `BountiesAged` when any bar ages.
7. `rowsClearedTotal`, `level`, `LevelChanged` (unchanged; effects never count).
8. ★**Guardian check** (§6): if a bar is on y = 0 and the charge is available, emit `GuardianSpent` and its fizzles.
9. Loss check (R08): if y = 0 is still occupied, `GameEnded`.
10. Otherwise `nextPreview` (★with decoration, §7), `PreviewLocked`, then `DeadlockDetected` or `DeadlockCleared` (unchanged).

### 3.2 Waves, rows and CR-003

- `R` (rows) and `W` (waves) count **only** `RowsCleared` waves. Bars removed by effects or by the Guardian are **not** rows. They add nothing to `R`, `W`, `rowsClearedTotal` or `level`.
- `RowsCleared.pointsAwarded` is exactly CR-003's `waveDelta(rowsBefore, rowsInWave, waveIndex)`, unchanged.
- A bonus is reported as `BonusAwarded`, directly followed by its own `ScoreChanged` (`delta = points`, chained `from`). Therefore `state.score = previous score + 8 × R × W + Σ BonusAwarded.points`. The `Transcript` gets `bonus(source, blockId, waveIndex, basis, points)`. It asserts that `points > 0 && points % 8 === 0` and throws `EngineStateError` otherwise.
- `waveIndex` does not reset between pre- and post-insertion waves (R07). A wave's Effect Phase shares that wave's index.

### 3.3 Effect Phase for wave k

Inputs: `S_1` (the board after wave k's removal, before gravity) and `cleared` (wave k's bars). Classes:

| Class | Kinds | Touches board |
|---|---|---|
| Bookkeeping | spark, surge, bounty, guardian | no |
| Removal | beam, nova, comet, drill, prism | removes whole bars |
| Reshape | magnet | slides whole bars horizontally |

```
effectPhase(S, cleared, t):
  T1 := specials on cleared bars, id order; byBlockId = null
  effective := 0                                    // for resonance (§4.2)
  board := S
  for d in 1..2:
    if T(d) empty: break
    S_d := board                                    // the snapshot for this depth
    (a) bookkeeping kinds in T(d), id order: activate (§5)
    (b) removal kinds in T(d), id order: activate; each computes targets on S_d
    (c) U := union of all removal targets of depth d; credit each bar to the
           lowest-id source that targeted it; if U ≠ ∅: emit BarsRemovedByEffect;
           board := board minus U
    (d) magnets in T(d), id order: activate on the current board (after (c)
           and after earlier magnets of this depth)
    T(d+1) := specials on bars in U, id order, byBlockId = credited source
  if T(3) non-empty: for each, id order: SpecialFizzled{reason:'DEPTH_LIMIT'}
  (e) resonance (§4.2)
  return board
```

Rules:
- **All removal targets of one depth are computed from the same `S_d`.** Order inside (b) affects only event order, never targets. A bar hit twice is removed once.
- `S_d` already lacks every bar removed earlier: wave k's bars for d = 1, and wave k plus depth-1 `U` for d = 2. A special's **former footprint** (`x0 = bar.x`, `x1 = bar.x + length − 1`, row `y = bar.y`) is its position when it was removed. Depth-2 specials are removed in (c), before any Magnet, so their footprint is their position on `S_1`.
- Depth 2 sees the board after depth-1 removals **and** depth-1 Magnet moves.
- Specials moved by a Magnet are not activated. Specials on bars that merely fall are not activated.
- An Effect Phase in which `T1` is empty emits no events. A wave with no special costs nothing extra.

### 3.4 Gravity after effects

After `effectPhase` returns, `fall` runs (`BarsFell` ticks continue the turn's `tickNumber`). Then detection resumes. Bars left without support by effects or Magnet fall as rigid bars (R04). New full rows can only come from this gravity (R03 holds). Their wave is k + 1 and has its own Effect Phase.

### 3.5 Termination

Each wave removes ≥ 8 cells. An Effect Phase has at most 2 depths. Each depth removes a finite set and runs at most 3 Magnets (S-4), each making at most one move per bar. Gravity terminates (R04). Every loop is therefore finite. The engine keeps the gravity assertion and adds `assert(d ≤ MAX_CHAIN_DEPTH)`.

### 3.6 No full row from effects (proof obligation)

`S_1` contains no full row: the pre-wave board was stable, and its full rows were exactly the rows of wave k, all removed. Removal lowers row occupancy, and a Magnet slide keeps it constant (R03). No state inside an Effect Phase can therefore contain a full row. A property test asserts this after every depth (§10.2).

---

## 4. Combination rules

### 4.1 Union and crediting
- Per depth, removal targets are unioned, with no double counting.
- `BarsRemovedByEffect.removals` lists each bar once, sorted by `blockId`. `byBlockId` is the **lowest id** among the removal specials that targeted it.
- A special inside `U` activates at depth d + 1 with that `byBlockId`, or fizzles if d + 1 > 2.

### 4.2 Resonance
After the last depth of wave k, let `n` be the number of activations in this Effect Phase that **took effect**: `SpecialActivated` not followed by its `SpecialFizzled`, **excluding Guardian**. If `n ≥ 2`: `BonusAwarded{source:'resonance', blockId:null, waveIndex:k, basis:n, points: 16 × min(n − 1, 4)}` + `ScoreChanged`. That is 16, 32, 48 or 64. There is at most one resonance per wave.

### 4.3 Prism cap
A Prism's cap is 6 instead of 4 when its depth's trigger set `T(d)` also contains at least one **Beam, Nova, Comet or Drill**. Another Prism does not raise it.

### 4.4 Surge cap
Per wave k, at most 2 Surge bonuses are paid (wave multiplier ≤ ×3). A third or later Surge in the same Effect Phase activates and fizzles with `CAP_REACHED`.

### 4.5 Guardian never combines
Guardian never counts toward resonance or the Prism cap, Surge never multiplies it, and its spend (§6) never activates other specials.

### 4.6 Depth-2 fizzle
Depth-2 removals are performed, but every special on a bar removed at depth 2 does not activate. It emits `SpecialFizzled{reason:'DEPTH_LIMIT', depth: 2}`, where `depth` names the depth whose removal destroyed it.

---

## 5. The ten types

Notation: `x0, x1, y, len` describe the special's former footprint; `k` is the wave index; `S` is `S_d`. Board bounds are columns 0..7 and rows 0..9.

### 5.1 Spark (L1, bookkeeping)
- **Effect:** pays `16 × min(k, 3)` (16, 32, then 48 from wave 3 on). `basis = k`.
- **Events:** `SpecialActivated`, `BonusAwarded{source:'spark'}`, `ScoreChanged`.
- **Edge cases:** pays the same at depth 2 (same k). Never fizzles except by `DEPTH_LIMIT`.

### 5.2 Beam (L2, removal: upward column)
- **Columns:** an odd `len` gives `{x0 + (len−1)/2}`; an even `len` gives `{x0 + len/2 − 1, x0 + len/2}`. So lengths 1/2/3/4 give widths 1/2/1/2.
- **Rows:** `y−1, y−2, …, y−4`, clipped at 0 (an empty list if y = 0).
- **Targets:** every bar in `S` with `b.y` in rows and a footprint cell in the columns.
- **Area:** `{shape:'beam', columns↑, rows↑}`.
- **Edge cases:** nothing at or below y is touched. If the list is empty, the result is `NO_TARGET`.

### 5.3 Surge (L3, bookkeeping)
- **Effect:** for wave k with `P_k = RowsCleared(k).pointsAwarded`: if fewer than 2 Surge bonuses have been paid this wave, pay `P_k` (`basis = P_k`). Otherwise fizzle `CAP_REACHED`.
- **Edge cases:** it amplifies **wave points only**, never bonuses. A depth-2 Surge amplifies the same wave k. `P_k ≥ 8`, so the bonus is always > 0.

### 5.4 Nova (L4, removal: box)
- **Box:** columns `max(0, x0−1) .. min(7, x1+1)`, rows `max(0, y−1) .. min(9, y+1)`.
- **Targets:** every bar in `S` with `b.y` in the rows and `[b.x, b.x+len−1]` overlapping the columns. One cell of overlap removes the whole bar.
- **Area:** `{shape:'box', xFrom, xTo, yFrom, yTo}`.
- **Edge cases:** at depth 1, row y is empty (it was cleared), apart from bars of other rows. At depth 2, row y may still hold neighbours, and those touching `x0−1` or `x1+1` are removed. If the box is empty, the result is `NO_TARGET`.

### 5.5 Comet (L5, removal: top row)
- **Targets:** `r = min(b.y)` over `S`; every bar with `b.y = r`.
- **Area:** `{shape:'row', row: r}`, or `row: null` when `S` is empty, which gives `NO_TARGET`.
- **Edge cases:** r may lie below the Comet's own row (the Comet was the top bar). That is allowed: it then strips the new top row.

### 5.6 Drill (L6, removal: downward, nearest)
- **Targets:** for each column `c` in `x0..x1`, scan rows `y+1 .. 9` on `S`. The first occupied cell's bar is the hit for `c`. Targets = the distinct hit bars (at most `len`).
- **Area:** `{shape:'drill', columns↑, hits:[{column, blockId|null, row|null}]}`, one entry per column in ascending order.
- **Edge cases:** rows cleared in the same wave are empty and are passed through. If y = 9 or no column hits, the result is `NO_TARGET`.

### 5.7 Bounty (L7, bookkeeping; ages)
- **Effect:** pays `8 × (2 + bountyAge)`, using the age **stored on the bar** when it is removed (16..80). `basis = bountyAge`.
- **Ageing (turn step 6):** after the last `settle` and before the level update, every Bounty bar on the resolved board with `id < state.nextBarId` (on the board at the start of the turn) and `bountyAge < 8` gets `bountyAge += 1`. A Bounty inserted this turn does not age until the next turn. `BountiesAged{bars:[{blockId, fromAge, toAge}]}` (id order) is emitted only if the list is non-empty.
- **Edge cases:** ageing runs before the Guardian and loss checks, including on a losing turn. A Bounty destroyed by a Guardian spend pays nothing.

### 5.8 Prism (L8, removal: colour)
- **Targets:** count **bars** per `styleId` on `S`. `s* = argmax(count)`, ties to the lowest `styleId`. Candidates are the bars with `styleId = s*`, sorted by `y` ascending (topmost first), then id ascending. Targets = the first `cap` of them (4, or 6 per §4.3).
- **Area:** `{shape:'style', styleId: s*, cap}`, or `styleId: null` when `S` is empty, which gives `NO_TARGET`.
- **Edge cases:** colour is gameplay-relevant **for Prism only** (ADR-0019 amends ADR-0016). `styleId` generation is unchanged. The Prism's own colour is irrelevant.

### 5.9 Magnet (L9, reshape)
Runs in step (d) on the current board `M`.
- **Anchor:** `a = x0 + floor((len−1)/2)`.
- **Target row:** `r` = the largest `r' < y` such that row `r'` of `M` has a bar (the nearest non-empty row above). If there is none, or y = 0, the result is `NO_TARGET`.
- **Moves** (each a legal R02 slide on the evolving row: same row, in bounds, empty swept path):
  1. A bar covering column `a` stays.
  2. **Left group:** bars with `b.x + len − 1 < a`, processed by `x` **descending**. `limit = a − len + 1`. `reach` = the largest `x' ≥ b.x` such that cells `b.x+len .. x'+len−1` are empty now. `to = min(limit, reach)`. Move iff `to > b.x`.
  3. **Right group:** bars with `b.x > a`, processed by `x` **ascending**. `limit = a`. `reach` = the smallest `x' ≤ b.x` such that cells `x' .. b.x−1` are empty now. `to = max(limit, reach)`. Move iff `to < b.x`.
  4. The left group goes first, so if `a` is empty a left bar may take it.
- **Events:** `BarsPulled{blockId, depth, waveIndex, row:r, anchorX:a, moves:[{blockId, fromX, toX}]}`, moves in processing order. If there are zero moves: `SpecialFizzled{NO_TARGET}`.
- **Edge cases:** pulled bars may be unsupported; the following gravity handles them. Several Magnets in one depth run in id order, each on the board the previous one left. A pull never activates a special.

### 5.10 Guardian (unlocks at 27 rows cleared, bookkeeping; banked)
- **Effect:** `guardianCharges := 1`. `GuardianCharged{blockId, depth, waveIndex}`.
- **Impossible case:** activating while the charge is already 1 cannot happen (S-5 and the generator gates). The engine MUST throw `EngineStateError` if it does, and a test pins this.
- **Spend:** §6.

Per-type summary:

| Type | Class | Targets | Bonus (points) | Fizzle |
|---|---|---|---|---|
| Spark | book | none | 16·min(k,3) | depth |
| Beam | removal | centre column(s), rows y−1..y−4 | none | no target, depth |
| Surge | book | wave k | P_k (≤ 2 per wave) | cap, depth |
| Nova | removal | 3 × (len+2) box | none | no target, depth |
| Comet | removal | topmost occupied row | none | no target, depth |
| Drill | removal | nearest bar below each column | none | no target, depth |
| Bounty | book | none | 8·(2+age) | depth |
| Prism | removal | ≤ 4 (6) bars of the most common style | none | no target, depth |
| Magnet | reshape | nearest non-empty row above | none | no move, depth |
| Guardian | book | none (charge) | none | depth, guardian |

---

## 6. Guardian spend (amends 02 R08)

At turn step 8, after **all** post-insertion gravity, waves, Effect Phases, Bounty ageing and `LevelChanged`:

```
charges := state.guardianCharges, or 1 if GuardianCharged was emitted this turn
if charges = 1 and some bar has y = 0:
  G := every bar with y = 0 (whole bars), id order
  emit GuardianSpent{removedBarIds: ids of G}
  for each special bar in G, id order: SpecialFizzled{reason:'GUARDIAN', depth:null, waveIndex:null}
  bars := bars minus G;  charges := 0
loss check (R08): unchanged
```

- No gravity or detection follows. Nothing lies above row 0, removal cannot fill a row, and the result already satisfies R11. Row 0 is now empty, so the run is READY and continues to the preview.
- A charge earned this turn can be spent the same turn.
- The spend is automatic and cannot be declined. It awards no points and leaves `rowsClearedTotal` and level unchanged.
- Without a charge, R08 is unchanged (`TOP_ROW_OCCUPIED`). A turn that ends with row 0 empty does not consume the charge.
- `GuardianSpent` is never followed by `GameEnded`.

---

## 7. Generator decoration (amends 03 C/D; ADR-0014 untouched)

`PreviewRequest` gains `level: number` (the resolved level after this turn; 1 for NewRun) and `guardianCharges: 0 | 1` (after this turn). `seededPreviewSource` runs, in this order:

1. `drawCandidates` (unchanged draws).
2. Evaluate and select (unchanged). Candidates are **undecorated**. Simulations run the real `playTurn`, so **specials already on the board apply their Effect Phases** in the simulation. The simulation ignores the Guardian charge (a y = 0 result counts as a loss), which keeps the ranking special-blind and conservative.
3. Assign `styleId` (ADR-0016, unchanged).
4. **Decorate:**

```
decorate(row, req, prng):
  if req.previewId < 4: return (row, prng)                         // 0 draws
  (r, prng) := uniformInt(prng, 1000)                              // draw A, always
  if r >= ROW_PERMILLE[min(req.level, 8)]: return (row, prng)
  if countSpecials(req.bars) >= 3: return (row, prng)              // S-4
  eligible := [(k, W[k]) for k in SPECIAL_KINDS                    // canonical order
               if UNLOCK_ROWS[k] <= req.rowsClearedTotal and not gated(k)]
  (kind, prng) := weightedChoice(prng, eligible)                   // draw B
  (i, prng) := uniformInt(prng, row.bars.length)                   // draw C; bars in x order
  row.bars[i].special := kind
  return (row, prng)

gated('guardian') := req.turnNumber < 30 or req.guardianCharges = 1
                     or some bar in req.bars has special 'guardian'
gated(other) := false
```

- **Redistribution:** `weightedChoice` over the eligible subset only, which is proportional renormalisation. Spark is never gated, so `eligible` is never empty. Before 3 rows cleared every decorated row is a Spark. With all types unlocked and the Guardian gated, the other weights sum to 98.
- **Draw sequence:** 0 draws for preview ids 1–3. Otherwise exactly 1, or exactly 3 when decorated. Every decision is a pure function of `(previewId, level, turnNumber, guardianCharges, bars, prngState)`. Effects never draw.
- **Determinism and replays:** seeded runs diverge from 2.1 from preview 4 on (draw A). Fixture previews (`fixturePreviewSource`) never draw and pass `special` through unchanged. `nextPreview` copies `special` only when present, then checks S-3, S-4 and S-5.
- **Start board and preview 1–3:** never special.
- "In the preview" is implied by "on the board": when a preview is decorated, the previous one has already been inserted.

---

## 8. Events (contract 3.0.0)

### 8.1 Changed event
`RowsCleared` gains `specials: [{blockId, kind}]`: the cleared bars carrying a special, in id order, and `[]` when there are none. It is required (3.0.0).

### 8.2 New events

| Event | Payload | Notes |
|---|---|---|
| `SpecialActivated` | `blockId, kind, depth: 1\|2, waveIndex, byBlockId: BarId\|null` | `byBlockId` is null at depth 1 (the wave), otherwise the credited source. `blockId` refers to an **already removed** bar. |
| `SpecialTargeted` | `blockId, kind, depth, waveIndex, area, targetBarIds↑` | Removal kinds only, always emitted (even when empty), so the UI never computes geometry. `area` is one of the §5 shapes. |
| `BarsRemovedByEffect` | `depth, waveIndex, removals: [{blockId, byBlockId, special?}]` | One per depth with a non-empty union, sorted by `blockId`. `special` is present iff the removed bar had one. |
| `BarsPulled` | `blockId, depth, waveIndex, row, anchorX, moves: [{blockId, fromX, toX}]` | Non-empty `moves`, in processing order. |
| `BonusAwarded` | `source: 'spark'\|'surge'\|'bounty'\|'resonance', blockId: BarId\|null, waveIndex, basis, points` | Directly followed by `ScoreChanged`. `blockId` is null only for resonance. |
| `GuardianCharged` | `blockId, depth, waveIndex` | |
| `SpecialFizzled` | `blockId, kind, reason: 'NO_TARGET'\|'DEPTH_LIMIT'\|'CAP_REACHED'\|'GUARDIAN', depth: 1\|2\|null, waveIndex: number\|null` | `DEPTH_LIMIT` carries `depth: 2` (the depth whose removal destroyed it). `GUARDIAN` carries nulls. |
| `BountiesAged` | `bars: [{blockId, fromAge, toAge}]` | Non-empty, id order, `toAge = fromAge + 1 ≤ 8`. |
| `GuardianSpent` | `removedBarIds↑` | Non-empty. |

### 8.3 Order within a wave (normative)

```
RowsCleared(k) ScoreChanged
  depth 1:  [bookkeeping, id order]   SpecialActivated ( BonusAwarded ScoreChanged
                                                       | GuardianCharged
                                                       | SpecialFizzled(CAP_REACHED) )
            [removal, id order]       SpecialActivated SpecialTargeted [SpecialFizzled(NO_TARGET)]
            [BarsRemovedByEffect]
            [magnet, id order]        SpecialActivated ( BarsPulled | SpecialFizzled(NO_TARGET) )
  depth 2:  same groups, with byBlockId set
            SpecialFizzled(DEPTH_LIMIT)*        // specials inside depth-2 BarsRemovedByEffect
  [BonusAwarded(resonance) ScoreChanged]
BarsFell* …                                     // gravity resumes
```

### 8.4 Turn grammar (`validateTranscript`)

```
Turn    := TurnStarted Action Body BoardShiftedUp RowInserted Body Tail
Action  := MoveCommitted | RowAdvanced           (RowAdvanced ⇒ first Body empty)
Body    := ( BarsFell | Wave )*
Wave    := RowsCleared ScoreChanged Effects?
Effects := Depth(1) [Depth(2)] [BonusAwarded ScoreChanged]     (the last one resonance)
Tail    := [BountiesAged] [LevelChanged] [GuardianSpent SpecialFizzled*]
           ( GameEnded | PreviewLocked [DeadlockDetected | DeadlockCleared] )
```

New structural checks (validators stay total and structural; physics is proven by goldens):

1. **V-1** Every `SpecialActivated`, `SpecialTargeted`, `BarsPulled`, `GuardianCharged` and non-GUARDIAN `SpecialFizzled` has `waveIndex` = the current wave. Depths are non-decreasing within a wave and are 1 or 2.
2. **V-2** Depth-1 `SpecialActivated` events cover exactly `RowsCleared(k).specials` (same ids, same kinds). Depth-2 activations cover exactly the depth-1 `removals` with `special`. Depth-2 `DEPTH_LIMIT` fizzles cover exactly the depth-2 `removals` with `special`. Kinds match.
3. **V-3** Group order within a depth follows §8.3, and id order holds within each group.
4. **V-4** `BarsRemovedByEffect.removals` = the union of that depth's `SpecialTargeted.targetBarIds`, and `byBlockId` = the minimum targeting source.
5. **V-5** `ScoreChanged` directly follows `RowsCleared` **or** `BonusAwarded` (replaces 2.0.0's "only RowsCleared"); the `from`/`to` chain is unchanged.
6. **V-6** Bonus formulas: spark `basis = waveIndex`, `points = 16·min(basis,3)`; surge `basis = P_k`, `points = basis`, at most 2 per wave; bounty `basis ∈ 0..8`, `points = 8·(2+basis)`; resonance `basis` = the count of effective non-Guardian activations of this wave, `≥ 2`, `points = 16·min(basis−1, 4)`. Every `points > 0` and `% 8 = 0`.
7. **V-7** Prism `area.cap = 6` iff a Beam, Nova, Comet or Drill activated at the same depth, otherwise 4. `targetBarIds.length ≤ cap`.
8. **V-8** F-02 extended: ids in `BarsRemovedByEffect` and `GuardianSpent` join the removed set. Activations and fizzles must reference **removed** ids. Targets, pulled bars and `BountiesAged` bars must reference **unremoved** ids.
9. **V-9** `GuardianSpent` ⇒ the ending is `PreviewLocked…` (never `GameEnded`). GUARDIAN fizzles reference ids in that `GuardianSpent`. At most one `GuardianCharged` and at most one `GuardianSpent` per turn. Whether a charge was available is state-dependent, so it is checked by unit and property tests, not by the transcript validator.
10. **V-10** F-01 unchanged: a wave needs a `BarsFell` since the action, the insertion or the previous wave. Effect events do not reset or satisfy it.

`LevelChanged` still requires a `RowsCleared`. `validateRunStart` is unchanged.

---

## 9. Save, restore, replay, checksum

- **Save** = the state (schema 2). `getStateSnapshot` is unchanged in mechanism.
- **Restore order** (ADR-0017, versions updated): unreadable → `INVALID_SNAPSHOT`; `schemaVersion` present and ≠ 2 → `UNSUPPORTED_SCHEMA` (all schema 1 saves); rules/balance ≠ 2.2 → `UNSUPPORTED_VERSION`; S-1..S-6 or other failures → `INVALID_SNAPSHOT`. As at CR-003, older saves start a new run. There is no migration.
- **NewRun** state adds `guardianCharges: 0`. The start board is unchanged and has no specials.
- **Checksum:** `stateChecksum` is unchanged in algorithm. It now covers `special`, `bountyAge` and `guardianCharges`, so any divergence in specials is detected per step.
- **Replay format:** `ReplayData` is unchanged in shape. Fixture `previews` segments may carry `special`. Every golden is regenerated for 2.2. The fixture goldens without specials MUST show identical physics after stripping version strings, `specials: []` and the checksum (the Gate 3 method). Save/restore before every step stays mandatory (`npm run test:replay`).
- **Atomicity:** no turn-local special state is persisted. A reload mid-animation restores the resolved state (R11).

---

## 10. Presentation requirements (Codex UI; reviewed by Claude)

The UI renders events; it **never** computes targets, bonuses, ages or charges.

| Need | Source |
|---|---|
| Glyph on board bars and preview segments | `Bar.special`, `RowSegment.special` (glyph + colour; colour is never the only cue) |
| Bounty value label | `bountyValue(age)` exported by the engine (pure) and `BountiesAged` for the tick-up |
| Guardian HUD shield | `state.guardianCharges`; animate on `GuardianCharged` / `GuardianSpent` |
| Effect geometry | `SpecialTargeted.area` + `targetBarIds`; `BarsPulled.moves` |
| Which source removed what | `BarsRemovedByEffect.removals[].byBlockId` |
| Score pops | `BonusAwarded` (+points float at the bar, or the wave counter for resonance); totals only from `ScoreChanged` |
| Why nothing happened | `SpecialFizzled.reason` (distinct short cue each) |
| First encounter | the first `PreviewLocked` containing a kind not seen on this device (a per-device preference, not game state) |

Playback MUST preserve event order. Turbo or skip may shorten or merge animations but never reorder or drop state changes. Cosmetic variation never uses the gameplay PRNG (R10). The Playwright gate (CLAUDE.md) covers every glyph at mobile and desktop sizes, one playback per type from fixture replays, reduced motion, and a clean console.

---

## 11. Acceptance tests

### 11.1 Unit (engine, TDD, written first)

| Area | Cases |
|---|---|
| Plumbing | insertion copies `special`, Bounty gets age 0; no `undefined` keys; `nextPreview` rejects S-3/S-4/S-5 violations; NewRun has `guardianCharges 0`; RowsCleared `specials` |
| Phase order | bookkeeping → removal → union → magnet; id order; same-snapshot targeting (swapping ids changes event order only); union dedupe and lowest-id credit; depth-2 activation with `byBlockId`; depth-limit fizzle; empty phase emits nothing |
| Spark | waves 1, 2, 3, 4 → 16, 32, 48, 48; depth 2 pays |
| Beam | lengths 1–4 → columns; y = 1, 2, 4, 6 clipping; y = 0 → NO_TARGET; one-cell hit removes a length-4 bar; nothing at or below y |
| Surge | 1 Surge → +P_k; 2 → +2P_k; 3rd → CAP_REACHED; post-insertion wave uses its own P_k; never multiplies bonuses |
| Nova | interior, both walls, row 0 and row 9 clipping; depth-2 row-y neighbours; corner-cell whole-bar removal |
| Comet | top row above, equal to and below its own row; empty board → NO_TARGET |
| Drill | per-column nearest, skipping cleared rows; dedupe when two columns hit one bar; y = 9 → NO_TARGET |
| Bounty | pays 8·(2+age) for ages 0, 1, 8; ageing excludes this turn's inserts; caps at 8; `BountiesAged` only when non-empty; ageing on a losing turn |
| Prism | count ties → lowest style; topmost then lowest id; cap 4, cap 6 with Beam/Nova/Comet/Drill, not with Prism; empty board |
| Magnet | left and right compaction; anchor bar stays; empty anchor cell taken by a left bar; blocked paths; nearest non-empty row above skips empty rows; no row above → NO_TARGET; already compact → NO_TARGET; two Magnets in id order |
| Resonance | n = 1 → none; 2, 3, 5, 6 → 16, 32, 64, 64; fizzles and Guardian excluded |
| Guardian | charge from a wave and from depth 2; spend only at step 8; same-turn charge and spend; safe turn keeps the charge; row-0 specials fizzle GUARDIAN; spent state validates READY; a second loss without a charge ends the game; activation while charged throws |
| Scoring | `state.score` = Σ ScoreChanged deltas; R/W ignore effect removals; level unchanged by effects |
| Decoration | preview 1–3: 0 draws; draw counts 1 / 3; rate table per level; unlock filter by rows thresholds (0…27); Guardian gates (rows 27, turn 29/30, charged, on board); cap 3 → no decoration; segment index in x order; PRNG vectors pinned for 3 seeds |
| Validators | every S-1..S-6 and V-1..V-10 rule, positive and negative cases; 3.0.0 fixtures; 2.0.0 fixtures rejected (`schemaVersion`) |

### 11.2 Property tests (fast-check style, existing harness)
On random reachable boards with random specials (fixture previews) and random legal moves:
- the R11 invariants hold after every turn, with no partial bars;
- no full row exists at any depth snapshot `S_d` or after any Magnet (§3.6);
- every Magnet move is in `legalTargets` of the pre-move board;
- S-4 and S-5 hold;
- F-03 holds; `score` equals Σ R07/CR-003 points plus Σ bonuses, recomputed from the transcript;
- `validateTranscript` accepts every engine transcript;
- an independent brute-force oracle (cell scans, written separately in the test) reproduces every `targetBarIds`;
- the turn terminates within the gravity bound;
- rejected commands stay non-mutating.

### 11.3 Golden replays (normative, fixture previews)
One per type (10). Combos:
1. Beam → Spark (depth 2 pays);
2. Nova → Bounty;
3. Beam + Prism, same depth (cap 6) with an overlapping target (dedupe and credit);
4. Nova → Comet → special (DEPTH_LIMIT);
5. two Surges plus a third (CAP_REACHED) in a cascade, plus resonance;
6. Magnet pull → gravity-completed wave 2 with its own Effect Phase;
7. Drill support removal → cascade;
8. Guardian charge, a later save, then a real loss.

Each golden is replayed straight and with a save/restore before every step. All existing fixture goldens are regenerated, with physics proven identical. The seeded goldens are re-recorded.

### 11.4 10,000-seed simulation (`npm run simulate:seeds`, extended)
Seeds 1..10000, turn cap 300. Policies: the existing **random** policy and a new **greedy-1** policy (maximise rows cleared, then the lowest stack height, then canonical order, simulated with engine copies). Both are run on 2.2 and on the 2.1 baseline, with zero validity failures required. Every 100th seed gets the replay and save/restore check.

| Metric | Target (review, not auto-fail unless marked) |
|---|---|
| Validity failures (state, transcript, S-x, V-x, determinism, restore) | **0 (hard)** |
| Run length p10/p50/p90 vs the 2.1 baseline, per policy | within +25 % / −10 % (specials may lengthen runs; shorter runs are a defect) |
| Bonus share of the final score, median | ≤ 15 % (p90 ≤ 25 %) |
| Specials spawned per run, and per type; activation rate (removed before the run ends) | reported; activation ≥ 50 % |
| Fizzle rate per type (NO_TARGET, CAP_REACHED) | ≤ 20 % per removal type; DEPTH_LIMIT reported |
| Depth-2 activations per 100 activations; resonance rate | reported |
| Unlock reach (share of runs reaching each rows threshold 3..27) and specials seen per type, per policy | reported (feeds Risk 1) |
| Guardian: charges earned, saves, turns survived after a save | reported |
| Generator time per preview (p50/p99), with specials on board | p99 ≤ 1.2 × the 2.1 baseline |

Results go to `reports/logs/PHASE_<N>/simulation/` with the protocol in the gate report. Tuning changes only `BALANCE_VERSION` parameters and is re-run once on the final candidate (ADR-0012).

---

## 12. Implementation work units (in order)

All units are TDD at 100 % coverage (`.coverage-thresholds.json`). Engine and contract work is Claude's, on `claude/cr004-specials`; Codex reviews it. File scopes are exclusive per unit.

| WU | Title | Scope | DoD | Depends |
|---|---|---|---|---|
| 1 | Contract 3.0.0 | `game-contracts/src/{types,constants,validate}.ts`, fixtures, `CONTRACT_V0.md`, `CHANGELOG.md` | §2 types and constants; S-1..S-6; RowsCleared `specials`; the 9 events; grammar V-1..V-10; validator tests; fixtures migrated to schema 2 | — |
| 2 | Engine plumbing | `engine.ts`, `turn.ts` (insertion, `nextPreview`, request fields), `transcript.ts` (`bonus`, specials on waves), `preview.ts` | specials carried, inert; versions 2.2; restore order; all existing tests green with regenerated fixtures | 1 |
| 3 | Effect Phase core + bookkeeping | new `special.ts`, `physics.ts` (`settle` hook) | §3.3 loop, depth, fizzles, union and credit framework; Spark, Surge, Bounty (pay and age), resonance; §3.6 property | 2 |
| 4 | Removal kinds | `special.ts` | Beam, Nova, Comet, Drill, Prism (+ cap rule), brute-force oracle property | 3 |
| 5 | Magnet | `special.ts` | §5.9, legality property | 4 |
| 6 | Guardian | `turn.ts`, `special.ts` | charge, spend step 8, invariant assert, GUARDIAN fizzles | 3 |
| 7 | Decoration | `generator.ts` (new `decorate`) | §7 draw sequence, gates, unlocks, PRNG vectors, ranking with on-board effects | 2 (and 3–6 for meaningful simulation) |
| 8 | Goldens and replay | `tests/tools/replays.task.ts`, fixtures, `tests/integration/replay.test.ts` | §11.3 goldens; physics-identical proof; save/restore per step | 3–7 |
| 9 | Simulation | `tests/tools/simulate.task.ts`, `scripts/simulate-seeds.sh` | greedy-1 policy; §11.4 metrics; baseline comparison; report | 8 |
| 10 | Records | `DECISIONS.md` (ADR for the CR-004 numbers), `PATH_MAPPING.md` if needed, gate report | owner sign-off of the tuned numbers; Codex review PASS | 9 |
| UI | Presentation (Codex, parallel after WU1 freezes the events) | `apps/web/src/**`, e2e | §10; uses WU8 fixture replays; Claude visual review | 1 (shapes), 8 (replays) |

Units 4 and 6 can run in parallel after 3 (disjoint changes inside `special.ts` need a reviewed merge; otherwise run them in sequence). Unit 7 can start after 2, but its simulation evidence waits for 6.

---

## 13. Open risks

1. **Level reach (resolved by the owner's fast-unlock decision: unlocks by rows cleared, every 3 rows).** Original concern: The Gate 3 random-policy simulation ended 56 % of runs at level 1 and only 6.4 % at level 4 or higher. Under the binding unlock order, most of the ten types may rarely appear for weaker players, and the Guardian (L10, 90 rows) may be nearly unreachable. WU9 measures reach with greedy-1. If reach is poor, the owner may want a different level pacing, which is a rules change (the level formula) and outside this CR.
2. **Power of whole-bar removal** (Nova, Comet, Prism at cap 6) can flatten boards, weaken the ADR-0014 fairness ranking and lengthen runs beyond the target band. The levers are rate, weights and caps (balance only).
3. **Prism and colour.** `styleId = (previewId + i) mod 5` is a deterministic cycle, so colour counts follow patterns and five styles cap the variety. Changing the palette size now changes gameplay, which requires a balance bump.
4. **Magnet readability.** Its value depends on the "nearest non-empty row above" after removals, and it can pull a bar away from a useful gap. It needs the strongest UI cue and human playtests.
5. **Scoring weight.** Surge at 1-row waves is worth only +8 while Bounty can reach +80. The bonus-share target may need retuning per type. The numbers in §2.2 are starting values.
6. **Generator cost.** Effect Phases now run inside every candidate simulation. Mobile timing is a measured gate (§11.4).
7. **Transcript size and UI load.** A depth-2 turn can emit around 30 extra events, so playback pacing and Turbo must stay fast (ADR-0018 motion budgets).
8. **Saves are dropped** (schema 1 → 2) at the update, as at CR-003. The owner must accept that current runs end.
9. **Fixture freedom vs gates.** Tutorials may show types before their unlock level (allowed), but S-4 and S-5 still bind them. Tutorial scripts must respect both.
10. **Spec text drift.** 02 R01/R03/R08/R11 still say "no special blocks". Like CR-003, this CR governs, and an errata entry should point readers here.
