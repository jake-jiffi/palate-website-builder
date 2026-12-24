#!/usr/bin/env node
/**
 * hooks/palate-keep.mjs - keeps a finished site right after it is finished (Stop, and PreToolUse on Bash).
 *
 * The work is in the package's `palate.mjs keep` command. This decides when to ask it and what to do
 * with the answer:
 *   Stop        an edit that left something wrong holds the stop once, with what to do about it
 *   PreToolUse  going live waits for the full check, and is refused when the check fails or can't run
 * (SessionStart asks it too, from palate-sessionstart.mjs.)
 * It calls the plugin's own copy, never the site's: a finished site pins an older runtime.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { invokedDirectly } from "../scripts/lib/invoked-directly.mjs";
import { inspectWorkflow } from "../scripts/lib/workflow-route.mjs";

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The command's answer. null: this package has no keep command. { unchecked: true }: it gave none. */
export function keep(event, project, timeout) {
  if (!fs.existsSync(path.join(PACKAGE, "scripts/live/drift/keep.mjs"))) return null;
  const r = spawnSync(process.execPath, [path.join(PACKAGE, "scripts/palate.mjs"), "keep", "--event", event, "--project", project], { cwd: project, encoding: "utf8", timeout, maxBuffer: 16 * 1024 * 1024 });
  try {
    const answer = JSON.parse(r.stdout);
    if (answer && typeof answer === "object" && typeof answer.ok === "boolean") return answer;
  } catch { /* below */ }
  return { unchecked: true };
}

// A command that puts the site on the internet, at the start of a command or after ; & | or a new line.
const RUNNER = String.raw`(?:(?:npx|bunx)\s+(?:-\S+\s+)*|(?:pnpm|yarn)\s+(?:dlx|exec)\s+|npm\s+exec\s+(?:--\s+)?)?`;
const START = String.raw`(?:^|[;&|\n(]\s*)(?:\w+=\S*\s+)*`;
const VERCEL = new RegExp(`${START}${RUNNER}vercel(?:@\\S+)?(?=\\s)([^;&|\\n]*)`, "g");
const SCRIPT = new RegExp(`${START}(?:(?:npm|pnpm|yarn|bun)\\s+run\\s+|(?:pnpm|yarn)\\s+)deploy(?=\\s|$)`);
export function goesLive(command) {
  const text = String(command || "").replace(/\\\r?\n/g, " ");
  if (SCRIPT.test(text)) return true;
  for (const [, rest] of text.matchAll(VERCEL)) if (/\s--prod(?:uction)?(?=\s|$)|\s--target[= ]production(?=\s|$)|^\s+(?:-\S+\s+)*promote(?=\s|$)/.test(rest)) return true;
  return false;
}

function main() {
  let p; try { p = JSON.parse(fs.readFileSync(0, "utf8")); } catch { return; }
  const event = p.hook_event_name;
  if (event === "PreToolUse" && !goesLive(p.tool_input?.command)) return;
  const route = inspectWorkflow([p.cwd || process.cwd()]);
  if (route.kind !== "live") return;
  const print = (value) => process.stdout.write(JSON.stringify(value) + "\n");
  if (event === "PreToolUse") {
    const a = keep("publish", route.root, 180_000);
    if (!a || a.ok) return;
    print({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: a.do || "This site couldn't be checked, so it hasn't been put live. Nothing changed online. Run the check again, and say what stopped it if it fails twice." } });
  } else if (event === "Stop") {
    const a = keep("edit", route.root, 20_000);
    if (!a || a.active === false) return;
    if (a.unchecked) return print({ systemMessage: "Palate couldn't check the last changes to this site. They're saved, and they'll be checked before anything goes live." });
    if (!a.ok && !a.repeat && !p.stop_hook_active && a.do) return print({ decision: "block", reason: a.do });
    if (Array.isArray(a.say) && a.say.length) print({ systemMessage: a.say.join("\n") });
  }
}
if (invokedDirectly(import.meta.url)) { try { main(); } catch { /* never wedge a session */ } process.exit(0); }
