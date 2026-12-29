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
  const later = room(); state(later, "harbour"); written(later, later.work, site(later, "harbour-site")); fs.renameSync(path.join(later.work, "harbour-site"), path.join(later.work, "renamed")); app(path.join(later.work, "shop"), { manifest: null }); const out = fire(later, "manifest", EVENTS["a file is written"][1](later.work, path.join(later.work, "shop/src/pages/index.astro"))); assert.deepEqual([out.status, out.stdout, out.stderr], [0, "", ""], "the renamed site is still known, so there's nothing to ask about the shop"); assert.equal(fs.existsSync(path.join(later.work, "shop/build-manifest.json")), false);
});

/** A build started here for a client called Harbour, before its site is there: its state file, and a record with a survey in it. */
const build = (place) => { write(place.work, ".palate-skill-state.json", { schemaVersion: "1.2", skill: { name: "palate-website-builder" }, client: { slug: "harbour" } }); assert.equal(start(place, place.work).status, 0); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); };
const said = (out) => { assert.equal(out.status, 0, out.stderr); return (out.stdout && JSON.parse(out.stdout).systemMessage) || ""; };
/** What a file being written in this app makes Palate ask, and the command it gives for each answer. */
const ask = (place, page, extra) => said(fire(place, "manifest", { ...EVENTS["a file is written"][1](place.work, page), ...extra }));
const answers = (text) => { const [yes, no] = text.split("\n").filter((line) => line.startsWith("node ")); return { yes, no }; };
/** A command, pasted into a terminal as it was given. */
const paste = (place, command) => spawnSync("sh", ["-c", command], { cwd: place.temp, encoding: "utf8", env: { PATH: process.env.PATH, HOME: place.home, TMPDIR: place.temp } });
const link = (place, dir, from) => run(place, [path.join(PACKAGE, "hooks/palate-manifest.mjs"), "--init-legacy", "--project", dir, "--from", from]);
const astro = (place, name) => { write(place.work, `${name}/package.json`, { name }); return write(place.work, `${name}/src/pages/index.astro`, "<h1>x</h1>"); };

test("the only app beside a build isn't taken for it, whatever it's called", () => {
  for (const name of ["shop", "harbour", "harbour-old", "harbour-site-2"]) for (const manifest of [null, LEFT]) {
    const place = room(); build(place); const root = app(path.join(place.work, name), { manifest }), before = all(root), page = path.join(root, "src/pages/index.astro");
    for (const event of ["a file is written", "the library answers", "a page is about to be written", "the turn ends"]) { const [hook, payload] = EVENTS[event]; for (const [mode, env] of Object.entries(MODES)) { fire(place, hook, payload(place.work, page), env); assert.deepEqual(all(root), before, `${name}: ${event}, ${mode}`); } }
    assert.deepEqual(read(place.work, "build-manifest.json").references_surveyed, ["linear"], `${name}: the build keeps its own record`); assert.ok(read(place.work, "build-manifest.json").mcp_calls.length > 1, `${name}: and goes on adding to it`);
  }
});

test("a build with another app beside it still records what it reads in its own site", () => {
  const place = room(); build(place); app(path.join(place.work, "shop"), { manifest: null }); write(place.work, "harbour-site/package.json", { name: "harbour" }); const page = write(place.work, "harbour-site/src/pages/index.astro", "<h1>x</h1>");
  written(place, place.work, page); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); const kept = read(place.work, "harbour-site/build-manifest.json"); assert.deepEqual([kept.mcp_calls.length, kept.files_written], [2, [page]]); assert.equal(fs.existsSync(path.join(place.work, "build-manifest.json")), false, "and there's one record");
});

test("a page is held to a build's gates only when it lands in that build", () => {
  const place = room(); build(place); const at = (file) => { const out = fire(place, "pretooluse", EVENTS["a page is about to be written"][1](place.work, path.isAbsolute(file) ? file : path.join(place.work, file))); assert.equal(out.status, 0, out.stderr); return out.stdout ? JSON.parse(out.stdout).hookSpecificOutput.permissionDecision : "allowed"; };
  app(path.join(place.work, "shop")); app(path.join(place.work, "harbour-old"), { manifest: null }); const pier = app(path.join(place.work, "pier"), { manifest: null }); assert.equal(start(place, pier).status, 0);
  for (const file of ["shop/src/pages/new.astro", "harbour-old/src/pages/new.astro", "bare/src/pages/new.astro", "pier/src/pages/new.astro", path.join(place.dir, "elsewhere/src/pages/new.astro")]) assert.equal(at(file), "allowed", file);
  // Its own folder, its first drawings, and its site before and after there's anything in it.
  for (const file of ["src/pages/index.astro", ".palate/explore/seed/B1.dc.html", "harbour-site/src/pages/index.astro"]) assert.equal(at(file), "deny", file);
  write(place.work, "harbour-site/package.json", { name: "harbour" }); write(place.work, "harbour-site/src/pages/index.astro", "<h1>x</h1>"); for (const file of ["harbour-site/src/pages/new.astro", "harbour-site/packages/ui/src/components/Card.astro"]) assert.equal(at(file), "deny", file);
  // The next build starts in the same folder. The last one's site isn't its site.
  written(place, place.work, path.join(place.work, "harbour-site/src/pages/index.astro")); write(place.work, ".palate-skill-state.json", { skill: { name: "palate-website-builder" }, client: { slug: "quay" } }); assert.equal(at("harbour-site/src/pages/new.astro"), "allowed"); assert.equal(at("quay-site/src/pages/new.astro"), "deny");
});

test("a site that isn't called what the build expects is asked about once, and the command it gives settles it", () => {
  const place = room(); build(place); write(place.work, "build-manifest.json", { ...read(place.work, "build-manifest.json"), diverge: { ran: true, n: 9 } });
  const root = path.join(place.work, "Kate's pianos"), page = write(root, "src/pages/index.astro", "<h1>x</h1>"); write(root, "package.json", { name: "pianos" }); const before = all(root), save = (extra) => said(fire(place, "manifest", { ...EVENTS["a file is written"][1](place.work, page), ...extra }));
  assert.equal(save({ agent_id: "a1" }), "", "a helper's message wouldn't reach the person, so it isn't spent there"); const line = save(); assert.match(line, /^Palate can't tell if Kate's pianos is the site for the build started in .+\. If you ignore this, Palate won't keep a history of Kate's pianos or run quality checks on it, and it'll ask again next session\.\n/); assert.equal(save(), "", "once"); assert.deepEqual(all(root), before, "asking changes nothing");
  const settle = () => paste(place, answers(line).yes), first = settle(); assert.equal(first.status, 0, first.stderr);
  const kept = read(root, "build-manifest.json"); assert.deepEqual([kept.started, kept.mcp_calls.length, kept.diverge], ["explicit-legacy", 1, { ran: true, n: 9 }], "what the build had done comes with it"); assert.equal(fs.existsSync(path.join(place.work, "build-manifest.json")), false);
  const settled = all(root); assert.equal(settle().status, 0); assert.deepEqual(all(root), settled, "running it again changes nothing");
  assert.equal(save({ session_id: "later" }), ""); assert.deepEqual(read(root, "build-manifest.json").files_written, [page]); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); assert.equal(read(root, "build-manifest.json").mcp_calls.length, 2, "from the folder above as well");
  assert.match(fire(place, "pretooluse", EVENTS["a page is about to be written"][1](place.work, page)).stdout, /"deny"/, "and its pages are held to the build's gates");
  const shop = app(path.join(place.work, "shop"), { manifest: null }), untouched = all(shop); assert.equal(said(fire(place, "manifest", { ...EVENTS["a file is written"][1](place.work, path.join(shop, "src/pages/index.astro")), session_id: "third" })), "", "the build has its site, so the shop isn't asked about"); assert.deepEqual(all(shop), untouched);
});

test("a site is only named for a build that was started in the folder given", () => {
  const none = room(), alone = app(path.join(none.work, "shop"), { manifest: null }), other = room(); build(other); const kept = all(none.work), theirs = all(other.work);
  for (const [out, why] of [[link(none, alone, none.work), /no Palate build was started/], [link(none, alone, other.work), /isn't directly inside/]]) { assert.equal(out.status, 2); assert.match(out.stderr, why); } assert.deepEqual([all(none.work), all(other.work)], [kept, theirs]);
  const own = app(path.join(other.work, "shop")), before = all(other.work); assert.equal(link(other, own, other.work).status, 2, "a manifest that's somebody else's is left alone"); assert.deepEqual(all(other.work), before);
  fs.mkdirSync(path.join(other.work, "notes")); assert.match(link(other, path.join(other.work, "notes"), other.work).stderr, /isn't a site yet/);
});

test("each app is asked about in its turn, and a no is kept with the build and never asked again", () => {
  const place = room(); build(place); const shop = app(path.join(place.work, "shop"), { manifest: null }), page = path.join(shop, "src/pages/index.astro"), pianos = astro(place, "pianos"), before = all(shop);
  const first = ask(place, page); assert.match(first, /can't tell if shop is/); assert.match(ask(place, pianos), /can't tell if pianos is/, "the shop didn't use it up"); assert.deepEqual([ask(place, page), ask(place, pianos)], ["", ""], "once each"); assert.match(ask(place, page, { session_id: "two" }), /shop/, "an ignored question comes back");
  const out = paste(place, answers(first).no); assert.equal(out.status, 0, out.stderr); assert.deepEqual(all(shop), before, "nothing is written in the app"); assert.deepEqual(read(place.work, ".palate/other-apps.json"), { apps: [{ name: "shop", slug: "harbour" }] });
  assert.equal(ask(place, page, { session_id: "three" }), ""); assert.match(ask(place, pianos, { session_id: "three" }), /pianos/); assert.equal(paste(place, answers(first).no).status, 0); assert.deepEqual(read(place.work, ".palate/other-apps.json"), { apps: [{ name: "shop", slug: "harbour" }] }, "said twice, kept once");
  assert.equal(paste(place, answers(first).yes).status, 0, "somebody can still change their mind"); assert.deepEqual([read(place.work, ".palate/other-apps.json").apps, read(shop, "build-manifest.json").references_surveyed], [[], ["linear"]]);
});

test("a build that has its site won't take another, and says which one it has and how to change it", () => {
  const place = room(); build(place); const own = astro(place, "harbour-site"), root = path.dirname(path.dirname(path.dirname(own))), bare = all(root); written(place, place.work, own); const shop = app(path.join(place.work, "shop"), { manifest: null }), before = all(place.work), out = link(place, shop, place.work);
  assert.equal(out.status, 2); assert.match(out.stderr, /Nothing was changed: this build already has its site, harbour-site\./); assert.deepEqual(all(place.work), before);
  const back = paste(place, answers(out.stderr).yes); assert.equal(back.status, 0, back.stderr); assert.deepEqual(all(root), bare, "it's as it was before the build"); const kept = read(place.work, "build-manifest.json"); assert.deepEqual([kept.references_surveyed, kept.files_written, kept.started_from], [["linear"], [], undefined], "and the build has its record back, without that app's files");
  written(place, place.work, own); assert.deepEqual(all(root), bare, "its name doesn't bring it back"); assert.equal(link(place, shop, place.work).status, 0); assert.deepEqual(read(shop, "build-manifest.json").references_surveyed, ["linear"]);
});

test("the wrong app can be given back, with what was in it before", () => {
  for (const manifest of [null, LEFT]) {
    const place = room(); build(place); const shop = app(path.join(place.work, "shop"), { manifest }), before = all(shop), page = path.join(shop, "src/pages/index.astro"), yes = link(place, shop, place.work); assert.equal(yes.status, 0, yes.stderr); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); written(place, place.work, page); assert.equal(read(shop, "build-manifest.json").started, "explicit-legacy");
    const out = paste(place, answers(yes.stdout).yes); assert.equal(out.status, 0, out.stderr); if (!manifest) assert.deepEqual(all(shop), before); else { const left = read(shop, "build-manifest.json"); assert.deepEqual([left.started, left.started_from, left.files_written.includes("src/pages/index.astro")], [undefined, undefined, true]); assert.equal(fs.existsSync(path.join(shop, ".palate/mcp-journal.jsonl")), false); }
    const after = all(shop); written(place, place.work, page); assert.deepEqual(all(shop), after, "and it's left alone again"); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); assert.equal(read(place.work, "build-manifest.json").mcp_calls.length, 3, "the build has every call it made");
  }
});

test("a no is about one build, and the next one started in the same folder can have that app for its site", () => {
  const place = room(); build(place); const page = astro(place, "shop-site"), root = path.join(place.work, "shop-site"), no = paste(place, answers(ask(place, page)).no); assert.equal(no.status, 0, no.stderr);
  const held = () => fire(place, "pretooluse", EVENTS["a page is about to be written"][1](place.work, path.join(root, "src/pages/new.astro"))).stdout; assert.equal(held(), "", "not this build's, so not held to it"); assert.equal(ask(place, page, { session_id: "two" }), "");
  write(place.work, ".palate-skill-state.json", { schemaVersion: "1.2", skill: { name: "palate-website-builder" }, client: { slug: "shop" } }); // what state-init.sh --force leaves
  assert.match(held(), /"deny"/, "the new build's own site is held to its gates"); written(place, place.work, page); assert.deepEqual(read(root, "build-manifest.json").files_written, [page], "and recorded");
});

/** A log an older Palate left in an app, with its manifest since lost. Reads the build never made. */
const OLDER = [{ tool: "mcp__palate__refs_get", args: { slug: "aesop", layer: ["do_dont"] }, slugs: ["aesop"], ts: "2026-01-05T09:00:00.000Z" }, { tool: "mcp__palate__refs_get_screenshot", args: { slug: "aesop", page: "pricing" }, slugs: ["aesop", "linear"], ts: "2026-01-05T09:01:00.000Z" }].map((call) => JSON.stringify(call)).join("\n") + "\n";
const LOG = ".palate/mcp-journal.jsonl", log = (root) => fs.readFileSync(path.join(root, LOG), "utf8");
/** A build given the wrong app, which has a log of its own, and one more call made since. */
function wrong(own = OLDER) {
  const place = room(); build(place); const shop = app(path.join(place.work, "shop"), { manifest: null }); write(shop, LOG, own); const before = all(shop), yes = link(place, shop, place.work); assert.equal(yes.status, 0, yes.stderr);
  fire(place, "manifest", EVENTS["the library answers"][1](place.work)); written(place, place.work, path.join(shop, "src/pages/index.astro")); assert.ok(log(shop).startsWith(own), "nothing is taken out of it while it's there"); return { place, shop, before, undo: () => paste(place, answers(yes.stdout).yes) };
}
/** Everything where it belongs: the app as it was, and the build with its own calls, once each, and nobody else's. */
function apart({ place, shop, before }) {
  assert.deepEqual(all(shop), before, "the app is as it was, its log included"); const kept = read(place.work, "build-manifest.json"), calls = log(place.work).trim().split("\n").map((line) => JSON.parse(line).ts);
  assert.deepEqual([kept.mcp_calls.length, kept.references_surveyed, kept.inner_pages_viewed, kept.layers_read, kept.files_written], [2, ["linear"], [], [], []]); assert.deepEqual([calls.length, new Set(calls).size], [2, 2]);
  fire(place, "manifest", EVENTS["the library answers"][1](place.work)); const next = read(place.work, "build-manifest.json"); assert.deepEqual([next.mcp_calls.length, next.references_surveyed], [3, ["linear"]], "the next call doesn't bring the app's reads back"); assert.deepEqual(all(shop), before);
}

test("an app given back keeps its own log, and the build doesn't count what the app had read", () => {
  // The second was cut off partway through a line, and the third has a line Palate didn't write.
  for (const own of [OLDER, OLDER + '{"tool":"mcp__palate__refs_g', `not a call\n${OLDER}`]) { const given = wrong(own), out = given.undo(); assert.equal(out.status, 0, out.stderr); apart(given); }
});

test("whatever stops an app being given back, its own log is still there, and running it again finishes", { skip: process.getuid?.() === 0 && "root can write anywhere" }, () => {
  const shut = (at) => { fs.chmodSync(at, 0o555); return () => fs.chmodSync(at, 0o755); };
  const STOPS = {
    "the build's log can't be written": ({ place }) => { const at = path.join(place.work, LOG); fs.mkdirSync(at, { recursive: true }); return () => fs.rmdirSync(at); },
    "the app's log can't be replaced": ({ shop }) => shut(path.join(shop, ".palate")),
    "the build's folder can't be written": ({ place }) => shut(place.work),
    "the app's record can't be removed": ({ shop }) => shut(shop),
  };
  for (const [what, stop] of Object.entries(STOPS)) {
    const given = wrong(), clear = stop(given); let out; try { out = given.undo(); } finally { clear(); }
    assert.equal(out.status, 2, what); assert.ok(log(given.shop).startsWith(OLDER), `${what}: every byte of its own log`); assert.ok(fs.existsSync(path.join(given.shop, "build-manifest.json")), `${what}: and the record that says where it goes`);
    const again = given.undo(); assert.equal(again.status, 0, `${what}: ${again.stderr}`); apart(given);
  }
});

test("a log that's shorter than it was, or that nothing measured, is left alone", () => {
  for (const change of [({ shop }) => write(shop, LOG, OLDER.slice(0, 40)), ({ shop }) => { const kept = read(shop, "build-manifest.json"); delete kept.started_from.log; write(shop, "build-manifest.json", kept); }]) {
    const given = wrong(); change(given); const there = log(given.shop), out = given.undo(); assert.equal(out.status, 0, out.stderr); assert.equal(log(given.shop), there); assert.ok(read(given.place.work, "build-manifest.json").mcp_calls.length >= 2, "and the build doesn't lose its calls");
  }
});

test("a build's log that's moved twice still holds each call once, and each is counted once", () => {
  const place = room(); build(place); for (let i = 0; i < 2; i++) fire(place, "manifest", EVENTS["the library answers"][1](place.work)); const page = astro(place, "harbour-site"), root = path.join(place.work, "harbour-site"), calls = log(place.work); assert.equal(calls.trim().split("\n").length, 3);
  // Cut off after the copy: the site has the log, both originals are still in the build's folder, and the site's manifest is gone.
  write(root, LOG, calls); written(place, place.work, page); assert.equal(log(root), calls, "the log has each call once"); assert.deepEqual([LOG, "build-manifest.json"].map((name) => fs.existsSync(path.join(place.work, name))), [false, false], "and the move is finished");
  const rebuilt = () => { fs.rmSync(path.join(root, "build-manifest.json")); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); const kept = read(root, "build-manifest.json").mcp_calls.map((call) => call.ts); assert.equal(new Set(kept).size, kept.length, "each call is counted once"); return kept.length; };
  assert.equal(rebuilt(), 4); write(root, LOG, log(root) + log(root)); assert.equal(rebuilt(), 5, "however the log came to be doubled");
});

test("two reads that finish in the same millisecond are two reads, whichever of them was lost", () => {
  const place = room(); build(place); const [one, two] = ["aesop", "stripe"].map((slug) => ({ tool: "mcp__palate__refs_get", args: { slug, layer: ["do_dont"] }, slugs: [slug], ts: "2026-01-05T09:00:00.000Z" })); fs.appendFileSync(path.join(place.work, LOG), [one, two].map((call) => JSON.stringify({ ...call, set_up: true }) + "\n").join(""));
  const kept = read(place.work, "build-manifest.json"); write(place.work, "build-manifest.json", { ...kept, mcp_calls: [...kept.mcp_calls, one] }); fire(place, "manifest", EVENTS["the library answers"][1](place.work)); assert.deepEqual(read(place.work, "build-manifest.json").mcp_calls.filter((call) => call.tool === one.tool).map((call) => call.args.slug).sort(), ["aesop", "stripe"]);
});

test("when another tool's file is in the way, the refusal says what to do, and doing it works", () => {
  const place = room(); write(place.work, ".palate-skill-state.json", { skill: { name: "palate-website-builder" }, client: { slug: "harbour" } }); write(place.work, "build-manifest.json", THEIRS); const shop = app(path.join(place.work, "shop"), { manifest: null }), before = all(shop), yes = link(place, shop, place.work); assert.equal(yes.status, 0, yes.stderr);
  const held = all(place.work), undo = answers(yes.stdout).yes, out = paste(place, undo); assert.equal(out.status, 2); assert.match(out.stderr, /Nothing was changed: there's already a build-manifest\.json in .+\. Rename that file, then run this again/); assert.deepEqual(all(place.work), held);
  fs.renameSync(path.join(place.work, "build-manifest.json"), path.join(place.work, "theirs.json")); const again = paste(place, undo); assert.equal(again.status, 0, again.stderr); assert.deepEqual(all(shop), before); assert.deepEqual(read(place.work, "theirs.json"), THEIRS);
});

test("a build with no slug has one site as well, and a later build in that folder can have its own", () => {
  const place = room(); assert.equal(start(place, place.work).status, 0); const shop = app(path.join(place.work, "shop"), { manifest: LEFT }), pianos = path.dirname(path.dirname(path.dirname(astro(place, "pianos")))); assert.equal(link(place, shop, place.work).status, 0);
  const second = link(place, pianos, place.work); assert.equal(second.status, 2); assert.match(second.stderr, /already has its site, shop\./); const back = paste(place, answers(second.stderr).yes); assert.equal(back.status, 0, back.stderr); assert.equal(link(place, pianos, place.work).status, 0);
  // Its record has moved into its site, so the next one started here is another build.
  const quay = path.dirname(path.dirname(path.dirname(astro(place, "quay")))); assert.equal(start(place, place.work).status, 0); const third = link(place, quay, place.work); assert.equal(third.status, 0, third.stderr);
});

test("a site whose name has capitals is known where that's the same folder, and asked about where it isn't", () => {
  const place = room(); build(place); const page = astro(place, "Harbour-site"), root = path.join(place.work, "Harbour-site"), text = ask(place, page);
  // The disk decides: on most Macs harbour-site opens this folder, and on Linux there's no such thing.
  if (fs.existsSync(path.join(place.work, "harbour-site"))) { assert.equal(text, ""); assert.deepEqual(read(root, "build-manifest.json").files_written, [page]); }
  else { assert.match(text, /can't tell if Harbour-site is/); assert.equal(paste(place, answers(text).yes).status, 0); assert.equal(read(root, "build-manifest.json").started, "explicit-legacy"); }
});

test("a helper is told to pass the question on, and the person is still asked", () => {
  const place = room(); build(place); const page = astro(place, "pianos"), out = fire(place, "manifest", { ...EVENTS["a file is written"][1](place.work, page), agent_id: "a1" }), told = JSON.parse(out.stdout); assert.equal(told.systemMessage, undefined); assert.match(told.hookSpecificOutput.additionalContext, /can't tell if pianos is[^]+Put it in what you return/); assert.match(ask(place, page), /pianos/);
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

test("post, why, pick and grade say it too, and say nothing in an ordinary app", () => {
  // Every one of them stops short of a browser: grade is given an address it can't open.
  const RUNS = { "post and why": (root) => ["palate-index.mjs", root, "--recording"], pick: (root) => ["palate-pick.mjs", root, "--note", "Warmer"], grade: (root) => ["reference-capture/grade-local.mjs", "--url", "nowhere", "--out", path.join(root, ".palate-shots")] };
  for (const [name, args] of Object.entries(RUNS)) for (const [manifest, times] of [[LEFT, 1], [THEIRS, 0]]) {
    const place = room(), root = app(place.work, { manifest }), index = fs.readFileSync(path.join(root, ".palate/index.json"), "utf8"), [script, ...rest] = args(root), out = run(place, [path.join(PACKAGE, "scripts", script), ...rest]);
    assert.equal(out.stderr.split("\n").filter((line) => /^Palate isn't keeping records of this site\. To turn that on: node .+$/.test(line)).length, times, `${name}: ${out.stderr}`); assert.equal(fs.readFileSync(path.join(root, ".palate/index.json"), "utf8"), index, `${name} leaves the index alone`);
  }
  // Those two are told to run it. Every other command runs the index script anyway, and the plan stays quiet, so it's said once.
  for (const name of ["post", "why"]) assert.match(fs.readFileSync(path.join(PACKAGE, `commands/${name}.md`), "utf8"), /palate-index\.mjs" (?:<dir>|\.) --recording\n/, name);
  const place = room(), root = app(place.work, { manifest: LEFT }), plan = run(place, [path.join(PACKAGE, "scripts/palate-contract.mjs"), root, "--changed", "src/pages/index.astro", "--json"]); assert.equal(plan.status, 0, plan.stderr); assert.doesNotMatch(plan.stderr, /keeping records/);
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
