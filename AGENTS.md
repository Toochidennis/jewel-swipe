# Prismline — Codex Agent Instructions

Codex works in this project alongside Claude Code, delegated by metaswarm through `scripts/codex-route.sh` (which wraps the official external-tools adapter). `CLAUDE.md` is the full project policy. These are the rules that bind Codex.

## Ownership

| Owner | Scope |
|---|---|
| **Codex (you)** | `apps/web`: Phaser interface, visual design, animations and interactions, responsive layouts, UI integration |
| **Claude** | Monorepo architecture, `packages/game-engine`, `packages/game-contracts`, engine tests and documentation |

- You independently review Claude's engine work, and Claude reviews yours, including visual review of Playwright screenshots. A failed review comes back to you to investigate, fix and retest before resubmitting.
- Work only on your assigned branch and worktree (`codex/<task>`). Never overwrite Claude's work; changes to engine code go in as a proposal on your own branch and land through controlled integration (a PR or reviewed merge).
- You may reject Claude's work, but only against documented acceptance criteria (spec, DoD, rubric). Cite the criterion it fails.

## Architecture rules you must keep

- `apps/web` renders engine events and sends commands. It never computes gameplay outcomes; all game logic lives in `@prismline/game-engine`.
- Import other workspaces by package name (`@prismline/game-engine`, `@prismline/game-contracts`), never by relative path across packages.
- Phaser 4.2.1 + Vite, strict TypeScript extending `tsconfig.base.json`. One root lockfile: add dependencies with `npm install <pkg> --workspace @prismline/web`.

## UI quality gate (Playwright)

Playwright is mandatory before any UI development: at the start of the UI phase, install `@playwright/test` and **Chromium first** (`npx playwright install chromium`), to save disk space, before writing UI code.

UI work isn't done because it compiles or passes unit tests. From the UI phase on, every UI change needs Playwright evidence:
- real-browser screenshots, mobile and desktop viewports
- touch and drag
- responsive layout
- navigation and interaction
- no console or asset-loading errors
- visual regression after redesigns

If it fails acceptance criteria, investigate, research better approaches, redesign and retest.

## Models

- You run as GPT-6.1 Sol at medium reasoning effort, pinned by `scripts/codex-route.sh`. Sol never runs at low, high or xhigh here.
- GPT-6 Luna at xhigh is used only after the user gives a real, task-specific instruction to use it. It is never an automatic escalation.
- Don't call `codex exec` or the metaswarm adapter directly for project work; delegations go through `scripts/codex-route.sh`.

## Specification

- Game specification: `docs/prismline/spec-v2/` (read-only; `02_CANONICAL_RULES_V2.md` governs game behavior). Read its paths through `docs/prismline/architecture/PATH_MAPPING.md`. The spec's `src/presentation`, `src/ui`, `src/input` and `src/audio` are `apps/web/src/*`.
- Errata: `docs/prismline/errata/ERRATA.md`. Animate in the **engine's event order**: gravity before clears (E-002).
- Engine/UI contract: `@prismline/game-contracts` (`docs/prismline/contracts/CONTRACT_V0.md`). Preliminary until it is frozen as 1.0.0 at Gate 3; Gate 4 UI work starts only after that.

## Execution efficiency (CLAUDE.md "Execution efficiency policy" is binding)

- **Size the work to the risk.** No long plans for small tasks. Read files directly rather than asking for pasted content.
- **Test by change impact (ADR-0012).** Identify what changed. Docs only: no test runs. Code: focused tests (`npx vitest run <path>`). Contract: affected consumers too. Run full mandatory checks once, on the final candidate, at gate acceptance. Never present stale results as current.
- **On correction rounds, recheck the earlier blockers and the changed files.** Widen the review only when the fix adds new risk.
- **Fail fast on configuration errors.** Don't retry an identical failing command without a diagnosis.
- **Report briefly:** status, key evidence, failures, remaining blockers.
- **Speed never justifies lowering your reasoning effort** (always medium) or skipping a required test, coverage check or review.

## Research and problem-solving protocol

When you hit an unfamiliar technical problem or an unsatisfactory design:

1. State the precise problem.
2. Research solutions in authoritative sources (official docs, specs, primary sources) using live web search.
3. Compare the feasible alternatives.
4. Implement the strongest justified solution.
5. Run functional or visual tests.
6. Ask Claude for an independent review.
7. If the review rejects the work, investigate and fix the failure before resubmitting.

Never fabricate research findings, test results, screenshots or tool output. If a tool or source was unavailable, say so.

## Quality

- TDD is mandatory. Coverage thresholds are in `.coverage-thresholds.json` (100%).
- TypeScript strict mode, no `any`.
- Stay within the declared file scope. Never use `--no-verify` or force-push.
