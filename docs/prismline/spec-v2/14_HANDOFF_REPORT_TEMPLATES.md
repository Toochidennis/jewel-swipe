# 14 — AGENT PLANS, GATE REPORTS, BUG LOGS & CHANGE REQUEST TEMPLATES
Copy these into the repository at execution time. Leave real result/evidence fields blank until the test has actually run.

## A. Phase plan — `reports/PHASE_N_PLAN.md`
```
Phase: [N / title]
Agent / scope owner: [Claude or Codex]
Authorizing user instruction: [date/quote or task link]
Baseline commit SHA and rules/contract versions: [...]
Owned files allowed to change: [...]
Owned files forbidden to change: [...]
Expected deliverables: [...]
Required test IDs from acceptance matrix: [...]
Test commands & environment: [...]
Key implementation hypotheses: [...]
Dependencies / missing access: [...]
Status: PLANNED (not PASSED)
```

## B. Gate report — `reports/PHASE_N_GATE_REPORT.md`
```
Phase: [...]
Agent: [...]
Date / timezone: [...]
Commit SHA: [...]
Rules version / balance version / API contract version: [...]
System: OS, Node, browser/device versions: [...]
Work summary, changed files, link to diff: [...]

Criterion ID | requirement | test / command | PASS/FAIL/BLOCKED/NOT RUN | evidence link
... 

Actual executed commands (paste exact CLI and raw output references):
...
Golden fixture and seed outputs:
...
Screenshots/video/performance data where applicable:
...
Failure IDs and fixes:
...
Unresolved risks and out-of-scope items:
...
Agent recommendation: READY FOR REVIEW / REWORK / BLOCKED
Independent reviewer: [owner name / not yet]
Owner gate decision: PENDING / APPROVED / REWORK / BLOCKED
Owner approval date/record: [...]
Next phase permission: NO unless owner decision APPROVED
```

## C. Failure investigation — `issues/BUG_NNN.md`
```
ID / severity / phase: [...]
Reported from: Test ID [...], device [...], commit [...]
Observed vs expected: [...]
Exact reproduction: seed, initial state, commands, video/logs: [...]
Suspected layer/owner: [...]
Root cause, supporting evidence: [...]
Official docs or research consulted (links/date): [...]
Fix/rebuild approach + risks: [...]
Fix commit and regression test ID: [...]
Actual verification commands + results: [...]
Reopened earlier phase gates: [...]
Status: OPEN/TESTING/VERIFIED/CLOSED
```

## D. Spec or contract change — `changes/CR_NNN.md`
```
Change ID, requester, date: [...]
Old canonical rule and exact reference: [...]
New behavior and user-facing effect: [...]
Why required (recording, proof, defect, accessibility, research): [...]
Alternative options considered: [...]
Affected rulesVersion/balanceVersion/schemaVersion/contractVersion: [...]
Migration, replay, score and prior-fixture impact: [...]
Docs and tests to update: [...]
Owner/Claude/Codex approvals: PENDING
Regression and sign-off results: [...]
```

## E. Handoff note (Claude → Codex or Codex → Claude)
```
From/to; phase; exact commit SHA; typed contract version; files/API endpoints;
Example JSON state + command + event transcript; test fixtures; status of all required gates;
Known limitations; forbidden modifications; reviewer checklist; next user-authorized task.
```

## F. Research record for an unresolved bug
```
Question → evidence already available → official docs/source examined → competing hypotheses
→ minimal experiment → observed output → supported conclusion vs unverified possibilities
→ spec change needed? → regression fixture → gate impact.
```
