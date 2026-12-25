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
