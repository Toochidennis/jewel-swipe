# 08 — VERIFY / FAIL / RESEARCH / FIX / REBUILD PROTOCOL
This procedure is binding on **Claude and Codex**, on every phase, for every bug or failed acceptance criterion.

## Status definitions
- **PASS:** Test or criterion was **actually executed**, expected result observed, evidence retained, and no conflicting failure exists. A PASS for local tests is not a PASS for real devices.
- **FAIL:** Executed test produced an incorrect or inconsistent result, or independent inspection discovered noncompliance. Record a reproducible input/seed/state when possible.
- **BLOCKED:** Cannot perform required verification due to unavailable device, permission, integration, source material, build environment or unresolved specification; do not mark PASSED.
- **NOT RUN:** Test has not been executed. For mandatory gates, NOT RUN blocks progression.
- **N/A:** Only with documented reason and owner approval; never apply N/A simply to bypass a hard test.

## Required failure loop (NO EXCEPTIONS)
1. **Freeze the phase.** Do not start the next phase or unrelated aesthetics work.
2. **Capture evidence.** Error, stack trace, screenshot/video when helpful, smallest affected board fixture, seed, command list, exact browser/OS/build/commit.
3. **Classify the failure:** rule/spec, engine algorithm, event/contract, renderer/input, device compatibility, data migration, performance, accessibility or asset/IP.
4. **Reproduce deterministically:** create a minimal failing unit or browser test. If nondeterministic, record timing/device and isolate causes.
5. **Investigate the root cause.** Inspect affected code, event order, prior successful states, git diff and official version-specific documentation. Research externally if necessary, record URLs and dates. Cross-check upstream API with **pinned Phaser version**, never assume Phaser 3 snippets apply to 4.
6. **Propose correction:** smallest safe fix or justified subsystem rebuild; for gameplay behavior, compare against canonical v2 rules first. If spec must change, submit a change request rather than making silent edits.
7. **Fix/rebuild within owned files.** Do not quietly modify the other agent's module. A cross-owner defect requires a reproducible issue/handoff.
8. **Verify locally:** rerun the failing test and all adjacent/regression tests, then typecheck, lint and build. For UI defects, verify required sizes and interactions; for game bugs, replay affected seeds and check invariants.
9. **Verify integration:** rerun any impacted earlier-phase gates and browser checks. Compare engine state with presented board. Capture PASS logs/screenshots.
10. **Update reports:** record root cause, fix commit, changed tests, exact commands and results. Request owner gate review only once ALL mandatory requirements pass.
11. **If still failing:** repeat steps 2–10, updating hypothesis and evidence. Never report 'solved' without proof.

## Prohibited workarounds
- Commenting out/bypassing a failing test; loosening expected results to match a bug; excluding failing seeds or devices; hiding console errors; replacing real tests with confident prose; copying mismatched external code without verification; rendering a false visual move instead of fixing engine state; adding automatic retries that quietly commit two turns.

## Research hierarchy for failures
1. Canonical v2 spec and approved change register.
2. Minimal reproducible source code / logs / test fixture in the repository.
3. Exact library source or official docs at pinned version.
4. Maintainer issue trackers/release notes; credible independent resources when necessary.
5. Proposed experiment comparing hypotheses.
Record whether a conclusion is **tested**, **documented**, or merely **hypothesized**. Research does not replace tests.

## Severity and closure
- **P0 STOP:** wrong game state, duplicate turn, corrupt save, off-board collision, broken preview, crashes, clipped essential controls, inaccessible core controls, unlicensed launch assets or invalid gate evidence. No next phase.
- **P1 REQUIRED:** major animation desync, recurring device failures, long stalls, serious UX confusion, incorrect audio state. Resolve before affected gate.
- **P2 BACKLOG:** minor decorative variations without gameplay effect. May be deferred **only** if gate's rubric and required criteria still pass and owner explicitly accepts.

## Mandatory verification command slots
Only report a command as executed if run. Project scripts should include:
- `npm ci`
- `npm run typecheck`
- `npm run lint`
- `npm run test` (Vitest)
- `npm run test:property` (fast-check suite, may be part of Vitest)
- `npm run test:e2e` (Playwright, at relevant phases)
- `npm run build`
- `npm run test:replay` (golden fixtures)
- `npm run simulate:seeds` (≥10,000 at specified gate)
Do not falsely state these exist or succeeded before agents create/execute them. The exact script definitions go in the repo's `package.json`, and CI captures artifacts.

## If a test is impossible to execute now
Mark `BLOCKED`, give the precise missing prerequisite and how to unblock. Work on isolated in-phase research and fixtures if useful, but DO NOT request gate PASS or advance. If the blocked check belongs to a **later** gate, it is not a blocker for an earlier one; disclose it as scheduled future verification rather than pretending complete.

## Change control
Every approved change to rules or scoring requires: change ID, old/new behavior, rationale/evidence, affected versions/state schema, migration considerations, updated canonical docs, new regression fixtures and reapproval of affected phases.
