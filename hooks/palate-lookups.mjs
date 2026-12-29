#!/usr/bin/env node
/**
 * hooks/palate-lookups.mjs - the local grade's two free lookups, without a token on disk.
 *
 * grade-local.mjs can call the library itself only when a token is saved on this computer. Someone who
 * signed in has none. The assistant can call the tools, but one of them takes 768 numbers, which is
 * thousands of tokens to retype and easy to get wrong. So the script saves the numbers, the assistant
 * calls palate_taste_score with a placeholder, this puts the numbers in (PreToolUse) and saves both
 * tools' answers (PostToolUse), and the script picks them up on its next run.
 */
import fs from "node:fs";
import path from "node:path";
import { invokedDirectly } from "../scripts/lib/invoked-directly.mjs";
import { palateTool } from "./tool-names.mjs";

const VECTOR = "embedding.json", TASTE = "lookup-taste.json", PACK = "lookup-pack.json";
/** The same page photographed twice is very nearly, not exactly, the same numbers. */
const samePage = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return ab / Math.sqrt(aa * bb) > 0.998;
};
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
function put(folder, name, value) {
  for (const p of [folder, path.dirname(folder), path.join(folder, name)]) { try { if (fs.lstatSync(p).isSymbolicLink()) return; } catch { /* not there yet */ } }
  fs.writeFileSync(path.join(folder, name), JSON.stringify(value) + "\n", { mode: 0o600 });
}

/** For grade-local.mjs: leave this page's numbers for the hook, and read back what it saved. */
export function writeVector(folder, embedding) { put(folder, VECTOR, { embedding }); }
export function readLookups(folder, embedding, vertical) {
  const taste = json(path.join(folder, TASTE)), pack = json(path.join(folder, PACK));
  return {
    taste: taste && samePage(taste.embedding, embedding) ? taste.result : null,
    pack: pack && (pack.vertical ?? null) === (vertical ?? null) ? pack.result : null,
  };
}

/** The grade folder in this site, or in a site one folder down; the newest when there are several. */
function gradeFolder(cwd) {
  let below = []; try { below = fs.readdirSync(cwd, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules").map((e) => path.join(cwd, e.name)); } catch { /* none */ }
  // Only a folder this site's own grade made: a file of that name with anything else in it is somebody else's.
  const age = (f) => { try { const saved = json(path.join(f, VECTOR))?.embedding; return Array.isArray(saved) && saved.length > 16 && saved.every(Number.isFinite) ? fs.statSync(path.join(f, VECTOR)).mtimeMs : 0; } catch { return 0; } };
  return [cwd, path.dirname(cwd), ...below].flatMap((d) => [path.join(d, ".palate/grade"), path.join(d, ".palate-shots")]).filter(age).sort((a, b) => age(b) - age(a))[0] || null;
}
function resultOf(response) {
  if (!response || response.isError === true || response.is_error === true) return null;
  if (response.structuredContent && typeof response.structuredContent === "object") return response.structuredContent;
  const blocks = typeof response === "string" ? [{ text: response }] : Array.isArray(response) ? response : response.content || [];
  for (const b of blocks) { try { const v = JSON.parse(b.text); if (v && typeof v === "object") return v; } catch { /* not this block */ } }
  return null;
}

function main() {
  const p = JSON.parse(fs.readFileSync(0, "utf8"));
  const tool = palateTool(p), input = p.tool_input || {};
  if (tool !== "palate_taste_score" && tool !== "palate_grade_pack") return;
  const folder = gradeFolder(p.cwd || process.cwd());
  if (!folder) return;
  if (p.hook_event_name === "PreToolUse") {
    if (tool !== "palate_taste_score" || (Array.isArray(input.embedding) && input.embedding.length > 16)) return;
    const saved = json(path.join(folder, VECTOR));
    if (Array.isArray(saved?.embedding)) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: { ...input, embedding: saved.embedding } } }) + "\n");
    return;
  }
  const result = resultOf(p.tool_response);
  if (tool === "palate_taste_score" && typeof result?.percentile === "number") {
    // The call may be reported with the placeholder, so the saved numbers say which page this was.
    const sent = Array.isArray(input.embedding) && input.embedding.length > 16 ? input.embedding : json(path.join(folder, VECTOR))?.embedding;
    if (sent) put(folder, TASTE, { embedding: sent, result });
  }
  if (tool === "palate_grade_pack" && Array.isArray(result?.exemplars)) put(folder, PACK, { vertical: input.vertical ?? null, result });
}
if (invokedDirectly(import.meta.url)) { try { main(); } catch { /* never wedge a call */ } process.exit(0); }
