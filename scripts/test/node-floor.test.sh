#!/usr/bin/env bash
# The oldest Node the starter runs on is what its own package.json says. Setup's check and the guides
# follow that number, so raising it there is the only edit, and this fails until the guides agree.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
REAL="$(command -v node)"; pass=0; fail=0
ok() { pass=$((pass+1)); }; bad() { fail=$((fail+1)); echo "FAIL - $1"; }
FLOOR="$(node -p "require('$ROOT/templates/live-astro-project/package.json').engines.node.replace('>=','')")"
IFS=. read -r A B C <<< "$FLOOR"
mkdir -p "$TMP/bin" "$TMP/work"
nodeok() {
  # A stand-in node that answers for its version and hands everything else to the real one.
  printf '#!/usr/bin/env bash\nexec "%s" --import "data:text/javascript,Object.defineProperty(process.versions,%%22node%%22,{value:%%22%s%%22})" "$@"\n' "$REAL" "$1" > "$TMP/bin/node"; chmod +x "$TMP/bin/node"
  (cd "$TMP/work" && PATH="$TMP/bin:$PATH" bash "$ROOT/scripts/detect-environment.sh" | sed -n 's/^NODE_OK=//p')
}
for case in "$FLOOR:yes" "$A.$((B+1)).0:yes" "$((A+2)).0.0:yes" "$A.$((B-1)).99:no" "$((A-2)).19.0:no" "$A.9.0:no"; do
  got="$(nodeok "${case%:*}")"; [ "$got" = "${case#*:}" ] && ok || bad "Node ${case%:*}: NODE_OK=$got, want ${case#*:}"
done
ASTRO="$(node -p "require('$ROOT/templates/live-astro-project/package-lock.json').packages['node_modules/astro'].engines.node.replace('>=','')")"
[ "$ASTRO" = "$FLOOR" ] && ok || bad "the starter says $FLOOR and the Astro it installs needs $ASTRO"
SHORT="${FLOOR%.0}"
for f in README.md INSTALL.md commands/setup.md; do
  grep -qF "$SHORT or later" "$ROOT/$f" && ok || bad "$f does not say \"$SHORT or later\""
done
echo "passed=$pass failed=$fail"; [ "$fail" -eq 0 ]
