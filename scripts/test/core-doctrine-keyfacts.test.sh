#!/usr/bin/env bash
# These assertions protect the retained legacy workflow. New live-design routing is tested separately.
# Key-fact cross-check (the "improve everywhere" backstop). The portable doctrine
# (references/core-doctrine.md) is a hand-distilled view of the full plugin doctrine. A diff
# guard cannot prove a SUMMARY matches its source, so this asserts the load-bearing CLOSED FACTS
# stay consistent: if LEGACY.md / anti-patterns.md change one of these, the doctrine must too
# (and then `node scripts/gen-skill-lite.mjs` reships every tool). Mechanical, deterministic.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
D="$DIR/references/core-doctrine.md"
S="$DIR/LEGACY.md"
A="$DIR/references/anti-patterns.md"
fail() { echo "FAIL: $1"; exit 1; }

# 1. The build spine + the MCP namespace must be present in BOTH the doctrine and LEGACY.md.
for f in DIVERGE CONVERGE COMMISSION EXPLORE "mcp__palate"; do
  grep -q "$f" "$D" || fail "doctrine is missing '$f' (the build spine / MCP namespace)"
  grep -q "$f" "$S" || fail "LEGACY.md is missing '$f' but the doctrine has it (they diverged)"
done

# 2. The doctrine and LEGACY.md must NOT carry a cap number or a hardcoded upgrade link of their
#    own. The enforced cap lives in the MCP, which deploys on its own; both docs once said 50 for
#    weeks after enforcement moved to 20, and a version of this test that demanded "20 deep" passed
#    the whole time because they were consistently wrong together. The wall now quotes the
#    refusal's own words and link, and names the billing page only as the fallback.
for f in "$D" "$S"; do
  if grep -qE "(20|25|50) deep|a month\)" "$f"; then fail "$(basename "$f") restates a cap number; quote the refusal instead"; fi
  grep -q "refusal" "$f" || fail "$(basename "$f") lost the rule to use the refusal's own link"
  grep -q "dashboard/billing" "$f" || fail "$(basename "$f") lost the billing-page fallback"
done

# 3. Every banned-as-default face the lint enforces (anti-patterns.md) must appear in the
#    doctrine, so a new ban in the lint forces a doctrine update.
for face in Inter Roboto Arial "Space Grotesk" "Instrument Serif" Fraunces Geist "Bricolage" "Hanken"; do
  grep -qi "$face" "$A" || continue          # only enforce faces the lint actually bans now
  grep -qi "$face" "$D" || fail "anti-patterns.md bans '$face' but core-doctrine.md omits it (re-curate)"
done

# 4. The doctrine must carry its load-bearing closed lists (cannot be trimmed away).
grep -qi "imagery" "$D" || fail "doctrine lost the imagery-cliche list"
grep -q "44" "$D"       || fail "doctrine lost the perceptual-floor numbers (e.g. 44px touch target)"
grep -qiE "axis|axes" "$D" || fail "doctrine lost the visual-rubric axes"
grep -qi "quota_exceeded" "$D" || fail "doctrine lost the quota hard-stop"

echo "PASS: core-doctrine.md key facts agree with LEGACY.md + anti-patterns.md"
