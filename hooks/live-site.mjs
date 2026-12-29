/**
 * hooks/live-site.mjs - which live-design site is this about? One answer for every hook that asks.
 *
 * `init` wants an empty folder, so Claude usually makes the site in a folder of its own and stays one
 * above it. A hook that looks only where Claude is working, and up from there, misses the site.
 *
 * The order: a path the call itself names, then the working folder and the folders above it, then the
 * folders directly inside it. Nothing deeper. Two sites inside one folder come back as two, because
 * guessing could spend one client's money on another's site: each hook says what it does about that.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { editedPaths, inspectWorkflow } from "../scripts/lib/workflow-route.mjs";

const MARKER = "palate.project.json";
const LOOK = 5000; // names in one folder, far past any folder of sites
const isFolder = (dir) => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };

/** The site a path is in: [{ root, state }], [{ root, error }] when its file can't be read, or []. */
function siteOf(target) {
  const route = inspectWorkflow([target]);
  return route.kind === "live" ? [{ root: route.root, state: route.state }] : route.kind === "unsupported" ? [{ root: target, error: route.error }] : [];
}
/** The sites for a folder: the one it is in, or the ones directly inside it. */
export function sitesIn(folder) {
  const own = siteOf(folder); if (own.length) return own;
  let names = []; try { names = fs.readdirSync(folder); } catch { return []; }
  const found = new Map();
  for (const name of names.slice(0, LOOK)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    try { fs.lstatSync(path.join(folder, name, MARKER)); } catch { continue; }
    for (const site of siteOf(path.join(folder, name))) found.set(site.root, site);
  }
  return [...found.values()];
}

/** A folder that is a project of its own: publishing from it publishes that, not a site inside it. */
export const ownProject = (folder) => ["package.json", ".vercel/project.json", "index.html"].some((name) => fs.existsSync(path.join(folder, name)));

/** When this turn began: the person's last message in the session's own record. null when it can't be told. */
export function turnBegan(transcript) {
  let lines; try { if (fs.statSync(transcript).size > 256e6) return null; lines = fs.readFileSync(transcript, "utf8").split("\n"); } catch { return null; }
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"user"')) continue;
    let entry; try { entry = JSON.parse(lines[i]); } catch { continue; }
    // A tool's result and Claude Code's own notes are filed under "user" as well.
    const content = entry.message?.content;
    if (entry.type !== "user" || entry.isMeta || entry.isSidechain || entry.origin?.kind === "task-notification" || (Array.isArray(content) && content.some((part) => part?.type === "tool_result"))) continue;
    const at = Date.parse(entry.timestamp); return Number.isFinite(at) ? at : null;
  }
  return null;
}
/** Has anything the site is made of changed since then? However it was changed: a tool, a command, a script. */
export function touchedSince(root, time) {
  const newer = (at) => { let stat; try { stat = fs.lstatSync(at); } catch { return false; } return stat.mtimeMs >= time || (stat.isDirectory() && fs.readdirSync(at).some((name) => newer(path.join(at, name)))); };
  return ["src", "public", "astro.config.mjs", "package.json"].some((name) => newer(path.join(root, name)));
}

const WORD = String.raw`("[^"]*"|'[^']*'|(?:\\.|[^\s;&|()"'\\])+)`;
const CD = new RegExp(String.raw`(?:^|[;&|\n({"'\x60]\s*)(?:cd|pushd)\s+(?:--\s+)?${WORD}`, "g");
/** A path as a command line writes it, from a folder. */
export function pathIn(folder, word) {
  const plain = /^["']/.test(word) ? word.slice(1, -1) : word.replace(/\\(.)/g, "$1");
  return path.resolve(folder, plain.replace(/^~(?=\/|$)/, os.homedir()));
}
/** Where a command is by its end, following each `cd` to a folder that exists. */
export function folderAfter(command, cwd) {
  let at = cwd;
  for (const [, word] of String(command || "").matchAll(CD)) {
    const next = [pathIn(at, word), pathIn(cwd, word)].find(isFolder);
    if (next) at = next;
  }
  return at;
}

/** The sites this tool call is about. */
export function sitesFor(payload) {
  const cwd = payload.cwd || process.cwd(), input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};
  let named = []; try { named = editedPaths({ ...payload, tool_input: input }); } catch { /* no path in it */ }
  if (typeof input.command === "string" && payload.tool_name === "Bash") named = [folderAfter(input.command, cwd)];
  const found = new Map(named.flatMap(siteOf).map((site) => [site.root, site]));
  return found.size ? [...found.values()] : sitesIn(cwd);
}
/** "bakery and florist", for a sentence a person reads. */
export const siteNames = (sites) => sites.map((s) => path.basename(s.root)).sort().join(" and ");
