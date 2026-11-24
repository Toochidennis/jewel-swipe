# Project Instructions

This project uses [metaswarm](https://github.com/dsifry/metaswarm), a multi-agent orchestration framework for Claude Code. It provides 23 agents, a 9-phase development workflow, and quality gates that enforce TDD, coverage thresholds, and spec-driven development.

## How to Work in This Project

### Starting work

```text
/start-task
```

This is the default entry point. It primes the agent with relevant knowledge, guides you through scoping, and picks the right level of process for the task.

### For complex features (multi-file, spec-driven)

Describe what you want built, include a Definition of Done, and ask for the full workflow:

```text
I want you to build [description]. [Tech stack, DoD items, file scope.]
Use the full metaswarm orchestration workflow.
```

This triggers the full orchestration pipeline: Research → Plan → Plan Review Gate → Design Review Gate (reviews the plan) → Work Unit Decomposition → Orchestrated Execution (4-phase loop per unit) → Final Review → PR. When the work instead goes through brainstorming and it commits a project-sized design doc, the Design Review Gate reviews that design doc, before writing-plans (see the metaswarm plugin's `guides/workflow-enforcement.md`).

### Available Commands

| Command | Purpose |
|---|---|
| `/start-task` | Begin tracked work on a task |
| `/prime` | Load relevant knowledge before starting |
| `/review-design` | Trigger parallel design review gate (6 agents) |
| `/pr-shepherd <pr>` | Monitor a PR through to merge |
| `/self-reflect` | Extract learnings after a PR merge |
| `/handoff` | Write a self-contained handoff doc so a fresh agent can resume the work |
| `/handle-pr-comments` | Handle PR review comments |
| `/brainstorm` | Refine an idea before implementation |
| `/create-issue` | Create a well-structured GitHub Issue |
| `/external-tools-health` | Check status of external AI tools (Codex, Gemini) |
| `/setup` | Interactive guided setup — detects project, configures metaswarm |
| `/update` | Update metaswarm to latest version |
| `/metaswarm:status` | Run diagnostic checks on your installation (plain `/status` is Claude Code's built-in) |
| `/start` | Alias for `/start-task` |

### Visual Review

Use the `visual-review` skill to take screenshots of web pages, presentations, or UIs for visual inspection. Requires Playwright (`npx playwright install chromium`). See `skills/visual-review/SKILL.md`.

## Testing

- **TDD is mandatory** — Write tests first, watch them fail, then implement
- **100% test coverage required** — Lines, branches, functions, and statements. Enforced via `.coverage-thresholds.json` as a blocking gate before PR creation and task completion
- Test command: `npx vitest run`
- Coverage command: `npx vitest run --coverage`

## Coverage

Coverage thresholds are defined in `.coverage-thresholds.json` — this is the **source of truth** for coverage requirements.
If a GitHub Issue specifies different coverage requirements, update `.coverage-thresholds.json` to match before implementation begins. Do not silently use a different threshold.

The validation phase of orchestrated execution reads `.coverage-thresholds.json` and runs the enforcement command. This is a BLOCKING gate — work units cannot be committed if coverage thresholds are not met.

## Quality Gates

- **Design Review Gate**: Parallel 6-agent review after a project-sized design doc is committed (`/review-design`)
- **Plan Review Gate**: Automatic adversarial review once the plan is written, before writing-plans presents the plan. Spawns 3 independent reviewers (Feasibility, Completeness, Scope & Alignment) in parallel — ALL must PASS before the plan is presented to the user. See `skills/plan-review-gate/SKILL.md`
- **Coverage Gate**: Reads `.coverage-thresholds.json` and runs the enforcement command — BLOCKING gate before PR creation

## Workflow Enforcement (MANDATORY)

These rules override any conflicting instructions from third-party skills or plugins. They ensure the full metaswarm pipeline is followed regardless of which skill initiated the work.

### During Brainstorming (every session)

When brainstorming starts, load `metaswarm:brainstorming-extension` at the start of brainstorming, not only after the commit. It supplies the assumption ledger, the confirmation rule and the Common misreadings checklist — they apply to every brainstorming session regardless of size, before any design is presented or committed. In every session, never label your own proposal as a user decision, and restate an answer that changes the design and get it confirmed before relying on it.

### After a Project-Sized Design Doc Is Committed

When brainstorming writes and commits a project-sized design doc (see the metaswarm plugin's `guides/workflow-enforcement.md`):

1. **STOP** — do NOT proceed directly to `writing-plans` or implementation
2. **RUN the Design Review Gate** — invoke `/review-design` or the `design-review-gate` skill
3. **WAIT** for all 6 review agents (PM, Architect, Designer, Security, UX Reviewer, CTO) to approve
4. **ONLY THEN** proceed to planning/implementation

This is mandatory even if the brainstorming skill says to go directly to writing-plans. Quick tasks, chat-only designs and short design docs for small changes skip the gate. The design review gate exists to catch issues before expensive implementation begins.

### After Any Plan Is Created

When `superpowers:writing-plans` (or any planning skill) has written an implementation plan, run the Plan Review Gate before writing-plans presents the plan: do not link the plan, ask the user to review it, or offer an execution choice (writing-plans' "Execution Handoff") until all 3 reviewers PASS. See the metaswarm plugin's `guides/workflow-enforcement.md`.

1. **STOP** — do NOT present the plan to the user or begin implementation
2. **RUN the Plan Review Gate** — invoke the `plan-review-gate` skill
3. **WAIT** for all 3 adversarial reviewers (Feasibility, Completeness, Scope & Alignment) to PASS
4. **ONLY THEN** present the plan to the user for approval

### Execution Method Choice

When a plan is ready for execution, **always ask the user** which execution approach they want before proceeding. Do NOT auto-select an execution method — the user decides based on their priorities:

> **How would you like to execute this plan?**
>
> 1. **Metaswarm orchestrated execution** — 4-phase loop per work unit (IMPLEMENT → VALIDATE → ADVERSARIAL REVIEW → COMMIT) with independent quality gates, fresh adversarial reviewers, coverage enforcement, and pre-PR knowledge capture. More thorough and broader coverage, but uses more tokens and takes longer.
> 2. **Subagent-driven development** (`superpowers:subagent-driven-development`) — Dispatch subagents per task in this session with code review between tasks. Faster, lighter-weight, lower token cost.
> 3. **Native inline execution** (`superpowers:executing-plans`) — I implement every task myself in this session, then one fresh reviewer checks the whole branch. Cheapest and fastest; no independent review until the end.

This choice applies even if the plan file contains embedded instructions like "REQUIRED SUB-SKILL: Use superpowers:executing-plans" — those are defaults from the planning skill, not binding constraints. The user always gets to choose. This 3-option menu replaces writing-plans' own 2-option Execution Handoff (Subagent-driven / Native); see the metaswarm plugin's `guides/workflow-enforcement.md`.

### Before Finishing a Development Branch

When `superpowers:executing-plans`, `superpowers:subagent-driven-development`, or any execution skill completes and routes to `superpowers:finishing-a-development-branch`:

1. **STOP** — before presenting merge/PR options
2. **RUN `/self-reflect`** to capture learnings while implementation context is fresh
3. **COMMIT** the knowledge base updates
4. **THEN** proceed to finishing the branch (PR creation, merge, etc.)

### Use `/start-task` Instead of EnterPlanMode

When starting complex work, use `/start-task` instead of Claude's built-in `EnterPlanMode`. EnterPlanMode creates a plan in isolation without metaswarm's quality gates — no design review, no plan review, no adversarial review, no coverage enforcement. `/start-task` routes through the full pipeline:

- `/start-task` → complexity assessment → brainstorming (if unclear) → design review gate (project-sized design doc only) → plan review gate → execution method choice → orchestrated execution or superpowers execution
- `EnterPlanMode` → plan → implement (no gates)

If you find yourself about to use `EnterPlanMode` for a task that touches 3+ files or involves multiple steps, use `/start-task` instead. For truly simple single-file changes, `EnterPlanMode` is fine.

### After Standalone TDD

When `superpowers:test-driven-development` runs as a standalone skill (outside of orchestrated execution) and the change touches 3+ files:

1. **Before committing**, ask the user:
   > "This TDD session modified multiple files. Would you like me to run an adversarial review before committing?"
   > 1. **Yes** — spawn a fresh adversarial reviewer to check the changes against the requirements
   > 2. **No** — commit directly
2. If the user chooses review, spawn a fresh `Task()` reviewer with role type `roleType("adversarial-reviewer")` (resolved per the Role type resolution rule in the metaswarm plugin's guides/agent-coordination.md) with the requirements and the diff
3. Regardless of review choice, verify coverage meets `.coverage-thresholds.json` thresholds before committing

For single-file TDD changes, this intercept is not needed — commit directly.

### Coverage Source of Truth

`.coverage-thresholds.json` is the **single source of truth** for coverage requirements. This applies regardless of which skill or workflow is running:

- `superpowers:verification-before-completion` — must read `.coverage-thresholds.json` and run its enforcement command
- `superpowers:test-driven-development` — must verify coverage meets thresholds before declaring done
- Orchestrated execution — reads `.coverage-thresholds.json` during Phase 2 (VALIDATE)
- Any other skill claiming "tests pass" — must also confirm coverage thresholds are met

If `.coverage-thresholds.json` exists, no skill may skip it. If a skill has its own coverage check logic, `.coverage-thresholds.json` takes precedence.

### Subagent Discipline

All subagents (coding agents, review agents, background tasks) MUST follow these rules:

- **NEVER** use `--no-verify` on git commits — pre-commit hooks exist for a reason
- **NEVER** use `git push --force` without explicit user approval
- **ALWAYS** follow TDD — write tests first, watch them fail, then implement
- **NEVER** self-certify — the orchestrator validates independently
- **STAY** within declared file scope — do not modify files outside your assigned scope

### Delivery Scope & Review Iteration

Block delivery only for a credible normal-usage failure, a missing or contradictory requirement, a broken key happy path, or an important error or recovery-path failure. Every review finding carries a `severity` (critical/major/minor/nit); to block, a critical/major finding must also name what it `protects` (a user scenario, requirement or DoD item). Findings without `protects` are advisory, not blockers. After each review round the orchestrator decides whether to iterate, advance, clarify or escalate:

- **No `blocker: yes` findings** → PASS, advance. Minor/nit findings become follow-ups (a BEADS task, or a GitHub issue if over a day).
- **Clarify** → a Clarify signal fires: C1 a blocker only the user can answer or that rests on an unconfirmed assumption, C2 blockers not converging, C3 two or more fix-induced blockers, C4 one theme recurring across 3 rounds. Stop, run the misunderstanding analysis, and send the Clarification report. A standing instruction such as "keep going" never defaults a `needs_user` question; only the user's answer does. Clarifying never approves.
- **Escalate to the human** → the same critical/major finding recurs after a fix attempt for it, two reviewers rate the same finding blocker vs. non-blocker, or the safety cap of 10 rounds is hit. The options include clarifying the requirement.
- **Overengineering signal** → restate the DoD and re-classify each blocker against the policy; escalate if any still names a credible scenario, otherwise downgrade them to follow-ups and advance.
- **Iterate** (fix, re-validate, fresh review) → this round fixed a critical/major finding, or ≥2 independent reviewers reported blockers.

These rules apply in order, top to bottom (Clarify is checked before escalation, and escalation before iteration). A round that still has a blocker and matches none of them also iterates. If `bd` is unavailable, list follow-ups in a `### Follow-ups` section.

Full policy, finding contract and ordered rule: `guides/delivery-scope.md` in the metaswarm plugin.

### Pre-PR Knowledge Capture

After all work units pass final review but BEFORE creating the PR, run `/self-reflect` to extract learnings into the knowledge base. Commit the knowledge base updates so they are included in the PR — learnings land atomically with the code that generated them.

### Context Recovery (Surviving Compaction)

Approved plans, project context, and execution state are persisted to `.beads/` so agents can recover after context compaction or session interruption:

- **Approved plans** → `.beads/plans/active-plan.md` (written after plan review gate + user approval)
- **Project context** → `.beads/context/project-context.md` (updated after each work unit commit)
- **Execution state** → `.beads/context/execution-state.md` (updated after each phase transition)
- **Review history** → `.beads/context/review-history/*.json` (written after every review round; a non-closed file is an interrupted gate)

**Note:** The standalone beads plugin (matching your bd version, bd ≥ 1.0.4) runs `bd prime` automatically on SessionStart and PreCompact. `bd prime` restores only the bd workflow reference and any `bd remember` memories. It does **not** load metaswarm's plan, execution state or knowledge base. To recover after compaction or in a new session, read them directly: `.beads/plans/active-plan.md` (resume only if `status: in-progress`), `.beads/context/project-context.md` and `.beads/context/execution-state.md`. Then run `/prime` to load the relevant knowledge-base facts. Also check `.beads/context/review-history/` for a non-closed file: it is an interrupted review gate. Resume that gate at its next round, and if its `status` is `clarify-pending`, re-ask the pending questions instead of iterating.

## External Tools (Optional)

If external AI tools are configured (`.metaswarm/external-tools.yaml`), the orchestrator
can delegate implementation and review tasks to Codex CLI and Gemini CLI for cost savings
and cross-model adversarial review. See `templates/external-tools-setup.md` for setup.

## Team Mode

When `TeamCreate` and `SendMessage` tools are available, the orchestrator uses Team Mode for parallel agent dispatch. Otherwise it falls back to Task Mode (the existing workflow, unchanged). See `guides/agent-coordination.md` for details.

## Guides

Development patterns and standards are documented in `guides/`:
- `agent-coordination.md` — Team Mode vs Task Mode, agent dispatch patterns
- `build-validation.md` — Build and validation workflow
- `coding-standards.md` — Code style and conventions
- `git-workflow.md` — Branching, commits, and PR conventions
- `testing-patterns.md` — TDD patterns and coverage enforcement
- `worktree-development.md` — Git worktree-based parallel development

## Code Quality

- TypeScript strict mode, no `any` types
- ESLint + Prettier
- All quality gates must pass before PR creation

## Key Decisions

### Models and effort

| Who | Model (exact ID) | Effort | Used for |
|---|---|---|---|
| Claude Opus 5.5 | `claude-opus-5-5` | medium | Master orchestrator (this session), architecture, planning, complex engine logic, difficult debugging, independent reviews, final quality gates |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | medium (model default) | Technical research, routine engineering, documentation interpretation, manageable debugging, implementation assistance |
| Claude Haiku 5.5 | `claude-haiku-5-5` | model default | Simple retrieval, extraction, summaries, low-complexity admin tasks |
| Codex, standard tier | `gpt-6.1-sol` | **medium, always** | All Codex work: UI/UX, animation, integration, review. Never low, high or xhigh. |
| Codex, Luna tier | `gpt-6-luna` | xhigh | Only for a task the user explicitly authorized (see below). Never automatic. |

- Claude session: `.claude/settings.json` (`model`, `effortLevel: medium`).
- Metaswarm roles: `.metaswarm/models.yaml` → regenerate with `metaswarm-agents.sh generate` (never hand-edit `.claude/agents/metaswarm-*.md`).
- Codex: model and effort are pinned by `scripts/codex-route.sh`, not by `models.yaml` or any Codex config file. The user's global `~/.codex/config.toml` (Luna, xhigh) is intentional and must not be changed.
- **Gemini is disabled** (`.metaswarm/external-tools.yaml`).

### Claude model routing

Opus is always the orchestrator. Routing is **orchestrator judgment guided by this table**. It isn't automatic: Claude Code and metaswarm only provide per-agent default models, plus metaswarm's coder escalation after 2 failed VALIDATE attempts.

| Agent | Default model | Use it for |
|---|---|---|
| `metaswarm-planner`, `metaswarm-design-reviewer`, `metaswarm-plan-reviewer`, `metaswarm-adversarial-reviewer` | Opus | Plans, design review, plan review, adversarial review |
| `metaswarm-researcher` | Sonnet | Codebase and web research |
| `metaswarm-coder` | Sonnet | Routine implementation. **Spawn with `model: "opus"`** for complex engine logic, core architecture or difficult debugging. |
| `metaswarm-pr-shepherd-agent`, `metaswarm-knowledge-curator-agent` | Sonnet | PR lifecycle, knowledge capture |
| `prismline-retriever` (project agent) | Haiku 5.5 | Find files or values, extract facts, summarize. Read-only. |

Rules:
1. Classify each task before delegating: **simple** (lookup, extraction, summary) → `prismline-retriever`; **routine** (research, contained implementation, manageable debugging) → a Sonnet agent; **complex or critical** (architecture, engine design, cross-cutting changes, hard bugs, quality gates) → Opus.
2. Don't spend Opus on simple research. Never let Haiku alone decide anything technical; its output is input to a Sonnet or Opus decision.
3. Critical code and design outcomes get independent verification: an Opus reviewer, and Codex for cross-agent review.
4. When a smaller model fails, find out why (missing context, unclear task, or capability), then retry with better context or escalate one level (Haiku → Sonnet → Opus). Record the reason.
5. **Never pass `model: "haiku"` as a per-call override:** the `haiku` alias resolves to Haiku 4.5. Use `prismline-retriever`, which pins `claude-haiku-5-5`. The `opus` and `sonnet` aliases resolve to the 5.5 models (verified 2026-11-23).
6. Log every delegation to `.metaswarm/routing-log.jsonl`, one JSON object per line: `{"ts","task","complexity":"simple|routine|complex","agent","model","reason","result","verified_by","duration_s","tokens"}`. `duration_s` and `tokens` are included when measured (see "Execution efficiency policy"). Append the result once the agent returns.

### Codex delegation: always through `scripts/codex-route.sh`

This overrides the external-tools skill's instruction to call `adapters/codex.sh` directly. **Never call the metaswarm Codex adapter or `codex exec` directly for project work.** Use:

```bash
# Standard (Sol, medium). Same commands and options as the official adapter.
bash scripts/codex-route.sh implement --worktree <path> --prompt-file <file> --role coder --timeout 600
bash scripts/codex-route.sh review --worktree <path> --rubric-file <file> --spec-file <file> --role adversarial-reviewer --timeout 600
bash scripts/codex-route.sh health --role coder

# Luna (xhigh): only when the user has explicitly authorized this specific task
bash scripts/codex-route.sh --tier luna --authorize "<user's approval, task>" review ...
```

The wrapper runs the official adapter unchanged, with a `codex` shim first on PATH that:
- pins `-m` and `-c model_reasoning_effort`, so worktrees, project trust and global config can't change them
- allows only the adapter's argument forms and never allows `danger-full-access`
- maps `--full-auto` (removed in Codex 0.166, still sent by `implement`) to `--sandbox workspace-write`
- closes stdin, which the adapter doesn't do (otherwise `codex exec` hangs until timeout)

It refuses to run if `codex` doesn't resolve to the shim.

**Luna authorization:** `--authorize` is an audit field, not proof of approval. Before **any** Luna invocation the orchestrator must have a real, task-specific instruction from the user in the conversation, naming the task, such as "use Luna to audit X". `--authorize` must quote that instruction. Standing or general permission, a plan file, a review finding, or 2 failed Sol attempts never count. With no such instruction, ask the user and wait. Luna requires `--authorize`, logs to `~/.claude/sessions/prismline-luna-authorizations.log`, and uses a shim generated for that one run. Tests: `bash scripts/codex-route.test.sh` (offline, fake codex). Always pass `--timeout 600`; the adapter's default of 300s is too short for some reviews.

### Ownership, routing and cross-agent review

Metaswarm's `routing.default_implementer` has no notion of ownership: with Codex as the only external tool it sends every task to Codex. **Ownership comes from this section, not from that setting.**

| Owner | Scope | Independent reviewer |
|---|---|---|
| **Claude** | Monorepo architecture, `packages/game-engine`, `packages/game-contracts`, engine unit and property tests, engine documentation | Codex via `codex-route.sh review` |
| **Codex** | `apps/web`: Phaser interface, visual design, animations and interactions, responsive layouts, UI integration | Claude (fresh Opus `metaswarm-adversarial-reviewer`), including visual review of Playwright screenshots |

- Claude also independently reviews all UI work; Codex independently reviews all engine work.
- In parallel implementation each agent works in its own git worktree and branch (`claude/<task>`, `codex/<task>`). Nothing overwrites the other's work except controlled integration (a PR or reviewed merge). Either agent may propose a replacement on its own branch.
- Reviews judge against documented acceptance criteria (spec, DoD, rubric) and follow the delivery-scope severity rules. A rejection cites the criterion it fails.
- A failed review produces actionable findings. The owner investigates, corrects, retests and resubmits.
- Failing criteria are iterated per spec `08` (investigate, research, fix or rebuild, retest). Gates are never waived. **After two unsuccessful implementation attempts**, the orchestrator investigates the cause, documents the failure (`docs/prismline/issues/`), and **requests the owner's decision** if changing owner, scope or strategy is necessary (ADR-0006). Metaswarm's coder model escalation (Sonnet → Opus) is not a change of owner, scope or strategy. This replaces the external-tools skill's automatic hand-over to another implementer. Never escalate to Luna automatically.

### Monorepo

npm workspaces, one root `package-lock.json`, strict TypeScript (`tsconfig.base.json`, extended by every workspace). No Nx or Turborepo.

| Path | Package | Rules |
|---|---|---|
| `packages/game-contracts` | `@prismline/game-contracts` | Shared interfaces, commands, events and data types. Pure TypeScript. |
| `packages/game-engine` | `@prismline/game-engine` | Pure, deterministic TypeScript. **No Phaser, DOM or Node APIs**, enforced by tsconfig (`lib: ES2022`, `types: []`), ESLint and `tests/integration/workspace.test.ts`. |
| `apps/web` | `@prismline/web` | Phaser 4.2.1 + Vite. Renders engine events, sends commands, **never computes gameplay outcomes**. |
| `tests/integration`, `tests/e2e` | — | Cross-package tests; Playwright e2e from the UI phase on. |

- Import workspaces by package name (`@prismline/...`), never by relative path across packages (ESLint enforces this). Workspace dependencies use `"*"`.
- Packages export TypeScript source (`exports: ./src/index.ts`). Vite, Vitest and `tsc` (Bundler resolution) consume it directly, with no build step between packages.
- Root scripts: `npm run lint`, `format:check`, `typecheck`, `test`, `test:coverage` (the coverage gate), `build`, `test:codex-route`.

### Playwright quality gate (UI phase)

Playwright is mandatory before any UI development. At the start of the UI phase, install `@playwright/test` and **Chromium only** (`npx playwright install chromium`) to save disk space. It must cover:
- real-browser screenshots
- mobile and desktop viewports
- touch and drag interactions
- responsive layout checks
- navigation and gameplay interaction
- browser console and asset-loading errors
- visual regression after redesigns

UI work is never complete because it compiles or passes unit tests. Claude reviews the screenshots and behavior independently. If the UI fails acceptance criteria, Codex investigates, researches better approaches, redesigns and retests.

### Specification and project records

- **Authoritative game specification:** `docs/prismline/spec-v2/` (Master Handoff Pack v2.0, byte-identical to the supplied pack; hashes in `MANIFEST.json`). Never edit it. Rule changes go through a change request (`docs/prismline/changes/`) and owner approval. `02_CANONICAL_RULES_V2.md` governs game behavior.
- **This file and `AGENTS.md` govern agent operations** (ADR-0002). The pack's own `CLAUDE.md`/`AGENTS.md`/`MASTER_ALL_IN_ONE.md` were never shipped and are not used.
- **Read spec paths through** `docs/prismline/architecture/PATH_MAPPING.md`: `src/core` → `packages/game-engine`, contracts → `packages/game-contracts`, presentation/ui/input/audio → `apps/web/src/*`.
- **Records:**
  - decisions: `docs/prismline/decisions/DECISIONS.md`
  - errata: `docs/prismline/errata/ERRATA.md`
  - issues: `docs/prismline/issues/ISSUE_REGISTER.md`
  - contract: `docs/prismline/contracts/` (`CONTRACT_V0.md`, `CHANGELOG.md`)
  - audits: `docs/prismline/reviews/`
  - gate plans and reports: `reports/PHASE_<N>_PLAN.md`, `reports/PHASE_<N>_GATE_REPORT.md`
- **Gate discipline** (spec `07`): one gate at a time; never start the next gate without the owner's explicit approval.

### Execution efficiency policy (mandatory)

Applies to Claude, Codex, metaswarm agents, researchers and reviewers in every phase. The goal is speed and fewer tokens **without** weakening correctness, safety, independent review, tests, coverage or owner approval.

**1. Size the process to the risk.** Classify each task before acting:
- **SIMPLE:** do it directly; no subagent; proportional checks.
- **MODERATE:** the cheapest adequate model (routing table above); targeted tests and review.
- **COMPLEX:** a short plan; delegate only clearly bounded work; targeted tests plus independent review.
- **CRITICAL:** every required independent review, safety check, regression test and gate is kept.

No long plans for trivial tasks.

**2. Preflight before anything expensive.** Check:
- files, working directory and CLI options exist
- prompt size: the Codex adapter passes the prompt as one argument, so a diff over ~25 KB fails on Windows (T-01); use an empty-diff anchor worktree
- whether the work, test or research is already done and still valid
- prerequisites such as auth and dependencies

Fail fast on configuration errors; never wait out a timeout you could have predicted.

**3. Collaboration.**
- Never duplicate implementation.
- Run independent reviews concurrently. Never parallelize dependent steps.
- Keep isolated worktrees and branches.
- Brief agents with paths, acceptance criteria and evidence, and let them read files themselves; don't paste large files into prompts.

**4. Focused correction rounds.** The first review is as thorough as the risk requires. On a correction round:
1. Recheck the previous blockers.
2. Review the changed files and what they affect (give reviewers the commit range).
3. Run the relevant regression tests.

Broaden the review only if the fix adds a new risk or changes an earlier assumption. Never rerun an unchanged review to collect another PASS. After two unsuccessful correction cycles, investigate the root cause and ask the owner if owner, strategy or scope must change (ADR-0006). Gate-mandated independent reviews always happen.

**5. Change-impact testing (ADR-0012).** Before testing, identify the changed files and behaviors, then run only what they affect:
- **Docs only:** no Vitest, coverage, build or wrapper tests unless a specific dependency or risk justifies them.
- **Localized code:** focused tests for the affected behavior (`npx vitest run <path>`).
- **Shared contract:** the affected consumers and integration boundaries too.
- **Orchestration code or config** (`scripts/codex-*`, `.metaswarm/`, agents): the wrapper and model-routing tests, and only then.

Never rerun identical tests on unchanged code and environment without a recorded reason; reuse valid evidence. At phase acceptance, run every applicable mandatory check **once** on the final candidate. After a later code change, rerun only the affected checks plus any acceptance evidence it invalidates. Never fabricate a PASS. Never skip a test required for correctness, security, determinism or gate approval. A full run is no substitute for knowing what changed.

**6. Timeouts by task, not one blanket wait** (observed Gate 0 durations: Codex reviews 98–193 s; Claude reviewers 268–399 s):

| Operation | Timeout |
|---|---|
| `codex-route.sh health` | none needed (no model call; ~16 s) |
| Focused or correction review | `--timeout 600` |
| Full audit / spec review | `--timeout 900` |
| `implement` | `--timeout 900` |

Diagnose before retrying:
- **Stuck on input, auth or configuration:** no new `~/.codex/sessions` rollout appears within ~60 s, the adapter exits within seconds (126 means the command line is too long), or auth fails in `health`.
- **Slow but healthy:** the rollout file keeps growing. Don't cancel productive complex work.
- Never retry an identical failed command without understanding why it failed.

**7. Measure.** Add `duration_s` and, where the tool reports them, `tokens` (input/cached/output) to each `.metaswarm/routing-log.jsonl` entry. Codex usage is in the adapter's `raw_log` `turn.completed`; Claude subagent usage is in the completion notice. Record gate-level timings in `reports/logs/PHASE_<N>/metrics.md`. Never invent a measurement or cost. The adapter's `cost` field is always 0, so don't report it as a cost.

**8. Report briefly.** Progress updates are short and only say what's new. Don't paste successful command output; keep evidence in `reports/logs/`. A final report gives: status, key evidence, important failures, measured elapsed time, remaining blockers.

**9. The model policy is unchanged.** Opus 5.5 medium orchestrates. Sonnet and Haiku are used per the routing table. **GPT-6.1 Sol always runs at medium; never lower it for speed.** Luna xhigh only with the owner's task-specific authorization.

### Research and problem-solving protocol

When an agent hits an unfamiliar technical problem or an unsatisfactory design, it:

1. States the precise problem.
2. Researches solutions in authoritative sources (official docs, specs, primary sources) using its live web tools.
3. Compares the feasible alternatives.
4. Implements the strongest justified solution.
5. Runs functional or visual tests.
6. Requests an independent review from the other agent.
7. If the review rejects the work, investigates and fixes the failure before resubmitting.

Never fabricate research findings, test results, screenshots or tool output. If a tool or source was unavailable, say so.

<!-- Document important architectural decisions here so agents have context.
     These get loaded during knowledge priming (/prime).
     Use `bd create "<title>" --type decision -d "<rationale>"` to record decisions
     persistently in the beads database with rationale tracking — these survive compaction and are available across sessions. -->

## Notes

<!-- Add project-specific notes, conventions, or constraints here.
     Examples: "Always use server components for data fetching",
     "The payments module is legacy — do not refactor without approval" -->
