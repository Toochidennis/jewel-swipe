#!/usr/bin/env bash
# codex-route.test.sh — offline tests for scripts/codex-route.sh
#
# Runs the real wrapper and the real metaswarm adapter against a FAKE `codex`
# binary that records its argv and whether stdin was closed. No network, no
# real Codex calls.
#
# Usage: bash scripts/codex-route.test.sh

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROUTE="$HERE/codex-route.sh"

PASS=0
FAIL=0
pass() { printf 'PASS: %s\n' "$1"; PASS=$((PASS + 1)); }
fail() { printf 'FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# --- fake codex -------------------------------------------------------------
FAKE_DIR="$TMP/fakebin"
mkdir -p "$FAKE_DIR"
cat > "$FAKE_DIR/codex" <<'FAKE'
#!/usr/bin/env bash
log="$HOME/fake-codex-argv.log"
: > "$log"
for a in "$@"; do printf '%s\n' "$a" >> "$log"; done
# stdin check: read returns 1 immediately at EOF (closed), >128 on timeout (open)
if read -r -t 2 _; then echo "STDIN=data" >> "$log"
else rc=$?; if [ "$rc" -gt 128 ]; then echo "STDIN=open" >> "$log"; else echo "STDIN=closed" >> "$log"; fi; fi
case "${1:-}" in
  --version) echo "codex-cli 0.0.0-fake" ;;
  login) exit 0 ;;
  exec) echo '{"type":"thread.started","thread_id":"fake"}'; echo '{"type":"turn.completed","usage":{"input_tokens":1,"output_tokens":1}}' ;;
esac
exit 0
FAKE
chmod +x "$FAKE_DIR/codex"

# Resolve the installed adapter with the real HOME, then fake HOME so the fake's
# log and the adapter's session logs stay in TMP
if [ -z "${CODEX_ROUTE_ADAPTER:-}" ]; then
  CODEX_ROUTE_ADAPTER="$(ls -d "$HOME"/.claude/plugins/cache/metaswarm-marketplace/metaswarm/*/skills/external-tools/adapters/codex.sh 2>/dev/null | sort -V | tail -1)"
  [ -n "$CODEX_ROUTE_ADAPTER" ] && export CODEX_ROUTE_ADAPTER
fi
export HOME="$TMP/home"
mkdir -p "$HOME"
ARGV="$HOME/fake-codex-argv.log"
export PATH="$FAKE_DIR:$PATH"

# --- a throwaway git worktree with one commit ------------------------------
REPO="$TMP/repo"
git init -q "$REPO"
printf 'a\n' > "$REPO/f.txt"
git -C "$REPO" add . && git -C "$REPO" -c user.name=t -c user.email=t@t commit -qm init
printf 'b\n' > "$REPO/f.txt"
git -C "$REPO" -c user.name=t -c user.email=t@t commit -qam change
git -C "$REPO" worktree add -q "$TMP/wt" -b wt-test 2>/dev/null
printf 'spec\n' > "$TMP/spec.md"
printf 'rubric\n' > "$TMP/rubric.md"
printf 'do the thing\n' > "$TMP/prompt.md"

argv_has() { grep -qxF -- "$1" "$ARGV"; }
argv_count() { grep -cxF -- "$1" "$ARGV"; }
reset_argv() { rm -f "$ARGV"; }

# 1. Sol review: pinned model + medium effort, read-only sandbox kept, stdin closed
reset_argv
out="$(bash "$ROUTE" review --worktree "$TMP/wt" --rubric-file "$TMP/rubric.md" --spec-file "$TMP/spec.md" --role adversarial-reviewer 2>"$TMP/err")"
rc=$?
[ "$rc" -eq 0 ] && pass "sol review exits 0" || fail "sol review exits 0 (rc=$rc: $(cat "$TMP/err"))"
[ -f "$ARGV" ] && argv_has "exec" && pass "sol review invokes codex exec" || fail "sol review invokes codex exec"
argv_has "gpt-6.1-sol" && [ "$(argv_count "-m")" -eq 1 ] && pass "sol review: exactly one -m gpt-6.1-sol" || fail "sol review: exactly one -m gpt-6.1-sol"
argv_has "model_reasoning_effort=\"medium\"" && pass "sol review: effort medium" || fail "sol review: effort medium"
argv_has "read-only" && pass "sol review: read-only sandbox preserved" || fail "sol review: read-only sandbox preserved"
argv_has "STDIN=closed" && pass "sol review: stdin closed" || fail "sol review: stdin closed ($(grep STDIN "$ARGV" 2>/dev/null))"
printf '%s' "$out" | grep -q '"model": "gpt-6.1-sol"' && pass "sol review: JSON reports gpt-6.1-sol" || fail "sol review: JSON reports gpt-6.1-sol"

# 2. Sol implement in a worktree: full-auto contract preserved, effort medium
reset_argv
bash "$ROUTE" implement --worktree "$TMP/wt" --prompt-file "$TMP/prompt.md" --role coder >/dev/null 2>"$TMP/err"
# Codex 0.166 removed --full-auto; the shim maps it to its documented sandbox (workspace-write)
! argv_has "--full-auto" && argv_has "--sandbox" && argv_has "workspace-write"   && pass "sol implement: --full-auto mapped to --sandbox workspace-write" || fail "sol implement: --full-auto mapped to --sandbox workspace-write"
argv_has "model_reasoning_effort=\"medium\"" && argv_has "gpt-6.1-sol" && pass "sol implement in worktree: sol medium" || fail "sol implement in worktree: sol medium"

# 3. Shim: -m/--model from the adapter are replaced; prompt goes after `--` as literal text
reset_argv
SHIM="$HERE/codex-shim/sol/codex"
PATH="$HERE/codex-shim/sol:$PATH" bash "$SHIM" exec --json -m gpt-6-luna --model=gpt-6-luna --sandbox read-only -C "$TMP/wt" "- a prompt starting with a dash" </dev/null >/dev/null 2>&1
! argv_has "gpt-6-luna" && ! argv_has "--model=gpt-6-luna" && [ "$(argv_count "-m")" -eq 1 ]   && pass "sol shim replaces adapter -m/--model" || fail "sol shim replaces adapter -m/--model"
argv_has "--json" && argv_has "-C" && argv_has "$TMP/wt" && pass "sol shim keeps allowed args" || fail "sol shim keeps allowed args"
[ "$(tail -n 3 "$ARGV" | head -n 2 | tr '
' '|')" = "--|- a prompt starting with a dash|" ]   && pass "sol shim passes prompt last, after --" || fail "sol shim passes prompt last, after -- ($(tail -n 3 "$ARGV" | tr '
' '|'))"

# 4. Allow-list: anything the official adapter doesn't send is refused, codex never runs
refused() { # <label> <args...>
  local label="$1"; shift
  reset_argv
  PATH="$HERE/codex-shim/sol:$PATH" bash "$SHIM" "$@" </dev/null >/dev/null 2>&1
  local rc=$?
  [ "$rc" -ne 0 ] && [ ! -f "$ARGV" ] && pass "shim refuses $label" || fail "shim refuses $label (rc=$rc)"
}
refused "--dangerously-bypass-approvals-and-sandbox" exec --dangerously-bypass-approvals-and-sandbox "p"
refused "--yolo" exec --yolo "p"
refused "-s danger-full-access" exec -s danger-full-access "p"
refused "--sandbox=danger-full-access" exec --sandbox=danger-full-access "p"
refused "attached -sdanger-full-access" exec -sdanger-full-access "p"
refused "-c effort override" exec -c 'model_reasoning_effort="xhigh"' "p"
refused "attached -c effort override" exec '-cmodel_reasoning_effort="xhigh"' "p"
refused "--config=... override" exec '--config=model_reasoning_effort="xhigh"' "p"
refused "-p profile" exec -p luna "p"
refused "attached -mMODEL" exec -mgpt-6-luna "p"
refused "-- separator from caller" exec -- --model "p"
refused "global option before exec" -c 'model_reasoning_effort="xhigh"' exec "p"
refused "unknown subcommand" review "p"
refused "exec with no prompt" exec

# 4b. Real-binary discovery skips every Prismline shim, including another checkout's
OTHER="$TMP/other-checkout/scripts/codex-shim"
mkdir -p "$OTHER/sol"
cp "$HERE/codex-shim/sol/codex" "$OTHER/sol/codex"
cp "$HERE/codex-shim/shim-lib.sh" "$OTHER/shim-lib.sh"
reset_argv
PATH="$HERE/codex-shim/sol:$OTHER/sol:$PATH" bash "$SHIM" exec --json "p" </dev/null >/dev/null 2>&1
[ -f "$ARGV" ] && [ "$(argv_count "-m")" -eq 1 ] && pass "shim skips another checkout's shim" || fail "shim skips another checkout's shim"

# 4c. No static Luna shim exists; the wrapper generates it per authorized run
[ ! -e "$HERE/codex-shim/luna" ] && pass "no static luna shim in repo" || fail "no static luna shim in repo"

# 5. Luna without authorization is refused before codex runs
reset_argv
bash "$ROUTE" --tier luna review --worktree "$TMP/wt" --rubric-file "$TMP/rubric.md" --spec-file "$TMP/spec.md" >/dev/null 2>"$TMP/err"
rc=$?
[ "$rc" -ne 0 ] && [ ! -f "$ARGV" ] && pass "luna without --authorize refused" || fail "luna without --authorize refused (rc=$rc)"

# 6. Luna with authorization: luna + xhigh, JSON reports luna, authorization logged
reset_argv
out="$(bash "$ROUTE" --tier luna --authorize "test: user-approved audit" review --worktree "$TMP/wt" --rubric-file "$TMP/rubric.md" --spec-file "$TMP/spec.md" --role adversarial-reviewer 2>"$TMP/err")"
argv_has "gpt-6-luna" && argv_has "model_reasoning_effort=\"xhigh\"" && ! argv_has "gpt-6.1-sol" && pass "authorized luna: luna xhigh" || fail "authorized luna: luna xhigh"
printf '%s' "$out" | grep -q '"model": "gpt-6-luna"' && pass "authorized luna: JSON reports gpt-6-luna" || fail "authorized luna: JSON reports gpt-6-luna"
grep -q "test: user-approved audit" "$HOME/.claude/sessions/prismline-luna-authorizations.log" 2>/dev/null && pass "luna authorization logged" || fail "luna authorization logged"
ls -d "${TMPDIR:-/tmp}"/codex-route-luna.* >/dev/null 2>&1 && fail "ephemeral luna shim removed after run" || pass "ephemeral luna shim removed after run"

# 7. Unknown tier refused
bash "$ROUTE" --tier terra health >/dev/null 2>&1 && fail "unknown tier refused" || pass "unknown tier refused"

# 8. Health passes through and reports the enforced model
reset_argv
out="$(bash "$ROUTE" health --role coder 2>/dev/null)"
printf '%s' "$out" | grep -Eq '"status": ?"ready"' && printf '%s' "$out" | grep -Eq '"model": ?"gpt-6.1-sol"' \
  && pass "health: ready, model gpt-6.1-sol" || fail "health: ready, model gpt-6.1-sol ($out)"

# 9. Adapter errors keep their exit code and JSON envelope
out="$(bash "$ROUTE" review --worktree "$TMP/nope" --rubric-file "$TMP/rubric.md" --spec-file "$TMP/spec.md" 2>&1)"
rc=$?
[ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q "worktree directory does not exist" && pass "adapter validation errors pass through" || fail "adapter validation errors pass through"

# 10. Fail closed: if `codex` doesn't resolve to a Prismline shim, nothing runs
COPY="$TMP/copy/scripts"
mkdir -p "$COPY"
cp -r "$HERE/codex-route.sh" "$HERE/codex-shim" "$COPY/"
rm "$COPY/codex-shim/sol/codex"
reset_argv
bash "$COPY/codex-route.sh" review --worktree "$TMP/wt" --rubric-file "$TMP/rubric.md" --spec-file "$TMP/spec.md" >/dev/null 2>"$TMP/err"
rc=$?
[ "$rc" -ne 0 ] && [ ! -f "$ARGV" ] && grep -q "shim" "$TMP/err" && pass "fails closed when the sol shim isn't resolvable" || fail "fails closed when the sol shim isn't resolvable (rc=$rc)"

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
