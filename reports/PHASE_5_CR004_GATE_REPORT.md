# Gate 5 addendum — CR-004 special blocks (engine and UI)

- **Date:** 2026-11-30.
- **Responsible agents:** Claude (orchestrator, engine, and UI from round g5r15 on, per ADR-0022), with fresh Opus adversarial reviewers.
- **Commits:**
  - engine and records: `claude/cr004-specials` @ `6be9ad5`
  - UI: `codex/gate5-visuals` @ `047021b` (it includes the engine)
- **Environment:** Windows 11, Node, Chromium (Playwright), Vite 8, Phaser 4.2.1.
- **Scope:** ten special blocks (ADR-0019), fast unlocks and permanent progression (ADR-0020), WU9 tuning (ADR-0021, ADR-0023), balance '2.2' signed off (ADR-0024), and the UI/VFX for every type up to round g5r15.

## Evidence
| Check | Result |
|---|---|
| Engine and contract: `npm run test:coverage` | 996 tests pass (main checkout), 100 % lines, branches, functions and statements. The implementer's run on the UI branch: 1037 tests. |
| Typecheck, lint, format, build | clean / OK |
| Golden replays (CR-004 §11.3 + amendments) | 22 CR-004 goldens, including `drill-bore-up`, `beam-fallback` and `drill-fallback`. Existing physics unchanged. |
| WU9 simulation (`reports/CR004_WU9_REPORT.md`) | All §11.4 targets pass. 0 validity failures. Owner sign-off: ADR-0024. |
| Engine review (ADR-0023, `b454161`) | Opus adversarial reviewer: PASS, 0 blockers |
| UI unit tests (`npx vitest run apps/web`) | 84/84 pass |
| Playwright `specials.spec.ts`, desktop and phone, Chromium, 1 worker | Per-kind replays incl. the 3 directional/fallback goldens: pass. NEXT glyphs, reduced motion and Player Level: pass. |
| UI review g5r15 (`047021b`) | Opus adversarial reviewer, including strips `test-results/screenshots/{desktop,phone}-glass-special-*-frames.png`: PASS, 0 blockers |
| **B9 live fps ≥ 55** (`special-performance.spec.ts`) | **NOT CERTIFIABLE on this machine.** Run-to-run noise is large: comet, whose code is unchanged, measured 60.0 and then 45.2. Spark and surge are under 55 in every run, including the baseline without g5r15. The reviewer found no per-frame cost regression. Moved to Gate 6, real devices. |

## Remaining risks and follow-ups
1. B9: measure on real devices or an idle CI. Consider gating on p95 frame time instead of the mean.
2. No 320×568 evidence yet for the compact encounter card or the new effects (code-reviewed only).
3. The Drill bore-up reads small at phone size (a one-cell travel in the golden).
4. Validator: tie `targetBarIds` to `[fallback]`. Oracle: check `area.fallback`. UI: resolve `area.fallback` rather than `targets[0]`.
5. Gate 6 items unchanged: real devices, human sessions, assistive technology.

**Owner verdict:** _pending_ (APPROVED | REWORK | BLOCKED). If APPROVED, `claude/cr004-specials` and `codex/gate5-visuals` merge into `main`.
