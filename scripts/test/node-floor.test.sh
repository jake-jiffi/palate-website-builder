#!/usr/bin/env bash
# The starter's Astro refuses to start below Node 22.23.4, so "22 or newer" is not a check.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
REAL="$(command -v node)"; pass=0; fail=0
mkdir -p "$TMP/bin" "$TMP/work"
for case in 20.19.0:no 22.9.0:no 22.12.0:no 22.23.3:no 22.23.4:yes 22.30.0:yes 23.0.0:yes 24.1.0:yes; do
  v="${case%:*}"; want="${case#*:}"
  # A stand-in node that answers for its version and hands everything else to the real one.
  printf '#!/usr/bin/env bash\nexec "%s" --import "data:text/javascript,Object.defineProperty(process.versions,%%22node%%22,{value:%%22%s%%22})" "$@"\n' "$REAL" "$v" > "$TMP/bin/node"; chmod +x "$TMP/bin/node"
  got="$(cd "$TMP/work" && PATH="$TMP/bin:$PATH" bash "$ROOT/scripts/detect-environment.sh" | sed -n 's/^NODE_OK=//p')"
  if [ "$got" = "$want" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL - Node $v: NODE_OK=$got, want $want"; fi
done
grep -q "22.23.4" "$ROOT/README.md" && grep -q "22.23.4" "$ROOT/INSTALL.md" && grep -q "22.23.4" "$ROOT/commands/setup.md" && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL - the guides do not name the version the check needs"; }
echo "passed=$pass failed=$fail"; [ "$fail" -eq 0 ]
