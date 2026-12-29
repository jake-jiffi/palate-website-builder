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
import { folderAfter, ownProject, pathIn, siteNames, sitesIn, touchedSince, turnBegan } from "./live-site.mjs";

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ships = () => fs.existsSync(path.join(PACKAGE, "scripts/live/drift/keep.mjs"));
/** The command's answer. null: this package has no keep command. { unchecked: true }: it gave none. */
export function keep(event, project, timeout) {
  if (!ships()) return null;
  const r = spawnSync(process.execPath, [path.join(PACKAGE, "scripts/palate.mjs"), "keep", "--event", event, ...(event === "publish" ? ["--limit", String(Math.round(Math.max(timeout - 20_000, timeout / 2)))] : []), "--project", project], { cwd: project, encoding: "utf8", timeout, maxBuffer: 16 * 1024 * 1024 });
  try {
    const answer = JSON.parse(r.stdout);
    if (answer && typeof answer === "object" && typeof answer.ok === "boolean") return answer;
  } catch { /* below */ }
  return { unchecked: true };
}

// A command that puts the site on the internet, at the start of a command or after ; & | or a new line.
const RUNNER = String.raw`(?:(?:npx|bunx)\s+(?:-\S+\s+)*|(?:pnpm|yarn)\s+(?:dlx|exec)\s+|npm\s+exec\s+(?:--\s+)?)?`;
const START = String.raw`(?:^|[;&|\n(]\s*|\b(?:ba|z)?sh\s+-\w*c\s+["'])(?:(?:time|env|nohup)\s+)?(?:\w+=\S*\s+)*`;
const VERCEL = new RegExp(`${START}${RUNNER}vercel(?:@\\S+)?(?=\\s)([^;&|\\n)]*)`, "g");
const SCRIPT = new RegExp(`${START}(?:(?:npm|pnpm|yarn|bun)\\s+(?:(?:--prefix|--dir|--cwd|-C)[= ]\\s*(\"[^\"]*\"|'[^']*'|\\S+)\\s+)?run\\s+|(?:pnpm|yarn)\\s+)deploy(?=[\\s;&|)\"']|$)`, "g");
/** The folder each command that goes live is run on, given where the whole line starts. */
function goingLive(command, cwd) {
  const text = String(command || "").replace(/\\\r?\n/g, " ");
  const folders = [...text.matchAll(SCRIPT)].map((m) => { const at = folderAfter(text.slice(0, m.index), cwd); return m[1] ? pathIn(at, m[1]) : at; });
  for (const { index, 1: tail } of text.matchAll(VERCEL)) {
    const rest = (tail.match(/["']/g) || []).length % 2 ? tail.replace(/["']\s*$/, "") : tail; // the quote that closes `sh -c "..."`
    if (/^\s+(?:-\S+\s+)*(?:ls|list|logs?|inspect|env|pull|domains|alias(?=\s+(?:ls|list|rm|remove)\b|\s*$)|whoami|link|project|teams|certs|dns)(?=\s|$)/.test(rest)) continue;
    if (!/\s--prod(?:uction)?(?=\s|$)|\s--target[= ]production(?=\s|$)|^\s+(?:-\S+\s+)*(?:promote|alias)(?=\s|$)/.test(rest)) continue;
    const at = folderAfter(text.slice(0, index), cwd);
    const flag = /\s--cwd[= ]\s*("[^"]*"|'[^']*'|\S+)/.exec(rest)?.[1];
    const named = (flag ? [flag] : (rest.match(/"[^"]*"|'[^']*'|\S+/g) || []).filter((w) => !/^(?:-.*|deploy|promote|alias|set)$/.test(w))).map((w) => pathIn(at, w));
    folders.push(named.find((f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } }) || at);
  }
  return folders;
}
export const goesLive = (command) => goingLive(command, process.cwd()).length > 0;

const real = (at) => { try { return fs.realpathSync(at); } catch { return path.resolve(at); } };
const contains = (root, folder) => { const way = path.relative(real(root), real(folder)); return !way.startsWith("..") && !path.isAbsolute(way); };

async function main() {
  let p; try { p = JSON.parse(fs.readFileSync(0, "utf8")); } catch { return; }
  const event = p.hook_event_name;
  if (!ships()) return;
  const cwd = p.cwd || process.cwd(), print = (value) => process.stdout.write(JSON.stringify(value) + "\n");
  if (event === "PreToolUse") {
    const deny = (why) => print({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: why } });
    // From a project of its own, what goes live is that project. A site inside it is not what is being published.
    const each = goingLive(p.tool_input?.command, cwd).map((folder) => sitesIn(folder).filter((s) => !s.error && (!ownProject(folder) || contains(s.root, folder))));
    const unclear = each.find((sites) => sites.length > 1);
    if (unclear) return deny(`There is more than one Palate site here (${siteNames(unclear)}), so nothing has been checked or put live. Ask which one is going live, then run it from that site's folder.`);
    const roots = [...new Set(each.flat().map((s) => s.root))];
    const live = [], context = [];
    for (const root of roots) {
      const a = keep("publish", root, 180_000 / roots.length);
      if (a?.unchecked) {
        // No answer isn't a fault. A private key is still looked for, because that can't be taken back.
        try {
          const { keysIn, keyWords } = await import("../scripts/live/audit/publish.mjs"), keys = keysIn(root).filter((k) => k.code === "secret_published");
          if (keys.length) return deny(`This has to be fixed before the site goes live. Tell the owner, and never repeat the key:\n${keyWords(keys)}`);
        } catch { /* said below: it wasn't checked */ }
        live.push("I couldn't check this site before it went live, because the check gave no answer in time. Open it once it's up, and ask me to look it over.");
        continue;
      }
      if (a && !a.ok) return deny(a.do || "Something on this site isn't finished. Run the check again to see what.");
      if (a?.live) live.push(a.live);
      if (a?.context) context.push(a.context);
    }
    // Going ahead, with something nobody answered. The person hears it now, while it's easy to change.
    if (live.length || context.length) print({ ...(live.length && { systemMessage: live.join("\n") }), ...(context.length && { hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: context.join("\n\n") } }) });
  } else if (event === "Stop") {
    // From the folder above, a site is only checked when this turn changed it: the check also corrects
    // files, and work on something else is no reason to. Every site is still checked before it goes live.
    let sites = sitesIn(cwd).filter((s) => !s.error);
    if (sites.length && !contains(sites[0].root, cwd)) { const began = turnBegan(p.transcript_path); sites = began === null ? [] : sites.filter((s) => touchedSince(s.root, began)); }
    if (sites.length !== 1) return;
    const a = keep("edit", sites[0].root, 20_000);
    if (!a || a.active === false) return;
    if (a.unchecked) return print({ systemMessage: "Palate couldn't check the last changes to this site. They're saved, and they'll be checked before anything goes live." });
    if (!a.ok && !a.repeat && !p.stop_hook_active && a.do) return print({ decision: "block", reason: a.do });
    if (Array.isArray(a.say) && a.say.length) print({ systemMessage: a.say.join("\n") });
  }
}
if (invokedDirectly(import.meta.url)) { try { await main(); } catch { /* never wedge a session */ } process.exit(0); }
