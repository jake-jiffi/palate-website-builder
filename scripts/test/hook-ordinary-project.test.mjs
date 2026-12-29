/**
 * An app Palate didn't set up is none of its business, whatever its files are called.
 *
 * THE FAULT THIS PINS. The recorder rewrote `build-manifest.json` in an ordinary app, because any folder with
 * package.json and src/pages was taken for a Palate build. So every hook that can write, run a gate or speak is
 * fired here at apps whose files share our names, with their own things in them. Nothing in the app or in the
 * home folder may change, and nothing may be said. The last tests are the other half: where Palate did set the
 * project up, the same hooks still do their work.
 *
 * A refused library call is left out on purpose: the person asked Palate for something and is told why it
 * failed, wherever they are (wall-notice.test.mjs).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PACKAGE = fileURLToPath(new URL("../../", import.meta.url));
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ordinary-app-")));
test.after(() => fs.rmSync(base, { recursive: true, force: true }));
let n = 0;
const room = () => { const dir = path.join(base, String(++n)), home = path.join(dir, "home"), work = path.join(dir, "work"), temp = path.join(dir, "temp"); for (const at of [home, work, temp]) fs.mkdirSync(at, { recursive: true }); return { dir, home, work, temp }; };
const write = (root, name, value) => { const at = path.join(root, name); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, typeof value === "string" ? value : JSON.stringify(value)); return at; };
const read = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
/** Every file and folder under here, and every byte. */
const all = (root) => Object.fromEntries(fs.readdirSync(root, { recursive: true, withFileTypes: true }).map((e) => { const at = path.join(e.parentPath, e.name); return [path.relative(root, at), e.isSymbolicLink() ? `link to ${fs.readlinkSync(at)}` : e.isDirectory() ? "folder" : fs.readFileSync(at).toString("base64")]; }).sort(([a], [b]) => (a < b ? -1 : 1)));
const run = ({ home, temp }, args, input, env = {}) => spawnSync(process.execPath, args, { input: input && JSON.stringify(input), encoding: "utf8", timeout: 60_000, env: { PATH: process.env.PATH, HOME: home, TMPDIR: temp, ...env } });
const fire = (place, hook, payload, env) => run(place, [path.join(PACKAGE, "hooks", `palate-${hook}.mjs`)], { session_id: "s", ...payload }, env);

/** The app's own files. They use our names, and words our record uses as well. */
const THEIRS = { name: "shop", schema: "v2", library: "react", business: "Orders", sections: ["cart", "checkout"], variants: ["dark"], started: "2026-01-05T09:00:00Z", files_written: ["src/pages/index.astro"], project: "/srv/shop" };
/** What an older Palate left in apps like this one. Nobody asked for that either. */
const LEFT = { schema: 3, mcp_calls: [], references_surveyed: [], files_written: ["src/pages/index.astro"], grounding: { state: "ungrounded", mcp_calls: 0 } };
function app(root, { pages = "src/pages", manifest = THEIRS } = {}) {
  write(root, "package.json", { name: "shop" }); write(root, `${pages}/index.astro`, "<h1>Shop</h1>"); write(root, "src/lib/cart.ts", "export {}");
  if (manifest !== null) write(root, "build-manifest.json", manifest);
  write(root, "verify-report.json", { verdict: "fail" }); write(root, ".palate-shots/embedding.json", { model: "clip", size: 768 }); write(root, ".palate-skill-state.json", { theme: "dark" });
  const index = write(root, ".palate/index.json", { colours: ["red"] }), old = new Date(Date.now() - 3_600_000); fs.utimesSync(index, old, old); return root;
}
const APPS = {
  "an Astro app with a manifest of its own": { at: (work) => app(work) },
  "the same app, one folder below the session": { at: (work) => { app(path.join(work, "shop")); return work; }, inside: "shop" },
  "an app with no src/pages": { at: (work) => app(work, { pages: "src/app" }), page: "src/app/index.astro" },
  "an app an older Palate left a manifest in": { at: (work) => app(work, { manifest: LEFT }) },
  "an app whose manifest isn't JSON": { at: (work) => app(work, { manifest: "version: 2\n" }) },
  "an app with no manifest": { at: (work) => app(work, { manifest: null }) },
};
const found = { content: [{ type: "text", text: JSON.stringify({ results: [{ slug: "linear" }] }) }] };
/** Every hook that can write, run a gate or speak, and what sets it off. */
const EVENTS = {
  "a file is written": ["manifest", (cwd, page) => ({ hook_event_name: "PostToolUse", cwd, tool_name: "Write", tool_input: { file_path: page }, tool_response: { ok: true } })],
  "a file is edited": ["manifest", (cwd, page) => ({ hook_event_name: "PostToolUse", cwd, tool_name: "Edit", tool_input: { file_path: page }, tool_response: { ok: true } })],
  "a patch is applied": ["manifest", (cwd, page) => ({ hook_event_name: "PostToolUse", cwd, tool_name: "apply_patch", tool_input: { command: `*** Begin Patch\n*** Update File: ${page}\n@@\n-a\n+b\n*** End Patch` }, tool_response: { ok: true } })],
  "the library answers": ["manifest", (cwd) => ({ hook_event_name: "PostToolUse", cwd, tool_name: "mcp__palate__refs_search", tool_use_id: "a", tool_input: { query: "shop" }, tool_response: found })],
  "the library can't be reached": ["manifest", (cwd) => ({ hook_event_name: "PostToolUseFailure", cwd, tool_name: "mcp__palate__refs_get", tool_use_id: "b", tool_input: { slug: "linear" }, error: "connection reset" })],
  "a page is about to be written": ["pretooluse", (cwd, page) => ({ hook_event_name: "PreToolUse", cwd, tool_name: "Write", tool_input: { file_path: page } })],
  "a workflow is about to run": ["pretooluse", (cwd) => ({ hook_event_name: "PreToolUse", cwd, tool_name: "Workflow", tool_input: { script: "redesign the hero" } })],
  "the turn ends": ["stop", (cwd) => ({ hook_event_name: "Stop", cwd, stop_hook_active: false })],
  "the turn ends, for the upgrade link": ["wall-stop", (cwd) => ({ hook_event_name: "Stop", cwd })],
  "the turn ends, for a finished site": ["keep", (cwd) => ({ hook_event_name: "Stop", cwd })],
  "the turn ends with nobody there": ["wait", (cwd) => ({ hook_event_name: "Stop", cwd, background_tasks: [], last_assistant_message: "Done." }), { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }],
  "it's about to go live": ["keep", (cwd) => ({ hook_event_name: "PreToolUse", cwd, tool_name: "Bash", tool_input: { command: "vercel deploy --prod" } })],
  "a session opens": ["sessionstart", (cwd) => ({ hook_event_name: "SessionStart", source: "startup", cwd })],
  "a grade's references arrive": ["lookups", (cwd) => ({ hook_event_name: "PostToolUse", cwd, tool_name: "mcp__palate__palate_grade_pack", tool_input: {}, tool_response: { content: [{ type: "text", text: '{"exemplars":[{"slug":"linear"}]}' }] } })],
  "a grade is asked for": ["lookups", (cwd) => ({ hook_event_name: "PreToolUse", cwd, tool_name: "mcp__palate__palate_taste_score", tool_input: { embedding: [0] } })],
  "a picture is generated": ["media-guard", (cwd) => ({ hook_event_name: "PostToolUse", cwd, tool_name: "mcp__higgsfield__generate_image", tool_use_id: "c", tool_input: { prompt: "x" }, tool_response: found })],
  "a critic is started": ["critic", (cwd) => ({ hook_event_name: "PreToolUse", cwd, tool_name: "Agent", tool_input: { subagent_type: "palate-critic", prompt: "Look" } })],
};
const MODES = { "as installed": {}, "gates off": { PALATE_GATE_OFF: "1" }, "gates strict": { PALATE_GATE_STRICT: "1" } };

for (const [kind, { at, inside = ".", page = "src/pages/index.astro" }] of Object.entries(APPS)) test(`nothing is written or said in ${kind}`, () => {
  for (const [event, [hook, payload, extra = {}]] of Object.entries(EVENTS)) for (const [mode, env] of Object.entries(MODES)) {
    const place = room(), cwd = at(place.work), before = all(place.dir), out = fire(place, hook, payload(cwd, path.join(cwd, inside, page)), { ...extra, ...env }), what = `${event}, ${mode}`;
    assert.deepEqual([out.status, out.stdout, out.stderr], [0, "", ""], what); assert.deepEqual(all(place.dir), before, what);
  }
});

const start = (place, dir) => run(place, [path.join(PACKAGE, "hooks/palate-manifest.mjs"), "--init-legacy", "--project", dir]);
const written = (place, cwd, file) => { const out = fire(place, "manifest", EVENTS["a file is written"][1](cwd, file)); assert.equal(out.status, 0, out.stderr); };

test("asking for an older-style build won't take over a manifest that belongs to something else", () => {
  const place = room(), root = app(place.work), before = all(root), out = start(place, root);
  assert.equal(out.status, 2); assert.match(out.stderr, /belongs to something else/); assert.deepEqual(all(root), before);
  const left = room(), old = app(left.work, { manifest: LEFT }); assert.equal(start(left, old).status, 0); written(left, old, path.join(old, "src/pages/new.astro")); assert.ok(read(old, "build-manifest.json").files_written.some((file) => file.endsWith("new.astro")), "one an older Palate wrote is taken up when somebody asks");
});

test("in a project Palate set up, the same hooks still do their work", () => {
  const place = room(), root = place.work, page = write(root, "src/pages/index.astro", "<h1>Site</h1>"), manifest = () => read(root, "build-manifest.json"); write(root, "package.json", { name: "site" }); assert.equal(start(place, root).status, 0);
  written(place, root, page); assert.deepEqual(manifest().files_written, [page]);
  fire(place, "manifest", EVENTS["the library answers"][1](root)); assert.deepEqual(manifest().references_surveyed, ["linear"]); assert.equal(manifest().mcp_calls[0].set_up, undefined, "the journal's mark stays in the journal");
  fire(place, "pretooluse", EVENTS["a page is about to be written"][1](root, page), MODES["gates off"]); assert.equal(manifest().gates.state, "off");
  fire(place, "stop", EVENTS["the turn ends"][1](root)); assert.ok(manifest().grounding, "the gate ran and left its answer");
  // Lost altogether, it comes back from the journal, and still belongs to Palate when the next file is written.
  fs.rmSync(path.join(root, "build-manifest.json")); written(place, root, page); assert.deepEqual([manifest().mcp_calls.length, manifest().started], [1, "explicit-legacy"]); written(place, root, path.join(root, "src/pages/two.astro")); assert.equal(manifest().files_written.length, 2);
});

test("a build set up in the folder above is still known once its site appears, and the app beside it isn't touched", () => {
  const state = (place, slug) => write(place.work, ".palate-skill-state.json", { schemaVersion: "1.2", skill: { name: "palate-website-builder" }, client: { slug } }), site = (place, name) => { write(place.work, `${name}/package.json`, { name }); return write(place.work, `${name}/src/pages/index.astro`, "<h1>x</h1>"); };
  const place = room(); state(place, "harbour"); const page = site(place, "harbour-site"); app(path.join(place.work, "shop")); app(path.join(place.work, "bare"), { manifest: null }); const before = [all(path.join(place.work, "shop")), all(path.join(place.work, "bare"))];
  for (const name of ["shop", "bare"]) for (const [mode, env] of Object.entries(MODES)) for (const event of ["a file is written", "a page is about to be written"]) { const [hook, payload] = EVENTS[event]; fire(place, hook, payload(place.work, path.join(place.work, name, "src/pages/index.astro")), env); assert.deepEqual([all(path.join(place.work, "shop")), all(path.join(place.work, "bare"))], before, `${name}: ${event}, ${mode}`); }
  written(place, place.work, page); assert.deepEqual(read(place.work, "harbour-site/build-manifest.json").files_written, [page]);
  // Set up inside the site itself, in a workspace that keeps a file of our name for something else.
  const inner = room(); write(inner.work, "build-manifest.json", THEIRS); const own = site(inner, "pier"), theirs = fs.readFileSync(path.join(inner.work, "build-manifest.json"), "utf8"); write(inner.work, "pier/.palate-skill-state.json", { skill: { name: "palate-website-builder" }, client: { slug: "pier" } });
  written(inner, inner.work, own); assert.equal(fs.readFileSync(path.join(inner.work, "build-manifest.json"), "utf8"), theirs, "never moved into the site"); assert.deepEqual(read(inner.work, "pier/build-manifest.json").files_written, [own]);
  // Its state file stays behind. A folder that turns up later isn't this build.
  const later = room(); state(later, "harbour"); written(later, later.work, site(later, "harbour-site")); fs.renameSync(path.join(later.work, "harbour-site"), path.join(later.work, "renamed")); app(path.join(later.work, "shop"), { manifest: null }); written(later, later.work, path.join(later.work, "shop/src/pages/index.astro")); assert.equal(fs.existsSync(path.join(later.work, "shop/build-manifest.json")), false);
  // Named something else, and the only site there: it's the build.
  const only = room(); state(only, "harbour"); const other = site(only, "pianos"); written(only, only.work, other); assert.deepEqual(read(only.work, "pianos/build-manifest.json").files_written, [other]);
});

test("a site Palate has only been used on is told when its index is behind, and nothing is written there", () => {
  for (const manifest of [THEIRS, LEFT, null]) {
    const place = room(), root = app(place.work, { manifest }), index = write(root, ".palate/index.json", { version: 1, projectDir: root, routes: [], entries: [] }), old = new Date(Date.now() - 3_600_000); fs.utimesSync(index, old, old); const before = all(root);
    assert.match(fire(place, "sessionstart", EVENTS["a session opens"][1](root)).stdout, /index is behind/); written(place, root, path.join(root, "src/pages/index.astro")); assert.deepEqual(all(root), before);
  }
});

test("a site Palate took on is recorded, and a manifest of its own is still left alone", () => {
  const taken = (manifest) => { const place = room(), root = app(place.work, { manifest }); write(root, ".palate/tokens.lock.md", "Two faces."); write(root, ".palate/brain/voice.md", "Plain."); written(place, root, path.join(root, "src/pages/index.astro")); return fs.readFileSync(path.join(root, "build-manifest.json"), "utf8"); };
  assert.equal(JSON.parse(taken(null)).files_written.length, 1); assert.equal(taken(THEIRS), JSON.stringify(THEIRS));
});

test("a command run on an older build nobody marked says so in one line, and the command it gives turns it on", () => {
  const index = (place, root) => { const out = run(place, [path.join(PACKAGE, "scripts/palate-index.mjs"), root]); assert.equal(out.status, 0, out.stderr); return out.stderr; }, OFF = /^Palate isn't keeping records of this site\. To turn that on: (node .+)$/;
  const place = room(), root = path.join(place.work, "Kate's site"); fs.mkdirSync(root); app(root, { manifest: LEFT }); const said = index(place, root).split("\n").filter((line) => /keeping records/.test(line)); assert.equal(said.length, 1);
  assert.deepEqual(read(root, "build-manifest.json"), LEFT, "saying it turns nothing on"); const command = OFF.exec(said[0])[1], ran = spawnSync("sh", ["-c", command], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: place.home, TMPDIR: place.temp } }); assert.equal(ran.status, 0, ran.stderr);
  written(place, root, path.join(root, "src/pages/new.astro")); assert.ok(read(root, "build-manifest.json").files_written.some((file) => file.endsWith("new.astro"))); assert.doesNotMatch(index(place, root), /keeping records/, "and then it's quiet");
  // The record itself is often left out of git. What else an older build leaves is enough to say it.
  const cloned = room(), copy = app(cloned.work, { manifest: null }); write(copy, ".palate/donors.json", { version: 1, spine: "linear" }); assert.match(index(cloned, copy), /keeping records/);
  for (const manifest of [THEIRS, null]) { const other = room(); assert.doesNotMatch(index(other, app(other.work, { manifest })), /keeping records/, "an ordinary app isn't an older build"); }
});
