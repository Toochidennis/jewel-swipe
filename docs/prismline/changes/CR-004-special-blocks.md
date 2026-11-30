# CR-004 — Special blocks (ten types, main game, kept unlocks)

**Status:** Plan Review Gate PASSED (round 3, 2026-11-25).  IMPLEMENTATION SPEC, revision 2 (after Plan Review Gate round 1). The decisions are binding: ADR-0019 (the ten types, main game, colour effects, Guardian) and **ADR-0020** (unlock every 3 rows; permanent progression through `unlockBaseRows`). **ADR-0020 MUST be written in `DECISIONS.md` before WU1 starts** (WU0). The tuned numbers in §2.2 need owner sign-off at the end (WU9). This CR supersedes `docs/prismline/design/SPECIAL_BLOCKS_PROPOSAL.md`, which WU0 marks "superseded by CR-004".
**Date:** 2026-11-25 · **Author:** planner (Opus 5.5) · **Engine owner:** Claude (TDD) · **Independent engine review:** Codex Sol medium · **UI/VFX:** Codex, reviewed by Claude.
**Inputs:** 02 R01–R14; CR-003 (8 × R × W); ADR-0014..0020; CONTRACT_V0.md (2.0.0); `packages/game-engine/src/{turn,physics,transcript,generator,engine,preview,index}.ts`; `packages/game-contracts/src/{types,validate,constants}.ts`; `apps/web/src/play/playback.ts`, `apps/web/src/game/scene.ts`.

**Changes:**
- 02 rules amended: R01, R03 (note), R05/R09 (Effect Phase), R07 (a bonus term on top of CR-003), R08 (Guardian), R10 (state fields), R11 (removal by effects).
- 03 C/D: the decoration step, with an amendment to ADR-0014 (§7.1).
- 04 D: the NewRun command gains `unlockBaseRows`.

The spec files stay byte-identical. This CR and ADR-0019/0020 govern, as CR-003 does. No errata entry is filed: errata never change gameplay (§13 R10).

**Versions:** `RULES_VERSION '2.1' → '2.2'`, `BALANCE_VERSION '2.1' → '2.2'`, `SCHEMA_VERSION 1 → 2`, `CONTRACTS_VERSION 2.0.0 → 3.0.0`. The bump is breaking because of new state, bar and NewRun fields, a new `RowsCleared` field, new events and the new grammar. Simulation-driven tuning before release stays `'2.2'`; the next bump happens only after 2.2 has shipped.

**Unchanged:**
- board and R02 move legality
- R04 gravity and R05 row detection
- R06 insertion order and preview grammar
- CR-003 per-wave `pointsAwarded`
- the per-run `level` formula
- the PRNG algorithm
- ADR-0014's candidate sampling, ranking and percentile pick
- ADR-0015's start board
- ADR-0016's colour formula

Conventions: "MUST" is normative and all numbers are integers. "id order" means ascending `Bar.id`. `S_d` is the board snapshot at the start of depth `d` of an Effect Phase (§3.3).

---

## 1. Summary of the rule

1. A special is an **optional attribute on an ordinary bar**. The bar keeps all R01–R04 behaviour: rigid, one row tall, held by partial support, never split.
2. **Removal is the only trigger.** A special activates when its bar is removed by a row-clear wave (depth 1) or by another special's removal effect (depth 2). Sliding, falling, shifting up, insertion and Magnet pulls never activate anything.
3. After **every** wave, before and after insertion, an **Effect Phase** runs on the post-wave snapshot, **before** gravity. Effects only remove **whole bars** or slide whole bars horizontally under R02 path rules. They never create a full row by themselves (§3.6). Gravity and normal row detection follow.
4. **Effect removals are not row clears.** They do not count toward R (rows) or W (waves) of CR-003, `rowsClearedTotal`, `level` or unlock progress. Specials add a separate **bonus term**: `turnScore = 8 × R × W + Σ bonuses`. Every bonus is a positive multiple of 8.
5. Chain depth is capped at 2. A special removed at depth 2 is removed inert and **fizzles** with an event.
6. **Unlocks (ADR-0020)** use **unlock rows**: `unlockRows = min(27, unlockBaseRows + rowsClearedTotal)`. One type unlocks every 3 rows, in the ADR-0019 order:

| Rows | Type |
|---|---|
| 0 | Spark |
| 3 | Beam |
| 6 | Surge |
| 9 | Nova |
| 12 | Comet |
| 15 | Drill |
| 18 | Bounty |
| 21 | Prism |
| 24 | Magnet |
| 27 | Guardian |

   `unlockBaseRows` is the player's lifetime rows at run start, capped at 27, and is recorded in the run. Unlocks therefore persist across runs, while score and per-run `level` reset each run.
7. Specials appear only in incoming rows, never on the fixed opening board. They start from preview id 4, with at most 3 on the board plus preview and at most 1 per incoming row. The locked preview always shows them. The per-run `level` drives the special row rate.
8. Guardian grants one banked charge. The charge is spent automatically at the R08 loss check and removes every row-0 bar once.

---

## 2. Data model (schema 2, contract 3.0.0)

### 2.1 Types (`packages/game-contracts/src/types.ts`)

```ts
export type SpecialKind =
  | 'spark' | 'beam' | 'surge' | 'nova' | 'comet'
  | 'drill' | 'bounty' | 'prism' | 'magnet' | 'guardian';

/** Canonical order: unlock order and weightedChoice iteration order. */
export const SPECIAL_KINDS: readonly SpecialKind[] = [
  'spark','beam','surge','nova','comet','drill','bounty','prism','magnet','guardian'];

export interface Bar {
  readonly id: BarId; readonly x: number; readonly y: number;
  readonly length: BarLength; readonly styleId: number;
  readonly special?: SpecialKind;   // absent = plain bar
  readonly bountyAge?: number;      // present iff special === 'bounty'; 0..8
}

export interface RowSegment {
  readonly x: number; readonly length: BarLength; readonly styleId: number;
  readonly special?: SpecialKind;   // at most one segment per RowDefinition
}

export interface NewRunCommand {
  readonly type: 'NewRun'; readonly runId: RunId; readonly seed: Seed;
  readonly rulesVersion: string; readonly balanceVersion: string;
  readonly unlockBaseRows: number;  // required; integer 0..UNLOCK_ROWS_CAP (27)
}

export interface GameState {
  readonly schemaVersion: 2;
  /* … every 2.0.0 field, unchanged … */
  readonly unlockBaseRows: number;  // copied from NewRun; never changes during the run
  readonly guardianCharges: 0 | 1;  // always present under schema 2
}
```

- An absent key means "none". Canonical JSON already omits absent keys. The validator rejects `special: undefined`, and `bountyAge` on a non-Bounty bar. The engine copies the key only when it is present.
- `RowSegment` has no `bountyAge`; insertion sets `bountyAge: 0` on a Bounty bar.
- `unlockBaseRows` cap: `validateCommand` rejects NewRun values that are not integers in `0..27`, as `MALFORMED_COMMAND`. The UI MUST send `min(lifetimeRows, 27)`. Every value at or above the last threshold behaves the same, so the cap loses nothing and keeps replays canonical.
- Turn-local special data (Surge counters, resonance counts, depth sets, the "charged this turn" flag) lives only in the `Transcript`, because a turn is atomic (contract §2).

### 2.2 Constants and balance numbers (balance `'2.2'` unless marked)

| Name | Value | Kind |
|---|---|---|
| `CONTRACTS_VERSION` / `SCHEMA_VERSION` | `'3.0.0'` / `2` | rep |
| `RULES_VERSION` / `BALANCE_VERSION` | `'2.2'` / `'2.2'` | rep |
| `MAX_CHAIN_DEPTH` | 2 | rules |
| `MAX_SPECIALS` (board + locked preview) | 3 | rules (validated) |
| `UNLOCK_ROWS` | spark 0, beam 3, surge 6, nova 9, comet 12, drill 15, bounty 18, prism 21, magnet 24, guardian 27 | rules (ADR-0020) |
| `UNLOCK_ROWS_CAP` | 27 | rules (ADR-0020) |
| `SPECIALS_FROM_PREVIEW_ID` | 4 | balance |
| `SPECIAL_ROW_PERMILLE` by per-run level 1..8+ | 110, 117, 124, 131, 138, 145, 152, 160 (`min(160, 110 + floor(50·(L−1)/7))`) | balance |
| `SPECIAL_WEIGHTS` | spark 24, beam 14, surge 10, nova 10, comet 8, drill 8, bounty 10, prism 6, magnet 8, guardian 2 | balance |
| `GUARDIAN_FROM_TURN` | 30 | balance |
| `BEAM_RANGE` | 9 (was 4; ADR-0021) | balance |
| `PRISM_CAP` / `PRISM_CAP_COMBO` | 4 / 6 | balance |
| **Spark bonus** | `16 × min(k, 3)` → 16 / 32 / 48 | balance |
| **Bounty bonus** | `8 × (2 + age)`, age ≤ 8 → 16..80 | balance |
| **Surge bonus** | `+P_k` per Surge, at most 2 per wave (×3 max) | balance |
| **Resonance bonus** | `16 × min(n − 1, 4)` for n ≥ 2 effective activations → 16 / 32 / 48 / 64 | balance |

**For owner sign-off (WU9):** every balance row above, explicitly including the four bonus formulas and the resonance bonus.

The contracts package exports `SPECIAL_KINDS`, `MAX_SPECIALS`, `UNLOCK_ROWS`, `UNLOCK_ROWS_CAP` and the four bonus formulas, because the validators check them. The rest live in the engine's `SPECIALS` balance table next to `GENERATOR`.

### 2.3 State invariants (added to `validateGameState`)

| # | Invariant |
|---|---|
| S-1 | `guardianCharges ∈ {0, 1}`; the key is required. |
| S-2 | Every `bar.special` is a `SpecialKind`. `bountyAge` is present iff `special === 'bounty'`, and is an integer `0..8`. |
| S-3 | `nextRow` has at most one segment with `special`, and no segment has `bountyAge`. |
| S-4 | READY: specials on board + specials in `nextRow` ≤ 3. GAME_OVER: specials on board ≤ 3. |
| S-5 | At most one Guardian across board and `nextRow`. If `guardianCharges = 1`, there is no Guardian on the board or in `nextRow`. |
| S-6 | F-03 (CR-003) is unchanged. Bonuses keep it true: they are positive multiples of 8 and occur only after a wave. |
| S-7 | `unlockBaseRows` is an integer in `0..27`; the key is required. |

Every turn preserves S-4 and S-5: removals only lower the count, and decoration adds one special only when the board has fewer than 3 and the Guardian gates pass (§7).

`nextPreview` MUST throw `PreviewSourceError` if a source's row would break S-3, S-4 or S-5 against the resolved board. Fixture sources are bound by these checks. They are **not** bound by unlocks or `SPECIALS_FROM_PREVIEW_ID`, so tutorials can show any type.

---

## 3. Turn algorithm

### 3.1 Where the Effect Phase sits

The Effect Phase lives in `settle(bars, t)` (`physics.ts`). `playTurn` calls `settle` twice, once before and once after insertion, and both `resolveTurn` and the generator's simulations go through `playTurn` (ADR-0014). Committed turns and simulations therefore share one rule set.

```
settle(bars, t):
  current := fall(bars, t)                                   // R04, unchanged
  loop:
    rows := fullRows(current)                                // R05, stable state only
    if rows empty: return current
    cleared := bars of current with y in rows                // whole bars
    t.clearWave(rows, cleared)                               // RowsCleared(+specials) + ScoreChanged
    current := current minus cleared                         // = S_1, the post-wave snapshot
    current := effectPhase(current, cleared, t)              // §3.3; may emit nothing
    current := fall(current, t)                              // gravity after effects
```

**Transcript additions:**
- Constructor: `new Transcript(turn, score, recording, startingGuardianCharges: 0 | 1)`.
- `guardianCharged: boolean`, set when a Guardian activates, so a charge can be spent in the same turn.
- `bonus(source, blockId, waveIndex, basis, points)`.
- Per-wave Surge counters.

Counters and flags update **whether or not `recording` is on**, so simulations behave identically. `bonus` asserts `points > 0 && points % 8 === 0`; otherwise it throws `EngineStateError`.

The full turn (02 R09; ★ marks CR-004 additions):

1. Validate (unchanged). Rejections do not mutate state and consume no PRNG.
2. `TurnStarted`, then `MoveCommitted` or `RowAdvanced`.
3. Slide: `settle` (waves and ★Effect Phases). Advance: skip.
4. `BoardShiftedUp`, then `RowInserted`. ★Inserted bars copy `special`; a Bounty gets `bountyAge: 0`.
5. `settle` (waves and ★Effect Phases).
6. ★**Bounty ageing** (§5.7, in `turn.ts`): `BountiesAged` if any bar aged.
7. `rowsClearedTotal`, `level`, `LevelChanged` (unchanged; effects never count).
8. ★**Guardian check** (§6, in `turn.ts`).
9. Loss check (R08): `GameEnded` if y = 0 is still occupied.
10. Otherwise call `nextPreview` with ★`level`, `unlockRows`, `guardianCharges` and `turnNumber` (§7), emit `PreviewLocked`, then `DeadlockDetected` or `DeadlockCleared`.

### 3.2 Waves, rows and CR-003

- `R` and `W` count only `RowsCleared` waves. Effect and Guardian removals add nothing to `R`, `W`, `rowsClearedTotal`, `level` or `unlockRows`.
- `RowsCleared.pointsAwarded` is CR-003's `waveDelta`, unchanged.
- Each bonus is `BonusAwarded`, directly followed by its own `ScoreChanged` (`delta = points`, with `from` chained to the previous `to`). So `state.score = previous + 8RW + Σ BonusAwarded.points`.
- `waveIndex` does not reset at insertion (R07). A wave's Effect Phase uses that wave's index.

### 3.3 Effect Phase for wave k

| Class | Kinds | Board |
|---|---|---|
| Bookkeeping | spark, surge, bounty, guardian | untouched |
| Removal | beam, nova, comet, drill, prism | whole bars removed |
| Reshape | magnet | horizontal slides |

```
effectPhase(S, cleared, t):
  T(1) := specials on cleared bars, id order, byBlockId = null
  board := S
  for d in 1..2:
    if T(d) empty: break
    S_d := board
    (a) bookkeeping kinds in T(d), id order: activate (§5)
    (b) removal kinds in T(d), id order: activate; targets computed on S_d
    (c) U_d := union of the depth's targets; credit each bar to the lowest-id source
           that targeted it; if U_d ≠ ∅: BarsRemovedByEffect; board := board − U_d
    (d) magnets in T(d), id order, on the current board
    T(d+1) := specials on bars in U_d, id order, byBlockId = credited source
  if T(3) ≠ ∅: SpecialFizzled{reason:'DEPTH_LIMIT', depth:2} for each, id order
  (e) resonance (§4.2)
  return board
```

- All removal targets of one depth come from the same `S_d`. Order within step (b) changes only the event order. A bar hit twice is removed once.
- A special's **former footprint** (`x0 = bar.x`, `x1 = bar.x + length − 1`, `y = bar.y`) is its position when removed. Depth-2 specials are removed in (c), before any Magnet, so their footprint is their position on `S_1`.
- Depth 2 sees the board after depth-1 removals **and** depth-1 Magnet moves.
- Moved or falling specials never activate. If `T(1)` is empty, the phase emits nothing.

### 3.4 Gravity after effects

`fall` runs next, and the turn's `tickNumber` continues. Detection then resumes. Unsupported bars fall rigidly (R04). New full rows come only from this gravity (R03), forming wave k + 1 with its own Effect Phase.

### 3.5 Termination

Each wave removes at least 8 cells. A phase has at most 2 depths, each with a finite union. There are at most 3 Magnets (S-4), and each moves a bar at most once. Gravity terminates. The engine asserts `d ≤ MAX_CHAIN_DEPTH`.

### 3.6 No full row from effects (proof obligation)

`S_1` has no full row: the pre-wave board was stable, and its full rows were exactly the wave's rows, which have been removed. Removal lowers row occupancy, and a Magnet slide keeps it constant (R03). So no state inside an Effect Phase has a full row. A property test asserts this after every depth.

---

## 4. Combination rules

1. **Union and crediting.** Removals are unioned per depth, with no double counting. `BarsRemovedByEffect.removals` is sorted by `blockId`, and `byBlockId` is the lowest-id source that targeted the bar. A special inside `U_d` activates at depth d + 1 with that `byBlockId`, or fizzles if d + 1 > 2.
2. **Resonance.** After wave k's last depth, let `n` be the number of `SpecialActivated` in this phase that were not followed by their own `SpecialFizzled`, **excluding Guardian**. If n ≥ 2, emit `BonusAwarded{source:'resonance', blockId:null, waveIndex:k, basis:n, points:16 × min(n − 1, 4)}` followed by `ScoreChanged`. At most one resonance bonus per wave.
3. **Prism cap.** It is 6 when the same depth's `T(d)` also holds a Beam, Nova, Comet or Drill, and 4 otherwise. Another Prism does not raise it.
4. **Surge cap.** At most 2 Surge bonuses per wave (×3 at most). A third or later Surge activates, then fizzles `CAP_REACHED`.
5. **Guardian never combines.** It is never counted for resonance or the Prism cap and never multiplied by Surge. Its spend (§6) never activates other specials.
6. **Depth-2 fizzle.** A special on a bar removed at depth 2 never activates. It emits `SpecialFizzled{reason:'DEPTH_LIMIT', depth:2}`, after depth 2's Magnet group and before resonance (§8.3).

---

## 5. The ten types

Notation: `x0, x1, y, len` are the special's former footprint; `k` is the wave index; `S` is `S_d`. Columns run 0..7 and rows 0..9. Each heading gives the unlock threshold in unlock rows.

### 5.1 Spark (0 rows, bookkeeping)
Pays `16 × min(k, 3)`, with `basis = k`. Events: `SpecialActivated`, `BonusAwarded{source:'spark'}`, `ScoreChanged`. It pays the same at depth 2 (same k), and fizzles only with `DEPTH_LIMIT`.

### 5.2 Beam (3 rows, removal: upward column)
- **Columns:** for odd `len`, `{x0 + (len−1)/2}`; for even `len`, `{x0 + len/2 − 1, x0 + len/2}`. Lengths 1, 2, 3, 4 give widths 1, 2, 1, 2.
- **Rows:** `y−1 … y−BEAM_RANGE`, clipped at 0 (with `BEAM_RANGE` 9: rows 0 … y−1, ADR-0021). The list is empty if y = 0.
- **Targets:** bars in `S` whose `b.y` is in the rows and which have a footprint cell in the columns.
- **Area:** `{shape:'beam', columns↑, rows↑, fallback: BarId|null}`.
- **Fallback (ADR-0023):** if the band holds no target (including y = 0), the target is the **one** nearest bar of `S` (§5.11) and `area.fallback` is its id; otherwise `area.fallback = null`.
- **Edge cases:** without the fallback nothing at or below y is touched. The Beam fizzles `NO_TARGET` only if `S` is empty.

### 5.3 Surge (6 rows, bookkeeping)
With `P_k = RowsCleared(k).pointsAwarded`: if fewer than 2 Surge bonuses have been paid for wave k, it pays `P_k` (`basis = P_k`); otherwise it fizzles `CAP_REACHED`. It amplifies wave points only, never bonuses. At depth 2 it still amplifies wave k. Since `P_k ≥ 8`, the bonus is always positive.

### 5.4 Nova (9 rows, removal: box)
- **Box:** columns `max(0, x0−1) .. min(7, x1+1)`, rows `max(0, y−1) .. min(9, y+1)`.
- **Targets:** bars in `S` with `b.y` in the box rows and `[b.x, b.x+len−1]` overlapping the box columns. One overlapping cell removes the whole bar.
- **Area:** `{shape:'box', xFrom, xTo, yFrom, yTo}`.
- **Edge cases:** at depth 2, neighbours left in row y are inside the box. Empty targets → `NO_TARGET`.

### 5.5 Comet (12 rows, removal: top row)
- **Targets:** `r = min(b.y)` over `S`; every bar with `b.y = r`.
- **Area:** `{shape:'row', row: r}`, or `row: null` when `S` is empty (→ `NO_TARGET`).
- **Edge case:** r may lie below the Comet's own row. It still strips the new top row.

### 5.6 Drill (15 rows, removal: nearest below)
- **Targets:** for each column `c` in `x0..x1`, scan rows `y+1 .. 9` of `S`; the first occupied cell's bar is that column's hit. **If that column has nothing below, scan rows `y−1` down to 0 and take the nearest occupied cell above instead** (ADR-0021). Targets are the distinct hits.
- **Area:** `{shape:'drill', columns↑, hits:[{column, blockId|null, row|null}], fallback: BarId|null}`, one hit entry per column.
- **Fallback (ADR-0023):** if no column hits anything, the target is the **one** nearest bar of `S` (§5.11) and `area.fallback` is its id (the hits stay all null); otherwise `area.fallback = null`.
- **Edge cases:** rows emptied by the wave are passed through, in both directions. At y = 9 every column bores up. `NO_TARGET` only if `S` is empty.

### 5.7 Bounty (18 rows, bookkeeping; ages)
- **Pays** `8 × (2 + bountyAge)` using the age stored on the bar (16..80), with `basis = bountyAge`.
- **Ageing** (turn step 6, `turn.ts`): after the last `settle`, every Bounty bar on the resolved board with `id < state.nextBarId` and `bountyAge < 8` gets `bountyAge += 1`. A Bounty inserted this turn does not age yet.
- **Event:** `BountiesAged{bars:[{blockId, fromAge, toAge}]}` in id order, emitted only when the list is non-empty.
- **Edge cases:** ageing also runs on a losing turn. A Bounty destroyed by a Guardian spend pays nothing.

### 5.8 Prism (21 rows, removal: colour)
- **Targets:** count **bars** per `styleId` in `S`. `s*` is the style with the highest count; a tie goes to the lowest `styleId`. Sort the `s*` bars by `y` ascending, then id ascending, and take the first `cap` (4, or 6 per §4.3).
- **Area:** `{shape:'style', styleId: s* | null, cap}`. If `S` is empty → `NO_TARGET`.
- **Colour amendment:** colour affects gameplay for Prism only (ADR-0019 amends ADR-0016). The colour formula is unchanged.

### 5.9 Magnet (24 rows, reshape)
Runs in step (d) on the current board `M`. The anchor is `a = x0 + floor((len−1)/2)`. The target row `r` is the largest `r' < y` that has a bar in `M`. If there is none (or y = 0) → `NO_TARGET`.

Moves are legal R02 slides on the evolving row:
1. A bar covering `a` stays.
2. **Left group:** bars with `b.x + len − 1 < a`, processed by `x` descending. `limit = a − len + 1`; `reach` is the largest `x' ≥ b.x` with cells `b.x+len .. x'+len−1` empty. Set `to = min(limit, reach)` and move iff `to > b.x`.
3. **Right group:** bars with `b.x > a`, processed by `x` ascending. `limit = a`; `reach` is the smallest `x' ≤ b.x` with cells `x' .. b.x−1` empty. Set `to = max(limit, reach)` and move iff `to < b.x`.
4. The left group goes first.

Event: `BarsPulled{blockId, depth, waveIndex, row:r, anchorX:a, moves}`, with moves in processing order. Zero moves → `NO_TARGET`. Several Magnets in one depth run in id order, each on the board the previous one left. A pull never activates anything.

### 5.10 Guardian (27 rows, bookkeeping; banked)
Activation sets `t.guardianCharged = true` and emits `GuardianCharged{blockId, depth, waveIndex}`. Activating while `startingGuardianCharges = 1` or `guardianCharged` is already set is unreachable (S-5 and the §7 gates). The engine MUST throw `EngineStateError` in that case, and a test pins this.

| Type | Unlock rows | Class | Targets | Bonus | Fizzles |
|---|---|---|---|---|---|
| Spark | 0 | book | — | 16·min(k,3) | depth |
| Beam | 3 | removal | centre column(s), rows 0..y−1; else the nearest bar (ADR-0023) | — | empty board, depth |
| Surge | 6 | book | wave k | P_k (≤ 2/wave) | cap, depth |
| Nova | 9 | removal | 3 × (len+2) box | — | no target, depth |
| Comet | 12 | removal | topmost occupied row | — | no target, depth |
| Drill | 15 | removal | nearest bar below, else above, each column; else the nearest bar (ADR-0021, ADR-0023) | — | empty board, depth |
| Bounty | 18 | book | — | 8·(2+age) | depth |
| Prism | 21 | removal | ≤ 4 (6) bars of the commonest style | — | no target, depth |
| Magnet | 24 | reshape | nearest non-empty row above | — | no move, depth |
| Guardian | 27 | book | charge | — | depth, guardian |

---

### 5.11 Nearest bar (Beam and Drill fallback, ADR-0023)
For footprint `x0..x1` on row `y`, a bar's distance is `max(0, b.x − x1, x0 − (b.x + len − 1)) + |b.y − y|`. The nearest bar has the smallest distance; ties go to the smaller `b.y` (higher on the board), then the smaller id.

## 6. Guardian spend (amends 02 R08)

The spend runs at turn step 8 in `resolveTurn` (never in `playTurn`), after all gravity, waves, Effect Phases, Bounty ageing and `LevelChanged`:

```
charges := 1 if state.guardianCharges = 1 or t.guardianCharged else 0
if charges = 1 and some bar has y = 0:
  G := bars with y = 0, id order
  GuardianSpent{removedBarIds}
  for each special bar in G, id order: SpecialFizzled{reason:'GUARDIAN', depth:null, waveIndex:null}
  bars := bars − G;  charges := 0
newState.guardianCharges := charges
loss check (R08), unchanged
```

- No gravity or detection follows. Nothing lies above row 0, and the result satisfies R11 and is READY.
- A charge earned this turn may be spent this turn. The spend is automatic and cannot be declined. It gives no points, rows or level.
- Without a charge, R08 is unchanged. A safe turn keeps the charge.
- `GuardianSpent` is never followed by `GameEnded`.

---

## 7. Generator decoration (03 C/D)

### 7.1 Declared amendment to ADR-0014
ADR-0014's sampling, ranking and percentile pick are unchanged. It is amended in three named ways:

1. **Gameplay PRNG after selection.** After selection, the decoration step consumes the gameplay PRNG (§7.3). It continues from the state `drawCandidates` returned. 03 D.6 ("only candidate sampling consumes the PRNG") is amended accordingly.
2. **Simulations without the Guardian.** `evaluateCandidate` builds its `Transcript` with `startingGuardianCharges = 0`. The spend exists only in `resolveTurn`, which simulations never call, and `evaluateCandidate` keeps treating a y = 0 result as a loss. A banked charge therefore never makes a candidate look survivable.
3. **Real colours in simulations.** `evaluateCandidate` assigns each candidate the styleIds it would really get (ADR-0016: `(previewId + index) mod 5`) instead of `styleId 0`. A Prism already on the board is then simulated with real colours. Candidates are still **undecorated**; specials already on the board run their Effect Phases in the simulation.

### 7.2 Request and purity
```ts
export interface PreviewRequest {
  readonly previewId: PreviewId; readonly turnNumber: number;
  readonly bars: readonly Bar[]; readonly prngState: PrngState;
  readonly level: number;            // per-run level after this turn (1 at NewRun)
  readonly unlockRows: number;       // min(27, unlockBaseRows + rowsClearedTotal after this turn);
                                     // NewRun: min(27, unlockBaseRows)
  readonly guardianCharges: 0 | 1;   // after this turn's step 8
}
```

`nextPreview(source, previewId, turnNumber, bars, prngState, level, unlockRows, guardianCharges)` in `turn.ts` gets the same three new arguments. Both call sites pass them: `resolveTurn` and `engine.ts` `newRun`.

Decoration is a pure function of `(previewId, turnNumber, bars, prngState, level, unlockRows, guardianCharges)`.

### 7.3 Algorithm

```
decorate(row, req, prng):                                          // row has styleIds already
  if req.previewId < 4: return (row, prng)                         // 0 draws
  (r, prng) := uniformInt(prng, 1000)                              // draw A, always
  if r >= ROW_PERMILLE[min(req.level, 8)]: return (row, prng)      // per-run level
  if countSpecials(req.bars) >= 3: return (row, prng)              // S-4
  eligible := [(k, W[k]) for k in SPECIAL_KINDS
               if UNLOCK_ROWS[k] <= req.unlockRows                 // unlock rows, not level
                  and k in IMPLEMENTED_KINDS                       // delivery slice, §12
                  and not gated(k)]
  (kind, prng) := weightedChoice(prng, eligible)                   // draw B
  (i, prng) := uniformInt(prng, row.bars.length)                   // draw C, bars in x order
  row.bars[i].special := kind
  return (row, prng)

gated('guardian') := req.turnNumber < 30 or req.guardianCharges = 1
                     or some bar in req.bars has special 'guardian'
gated(other) := false
```

- **Redistribution:** `weightedChoice` runs over the eligible subset only. Spark is always eligible, so the set is never empty.
- **`IMPLEMENTED_KINDS`** is an engine constant. It grows unit by unit (§12) and equals all ten at release. While it is partial, the 2.2 balance is provisional.
- **Draw count:** 0 for preview ids 1–3; otherwise exactly 1, or 3 when a row is decorated. Effects never draw.
- **Determinism:** seeded runs diverge from 2.1 from preview 4 on. Fixture sources never draw and pass `special` through. `nextPreview` copies `special` only when present, then checks S-3, S-4 and S-5.
- The start board and previews 1–3 never carry specials. The previous preview has always been inserted before a new one is decorated, so the "not in preview" gate is covered by "not on board".

---

## 8. Events and grammar (contract 3.0.0)

### 8.1 Changed shapes
- `RowsCleared` gains `specials: [{blockId, kind}]`: the cleared special bars in id order, `[]` if none. The field is required.
- `NewRun` gains `unlockBaseRows` (§2.1).

### 8.2 New events

| Event | Payload | Notes |
|---|---|---|
| `SpecialActivated` | `blockId, kind, depth: 1\|2, waveIndex, byBlockId: BarId\|null` | `byBlockId` is null at depth 1. `blockId` names an already-removed bar. |
| `SpecialTargeted` | `blockId, kind, depth, waveIndex, area, targetBarIds↑` | Removal kinds only, always emitted (even when empty). `area` uses the §5 shapes. |
| `BarsRemovedByEffect` | `depth, waveIndex, removals:[{blockId, byBlockId, special?}]` | One per depth with a non-empty union, sorted by `blockId`. |
| `BarsPulled` | `blockId, depth, waveIndex, row, anchorX, moves:[{blockId, fromX, toX}]` | `moves` is non-empty. |
| `BonusAwarded` | `source: 'spark'\|'surge'\|'bounty'\|'resonance', blockId\|null, waveIndex, basis, points` | Directly followed by `ScoreChanged`. `blockId` is null only for resonance. |
| `GuardianCharged` | `blockId, depth, waveIndex` | |
| `SpecialFizzled` | `blockId, kind, reason: 'NO_TARGET'\|'DEPTH_LIMIT'\|'CAP_REACHED'\|'GUARDIAN', depth: 1\|2\|null, waveIndex\|null` | `DEPTH_LIMIT` carries depth 2; `GUARDIAN` carries nulls. |
| `BountiesAged` | `bars:[{blockId, fromAge, toAge}]` | Non-empty, id order, `toAge = fromAge + 1 ≤ 8`. |
| `GuardianSpent` | `removedBarIds↑` | Non-empty. |

### 8.3 Grammar (`validateTranscript`)

```
Turn      := TurnStarted Action Body BoardShiftedUp RowInserted Body Tail
Action    := MoveCommitted | RowAdvanced              (RowAdvanced ⇒ the first Body is empty)
Body      := ( BarsFell | Wave )*
Wave      := RowsCleared ScoreChanged Effects?
Effects   := Depth(1) [ Depth(2) DepthLimit ] [ Resonance ]
Depth(d)  := Book(d)* Removal(d)* [ BarsRemovedByEffect(d) ] Magnet(d)*
Book(d)   := SpecialActivated(d) ( BonusAwarded ScoreChanged          // spark, surge, bounty
                                 | GuardianCharged(d)                 // guardian
                                 | SpecialFizzled(CAP_REACHED, d) )   // surge over cap
Removal(d):= SpecialActivated(d) SpecialTargeted(d) [ SpecialFizzled(NO_TARGET, d) ]
Magnet(d) := SpecialActivated(d) ( BarsPulled(d) | SpecialFizzled(NO_TARGET, d) )
DepthLimit:= SpecialFizzled(DEPTH_LIMIT, 2)*          // exactly the specials in Depth(2)'s removals
Resonance := BonusAwarded(resonance) ScoreChanged
Tail      := [BountiesAged] [LevelChanged] [GuardianSpent SpecialFizzled(GUARDIAN)*]
             ( GameEnded | PreviewLocked [DeadlockDetected | DeadlockCleared] )
```

`Depth(2)` occurs iff `BarsRemovedByEffect(1)` has a removal with `special`. `DepthLimit` is the only place a `DEPTH_LIMIT` fizzle can appear. Within each group, events are in id order.

### 8.4 Validator checks (structural; physics is proven by goldens)

1. **V-1** Effect events carry the current `waveIndex`. Depths are 1 or 2 and non-decreasing.
2. **V-2** Depth-1 activations equal `RowsCleared(k).specials` (ids and kinds). Depth-2 activations equal the depth-1 `removals` that carry `special`. `DepthLimit` fizzles equal the depth-2 `removals` that carry `special`.
3. **V-3** Group order follows §8.3; id order holds within each group.
4. **V-4** `removals` is the union of the depth's `targetBarIds`, and `byBlockId` is the minimum source.
5. **V-5** `ScoreChanged` directly follows `RowsCleared` **or** `BonusAwarded`; the `from`/`to` chain is unchanged.
6. **V-6** Bonus formulas (§2.2):
   - spark: `basis = waveIndex`
   - surge: `basis = P_k`, at most 2 per wave
   - bounty: `basis ∈ 0..8`
   - resonance: `basis` = effective non-Guardian activations ≥ 2
   - all: `points > 0` and `% 8 = 0`
7. **V-7** Prism `cap` = 6 iff a Beam, Nova, Comet or Drill activated at the same depth; otherwise 4. `targets ≤ cap`.
8. **V-8** F-02 extended: effect and Guardian removals join the removed set. Activations and fizzles reference removed ids. Targets, pulled bars and aged bars reference unremoved ids.
9. **V-9** `GuardianSpent` ⇒ the turn ends with `PreviewLocked…`. `GUARDIAN` fizzles reference its ids. At most one `GuardianCharged` and one `GuardianSpent` per turn. Charge availability depends on state, so tests check it, not the validator.
10. **V-10** F-01 unchanged: effect events neither reset nor satisfy it.

`validateCommand` checks that NewRun `unlockBaseRows` is an integer `0..27`. `validateRunStart` is unchanged.

---

## 9. Save, restore, replay, checksum

- **NewRun** copies `unlockBaseRows` into the state and sets `guardianCharges: 0`. The start board has no specials. Preview 1 gets `unlockRows = min(27, unlockBaseRows)`, but preview ids 1–3 are never decorated.
- **Restore order** (ADR-0017, versions updated):
  - unreadable → `INVALID_SNAPSHOT`
  - `schemaVersion` present and ≠ 2 → `UNSUPPORTED_SCHEMA`
  - rules or balance version ≠ 2.2 → `UNSUPPORTED_VERSION`
  - any S-1..S-7 failure or other validation failure → `INVALID_SNAPSHOT`
- **Old saves:** schema-1 saves are dropped, with no migration. The owner's acceptance is recorded in ADR-0020 (WU0).
- **Checksum:** `stateChecksum` is unchanged in algorithm. It now covers `special`, `bountyAge`, `guardianCharges` and `unlockBaseRows`.
- **Replays:** `unlockBaseRows` is recorded in the NewRun command (step 0) and in any `initialState`, so a replay reproduces unlocks exactly. `ReplayData` keeps its shape; fixture previews may carry `special`. Every unit whose outputs change regenerates the existing goldens (§12). Goldens without specials MUST show identical physics after stripping versions, `specials: []`, `unlockBaseRows` and checksums. Save/restore before every step stays mandatory.
- **Atomicity:** no turn-local special state is persisted.

---

## 10. Presentation requirements (Codex UI; reviewed by Claude)

The UI renders events and state. It **never** computes targets, bonuses, ages, charges or unlocks.

| Need | Source |
|---|---|
| Glyphs on bars and preview | `Bar.special`, `RowSegment.special` (glyph plus colour, never colour alone) |
| Bounty label | `bountyValue(age)` exported from `@prismline/game-engine` `index.ts`; `BountiesAged` drives the tick-up |
| Guardian HUD shield | `state.guardianCharges`; `GuardianCharged` / `GuardianSpent` |
| Effect geometry | `SpecialTargeted.area` + `targetBarIds`; `BarsPulled.moves` |
| Credits | `BarsRemovedByEffect.removals[].byBlockId` |
| Score pops and totals | `BonusAwarded` for pops. **Turn totals come only from Σ `ScoreChanged.delta`**: `apps/web/src/play/playback.ts` (today it sums `RowsCleared.pointsAwarded`, which would drop bonuses) and the equivalent sum in `apps/web/src/game/scene.ts` MUST change, each with a test using a bonus transcript |
| Fizzle cues | `SpecialFizzled.reason` |
| Unlock list and "new type unlocked" | `unlockedKinds(unlockRows(state))`, exported from the engine. A type is announced when it first enters the set; a first-encounter card shows when it first appears in a `PreviewLocked` |
| **Player Level (ADR-0020)** | See below |

**Player Level (ADR-0020).** The UI keeps a profile record, separate from the run save and never cleared by a loss or Try again:

```
{ lifetimeRows, lastCounted: { runId, turnNumber } }
```

- **Update:** after each accepted turn, count it if `runId ≠ lastCounted.runId`, or if `runId = lastCounted.runId` and `turnNumber > lastCounted.turnNumber`; then add `newState.rowsClearedTotal − previousState.rowsClearedTotal` to `lifetimeRows`, then set `lastCounted`. This de-duplicates after a reload or restore.
- **HUD emblem:** Player Level `= 1 + floor(lifetimeRows / 10)`.
- **NewRun / Try again:** send `unlockBaseRows = min(lifetimeRows, 27)`.

The engine exposes `rowsClearedTotal`, `unlockBaseRows`, `UNLOCK_ROWS`, `unlockRows(state)` and `unlockedKinds(n)`. It does not store or know the Player Level.

Playback preserves event order. Turbo or skip may shorten animations but never reorder or drop state changes. Cosmetic variation never uses the gameplay PRNG. The Playwright gate covers:
- every glyph at mobile and desktop sizes
- one fixture-replay playback per type
- reduced motion
- the Player Level emblem persisting across Try again
- a clean console

---

## 11. Acceptance tests

### 11.1 Unit tests (TDD, written first)

| Area | Cases |
|---|---|
| Plumbing | `special` copied at insertion; Bounty age 0; no `undefined` keys; `nextPreview` rejects S-3/S-4/S-5 violations; NewRun copies `unlockBaseRows` and sets `guardianCharges 0`; NewRun with `unlockBaseRows` −1, 28 or 1.5 → `MALFORMED_COMMAND`; `RowsCleared.specials` |
| **Unlock keying** | Decoration eligibility follows `unlockRows`, not `level`. Fixed request with `level 1, unlockRows 27`: all ten eligible (Guardian subject to its gates). With `level 8, unlockRows 0`: Spark only. Threshold edges 2/3, 26/27. `unlockRows` caps at 27. `resolveTurn` and `newRun` pass `min(27, base + rows)`. |
| Phase order | Bookkeeping → removal → union → magnet; id order; same-snapshot targeting; union dedupe and credit; depth-2 activation with `byBlockId`; `DEPTH_LIMIT`; an empty phase emits nothing |
| Spark | waves 1–4 → 16/32/48/48; pays at depth 2 |
| Beam | widths by length; clipping at y = 1, 2, 4, 6; y = 0 and empty band → `NO_TARGET`; one-cell hit removes a length-4 bar |
| Surge | +P_k, +2P_k, third → `CAP_REACHED`; a post-insertion wave uses its own P_k; never multiplies bonuses |
| Nova | interior, walls, rows 0/9; depth-2 neighbours in row y; corner-cell removal |
| Comet | top row above, equal to and below its own row; empty board |
| Drill | per-column nearest; skips cleared rows; dedupe; y = 9 |
| Bounty | pays at ages 0/1/8; ageing excludes this turn's inserts; cap 8; event only when non-empty; ageing on a losing turn |
| Prism | count ties; topmost, then id; cap 4 / 6 / not raised by another Prism; real styles used in generator simulations |
| Magnet | both sides; anchor bar stays; left bar takes an empty anchor; blocked paths; skips empty rows; no row above; already compact; two Magnets in id order |
| Resonance | n = 1 → none; 2/3/5/6 → 16/32/64/64; fizzles and Guardian excluded |
| Guardian | charge from a wave and from depth 2; spend only at step 8; charge and spend in the same turn; a safe turn keeps the charge; `GUARDIAN` fizzles; the spent state validates as READY; a second loss ends the game; activation while charged throws; simulations use charge 0 |
| Transcript | `guardianCharged` and Surge counters work with `recording` off |
| Decoration | 0 / 1 / 3 draws; rate per level; `IMPLEMENTED_KINDS` filter; Guardian gates (turn 29/30, charged, on board); cap 3; x-order index; PRNG vectors for 3 seeds |
| Validators | every S-1..S-7 and V-1..V-10 rule, positive and negative; 3.0.0 fixtures; schema-1 data rejected |

### 11.2 Property tests
On random reachable boards with random specials (fixture previews) and random legal moves:
- R11 holds after every turn, with no partial bars;
- no full row exists at any `S_d` or after any Magnet;
- every Magnet move is in `legalTargets` of the board before the move;
- S-4, S-5 and S-7 hold;
- F-03 holds;
- `score` = Σ CR-003 points + Σ bonuses, recomputed from the transcript;
- `validateTranscript` accepts every engine transcript;
- an independent brute-force oracle reproduces every `targetBarIds`;
- each turn terminates;
- rejected commands do not mutate state.

### 11.3 New golden replays (normative, fixture previews; WU7)
- **Per type:** one replay for each of the ten types.
- **Combos:**
  - Beam → Spark (depth 2 pays)
  - Nova → Bounty
  - Beam + Prism, cap 6, with an overlapping target
  - Nova → Comet → special (`DEPTH_LIMIT`)
  - two Surges plus a third in a cascade, with resonance
  - Magnet → a gravity-completed wave 2
  - Drill → a cascade
  - Guardian charged, a later save, then a real loss
- **Unlocks:** one seeded replay with `unlockBaseRows 27` and one with `unlockBaseRows 0`.
- **Drill bore-up (ADR-0021):** a Drill on row 9 boring up to the nearest bar above (`replay.cr004-drill-bore-up`).

Each is replayed straight and with a save/restore before every step.

### 11.4 10,000-seed simulation (WU8)

**Tool.** `tests/tools/simulate.task.ts` is parameterised by environment variables:

| Variable | Values / default |
|---|---|
| `SIM_POLICY` | `random` \| `greedy1` |
| `SIM_BASE_ROWS` | `unlockBaseRows`, default 0 |
| `SIM_OUT` | output directory |
| `SIM_FROM`, `SIM_TO` | seed range |
| `SIM_TURN_CAP` | 300 |

`scripts/simulate-seeds.sh` passes them through. The tool reads the rules version from the engine and writes it into the output. All outputs go to `reports/logs/CR004/<policy>-<rules>-base<rows>/`; nothing is written under `PHASE_3`.

**Greedy-1 policy:** maximise rows cleared, then the lowest stack height, then canonical order. It is simulated with `playTurn` on copies and uses no gameplay PRNG.

**2.1 baselines (exact protocol):**
- **Random, 2.1:** reuse the stored CR-003 run `reports/logs/CR003/simulation.json` (rules 2.1, same machine) **for run-length and outcome metrics only** (not timing). Do not re-run it.
- **Greedy-1, 2.1:** create a worktree at commit `fd08b27` (the 2.1 engine). Back-port **only** the greedy-1 policy and the parameterisation into that worktree's `tests/tools/simulate.task.ts`; the engine stays untouched. Run seeds 1..10000 there.
- **Timing:** the timing baseline is the **greedy-1 2.1 run from the `fd08b27` worktree**, whose back-port includes the per-preview generator timing instrumentation (p50/p99 per preview) as well as the greedy-1 policy and parameterisation. Baseline and candidate run on the same machine with the same shard count (4), back to back: the 2.1 greedy baseline runs **immediately before** the final 2.2 greedy run on the final candidate. Timing from different machines or shard counts, and the stored CR-003 run, are not used for timing.

**2.2 runs:** random and greedy-1, each with base rows 0 and 27 (four runs), on the final candidate once (ADR-0012). Every 100th seed gets the determinism and save/restore check.

**Amendment (owner decision, 2026-11-29): reduced greedy sample.** Greedy-1 never loses in 2.1 or 2.2 (WU8 smoke, `reports/logs/CR004/SMOKE_WU8.md`), so every greedy run plays the full 300-turn cap: the full protocol takes about 7 h, and the greedy run-length comparison is uninformative. The greedy-1 runs therefore use **seeds 1..1000**: the 2.1 greedy baseline, then immediately the 2.2 greedy base-0 run (same machine, 4 shards), and the 2.2 greedy base-27 run. The random runs keep seeds 1..10000 and carry the run-length comparison against the stored CR-003 baseline. All other metrics, targets and validity checks are unchanged.

| Metric | Target |
|---|---|
| Validity failures (state, transcript, S-x, V-x, determinism, restore) | **0 (hard)** |
| Run length p10/p50/p90 vs the same policy's 2.1 baseline (base 0) | within +25 % / −10 % |
| Bonus share of final score, median (p90) | ≤ 20 % (≤ 25 %) (median relaxed from 15 %, ADR-0021) |
| Specials spawned and activated per run, per type; activation rate | reported; ≥ 50 % |
| Fizzle rate per removal type (`NO_TARGET`, `CAP_REACHED`) | ≤ 20 %; `DEPTH_LIMIT` reported |
| Depth-2 and resonance rates | reported |
| Unlock reach: share of base-0 runs reaching 3, 6, …, 27 unlock rows; runs needed to reach 27 at the median rows per run | reported (Risk 1) |
| Guardian charges, saves, turns survived after a save (base 27) | reported |
| Generator time per preview p50/p99 | p99 ≤ 1.2 × the 2.1 baseline |

---

## 12. Work units (in order)

All units follow TDD at 100 % coverage (`.coverage-thresholds.json`). Engine and contract work happens on `claude/cr004-specials`, with Codex review. **Every unit must leave `npm test` green.** Any unit that changes engine outputs regenerates the existing goldens with `npm run fixtures:replays` (`tests/tools/replays.task.ts`, `packages/game-contracts/fixtures/`) **within its own scope** and proves unchanged physics where no specials are involved.

| WU | Title | Scope | DoD | Depends |
|---|---|---|---|---|
| 0 | Records first | `DECISIONS.md` (ADR-0020, which explicitly **supersedes ADR-0019's "unlocking by level (1 → 10)"** sentence: 3-row unlocks, `unlockBaseRows` and the cap of 27, the profile Player Level, owner acceptance of dropped schema-1 saves, the declared ADR-0014 amendment); `SPECIAL_BLOCKS_PROPOSAL.md` status → superseded by CR-004; CR status | ADR-0020 written and approved **before WU1** | — |
| 1 | Contract 3.0.0 + engine data plumbing (merged so the unit is green) | `game-contracts/src/*`, contract fixtures, `CONTRACT_V0.md`, `CHANGELOG.md`; `engine.ts`, `turn.ts` (insertion, `nextPreview` signature with `level`, `unlockRows`, `guardianCharges`; restore; versions), `transcript.ts` (constructor charge, `guardianCharged`, `bonus`, `RowsCleared.specials`), `preview.ts` (`PreviewRequest`); **every existing NewRun caller outside the packages, passing `unlockBaseRows: 0` as a stub until the UI profile lands:** `apps/web/src/game/session.ts`, `tests/e2e/*.spec.ts` (gameplay, polish, visuals and any other NewRun builders), `tests/tools/simulate.task.ts` — so `npm test`, typecheck and the playable app stay green, `index.ts` (`unlockRows`, `unlockedKinds`); `replays.task.ts` + regenerated goldens | §2, §8 shapes and grammar, S-1..S-7, V-1..V-10; specials carried but inert; unlock-keying tests for the request; goldens regenerated, physics identical | 0 |
| 2 | Effect Phase core + score-only types | new `special.ts`, `physics.ts` (`settle` hook), `turn.ts` (Bounty ageing, step 6), `index.ts` (`bountyValue`) | §3.3 loop, depths, fizzles, union and credit; Spark, Surge, Bounty (pay and age), resonance; §3.6 property | 1 |
| 3 | Decoration (**early playable slice**) | `generator.ts` (`decorate`, real-colour evaluation, Guardian-free simulations), `IMPLEMENTED_KINDS = {spark, surge, bounty}`; regenerated seeded goldens | §7; draw-sequence and PRNG vectors; specials playable in seeded runs | 2 |
| 4 | Removal kinds | `special.ts`; `generator.ts` (`IMPLEMENTED_KINDS` += beam, nova, comet, drill, prism); regenerated seeded goldens | §5.2/5.4/5.5/5.6/5.8, Prism cap; brute-force oracle property | 3 |
| 5 | Magnet | `special.ts`; `IMPLEMENTED_KINDS` += magnet; goldens | §5.9; legality property | 4 |
| 6 | Guardian | `turn.ts` (step 8), `special.ts`; `IMPLEMENTED_KINDS` += guardian (all ten); goldens | §5.10, §6; invariant assert | 5 |
| 7 | New goldens | `replays.task.ts` (new scenarios only), new fixture files | §11.3 per-type, combo and unlock goldens; save/restore per step | 6 |
| 8 | Simulation | `tests/tools/simulate.task.ts`, `scripts/simulate-seeds.sh`, `reports/logs/CR004/` | §11.4 parameterisation, both baselines by protocol, 4 runs, report | 7 |
| 9 | Records and sign-off | `DECISIONS.md` (tuned 2.2 numbers, owner sign-off of every §2.2 balance row including resonance), CR status, gate report, metrics | owner acceptance; Codex Sol medium review PASS | 8 |
| UI | Presentation (Codex) | `apps/web/src/**` incl. `play/playback.ts`, `game/scene.ts`, the profile module; e2e | §10 incl. the ScoreChanged summing fix with tests and the Player Level profile; it can start on the early slice after WU3, and on full playback after WU7 | 1 (shapes), 3, 7 |

Tuning in WU8 and WU9 changes only §2.2 numbers and stays `BALANCE_VERSION '2.2'` until release.

---

## 13. Open risks

1. **Unlock reach.** The CR-003 random-policy run cleared about 11 rows per run (113,064 rows over 10,000 runs). With base 0, a first run reaches about Comet (12 rows). With kept unlocks (ADR-0020), a typical player has everything (27 rows) within about 3 runs, but weak players see the full set later. WU8 measures reach. Changing the thresholds is an ADR-0020 change.
2. **Power of whole-bar removal** (Nova, Comet, Prism at cap 6) can flatten boards, weaken ADR-0014 fairness and lengthen runs. The levers are balance only.
3. **Prism and colour.** The colour cycle is deterministic with 5 styles, so changing the palette size is now a gameplay change.
4. **Magnet readability.** It needs the strongest UI cue and playtests.
5. **Scoring weight.** Surge on a single-row wave adds only 8, while Bounty can reach 80. The numbers are starting values for owner sign-off.
6. **Generator cost.** Effect Phases and real-colour evaluation now run in every candidate simulation. Timing is a measured gate.
7. **Transcript size.** A depth-2 turn can add about 30 events. Playback pacing and Turbo must stay within the ADR-0018 motion budgets.
8. **Dropped saves** (schema 1 → 2). The owner's acceptance is recorded in ADR-0020.
9. **Profile integrity.** `lifetimeRows` is client-side profile data. Losing or editing it changes only unlocks, never replay exactness, because `unlockBaseRows` is recorded per run. The de-duplication rule (§10) prevents double counting after a reload.
10. **Spec text drift.** 02 R01/R03/R08/R11 still say "no special blocks". This CR and ADR-0019/0020 govern, as CR-003 does. No errata entry is filed, because errata never change gameplay. WU0 notes the governance in ADR-0020.
