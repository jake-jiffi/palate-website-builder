// Every hook against every name a tool can arrive under.
//
// Claude names a connection's tools after HOW it was connected, so the same Palate read arrives as
// mcp__palate__refs_get, mcp__plugin_<plugin>_palate__refs_get, mcp__claude_ai_<Name>__refs_get or
// mcp__<uuid>__refs_get. Each case below goes through hooks.json's own matcher first, the way
// Claude Code does it, and only then runs the script: a hook that would work if it were called is
// no use when nothing calls it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { higgsfieldSpend, palateTool, PALATE_TOOLS } from "../../hooks/tool-names.mjs";

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HOOKS = JSON.parse(fs.readFileSync(path.join(PACKAGE, "hooks/hooks.json"), "utf8")).hooks;
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "palate-names-")));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
const HOME = path.join(scratch, "home"); fs.mkdirSync(HOME);
const TMP = path.join(scratch, "tmp"); fs.mkdirSync(TMP, { mode: 0o700 });

const UUID = "3f2a9c1e-7b64-4d0a-9e55-0c1d2e3f4a5b";
const PALATE = {
  direct: "mcp__palate__",
  "bundled in the plugin": "mcp__plugin_palate-website-builder_palate__",
  "bundled in the beta plugin": "mcp__plugin_palate-beta_palate__",
  "connector, by its id": `mcp__${UUID}__`,
  "connector, by its name": "mcp__claude_ai_Palate__",
  "connector the person named": "mcp__claude_ai_Design_library__",
  "connector named with brackets": "mcp__claude_ai_Palate__beta___", // "Palate (beta)": anything but a letter or digit becomes _
};
const HIGGSFIELD = {
  direct: "mcp__higgsfield__",
  "bundled in a plugin": "mcp__plugin_studio_higgsfield__",
  "connector, by its id": `mcp__${UUID}__`,
  "connector, by its name": "mcp__claude_ai_Higgsfield__",
  "connector, by a longer name": "mcp__claude_ai_Higgsfield_AI__",
  "connector the person named": "mcp__claude_ai_Pictures__",
  "connector named with brackets": "mcp__claude_ai_Pictures__mine___",
};

/** Claude Code's rule: only letters, digits, _ - , | and spaces is a list of exact names, anything else a regular expression. */
function matches(matcher, tool) {
  if (matcher == null || matcher === "" || matcher === "*") return true;
  if (/^[A-Za-z0-9_\-,| ]+$/.test(matcher)) return matcher.split(/[|,]/).map((s) => s.trim()).includes(tool);
  return new RegExp(matcher).test(tool);
}
/** Run every script hooks.json would run for this event and tool, and return what they printed. */
function fire(event, payload) {
  const ran = [];
  for (const group of HOOKS[event] || []) {
    if (!matches(group.matcher, payload.tool_name)) continue;
    for (const h of group.hooks) {
      if (h.if) continue; // Bash only
      const script = /hooks\/([a-z-]+\.mjs)/.exec(h.command)[1];
      const r = spawnSync(process.execPath, [path.join(PACKAGE, "hooks", script)], {
        input: JSON.stringify({ hook_event_name: event, session_id: "s-1", ...payload }), encoding: "utf8", timeout: 20000,
        env: { PATH: process.env.PATH, HOME, TMPDIR: TMP },
      });
      assert.equal(r.status, 0, r.stderr);
      ran.push(...r.stdout.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)));
      ran.count = (ran.count || 0) + 1;
    }
  }
  return ran;
}
let n = 0;
function liveSite() {
  const root = path.join(scratch, `live-${++n}`);
  fs.mkdirSync(path.join(root, "src/pages"), { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), '{"private":true}');
  fs.writeFileSync(path.join(root, "palate.project.json"), JSON.stringify({ schema: 1, workflow: "live-design", stage: "designing", projectId: "p", revision: 1, runtime: { version: "2.1.0", digest: "0".repeat(64) }, directions: [], selection: null, verification: [], operations: [], profile: null }));
  return root;
}
function legacySite() {
  const root = path.join(scratch, `legacy-${++n}`);
  fs.mkdirSync(path.join(root, "src/pages"), { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), '{"dependencies":{"astro":"5"}}');
  fs.writeFileSync(path.join(root, "src/pages/index.astro"), "<h1>x</h1>");
  return root;
}
const events = (root) => { const d = path.join(root, ".palate/events"); return fs.existsSync(d) ? fs.readdirSync(d).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8"))) : []; };
const answer = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const REFUSAL = "You've used all 20 deep reads on the free plan this month.\n\nUpgrade: https://app.palatemcp.com/dashboard/billing";

for (const [how, prefix] of Object.entries(PALATE)) {
  test(`Palate, ${how}: a read is recorded in a live site`, () => {
    const cwd = liveSite();
    fire("PostToolUse", { cwd, tool_name: `${prefix}refs_get`, tool_use_id: "t1", tool_input: { slug: "linear" }, tool_response: answer({ slug: "linear", essence: "x" }) });
    const [event] = events(cwd);
    assert.equal(event?.tool, "mcp__palate__refs_get", "stored under one name, whatever it was called");
    assert.deepEqual([event.slugs, event.ok], [["linear"], true]);
  });
  test(`Palate, ${how}: a read counts for an older-style site`, () => {
    const cwd = legacySite();
    fire("PostToolUse", { cwd, tool_name: `${prefix}refs_get`, tool_use_id: "t1", tool_input: { slug: "linear", layer: ["do_dont"] }, tool_response: answer({ slug: "linear", essence: "x" }) });
    const m = JSON.parse(fs.readFileSync(path.join(cwd, "build-manifest.json"), "utf8"));
    assert.equal(m.mcp_calls[0].tool, "mcp__palate__refs_get");
    assert.deepEqual([m.references_surveyed, m.layers_read], [["linear"], ["do_dont"]]);
  });
  for (const site of [liveSite, legacySite]) test(`Palate, ${how}: the free limit reaches the person, ${site.name}`, () => {
    const out = fire("PostToolUseFailure", { cwd: site(), session_id: `s-${++n}`, tool_name: `${prefix}refs_get`, tool_use_id: "t2", tool_input: { slug: "linear" }, error: REFUSAL });
    assert.equal(out[0]?.decision, "block");
    assert.match(out[0].systemMessage, /https:\/\/app\.palatemcp\.com\/dashboard\/billing/);
  });
}

test("every Palate tool is recognised under every name", () => {
  for (const prefix of Object.values(PALATE)) for (const tool of PALATE_TOOLS) {
    const input = /^refs_(get|similar)$/.test(tool) ? { slug: "linear" } : {};
    assert.equal(palateTool({ tool_name: prefix + tool, tool_input: input }), tool, prefix + tool);
    assert.ok(HOOKS.PostToolUse.some((g) => matches(g.matcher, prefix + tool)), `no hook runs for ${prefix + tool}`);
    assert.ok(HOOKS.PostToolUseFailure.some((g) => matches(g.matcher, prefix + tool)), `no failure hook runs for ${prefix + tool}`);
  }
});

const NOT_PALATE = [
  ["another server with a refs_get of its own", { tool_name: "mcp__github__refs_get", tool_input: { owner: "a", repo: "b", ref: "main" } }],
  ["a named server with the same tool", { tool_name: "mcp__references__refs_get", tool_input: { slug: "linear" } }],
  ["a plugin with the same tool", { tool_name: "mcp__plugin_docs_library__refs_get", tool_input: { slug: "linear" } }],
  ["a connector whose refs_get is about git", { tool_name: `mcp__${UUID}__refs_get`, tool_input: { owner: "a", repo: "b", ref: "main" } }],
  ["a connector whose refs_search is about git", { tool_name: `mcp__${UUID}__refs_search`, tool_input: { repo: "b", query: "main" } }],
  ["a connector with a tool Palate has not got", { tool_name: `mcp__${UUID}__refs_delete`, tool_input: { slug: "linear" } }],
  ["a server whose name only starts like Palate", { tool_name: "mcp__palatesque__refs_get", tool_input: { slug: "linear" } }],
  ["a name inside another name", { tool_name: "mcp__not_palate__refs_get", tool_input: { slug: "linear" } }],
  ["a file tool", { tool_name: "Write", tool_input: { file_path: "refs_get" } }],
  ["a skill-like name", { tool_name: "refs_get", tool_input: { slug: "linear" } }],
  ["no name", { tool_input: {} }],
];
for (const [what, payload] of NOT_PALATE) test(`not Palate: ${what}`, () => {
  assert.equal(palateTool(payload), null);
  if (!payload.tool_name) return;
  const cwd = liveSite();
  const out = fire("PostToolUseFailure", { cwd, session_id: `s-${++n}`, ...payload, tool_use_id: "t", error: REFUSAL });
  assert.deepEqual([...out], [], "a stranger's words never become a Palate notice");
  fire("PostToolUse", { cwd, ...payload, tool_use_id: "t9", tool_response: answer({ slug: "linear", essence: "x" }) });
  assert.ok(events(cwd).every((e) => !e.slugs), "and never count as a Palate read");
});

const denied = (payload, cwd = liveSite()) => fire("PreToolUse", { cwd, ...payload }).some((o) => o.hookSpecificOutput?.permissionDecision === "deny");
const SPEND = [
  ["generate_image", { params: { model: "auto", prompt: "x" } }],
  ["generate_image_batch", { requests: [{ index: 0, params: { model: "auto" } }] }],
  ["generate_video", { params: { ref: "quote:1" } }],
  ["upscale_image", { params: { image_id: "i", width: 1, height: 1 } }],
  ["remove_background", { params: { media_id: "i", media_type: "image" } }],
  ["reframe", { params: { medias: [], aspect_ratio: "1:1" } }],
  ["motion_control", { params: { image_id: "i", motion_video_id: "v" } }],
  ["execute_preset", { source: "viral", preset_id: "p", inputs: {} }],
  ["ads_studio_generate", {}],
  ["soul_train_wizard", {}],
];
const FREE = ["balance", "models_explore", "estimate_image_cost", "jobs_wait", "job_display", "show_generations", "show_generation_by_ids", "get_presets", "list_workspaces", "media_upload", "media_confirm"];
for (const [how, prefix] of Object.entries(HIGGSFIELD)) {
  test(`Higgsfield, ${how}: nothing is spent without a yes`, () => {
    const cwd = liveSite();
    for (const [tool, input] of SPEND) assert.ok(denied({ tool_name: prefix + tool, tool_input: input }, cwd), prefix + tool);
  });
  test(`Higgsfield, ${how}: looking is free, and so is asking the price`, () => {
    const cwd = liveSite();
    for (const tool of FREE) assert.ok(!denied({ tool_name: prefix + tool, tool_input: { params: {} } }, cwd), prefix + tool);
    assert.ok(!denied({ tool_name: `${prefix}upscale_image`, tool_input: { params: { image_id: "i", get_cost: true } } }, cwd));
  });
  test(`Higgsfield, ${how}: a person's own work outside a Palate site is left alone`, () => {
    const cwd = path.join(scratch, `elsewhere-${++n}`); fs.mkdirSync(cwd);
    assert.ok(!denied({ tool_name: `${prefix}generate_image`, tool_input: { params: {} } }, cwd));
  });
}
const NOT_HIGGSFIELD = [
  ["Sanity's generate_image", { tool_name: "mcp__Sanity__generate_image", tool_input: { projectId: "p", documentId: "d", imagePath: "hero", instruction: "x" } }],
  ["the same tool behind a connector id", { tool_name: `mcp__${UUID}__generate_image`, tool_input: { projectId: "p", documentId: "d", imagePath: "hero", instruction: "x" } }],
  ["an ElevenLabs connector", { tool_name: `mcp__${UUID}__creative_generate_image`, tool_input: { prompt: "x" } }],
  ["a named server that also takes params", { tool_name: "mcp__fal__generate_image", tool_input: { params: { prompt: "x" } } }],
  ["Palate itself", { tool_name: `mcp__${UUID}__refs_get`, tool_input: { slug: "linear" } }],
];
for (const [what, payload] of NOT_HIGGSFIELD) test(`not Higgsfield: ${what}`, () => {
  assert.equal(higgsfieldSpend(payload), false);
  assert.ok(!denied(payload));
});

test("asking a price is free only where the tool can answer with one", () => {
  // generate_image has no price mode: it would ignore the field or refuse it, so it is not a way past the guard.
  assert.equal(higgsfieldSpend({ tool_name: `mcp__${UUID}__generate_image`, tool_input: { params: { model: "auto", get_cost: true } } }), true);
  assert.equal(higgsfieldSpend({ tool_name: `mcp__${UUID}__reframe`, tool_input: { params: { get_cost: true } } }), false);
});
test("malformed input is not a way past the guard, or a way to crash it", () => {
  for (const tool_input of ["text", 7, null, [], undefined]) {
    assert.equal(palateTool({ tool_name: `mcp__${UUID}__refs_get`, tool_input }), null);
    assert.equal(higgsfieldSpend({ tool_name: "mcp__higgsfield__generate_image", tool_input }), true);
    assert.equal(typeof higgsfieldSpend({ tool_name: `mcp__${UUID}__generate_image`, tool_input }), "boolean");
  }
});

test("Claude Code's own word for the server settles an unusual name", () => {
  assert.equal(palateTool({ tool_name: "mcp__library__refs_get", tool_input: { slug: "linear" }, mcp_server: { name: "claude.ai Palate", source: "claudeai" } }), "refs_get");
  assert.equal(palateTool({ tool_name: "mcp__library__delete_all", tool_input: {}, mcp_server: { name: "claude.ai Palate", source: "claudeai" } }), null);
  assert.equal(higgsfieldSpend({ tool_name: `mcp__${UUID}__some_new_paid_tool`, tool_input: {}, mcp_server: { name: "claude.ai Higgsfield", source: "claudeai" } }), true);
});

test("agents and the legacy skill are not tied to one name", () => {
  for (const file of ["agents/palate-surveyor.md", "agents/palate-verifier.md", "agents/palate-critic.md"]) {
    const head = fs.readFileSync(path.join(PACKAGE, file), "utf8").split("\n---")[0];
    assert.doesNotMatch(head, /^tools:.*mcp__/m, `${file} would lose the library under any other name`);
  }
});
test("the older installer registers the same matchers as the plugin", () => {
  const source = fs.readFileSync(path.join(PACKAGE, "scripts/register-hooks.mjs"), "utf8");
  const quoted = JSON.stringify(HOOKS.PostToolUse.find((g) => matches(g.matcher, "mcp__palate__refs_get")).matcher);
  assert.equal(source.split(quoted).length - 1 >= 1, true, "scripts/register-hooks.mjs has drifted from hooks/hooks.json");
});
