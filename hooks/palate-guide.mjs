#!/usr/bin/env node
/**
 * hooks/palate-guide.mjs - one guide at a time.
 *
 * The library's server tells every session to call palate_guide before building. That is right for a
 * tool with no Palate plugin. In a session that has loaded this plugin's skill it is a second, longer
 * set of steps that disagrees with the first, so the call is answered with where to go instead.
 * A session that hasn't loaded the skill gets the guide as normal, and so does one we can't tell about.
 */
import fs from "node:fs";
import { invokedDirectly } from "../scripts/lib/invoked-directly.mjs";
import { palateTool } from "./tool-names.mjs";

// The folder can be called anything. What follows it is the skill's own first heading, with nothing between.
const LOADED = /Base directory for this skill: (?:(?!\\n)[^"\n])+\\n\\n# Palate website builder(?![^\\"])/;

/** Has this session loaded the skill? Read from the end back, a piece at a time: transcripts get long. */
export function skillLoaded(transcript) {
  const size = fs.statSync(transcript).size, piece = 1 << 20, file = fs.openSync(transcript, "r");
  try {
    for (let end = size; end > 0; end -= piece) {
      const from = Math.max(0, end - piece - 400), buffer = Buffer.alloc(end - from); // overlap, so a line across the join is still seen
      fs.readSync(file, buffer, 0, buffer.length, from);
      if (LOADED.test(buffer.toString("utf8"))) return true;
    }
    return false;
  } finally { fs.closeSync(file); }
}
function main() {
  const p = JSON.parse(fs.readFileSync(0, "utf8"));
  if (p.hook_event_name !== "PreToolUse" || palateTool(p) !== "palate_guide" || !p.transcript_path || !skillLoaded(p.transcript_path)) return;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "The Palate skill you've loaded is the guide. Carry on from the page it sends you to." } }) + "\n");
}
if (invokedDirectly(import.meta.url)) { try { main(); } catch { /* never wedge a call */ } process.exit(0); }
