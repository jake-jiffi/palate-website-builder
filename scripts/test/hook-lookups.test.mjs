// The local grade's two free lookups for someone who signed in instead of saving a token. The script
// cannot make the calls (there is no token on disk to make them with), so the assistant makes them and
// hooks/palate-lookups.mjs carries the numbers: 768 of them go in, and both answers are saved.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { readLookups, writeVector } from "../../hooks/palate-lookups.mjs";

const HOOK = fileURLToPath(new URL("../../hooks/palate-lookups.mjs", import.meta.url));
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "palate-lookups-")));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
const vector = Array.from({ length: 768 }, (_, i) => Math.sin(i) / 20);
let n = 0;
const folder = (under = ".") => { const d = path.join(scratch, String(++n), under, ".palate/grade"); fs.mkdirSync(d, { recursive: true }); return d; };
const site = (d) => path.resolve(d, "../..");
const run = (payload) => { const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(payload), encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout) : null; };
const name = (tool) => `mcp__plugin_palate-website-builder_palate__${tool}`;
const ask = (cwd, embedding = [0]) => run({ hook_event_name: "PreToolUse", cwd, tool_name: name("palate_taste_score"), tool_input: { embedding } });
const answer = (cwd, tool, value, tool_input = {}) => run({ hook_event_name: "PostToolUse", cwd, tool_name: name(tool), tool_input, tool_response: [{ type: "text", text: JSON.stringify(value) }] });

test("a placeholder becomes the page's real numbers", () => {
  const d = folder(); writeVector(d, vector);
  assert.deepEqual(ask(site(d)).hookSpecificOutput.updatedInput.embedding, vector);
  assert.equal(ask(site(d)).hookSpecificOutput.permissionDecision, undefined, "it fills the call in; it does not approve it");
});
test("it finds the site one folder down, and leaves real numbers and strangers alone", () => {
  const d = folder("my-site"); writeVector(d, vector);
  assert.equal(ask(path.resolve(site(d), "..")).hookSpecificOutput.updatedInput.embedding.length, 768);
  assert.equal(ask(site(d), vector), null);
  assert.equal(run({ hook_event_name: "PreToolUse", cwd: site(d), tool_name: "mcp__other__palate_taste_score", tool_input: { embedding: [0] } }), null);
  assert.equal(ask(site(folder())), null, "with nothing measured there is nothing to fill in");
});
test("both answers are saved, and read back for this page only", () => {
  const d = folder(); writeVector(d, vector);
  answer(site(d), "palate_taste_score", { percentile: 71, raw: 0.2 }, { embedding: vector });
  answer(site(d), "palate_grade_pack", { exemplars: [{ slug: "linear" }], system: "judge" }, { vertical: "hospitality" });
  assert.equal(readLookups(d, vector, "hospitality").taste.percentile, 71);
  assert.equal(readLookups(d, vector, "hospitality").pack.exemplars[0].slug, "linear");
  assert.equal(readLookups(d, vector.map((x) => x + 0.00001), "hospitality").taste.percentile, 71, "the same page photographed again is the same page");
  assert.equal(readLookups(d, vector.map((x, i) => (i % 9 ? x : -x)), "hospitality").taste, null, "a score for an older version of the page is not this page's");
  assert.equal(readLookups(d, vector, "health").pack, null, "nor are another trade's references");
});
test("an answer that arrives as plain text is saved too, which is how Claude Code 2.1.355 sends it", () => {
  const d = folder(); writeVector(d, vector);
  run({ hook_event_name: "PostToolUse", cwd: site(d), tool_name: name("palate_taste_score"), tool_input: { embedding: [0] }, tool_response: '{"raw":0.92,"percentile":74.7}' });
  assert.equal(readLookups(d, vector, undefined).taste.percentile, 74.7);
});
test("a refusal or nonsense is not saved as an answer", () => {
  const d = folder(); writeVector(d, vector);
  run({ hook_event_name: "PostToolUse", cwd: site(d), tool_name: name("palate_taste_score"), tool_input: { embedding: vector }, tool_response: { isError: true, content: [{ type: "text", text: "Taste scoring refused" }] } });
  answer(site(d), "palate_taste_score", { error: "quota_exceeded" }, { embedding: vector });
  assert.equal(readLookups(d, vector, undefined).taste, null);
});
test("it will not write through a link", () => {
  const d = folder(), target = path.join(scratch, "elsewhere.json"); writeVector(d, vector); fs.writeFileSync(target, "mine");
  fs.symlinkSync(target, path.join(d, "lookup-taste.json"));
  answer(site(d), "palate_taste_score", { percentile: 71 }, { embedding: vector });
  assert.equal(fs.readFileSync(target, "utf8"), "mine");
});
