#!/bin/sh
# Palate's hooks, builder and checks are Node programs, and the Claude app does not come with Node.
# Without it every other hook fails unseen, so this one is plain sh: it says so when a session opens,
# with the one thing to do. 22.12 is the oldest any Palate site runs on. A new site may need a later one,
# which setup and the starter check for themselves, so a working older site is not stopped here.
v="$(node --version 2>/dev/null)"; v="${v#v}"
if [ -n "$v" ]; then
  old="$(printf '%s' "$v" | { IFS=. read -r a b c; 
    if [ "$a" -gt 22 ] || { [ "$a" -eq 22 ] && [ "$b" -ge 12 ]; }; then echo no; else echo yes; fi; } 2>/dev/null)"
  [ "$old" = no ] && exit 0
  what="Palate needs a newer version of Node, the free program its tools run on."
else
  what="Palate needs Node, a free program its tools run on, and this computer doesn't have it yet."
fi
printf '{"systemMessage":"%s Download the LTS installer from nodejs.org, run it, then quit and reopen Claude.","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Node is missing or too old, so nothing Palate builds or checks can run here. If the person asks for Palate work, tell them this before anything else, in one sentence with https://nodejs.org, and wait. Do not build a stand-in page."}}\n' "$what"
