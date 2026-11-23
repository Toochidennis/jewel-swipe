#!/usr/bin/env bash
# shim-lib.sh — shared logic for the Prismline `codex` shims.
#
# scripts/codex-route.sh puts a tier shim first on PATH, then runs the official
# metaswarm adapter unchanged. The adapter strips the environment with `env -i`
# but keeps PATH, so its `codex` call lands here. The shim:
#   - accepts ONLY the argument forms the official adapter sends (allow-list);
#     anything else is refused before Codex runs
#   - pins the tier's model and reasoning effort with -m / -c (highest Codex
#     precedence, so user, profile, project and worktree config can't change them)
#   - maps the removed --full-auto flag to the sandbox it stood for
#     (--sandbox workspace-write); danger-full-access is never accepted
#   - passes the prompt after `--`, so it is always literal text
#   - closes stdin, so `codex exec` never waits for input
#
# The sourcing shim sets SHIM_MODEL and SHIM_EFFORT, and contains the marker line
# PRISMLINE_CODEX_SHIM so shims are never mistaken for the real codex binary.

set -euo pipefail

: "${SHIM_MODEL:?shim: SHIM_MODEL not set}"
: "${SHIM_EFFORT:?shim: SHIM_EFFORT not set}"

refuse() {
  printf 'codex-shim: refused: %s (Prismline only runs the metaswarm adapter'"'"'s sandboxed codex calls)\n' "$1" >&2
  exit 3
}

# Find the real codex: first `codex` on PATH that is not a Prismline shim
# (from any checkout or worktree, and including generated Luna shims)
real_codex() {
  local dir IFS=:
  for dir in $PATH; do
    [[ -n "$dir" && -f "$dir/codex" && -x "$dir/codex" ]] || continue
    grep -q 'PRISMLINE_CODEX_SHIM' "$dir/codex" 2>/dev/null && continue
    printf '%s/codex' "$dir"
    return 0
  done
  return 1
}

REAL="$(real_codex)" || { printf 'codex-shim: real codex not found on PATH\n' >&2; exit 127; }

# The adapter's health check: `codex --version` and `codex login status`
if [[ $# -eq 1 && "$1" == "--version" ]] || [[ $# -eq 2 && "$1" == "login" && "$2" == "status" ]]; then
  exec "$REAL" "$@" </dev/null
fi

[[ "${1:-}" == "exec" ]] || refuse "command '${1:-<none>}' (only exec, --version and login status are allowed)"
shift
[[ $# -ge 1 ]] || refuse "exec without a prompt"

# The adapter always passes the prompt as the last argument
prompt="${!#}"
set -- "${@:1:$#-1}"

args=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --json)
      args+=("$1"); shift ;;
    --full-auto)
      # Codex 0.166 removed --full-auto (the adapter's implement still sends it).
      # It was documented as the sandboxed workspace-write mode; keep exactly that.
      args+=(--sandbox workspace-write); shift ;;
    -s|--sandbox)
      case "${2:-}" in
        read-only|workspace-write) args+=(--sandbox "$2"); shift 2 ;;
        *) refuse "$1 ${2:-<none>}" ;;
      esac ;;
    -m|--model)
      [[ $# -ge 2 ]] || refuse "$1 without a value"
      shift 2 ;;   # replaced by the tier's model
    --model=*)
      shift ;;     # replaced by the tier's model
    -C|--cd)
      [[ $# -ge 2 ]] || refuse "$1 without a value"
      args+=(-C "$2"); shift 2 ;;
    *)
      refuse "argument '$1'" ;;
  esac
done

exec "$REAL" exec -m "$SHIM_MODEL" -c "model_reasoning_effort=\"$SHIM_EFFORT\"" \
  ${args[@]+"${args[@]}"} -- "$prompt" </dev/null
