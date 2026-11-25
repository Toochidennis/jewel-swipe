> **SUPERSEDED** by CR-004 (docs/prismline/changes/CR-004-special-blocks.md) and ADR-0019/ADR-0020 (2026-11-25).

# Special Blocks: Design Proposal

> **PROPOSAL, NOT APPROVED.** Nothing in this document is enabled in gameplay. The frozen engine and contract **1.0.0** (ADR-0017), `RULES_VERSION '2.0'` and `BALANCE_VERSION '2.0'` are unchanged. 02 R01 ("no … special blocks in v1") and R03 ("later special blocks would need separately authorized semantics") remain in force until the owner approves a change request (`docs/prismline/changes/`, not yet filed) under 02 R14 and 07 gate discipline. All numbers below are starting proposals for simulation, not tuned values.

**Date:** 2026-11-24 · **Author:** planner (Opus) · **Inputs:** 02 R01–R14, 03 A–I, ADR-0014..0017, CONTRACT_V0.md (1.0.0).

---

## 1. Design principles (from comparable games)

A short web survey gave these principles. Sources are listed at the end; the principles are general and copy no specific mechanic.

| Principle | Observed in | Consequence for Prismline |
|---|---|---|
| **The look predicts the effect.** A special's shape or glyph tells you what it does (a striped candy's stripe direction is its blast direction). | Candy Crush striped/wrapped candies | Each special has a distinct **glyph and silhouette**, never colour alone. Prismline colour is cosmetic (ADR-0016), and colour-only coding would also fail colour-blind players. |
| **Specials ride on normal pieces and resolve through the normal clear.** A Point Puyo is garbage that pays a bonus when cleared; it does not add a new verb. | Puyo Puyo (point/hard puyo) | Specials are **attributes on ordinary bars**, triggered when the bar is removed. No new player commands. |
| **Qualitative differences beat stat tweaks** in accessible games, and rarity should be tiered. | Power-up design write-ups (Game Developer) | Three tiers: *common* (Spark), *advanced* (Beam, Nova, Magnet, Echo), *rare* (Guardian). |
| **A rare comeback tool adds tension without trivialising survival** when it is earned and visible. | Tetris Effect's Zone meter | Guardian is a **charge you earn** by clearing its bar, shown in the HUD, and spent automatically once. |
| **Combinations are a reward, but they must be bounded and teachable.** | Candy Crush special+special combos | Chains have a hard depth limit (2) and a fixed order. There are no pairwise combo tables. |
| **Introduce one thing at a time.** | General puzzle onboarding | A first-encounter card when a type first appears in the preview, and a staged rollout (§10). |

---

## 2. Shared model (applies to all six types)

### 2.1 Representation
- A special is an **optional attribute on a normal bar**: `special?: 'spark' | 'nova' | 'beam' | 'magnet' | 'echo' | 'guardian'`. The bar keeps its id, x, y, length and styleId, and all of R01–R04 apply to it unchanged (rigid, one cell high, partial support holds it, never split).
- A bar carries **at most one** special. A row carries **at most one** special.
- The locked preview (`RowDefinition.bars[i].special?`) shows the special. 02 R06 requires the preview to have "exact … geometry and appearance", so a special can never appear at insertion without having been previewed.
- **Opening board:** no specials. ADR-0015's fixed board is unchanged.
- **Removal is the only trigger.** A special activates when its bar is removed by a `RowsCleared` wave, or by another special's effect within the chain limit (§2.4). Sliding, falling, shifting up and insertion never activate anything.

### 2.2 Where effects run in the wave loop (proposed change to 02 R05/R09)

R09 steps 4 and 6 each run "gravity → detect → clear → repeat". The proposal inserts one **Effect Phase** after each wave:

```
loop:
  settle gravity to rest                       (R04, unchanged)
  rows := full rows at this stable state       (R05, unchanged)
  if rows empty: break
  WAVE k: remove all bars in rows; score R07   (unchanged)
  EFFECT PHASE k (new):
    triggered := specials on bars removed in wave k        (depth 1)
    resolve depth 1 on the post-wave snapshot (2.3)
    triggered := specials on bars removed by depth-1 effects (depth 2)
    resolve depth 2
    specials removed by depth-2 effects fizzle (no activation)
  (loop continues: gravity, detection, wave k+1)
```

- The **post-wave snapshot** is the board right after the wave's bars are removed, before any gravity tick. It is a fixed, deterministic snapshot (the board before the wave was stable), not a mid-tick state, so R05's ban on inspecting transient gravity states is respected. Effects never depend on frame rate or animation.
- Effects only **remove whole bars** (Nova, Beam) or **slide whole bars horizontally under R02 path rules** (Magnet). Neither can split, merge or lift a bar. A horizontal slide keeps the row's occupied-cell count (R03), and removal only lowers counts, so **an Effect Phase can never create a full row by itself**. New full rows can only come from the gravity that follows, exactly as R03 requires.
- Effect removals are **not** row clears: they do not increase `waveIndex`, `rowsClearedTotal` or `level`, and they earn no R07 points.
- **Termination:** each wave removes at least one row; the chain depth is bounded at 2; Magnet moves are bounded by the board width; gravity terminates (R04). The turn loop still terminates.

### 2.3 Resolution order inside one depth level
1. Collect the triggered specials and sort them by **bar id ascending**.
2. **Bookkeeping kinds** (Spark, Echo, Guardian) apply first, in id order. They do not touch the board.
3. **Removal kinds** (Nova, Beam): each computes its target set from the **same** snapshot at the start of this depth. Their **union** is removed simultaneously, as in R04's snapshot rule, so the order of overlapping blasts does not matter. A bar hit by two blasts is removed once and credited to the lowest-id source in events.
4. **Magnet** runs last, in id order, on the board after the removals. Moves are sequential because they interact; id order makes them deterministic.

### 2.4 Chains
- Depth 1 means removed by a row-clear wave; depth 2 means removed by a depth-1 effect. `maxChainDepth = 2` (balance parameter).
- A special removed by a depth-2 effect is removed **inert** and a `SpecialFizzled{reason:'DEPTH_LIMIT'}` event is emitted, so the player sees why it did nothing.
- A special whose effect finds no target fizzles with `reason:'NO_TARGET'` (it is still consumed).
- A special that is **moved** by a Magnet is not activated.

### 2.5 Scoring
- R07 `wavePoints` is **untouched**. Specials add a separate **bonus term**:
  `turnPoints = Σ wavePoints (R07) + Σ bonusPoints (specials)`.
- Every bonus is a multiple of 50, so contract F-03 (score is a multiple of 50 and at least 100 per cleared row) still holds.
- Each bonus is reported by a `BonusAwarded` event directly followed by its `ScoreChanged`, mirroring `RowsCleared → ScoreChanged`.
- **Mode separation (owner decision needed):** bonuses make scores incomparable with pure Classic. Proposal: ship specials as a separate mode, for example "Prism", with its own best score, so Classic keeps its rules and high scores.

### 2.6 Frequency and generation (preserves ADR-0014)
ADR-0014's "gaps then bars" construction, the 24-candidate sampling, the neutral ranking and the 60th-percentile pick stay **byte-for-byte the same**. The proposal adds one **decoration step after selection and before locking**:

```
if specialsEnabled(balanceVersion) and previewId >= specialsFromPreviewId:
  r  := uniformInt(1000)                       ; one draw, always
  if r < specialRowPermille:
    kind := weightedChoice(gated type weights)  ; skipped if every weight is gated to 0
    i    := uniformInt(eligible bar count)      ; bars of the selected row, ascending x
    attach kind to bar i
```

- The draws come from the **gameplay PRNG** (sfc32, ADR-0008), in a fixed order and count, so replays are reproducible. Effects themselves **never** use the PRNG; they are pure geometry.
- Under balance `'2.0'` no decoration draw happens, so every existing seeded replay stays byte-identical.
- **Ranking is special-blind:** candidates are ranked undecorated. Specials already on the board are simulated, because `playTurn` would include the Effect Phase. Effects only remove or slide bars horizontally, so they cannot raise the stack directly. They can still change cascades, and the 10k-seed study (§11) must measure any fairness drift.
- Gating is a deterministic function of state: Guardian weight is 0 while `guardianCharges = 1`, while a Guardian is on the board or in the preview, or before `guardianFromTurn`. Every type's weight is 0 while `specialsOnBoard ≥ maxSpecialsOnBoard`.

| Parameter (balance version, proposed `'2.1'`) | Start value |
|---|---|
| `specialsFromPreviewId` | 4 (the first three rows are plain) |
| `specialRowPermille` | 120 (about 1 row in 8) |
| Type weights: Spark / Beam / Nova / Magnet / Echo / Guardian | 40 / 18 / 12 / 12 / 14 / 4 |
| `maxSpecialsOnBoard` | 3 |
| `guardianFromTurn` | 30 |
| `maxChainDepth` | 2 |

---

## 3. Spark (common): bonus on clear

| Aspect | Specification |
|---|---|
| Purpose | A visible reward target that steers attention ("clear *that* row") without changing physics. It teaches the special pipeline at zero board risk. |
| Trigger | Its bar is removed by wave *k* (depth 1) or by an effect (depth 2). |
| Form | Attribute on a bar. Not on the opening board. Incoming rows only. |
| Frequency | Weight 40 of 100 within `specialRowPermille`. |
| Targets | None. |
| Gravity | None (bookkeeping kind). |
| Other specials | Can be chained into by Nova or Beam (depth 2) and still pays. Never causes a chain. |
| Order | Bookkeeping step of its depth, bar id ascending. |
| Scoring | `sparkBonus = 50 × min(waveIndex, 5)` with the multiplier of the wave in which it was removed (for depth 2, the wave whose Effect Phase removed it). So 50 to 250, always a multiple of 50. `BonusAwarded{source:'spark', blockId, waveIndex, points}`. |
| Game over | None. |
| Save/replay | `special:'spark'` on bars and preview segments. No other state. |
| Visual | Golden four-point starburst glyph on the bar's centre cell, with a soft gold rim. In the preview: the same glyph. |
| Sound / particles | Bright chime pitched up by wave multiplier; gold star burst plus a "+N" float on the bar's cells. |
| Risks | Low. Bonus share of the score could dominate if the rate is too high: cap target (§11). |
| Tests | Unit: bonus at waves 1–5+, depth 2 via Beam. Property: F-03 holds; the bonus is exactly 50·min(k,5) per Spark. Golden replay: one Spark wave. |

## 4. Nova (advanced): radial blast

| Aspect | Specification |
|---|---|
| Purpose | Break up a dense, untidy neighbourhood around a cleared row; a local relief valve. |
| Trigger | Its bar is removed by a wave or (depth 1 only) by a Beam or another Nova. |
| Form | Attribute. Not on the opening board. |
| Frequency | Weight 12. |
| Targets | Blast area = all cells within Chebyshev distance `novaRadius = 1` of the Nova bar's former footprint: rows y−1 and y+1, columns x−1 to x+length (clipped to the board). Row y is already empty because it was cleared. **Every bar with at least one footprint cell in the area is removed whole.** It is a set, so no tie-breaks are needed. Event order: removed ids ascending. |
| Gravity | Removal happens on the post-wave snapshot; normal gravity follows (§2.2). Bars that lose support fall as rigid bars. |
| Other specials | Specials inside the area activate at depth+1 (fizzle beyond depth 2). Overlapping Nova and Beam areas are unioned (§2.3). |
| Order | Removal step of its depth, union-simultaneous. |
| Scoring | No points for blasted bars (they are not row clears). Spark bars inside the area pay their own bonus. |
| Game over | Indirect only: it can empty upper cells before R08 is evaluated, which is allowed because R08 runs after all automatic resolution. |
| Save/replay | `special:'nova'`. Events `SpecialActivated`, `BarsBlasted{byBlockId, kind:'nova', areaCells, removedBarIds↑}`. |
| Visual | Six-point "nova" star with a radiating ring. On trigger: a circular shock ring centred on the bar's former footprint, sized to the exact 3-row area. |
| Sound / particles | Low thump plus shimmer; radial shards from each removed bar, emitted from the cells that existed. Cosmetic randomness never touches the gameplay PRNG (§9.4). |
| Risks | **High power with whole-bar removal:** one corner cell can delete a length-4 bar. Strong enough to flatten the board and make the generator's fairness ranking less meaningful. Mitigations: radius 1, weight 12, and the board cap. |
| Tests | Unit: area clipping at the edges; whole-bar removal through one corner cell; double-hit dedupe; rows y±1 only. Property: no partial bar ever remains; invariants R11 after every turn. Golden: Nova clearing a support so that a gravity cascade produces wave 2. |

## 5. Beam (advanced): vertical laser upward

| Aspect | Specification |
|---|---|
| Purpose | Lower a tall column: a readable "cut the tower" tool that directly answers top-row danger. |
| Trigger | Its bar is removed by a wave, or by an effect within the depth limit. |
| Form | Attribute. Not on the opening board. |
| Frequency | Weight 18. |
| Targets | Beam columns are the bar's centre cell(s): an odd length gives one column `x + (length−1)/2`; an even length gives two columns `x + length/2 − 1` and `x + length/2`. Lengths 1, 2, 3 and 4 therefore give widths 1, 2, 1 and 2. Range: rows y−1 up to y−`beamRange` (`beamRange = 4`), **upward only**. Every bar with a footprint cell in that band is removed whole. It is a set; event order is removed ids ascending. |
| Gravity | Removal on the post-wave snapshot; then normal gravity. Upward-only means nothing below loses support. |
| Other specials | Specials hit in the band activate at depth+1. Union with Nova (§2.3). |
| Order | Removal step of its depth. |
| Scoring | No points for removed bars; chained Sparks pay. |
| Game over | Indirect (can clear the upper rows before R08). |
| Save/replay | `special:'beam'`. Events `SpecialActivated`, `BarsBlasted{byBlockId, kind:'beam', columns, rowsFrom, rowsTo, removedBarIds↑}`. |
| Visual | Upward chevron glyph on the centre cell(s). Beam preview tint on the columns while the bar is on the board (optional hover). On trigger: a vertical light column of exactly the band's width and height. |
| Sound / particles | Rising "zap" sweep; sparks along the beam edges; each removed bar dissolves upward. |
| Risks | Medium. Removing a long bar through one column can leave big overhangs; partial support (R04) keeps the rest stable. Deep stacks could become trivial if `beamRange` is too large. |
| Tests | Unit: widths 1/2/1/2; range clipping at y=0; nothing at or below row y removed; a long bar removed through one cell. Property: the removed set equals an independent brute-force band scan. Golden: Beam clearing the top rows before the R08 check. |

## 6. Magnet (advanced): horizontal pull

| Aspect | Specification |
|---|---|
| Purpose | Reshape the gaps of the row that is about to fall into the cleared space, so landings line up. A planning tool rather than a removal tool. |
| Trigger | Its bar is removed by a wave, or by an effect within the depth limit. |
| Form | Attribute. Not on the opening board. |
| Frequency | Weight 12. |
| Targets | Anchor column `a = x + floor((length−1)/2)`. Target row = the **nearest non-empty row above** the Magnet's former row y (rows cleared in the same wave are skipped). In that row the bars **compact toward `a`**. Bars left of `a` are processed right to left and each slides right as far as the R02 path rule allows, stopping before `a` is passed. Bars right of `a` are processed left to right and slide left the same way. A bar covering `a` does not move. Every move is a legal R02 slide, with an empty swept path and in bounds. |
| Gravity | Moves happen on the board after the depth's removals; then normal gravity. The row's occupied count is conserved (R03), so the pull itself never completes a row; gravity may. |
| Other specials | Moved specials are not activated. Two Magnets in one depth run in bar id order, the second on the board left by the first. |
| Order | Last step of its depth (§2.3). |
| Scoring | None directly. |
| Game over | Indirect only. |
| Save/replay | `special:'magnet'`. Events `SpecialActivated`, `BarsPulled{byBlockId, row, anchorX, moves:[{blockId, fromX, toX}]}` (moves in processing order; `NO_TARGET` fizzle if nothing can move). |
| Visual | Horseshoe glyph. On trigger: arcs from the anchor to each moved bar; bars slide with the same easing as player slides. |
| Sound / particles | Rising hum then a "clack" per bar; small arc sparks. |
| Risks | **Readability:** the outcome depends on which row is "above" after a multi-row wave. **Value:** a pull can also move a bar *away* from a useful gap. It needs the strongest tutorial and playtest evidence. |
| Tests | Unit: compaction both sides; skipping cleared rows; blocked paths; a bar on the anchor stays; empty target row gives NO_TARGET. Property: the row count is conserved; every move is in `legalTargets` of the pre-move board. Golden: a pull leading to a gravity-completed wave. |

## 7. Echo (advanced): later waves pay more

| Aspect | Specification |
|---|---|
| Purpose | Reward setting up cascades, which R07 already values, and make the cascade itself the goal. |
| Trigger | Its bar is removed by wave *k* or by an effect within the depth limit. |
| Form | Attribute. Not on the opening board. |
| Frequency | Weight 14. |
| Targets | None. It arms the **rest of this turn**: `echoStacks += 1` (cap `echoMaxStacks = 2`). |
| Gravity | None. |
| Other specials | Can be chained into. Does not amplify Spark (no compounding). |
| Order | Bookkeeping step. It affects waves k+1, k+2, … in the same turn, across the insertion boundary, because `waveIndex` does not reset (R07). The wave that removed it is **not** amplified. |
| Scoring | For each later wave j in the turn: `echoBonus_j = 100 × rowsInWave_j × echoStacks`. Reported as `BonusAwarded{source:'echo', waveIndex:j, points}` after that wave's `ScoreChanged`. R07 is unchanged. |
| Game over | None. |
| Save/replay | `special:'echo'`. `echoStacks` is **turn-local** and not persisted, because a turn is atomic (contract §2: no in-between phase). Event `EchoArmed{blockId, stacks}`. |
| Visual | Concentric-rings glyph. On trigger: rings expand from the bar; while armed, a ring badge pulses on the wave counter. Each amplified wave re-emits the rings. |
| Sound / particles | A delayed repeat (an audible echo) of the clear sound; ring particles. |
| Risks | **Low value and low readability.** Cascades may be rare, so it often pays nothing, and the bonus is invisible until the next wave. The 10k-seed study must show how often it pays. |
| Tests | Unit: no bonus on its own wave; stacks capped at 2; bonus crosses insertion; expires at turn end. Property: the bonus equals the formula over the transcript. Golden: a two-wave cascade with Echo in wave 1. |

## 8. Guardian (rare): one saved loss

| Aspect | Specification |
|---|---|
| Purpose | A rare, earned second chance that softens a sudden loss without removing it as a threat. |
| Trigger | Its bar is removed by a wave, or by an effect within the depth limit. This **grants a charge**: `guardianCharges := 1`. If the run already holds a charge, it pays `guardianOverflowBonus = 500` instead (gating makes this rare). |
| Form | Attribute. Not on the opening board. |
| Frequency | Weight 4, gated (§2.6): not before turn 30; not while a charge is held or another Guardian is on the board or in the preview. |
| Spending (new R08 step) | At R09 step 8, after **all** post-insertion gravity, waves and Effect Phases: if any bar occupies y=0 **and** `guardianCharges = 1`, the charge is consumed and **every bar with a cell in row 0 is removed whole**. This happens once per run per charge, automatically, and the player cannot decline it. Then the loss check is repeated: row 0 is now empty, so the run continues to step 9 (preview and deadlock). |
| Why no further resolution | Removing row-0 bars cannot unsupport anything (nothing is above row 0), cannot fill a row, and cannot move bars. The board is immediately a valid READY state (R11), so no gravity or waves are needed and no recursion is possible. |
| Gravity / other specials | Specials on the removed row-0 bars **fizzle** (`reason:'GUARDIAN'`). Activating them would reopen resolution after the loss check. |
| Scoring | No points for the shield break. Only the overflow bonus can pay. |
| Game over | Without a charge, R08 is unchanged (`TOP_ROW_OCCUPIED`). With a charge, the loss is prevented once. This is a **rules change to R08** (rulesVersion bump). |
| Save/replay | New persisted state field `guardianCharges: 0 \| 1`. Events `GuardianCharged{blockId}` (Effect Phase) and `GuardianSpent{removedBarIds↑}` (after `LevelChanged`, before `PreviewLocked`). |
| Visual | Shield glyph. HUD shield icon while charged. On spend: a translucent dome over row 0, then it cracks and breaks, taking the row-0 bars with it. |
| Sound / particles | A deep resonant hum on charge; glass crack then shatter on spend; dome shards. |
| Risks | Can make the last turns feel unearned, or tempt players to play recklessly. It interacts with fairness metrics: loss timing distributions shift. Rarity and the turn-30 gate are the main levers. |
| Tests | Unit: charge from a wave or an effect; overflow bonus; spend only after all resolution; a turn that is safe anyway does not consume the charge; row-0 specials fizzle; spent state validates as READY; a second loss without a charge ends the game. Property: `guardianCharges ∈ {0,1}`; there is never a GAME_OVER while charged. Golden: a save, then a later real loss. |

---

## 9. Cross-cutting

### 9.1 Change request outline (to file as `docs/prismline/changes/CR-002-special-blocks.md` if approved)
| Item | Change |
|---|---|
| Spec | 02 R01 (allow special attributes), R05/R09 (Effect Phase after each wave), R07 (bonus term beside the unchanged wave formula), R08 (Guardian step), R13 note. 03 C/D (decoration step; parameters). |
| Versions | `RULES_VERSION '2.1'`, `BALANCE_VERSION '2.1'`, `SCHEMA_VERSION 2`. The engine keeps **full support for `'2.0'`** (Classic), selected at NewRun, so every 1.0.0 replay stays valid and byte-identical. |
| Contract | **2.0.0 (breaking):** `validateGameState` checks exact fields, so a new state field (`guardianCharges`) and a new bar field break 1.0.0 validators. The transcript grammar also gains event types. A 1.1.0 is not honest under ADR-0004 semantics. |
| Records | ADR for each owner decision (mode separation, chosen types, parameters); CHANGELOG; errata if 02 text needs clarification. |
| Gates | 02 R14: update golden tests and re-run the affected gates (engine and contract gates, plus the UI gate for the new visuals). |

### 9.2 State and event additions (2.0.0)
- `Bar.special?: SpecialKind`; `RowDefinition.bars[i].special?`. Absent means none. Canonical JSON already omits absent keys; `undefined` stays forbidden.
- `GameState.guardianCharges: 0 | 1` (always present under schema 2).
- Events: `SpecialActivated{blockId, kind, depth, waveIndex, byBlockId|null}`, `BarsBlasted`, `BarsPulled`, `BonusAwarded{source, blockId, waveIndex, points}` (always followed by `ScoreChanged`), `EchoArmed`, `GuardianCharged`, `GuardianSpent`, `SpecialFizzled{blockId, kind, reason:'DEPTH_LIMIT'|'NO_TARGET'|'GUARDIAN'}`.
- Grammar: each `RowsCleared, ScoreChanged` may be followed by an **effect block** `(SpecialActivated | BarsBlasted | BarsPulled | BonusAwarded ScoreChanged | EchoArmed | GuardianCharged | SpecialFizzled)*`, ordered by depth and then by §2.3. A wave's Echo bonus follows its `ScoreChanged`. `GuardianSpent` goes between `[LevelChanged]` and `(GameEnded | PreviewLocked …)`. F-01 is extended: a wave follows a `BarsFell` since the action, the insertion or the previous **effect block**.
- Validators stay total and structural. Physics correctness is proven by golden replays, as today.

### 9.3 Determinism
- Effects use no randomness. All targeting is set geometry or id order (§2.3).
- The decoration step makes a fixed number of draws per locked preview, and none under `'2.0'`.
- Ranking simulations run the same `playTurn`, including Effect Phases, on copies, as ADR-0014 requires.
- `stateChecksum` and the replay format are unchanged in shape. New golden replays are recorded for `'2.1'`.

### 9.4 Cosmetic effects
Particles and sound variation must never read or advance the gameplay PRNG (02 R10). There is no cosmetic PRNG today (ADR-0016). Proposal: the renderer derives particle variation from a hash of `(runId, turn, sequence)`. This is deterministic for screenshot tests and fully outside the engine. Skipping or speeding animation never changes outcomes (R09 step 10).

### 9.5 UI discoverability
- **Preview-first:** every special is visible in the locked preview one turn before it enters the board.
- **First-encounter card:** the first time a type appears in a preview, a dismissible card shows its glyph, one sentence ("Clears bars above it when its row clears") and a 2-second loop. Seen-state is a per-device preference, not game state.
- **Glossary** in the pause menu; long-press or hover on a special bar shows its target area (Nova ring, Beam band, Magnet target row) computed by the engine's pure targeting helpers, never re-implemented in the UI.
- **Tutorial (Gate 5):** fixture-preview scripted lessons (`previewSource:'fixture'`) for each enabled type.
- **Accessibility:** distinct glyph silhouettes; no colour-only meaning; reduced-motion variants keep the glyph and target outline while dropping particles.
- Playwright gate (CLAUDE.md): screenshots of every glyph at mobile and desktop sizes, effect playback, and the console clean.

---

## 10. Recommendation: implement Spark and Beam first

| Criterion | Spark | Beam | Why not the others first |
|---|---|---|---|
| Simplicity | Bookkeeping only; no board change | One band, set removal, upward only | Nova's area plus whole-bar rule is broader; Magnet's ordered moves are the most complex |
| Determinism | Trivial | Pure set geometry; no ordering subtleties | Magnet is order-sensitive |
| Readability | "Gold = bonus" | "Laser goes up" is predictable from the glyph | Magnet and Echo outcomes are hard to predict; Echo's value is invisible |
| Balance risk | Score only; no survival effect | Bounded by `beamRange` and width ≤ 2 | Nova can flatten neighbourhoods; Guardian changes R08 and loss metrics |
| Fit with occupancy clearing | Rides on normal row clears | Removes whole bars, then normal gravity completes rows (consistent with R03) | All fit, but Guardian adds a new loss path |

**Together they build all the shared infrastructure**: the attribute and preview display, the decoration step, `BonusAwarded`, the Effect Phase, chain depth and fizzle events, and the contract 2.0.0 migration. Each later type is then an incremental, mostly local addition. Suggested order after that: Echo (score-only, cheap), Nova, Guardian (needs its own R08 decision), and Magnet last (needs the most playtesting).

A Spark-only first release would still need contract 2.0.0 (new bar field) and a balance bump, but **no** rules change to R05/R08 beyond allowing the attribute and the bonus term. This is the lowest-risk way to validate the pipeline if the owner prefers a smaller first step.

---

## 11. Release evidence required (all types)

| Layer | Required |
|---|---|
| Unit | Per-type tests listed in §§3–8; Effect Phase ordering (§2.3); chain depth and fizzles; decoration draw count and gating. |
| Property (fast-check style) | R11 invariants after every turn with specials; no full row created by an Effect Phase alone; no partial bars; F-03; score = Σ R07 + Σ bonus recomputed from the transcript; turn termination. |
| Golden replays | One normative fixture-preview replay per type, plus combined Nova→Spark and Beam→Nova (depth 2) and a depth-limit fizzle; all `'2.0'` replays byte-identical; save/restore before every step. |
| 10k-seed simulation | For random, greedy and bounded-lookahead policies, compared with the `'2.0'` baseline: realised special rate per type; activation rate (specials removed before the run ends); bonus share of the total score (target ≤ 15% median); run-length p10/p50/p90 change (target within ±15% except Guardian); stack-height distribution; cascade rate; chain depth and fizzle rates; Guardian charge and save rate and turns survived after a save; generator fairness drift (survivable-choice counts for the chosen preview); generator timing on a mobile profile. |
| Human | At least 10 sessions: "I understood what the special did", "I could predict its targets", "the loss felt fair". |

---

## Sources (principles only)
- [Candy Crush Friends: creating special candies and using combinations (King)](https://community.king.com/en/candy-crush-friends-saga/kb/articles/315-creating-special-candies-and-using-combinations)
- [Candy Crush Saga Wiki: Candy](https://candycrush.fandom.com/wiki/Candy)
- [Puyo Nexus: Types of Puyo](https://puyonexus.com/wiki/Types%20of%20Puyo)
- [Puyo Nexus: Basic rules](https://puyonexus.com/wiki/Basic_rules)
- [How the Zone mechanic works in Tetris Effect: Connected (Prima Games)](https://primagames.com/?p=44196)
- [Tetris Effect beginner's community guide](https://www.tetriseffect.game/beginners-community-guide/)
- [Game Developer: power-ups in Lovers in a Dangerous Spacetime](https://gamedeveloper.com/design/game-design-deep-dive-power-ups-in-i-lovers-in-a-dangerous-spacetime-i-)
- [Game Developer: how hidden rarity balances a game](https://www.gamedeveloper.com/design/game-design-deep-dive-spy-fight-how-hidden-rarity-balances-a-game)
- [Game Developer: the four stages of puzzle game mastery](https://gamedeveloper.com/design/the-four-stages-of-puzzle-game-mastery)

Block Blast, Two Dots and Woodoku were not researched individually in this pass; no claims are made about them.
