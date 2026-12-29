#!/usr/bin/env bash
# Tests the axe pass inside verify-rendered.mjs: the accessibility rules the GRADER
# scores, run locally at every viewport so a build that clears this gate does not lose
# those points on a re-grade.
#
# Three directions, because the first two alone would have passed every silent-skip bug
# this product has shipped:
#   1. a page with real violations FIRES, one finding per rule
#   2. a clean page is SILENT (no false positives; axe `incomplete` must never block)
#   3. a MISSING axe-core BLOCKS LOUDLY rather than reporting a clean page
set -uo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
VR="$DIR/../reference-capture/verify-rendered.mjs"
NM="$DIR/../reference-capture/node_modules/axe-core"
FIX="$DIR/fixtures/a11y"
TMP="$(mktemp -d)"; pass=0; fail=0
source "$DIR/lib/serve.sh"
trap 'kill $SERVE_PIDS 2>/dev/null; rm -rf "$TMP"' EXIT

failed=""
check() {
  local desc="$1" got="$2" want="$3"
  if [ "$got" = "$want" ]; then echo "ok   - $desc"; pass=$((pass + 1));
  else failed="${failed}FAIL - $desc (got '$got', want '$want')
"; fail=$((fail + 1)); fi
}

# Runs the script over a page, and keeps what it says.
render() { node "$VR" --url "$2" --routes / --out "$TMP/$1" >"$TMP/$1.log" 2>&1; }

# Each page is served from a copy that says a mark of its own to the browser's console, new for every
# run. The script reports what a page says there, at each size, so the mark in its own result is the
# proof that the browser had this very page and not another.
MARK="seen-$$-$RANDOM"
serve_page() { # <name>
  mkdir -p "$TMP/pages/$1"
  { cat "$FIX/$1/index.html"; echo "<script>console.error('$MARK-$1')</script>"; } >"$TMP/pages/$1/index.html"
  serve_folder "$1" "$TMP/pages/$1" / "$MARK-$1"
}

# Nothing below means anything unless the browser had the page, and a clean page least of all: no
# page has no faults either. It ends the suite when the mark isn't there at all three sizes, or when
# the page came with an error or couldn't be scanned.
loaded() { # <run> <page>
  local size why
  why="$(grep -m1 -E '^/ @.*(navigation failed|server returned [0-9]|status of [45][0-9][0-9]|accessibility scan could not run)' "$TMP/$1.log")"
  for size in mobile tablet desktop; do
    [ -n "$why" ] || grep -qE "^/ @$size .*console error: $MARK-$2\$" "$TMP/$1.log" || why="At the $size size the browser had another page, or none."
  done
  [ -z "$why" ] && return 0
  tail -40 "$TMP/$1.log"
  echo "FAIL - the $2 page was not seen, so none of its rules were read. $why"
  exit 1
}

serve_page broken || exit 1; BROKEN="$SERVE_URL"
serve_page clean || exit 1; CLEAN="$SERVE_URL"

# 1. Every rule fires, at all three viewports. Rules are asserted individually: a
#    total-count assertion passes even when one rule silently stops working.
render broken "$BROKEN"; loaded broken broken
for rule in color-contrast button-name link-name label image-alt html-has-lang \
            document-title landmark-one-main heading-order; do
  n=$(node -e "const f=require('$TMP/broken/interaction.json').interaction_failures;
      console.log(f.filter(x=>x.rule==='$rule').length)")
  check "$rule fires at all 3 viewports" "$n" "3"
done

# Blocking entries must carry `msg`: the stop hook samples that field, and without it the
# build is blocked with [object Object], which an agent cannot act on.
withmsg=$(node -e "const f=require('$TMP/broken/interaction.json').interaction_failures;
    console.log(f.every(x=>typeof x.msg==='string'&&x.msg.length>20))")
check "every blocking entry carries an actionable msg" "$withmsg" "true"

# 2. No false positives. Counted over AXE rules only: this file tests the axe pass, and
# the same artefact also carries design-measure findings (the fixture's 20px link genuinely
# misses WCAG 2.5.8), which are a separate gate with its own coverage.
render clean "$CLEAN"; loaded clean clean
n=$(node -e "const f=require('$TMP/clean/interaction.json').interaction_failures;
    const AXE=['color-contrast','button-name','link-name','input-button-name','select-name',
      'label','form-field-multiple-labels','html-has-lang','document-title','image-alt',
      'landmark-one-main','heading-order'];
    console.log(f.filter(x=>AXE.includes(x.rule)).length)")
check "clean page produces zero axe findings" "$n" "0"

# 3. A missing dependency is a BLOCKED gate, not a pass.
mv "$NM" "$NM.hidden"
render noaxe "$CLEAN"
mv "$NM.hidden" "$NM"; loaded noaxe clean
grep -q "UNMEASURED" "$TMP/noaxe.log" && r=yes || r=no
check "missing axe-core reports UNMEASURED, never clean" "$r" "yes"

# What the script said comes first, so that the checks that failed are the last thing anybody reads.
if [ "$fail" -gt 0 ]; then for name in broken clean noaxe; do echo "---- what the script said on the $name run"; cat "$TMP/$name.log"; done; printf '%s' "$failed"; fi
echo "----"
echo "verify-rendered-a11y.test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
