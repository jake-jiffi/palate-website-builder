#!/usr/bin/env bash
# scripts/test/lib/serve.sh - a web server for a suite, and a wait until it really answers.
#
# Usage:  source this file with TMP set to the suite's own folder, then
#           serve_folder <name> <folder> <page> <words on that page> || exit 1
#         It sets SERVE_URL. Put `kill $SERVE_PIDS` in the suite's trap.
# Exit:   non-zero when the server never answers with that page, after a plain line that names the
#         server, says what it did and how long it was waited for. That is a failure and never a skip.
#
# PALATE_SERVE_LIMIT is how many seconds to wait. PALATE_TEST_SERVER is another server to start in
# this one's place, which is how the failures can be seen.
SERVE_LIMIT="${PALATE_SERVE_LIMIT:-180}"
SERVE_WITH="${PALATE_TEST_SERVER:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/serve-folder.mjs}"
SERVE_PIDS=""
SERVE_URL=""

serve_folder() { # <name> <folder> <page> <words on that page>
  local name="$1" folder="$2" page="$3" words="$4" from=$SECONDS port="" code pid why="never answered"
  node "$SERVE_WITH" "$folder" "$TMP/$name.port" >"$TMP/$name.server.log" 2>&1 &
  pid=$!; SERVE_PIDS="$SERVE_PIDS $pid"
  while [ $((SECONDS - from)) -lt "$SERVE_LIMIT" ]; do
    [ -s "$TMP/$name.port" ] && port="$(cat "$TMP/$name.port")"
    if [ -n "$port" ]; then
      # The words, and not only an answer: another server could be on that port. 000 is no answer at all.
      code="$(curl -sS --noproxy '*' --max-time 5 -o "$TMP/$name.body" -w '%{http_code}' "http://127.0.0.1:$port$page" 2>>"$TMP/$name.server.log")"
      if [ "$code" = "200" ] && grep -qF -- "$words" "$TMP/$name.body"; then SERVE_URL="http://127.0.0.1:$port"; return 0; fi
      case "$code" in 000|"") ;; 200) why="answered with another page";; *) why="answered with a $code, and not the page";; esac
    fi
    kill -0 "$pid" 2>/dev/null || { why="$why, and stopped"; break; }
    sleep 0.2
  done
  tail -20 "$TMP/$name.server.log"
  echo "FAIL - the web server for the $name page $why. Waited $((SECONDS - from)) seconds of the $SERVE_LIMIT allowed."
  return 1
}
