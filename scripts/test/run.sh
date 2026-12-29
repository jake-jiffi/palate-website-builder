#!/usr/bin/env bash
# Run every test in the repo. There was no runner before this, so suites only ran
# when somebody remembered which ones existed, and a new suite could sit green-by-
# absence for weeks.
#
# Usage: scripts/test/run.sh [--fast]
#   --fast  skip the browser-driven and build-driven suites, which need Playwright or an npm
#           install and take minutes. template-csp-live, boards-render, explore-page-boards and
#           gate-fidelity all install and build the template, which is the only honest way to
#           prove a policy, a render or a fidelity comparison.
set -uo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
FAST=0; for a in "$@"; do [ "$a" = "--fast" ] && FAST=1; done
# Optional release evidence: retain each suite's full output, including the first
# failure, while keeping the terminal summary short.
LOG_DIR="${PALATE_TEST_LOG_DIR:-}"
[ -z "$LOG_DIR" ] || mkdir -p "$LOG_DIR" || exit 2
# FULL FILE NAMES, and the extension is load-bearing. The list used to hold bare names and
# only filtered the shell loop, so a browser suite written as .test.mjs was named here and
# ran under --fast anyway. Filtering both loops on a bare name is worse again: hygiene-loop
# is BOTH a browser suite and a 72ms unit suite, and the bare name silently took the unit one
# out of every fast run. A missing entry is warned about below, because a list that names a
# file nobody has skips nothing and says nothing.
SLOW="verify-rendered-forms.test.mjs hygiene-loop.test.sh verify-rendered-a11y.test.sh verify-rendered-incremental.test.mjs template-csp-live.test.sh boards-render.test.mjs explore-page-boards.test.sh gate-fidelity.test.mjs gate-page-judge.test.mjs motion-proof.test.mjs live-gallery.test.mjs audit-fixtures.test.mjs drift-violations.test.mjs clean-edits.test.mjs page-finish.test.mjs drift-parse.test.mjs live-motion.test.mjs live-load.test.mjs live-access.test.mjs live-look.test.mjs forms.test.mjs forms-told.test.mjs forms-sealed.test.mjs checks-sealed.test.mjs live-policy.test.mjs open-change.test.mjs open-path.test.mjs open-parts.test.mjs open-proof.test.mjs open-destination.test.mjs live-browser-copies.test.mjs old-browser.test.mjs old-rebuilt.test.mjs form-turned-away.test.mjs"
for s in $SLOW; do
  [ -e "$DIR/$s" ] || echo "  WARNING: the slow list names $s, which does not exist"
done
pass=0; fail=0; skipped=0; failed_names=""; missing=""
# How long one suite may take. A hang used to hold up everything behind it. The slow ones drive a
# browser or install packages, and the longest takes about half an hour on a busy computer.
LIMIT="${PALATE_TEST_LIMIT:-600}"; SLOW_LIMIT="${PALATE_TEST_LIMIT:-3600}"

run() { # label  command...
  local label="$1" limit="$LIMIT"; shift
  case " $SLOW " in *" $(basename "${@: -1}") "*) limit="$SLOW_LIMIT";; esac
  out="$(node "$DIR/limit.mjs" "$limit" "$@" 2>&1)"; code=$?
  if [ "$code" = "0" ]; then
    [ -z "$LOG_DIR" ] || printf '%s\n' "$out" > "$LOG_DIR/$label-${1##*/}.log"
    # A suite that ran nothing is not a pass, and one that ran part of itself says which part.
    # Shell suites print a line starting "SKIP:"; node prints a reason after each skipped test.
    why="$(printf '%s\n' "$out" | sed -n -e 's/^SKIP: *//p' -e 's/^﹣ .*([0-9.]*ms) # //p' | sort -u | head -3 | paste -sd ';' -)"
    ran="$(printf '%s\n' "$out" | sed -n 's/^ℹ pass //p')"
    n="$(printf '%s\n' "$out" | sed -n 's/^ℹ skipped //p')"
    # Node calls a file with no tests in it one pass, under the file's own name. A file that keeps its
    # own count says so, as "passed=21".
    if printf '%s\n' "$out" | grep -qE "^✔ .*$(basename "${@: -1}") \\(" && ! printf '%s\n' "$out" | grep -qE '^passed=[1-9]'; then ran=0; fi
    # A node suite says how many it ran. None at all is not a pass, whatever the reason.
    case "$*" in *"node --test"*) [ "${ran:-0}" != "0" ] || why="${why:-nothing in it ran}";; esac
    if [ -n "$why" ] && [ "${ran:-0}" = "0" ]; then
      printf '  %-34s NOT RUN: %s\n' "$label" "$why"; skipped=$((skipped+1)); missing="$missing\n  $label: $why"
    elif [ -n "$why" ]; then
      printf '  %-34s PASS, but %s of its tests did not run: %s\n' "$label" "$n" "$why"; pass=$((pass+1)); missing="$missing\n  $label ($n tests): $why"
    else
      printf '  %-34s PASS\n' "$label"; pass=$((pass+1))
    fi
  else
    [ -z "$LOG_DIR" ] || printf '%s\n' "$out" > "$LOG_DIR/$label-${1##*/}.log"
    if [ "$code" = "124" ]; then printf '  %-34s *** FAIL *** stopped after %s seconds\n' "$label" "$limit"; else printf '  %-34s *** FAIL ***\n' "$label"; fi; fail=$((fail+1)); failed_names="$failed_names $label"
    printf '%s\n' "$out" | tail -6 | sed 's/^/      /'
  fi
}

echo "shell suites"
for t in "$DIR"/*.test.sh; do
  [ -e "$t" ] || continue
  n="$(basename "$t" .test.sh)"
  case " $SLOW " in *" $(basename "$t") "*) [ "$FAST" = "1" ] && { printf '  %-34s skipped (--fast)\n' "$n"; skipped=$((skipped+1)); continue; };; esac
  run "$n" bash "$t"
done

echo "node suites"
for t in "$DIR"/*.test.mjs; do
  [ -e "$t" ] || continue
  n="$(basename "$t" .test.mjs)"
  case " $SLOW " in *" $(basename "$t") "*) [ "$FAST" = "1" ] && { printf '  %-34s skipped (--fast)\n' "$n"; skipped=$((skipped+1)); continue; };; esac
  # Said out loud, because node prints another style when its output goes to a pipe on older versions.
  # The longest one runs in three parts at once, which adds up what ran and fails if any of it didn't.
  if [ "$n" = "live-motion" ]; then run "$n" env NODE_OPTIONS= node "$DIR/parts.mjs" 3 "$t"; continue; fi
  run "$n" env NODE_OPTIONS= node --test --test-reporter=spec "$t"
done

echo "---"
echo "passed=$pass failed=$fail skipped=$skipped"
[ -z "$missing" ] || printf 'not run on this machine, so not counted as passed:%b\n' "$missing"
[ $((pass+fail)) -gt 0 ] || { echo "Nothing ran, so nothing passed."; exit 1; }
[ "$fail" -eq 0 ] || { echo "failed:$failed_names"; exit 1; }
