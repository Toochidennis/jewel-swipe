# Gate 3 metrics (measured)

## Codex reviews (GPT-6.1 Sol, effort medium, sandbox read-only; via scripts/codex-route.sh)
Timestamps (UTC): wrapper invocation and completion by a watcher script around the unmodified wrapper; process start from `Win32_Process.CreationDate` (round 1 only); session start/end from the Codex session rollout (`~/.codex/sessions`).

| Round | Range | Invocation | Process start | Session start | Model done | Wrapper done | Pre-session | Model | Post-processing | Wall | Raw log | Tokens in / cached / out (reasoning) | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 46d9bf7..11ef0ef | 10:17:09.4 | 10:17:56.2 (node launcher), 10:17:57.5 (codex.exe) | 10:18:24.6 | 10:25:25.3 | 10:40:11.4 | 75 s | 421 s | **886 s** | 1,382 s | 455,596 B | 1,884,260 / 1,774,592 / 8,219 (2,390) | FAIL (G3-01 major, G3-02 minor) |
| 2 | 11ef0ef..cdf8ec4 | 10:39:40.5 | — | 10:40:04.9 | 10:41:55.9 | 10:42:23.1 | 24 s | 111 s | 27 s | 163 s | 123,604 B | 391,282 / 360,192 / 3,718 (428) | FAIL (G3-03 major) |
| 3 | cdf8ec4..ac2af51 | 10:48:28.9 | — | 10:48:46.4 | 10:49:39.2 | 10:50:00.2 | 18 s | 53 s | 21 s | 91 s | 117,464 B | 270,296 / 202,752 / 1,466 (150) | FAIL (G3-04 major, fix-induced) |
| 4 | ac2af51..8d27955 | 10:51:25.7 | — | 10:51:47.9 | 10:52:38.0 | 10:52:58.5 | 22 s | 50 s | 21 s | 93 s | 94,342 B | 260,060 / 219,648 / 961 (51) | **PASS** |

Round 2 overlapped the tail of round 1's post-processing (started 10:39:40, before round 1's wrapper returned); its session was independent.

## Adapter post-processing bottleneck (T-03)
- Process: pid 22804, a `bash` subshell of the metaswarm adapter `codex.sh review` (parent 12616), started 10:25:32 right after Codex exited; ~400 s CPU by 10:32, ~686 s by 10:39; exited normally (wrapper exit 0, valid JSON).
- Cause: `jq` is not installed, so `_common.sh emit_json` takes its fallback, escaping the whole raw log with four bash `${raw_log//…}` substitutions and a heredoc expansion. Measured on prefixes of round 1's log with the adapter's own `emit_json`: 50 KB 2.0 s, 100 KB 8.9 s, 200 KB 55.7 s (≈n^2.6). Escaping alone: 100 KB 1.5 s, 200 KB 7.1 s.
- Also without `jq`: `extract_cost_codex` always reports 0 tokens.
- Gate 2's unexplained 622 s wall vs 242 s session is consistent with this post-session cost (not pre-session start-up).

## Gate 3 elapsed
- Gate 3 start: 2026-11-24T09:34:02Z (recorded at authorization).
- Final candidate 8d27955 committed ≈10:51Z; final gates ≈10:55Z.

## Final acceptance checks on 8d27955 (logs in this folder)
See final-gates-summary.txt: lint 7 s, format:check 5 s, typecheck 15 s, test:coverage 13 s, test:replay 4 s, build 5 s.
(The first final run's logs were lost by a naming error in my logging helper; all six had exited 0. The checks were run once more to capture evidence.)
