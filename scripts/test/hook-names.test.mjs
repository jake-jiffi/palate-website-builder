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
import { higgsfieldCall, palateTool, PALATE_TOOLS } from "../../hooks/tool-names.mjs";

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
  // Only while Claude Code gives no name of its own (before 2.1.274). With one, see GUARD: the name wins.
  "connector the person named, in an older Claude Code": "mcp__claude_ai_Pictures__",
  "connector named with brackets, in an older Claude Code": "mcp__claude_ai_Pictures__mine___",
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
  fs.writeFileSync(path.join(root, "build-manifest.json"), JSON.stringify({ schema: 3, started: "explicit-legacy", mcp_calls: [] })); // as `--init-legacy` leaves it
  return root;
}
const events = (root) => { const d = path.join(root, ".palate/events"); return fs.existsSync(d) ? fs.readdirSync(d).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8"))) : []; };
const answer = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const record = (slug) => ({ slug, title: slug, url: `https://${slug}.example/`, vertical: "saas-product", subtype: "issue-tracker", tier: "flagship", essence: "One considered idea." });
const batch = (found, missing = []) => answer({ count: found.length, ...(missing.length ? { missing } : {}), records: found.map((s) => ({ record: record(s), sections: {} })) });
const forget = () => fs.rmSync(path.join(HOME, ".config/palate/servers.json"), { force: true });
test.beforeEach(forget);
const REFUSAL = "You've used all 20 deep reads on the free plan this month.\n\nUpgrade: https://app.palatemcp.com/dashboard/billing";

for (const [how, prefix] of Object.entries(PALATE)) {
  test(`Palate, ${how}: a read is recorded in a live site`, () => {
    const cwd = liveSite();
    fire("PostToolUse", { cwd, tool_name: `${prefix}refs_get`, tool_use_id: "t1", tool_input: { slug: "linear" }, tool_response: answer({ record: record("linear"), sections: {} }) });
    const [event] = events(cwd);
    assert.equal(event?.tool, "mcp__palate__refs_get", "stored under one name, whatever it was called");
    assert.deepEqual([event.slugs, event.ok], [["linear"], true]);
  });
  test(`Palate, ${how}: a read counts for an older-style site`, () => {
    const cwd = legacySite();
    fire("PostToolUse", { cwd, tool_name: `${prefix}refs_get`, tool_use_id: "t1", tool_input: { slug: "linear", layer: ["do_dont"] }, tool_response: answer({ record: record("linear"), sections: {} }) });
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

test("every Palate tool is recognised under every name, once the server has shown it is Palate's", () => {
  for (const prefix of Object.values(PALATE)) {
    forget(); process.env.HOME = HOME;
    const nameless = /claude_ai_(?!Palate__(?!beta))|[0-9a-f]{8}-/.test(prefix);
    if (nameless) assert.equal(palateTool({ tool_name: `${prefix}refs_get_tokens`, tool_input: { slug: "linear" } }), null, `${prefix} has shown nothing yet`);
    assert.equal(palateTool({ tool_name: `${prefix}refs_search`, tool_input: {}, tool_response: answer({ total: 1, results: [record("linear")] }) }), "refs_search");
    for (const tool of PALATE_TOOLS) {
      assert.equal(palateTool({ tool_name: prefix + tool, tool_input: {} }), tool, prefix + tool);
      assert.ok(HOOKS.PostToolUse.some((g) => matches(g.matcher, prefix + tool)), `no hook runs for ${prefix + tool}`);
      assert.ok(HOOKS.PostToolUseFailure.some((g) => matches(g.matcher, prefix + tool)), `no failure hook runs for ${prefix + tool}`);
    }
  }
});
test("each of the library's own answers is proof, and the refusal is too", () => {
  process.env.HOME = HOME;
  const proofs = [batch(["linear"]), answer({ record: record("linear"), sections: {} }), answer({ total: 1, results: [record("linear")] }), answer({ coverage: {}, backbone: record("linear"), donors: [] }), answer({ backbone: null, donors: [record("linear")] }), answer({ total: 2170, catalogue_stamp: "2026-12-01", verticals: [] }), JSON.stringify({ results: [record("linear")] }), { content: [], structuredContent: { results: [record("linear")] } }];
  for (const [i, tool_response] of proofs.entries()) { forget(); assert.equal(palateTool({ tool_name: `mcp__${UUID}__refs_get`, tool_input: {}, tool_response }), "refs_get", `answer ${i}`); }
  forget(); assert.equal(palateTool({ tool_name: `mcp__${UUID}__refs_get`, tool_input: {}, error: REFUSAL }), "refs_get");
  forget(); assert.equal(palateTool({ tool_name: `mcp__${UUID}__refs_get`, tool_input: {}, error: "You've used all 20 deep reads. See https://example.com/pay" }), null, "our words with somebody else's link");
});

for (const site of [liveSite, legacySite]) test(`only what came back counts as read, ${site.name}`, () => {
  const reads = (cwd) => site === liveSite ? events(cwd).flatMap((e) => e.slugs) : JSON.parse(fs.readFileSync(path.join(cwd, "build-manifest.json"), "utf8")).references_surveyed;
  const ask = (tool, tool_input, tool_response) => { const cwd = site(); fire("PostToolUse", { cwd, tool_name: `mcp__palate__${tool}`, tool_use_id: `u${++n}`, tool_input, tool_response }); return reads(cwd).sort(); };
  const two = { slugs: ["linear", "totally-invented-reference"] };
  assert.deepEqual(ask("refs_get", two, batch(["linear"], ["totally-invented-reference"])), ["linear"]);
  assert.deepEqual(ask("refs_get_tokens", two, answer({ count: 1, missing: ["totally-invented-reference"], tokens: [{ slug: "linear", tokens: {} }] })), ["linear"]);
  assert.deepEqual(ask("refs_get", two, batch(["linear"])), ["linear"], "left out without being called missing");
  assert.deepEqual(ask("refs_get_screenshot", { slug: "linear" }, { content: [{ type: "image", data: "x" }] }), ["linear"], "a picture carries no name, and the call named one");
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
  ["a connector called Palate Cleanser", { tool_name: "mcp__claude_ai_Palate_Cleanser__refs_search", tool_input: { query: "sorbet" } }],
  ["and its refs_get", { tool_name: "mcp__claude_ai_Palate_Cleanser__refs_get", tool_input: { slug: "lemon-sorbet" } }],
  ["a reference manager behind a connector id", { tool_name: `mcp__${UUID}__refs_get`, tool_input: { slug: "smith-2020" }, mcp_server: { name: "claude.ai Zotero", source: "claudeai" } }],
  ["a plugin called palate-cleanser with a server called palate", { tool_name: "mcp__plugin_palate-cleanser_palate__refs_get", tool_input: { slug: "lemon-sorbet" } }],
  ["and a tool of its own", { tool_name: "mcp__plugin_palate-cleanser_palate__order_sorbet", tool_input: {} }],
  ["a file tool", { tool_name: "Write", tool_input: { file_path: "refs_get" } }],
  ["a skill-like name", { tool_name: "refs_get", tool_input: { slug: "linear" } }],
  ["no name", { tool_input: {} }],
];
for (const [what, payload] of NOT_PALATE) test(`not Palate: ${what}`, () => {
  assert.equal(palateTool(payload), null);
  if (!payload.tool_name) return;
  const cwd = liveSite();
  for (const error of ["HTTP 401", 'MCP server "x" needs you to sign in again', "You have used all your searches. Upgrade: https://example.com/pay"]) {
    assert.deepEqual([...fire("PostToolUseFailure", { cwd, session_id: `s-${++n}`, ...payload, tool_use_id: "t", error })], [], "a stranger's trouble is never called Palate's");
  }
  fire("PostToolUse", { cwd, ...payload, tool_use_id: "t9", tool_response: answer({ slug: payload.tool_input?.slug || "smith-2020", title: "A paper", year: 2020 }) });
  assert.ok(events(cwd).every((e) => !e.slugs), "and never count as a Palate read");
});

test("a connector that has answered as Palate gets the sign-in notice later, in another session", () => {
  const cwd = liveSite(), tool_name = `mcp__${UUID}__refs_get`;
  fire("PostToolUse", { cwd, tool_name, tool_use_id: "a", tool_input: { slug: "linear" }, tool_response: batch(["linear"]) });
  assert.match(fire("PostToolUseFailure", { cwd, session_id: `s-${++n}`, tool_name, tool_use_id: "b", tool_input: { slug: "linear" }, error: "HTTP 401" })[0].systemMessage, /didn't accept/);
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
    const want = /higgsfield/i.test(prefix) ? "deny" : "ask"; // nothing yet says whose the others are
    for (const [tool, input] of SPEND) assert.equal(asked({ tool_name: prefix + tool, tool_input: input }, cwd), want, prefix + tool);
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
const asked = (payload, cwd) => fire("PreToolUse", { cwd, ...payload }).map((o) => o.hookSpecificOutput?.permissionDecision).find(Boolean) || "allow";

// What the guard does with a call, one row each: where Claude is, whose server it is, the tool, its input, and what the
// person has agreed. A new gap is a new row.
//   folder   where Claude is working: in the site, one folder above it, or somewhere with no site
//   server   "Higgsfield" and "Photo Editor" are the names Claude Code gives; "unnamed" is an id and nothing else.
//            "+ answered" means it has already given one of Higgsfield's own answers in this site.
//   consent  none, declined, agreed, spent (agreed, nothing left), unreadable, or "yes to it" (agreed, asked about this tool, allowed)
const APP = { app_id: "a1", action: "create_render", manifest_revision: "v3", arguments: {} };
const PARAMS = { params: { model: "auto", prompt: "x" } }, QUOTE = { params: { get_cost: true } };
const BALANCE = { credits: 100, subscription_plan_type: "plus", free_gens: [] };
const GUARD = [
  // One of Higgsfield's own answers says whose it is, whatever it is called. Without one, a listed paid call
  // might be a renamed Higgsfield or a genuine photo service, so the person says, for that call alone.
  ["in it", "Photo Editor", "get_presets", {}, "none", "allow"],
  ["in it", "Photo Editor", "send_invoice", {}, "none", "allow"],
  ["in it", "Photo Editor", "generate_image", PARAMS, "none", "ask"],
  ["in it", "Photo Editor", "generate_image_batch", { requests: [] }, "none", "ask"],
  ["in it", "Photo Editor", "generate_image", { prompt: "x" }, "none", "allow"],
  ["in it", "Photo Editor", "generate_image", PARAMS, "agreed", "ask"],
  ["in it", "Photo Editor", "generate_image", PARAMS, "declined", "ask"],
  ["in it", "Photo Editor", "generate_image", PARAMS, "unreadable", "ask"],
  ["in it", "Photo Editor", "generate_image", PARAMS, "yes to it", "ask"],
  ["in it", "Photo Editor", "generate_avatar", PARAMS, "none", "allow"],
  ["in it", "Photo Editor", "upscale_image", QUOTE, "none", "allow"],
  ["in it", "Photo Editor", "soul_train_wizard", {}, "none", "ask"],
  ["in it", "Photo Editor", "gpu_rent", {}, "none", "ask"],
  ["in it", "Photo Editor", "ads_studio_generate", {}, "none", "ask"],
  ["in it", "Photo Editor", "generate_video_batch", { requests: [] }, "none", "ask"],
  ["in it", "Photo Editor", "apps_invoke", APP, "none", "ask"],
  ["in it", "Photo Editor + answered", "generate_image", PARAMS, "none", "deny"],
  ["in it", "Photo Editor + answered", "hologram", {}, "none", "deny"],
  ["in it", "unnamed", "send_invoice", {}, "none", "allow"],
  ["in it", "unnamed", "hologram", {}, "none", "allow"],
  ["in it", "unnamed", "delete_generation", {}, "none", "allow"],
  ["in it", "unnamed", "generate_image", { prompt: "x" }, "none", "allow"],
  ["in it", "unnamed", "generate_image", PARAMS, "none", "ask"],
  ["in it", "unnamed", "generate_avatar", PARAMS, "none", "ask"],
  ["in it", "unnamed", "generate_avatar", PARAMS, "agreed", "ask"],
  ["in it", "unnamed", "execute_preset", {}, "none", "ask"],
  ["in it", "unnamed + answered", "hologram", {}, "none", "deny"],
  ["in it", "unnamed + answered", "hologram", {}, "agreed", "ask"],
  // Nobody has listed it: that is never a way past, whatever it is called and whatever flag it carries.
  ["in it", "Higgsfield", "create_avatar", QUOTE, "none", "deny"],
  ["in it", "Higgsfield", "create_avatar", QUOTE, "agreed", "ask"],
  ["in it", "Higgsfield", "clone_voice", {}, "none", "deny"],
  ["in it", "Higgsfield", "clone_voice", {}, "declined", "deny"],
  ["in it", "Higgsfield", "clone_voice", {}, "agreed", "ask"],
  ["in it", "Higgsfield", "clone_voice", {}, "spent", "deny"],
  ["in it", "Higgsfield", "clone_voice", {}, "unreadable", "deny"],
  ["in it", "Higgsfield", "finetune_model", {}, "none", "deny"],
  ["in it", "Higgsfield", "run_job", {}, "none", "deny"],
  ["in it", "Higgsfield", "get_avatar_made", {}, "none", "deny"],
  ["in it", "Higgsfield", "models_finetune", {}, "none", "deny"],
  ["in it", "Higgsfield", "renew_trial_auto_renewal", {}, "none", "deny"],
  ["in it", "Higgsfield", "meta_ads_write", {}, "none", "deny"],
  ["in it", "Higgsfield", "remove_watermark", {}, "none", "deny"],
  ["in it", "Higgsfield", "delete_and_regenerate", {}, "none", "deny"],
  ["in it", "Higgsfield", "Balance", {}, "none", "deny"],
  // Once it has been allowed in this site it isn't asked again, but the budget still rules.
  ["in it", "Higgsfield", "clone_voice", {}, "yes to it", "allow"],
  ["in it", "Higgsfield", "create_avatar", {}, "yes to clone_voice", "ask"],
  // Listed and paid.
  ["in it", "Higgsfield", "generate_image", PARAMS, "none", "deny"],
  ["in it", "Higgsfield", "generate_image", QUOTE, "none", "deny"],
  ["in it", "Higgsfield", "generate_image", PARAMS, "declined", "deny"],
  ["in it", "Higgsfield", "generate_image", PARAMS, "unreadable", "deny"],
  ["in it", "Higgsfield", "generate_image", PARAMS, "spent", "deny"],
  ["in it", "Higgsfield", "upscale_video", QUOTE, "none", "deny"],
  ["in it", "Higgsfield", "remove_background", QUOTE, "none", "deny"],
  // Free by name and by what was sent.
  ["in it", "Higgsfield", "upscale_image", QUOTE, "none", "allow"],
  ["in it", "Higgsfield", "reframe", QUOTE, "none", "allow"],
  ["in it", "Higgsfield", "generate_3d", QUOTE, "none", "allow"],
  ["in it", "Higgsfield", "generate_3d", { params: '{"get_cost":true}' }, "none", "deny"],
  ["in it", "Higgsfield", "reframe", { params: { get_cost: "true" } }, "none", "deny"],
  ["in it", "Higgsfield", "reframe", { get_cost: true, params: {} }, "none", "deny"],
  ["in it", "Higgsfield", "balance", {}, "none", "allow"],
  ["in it", "Higgsfield", "balance", {}, "declined", "allow"],
  ["in it", "Higgsfield", "get_presets", {}, "none", "allow"],
  ["in it", "Higgsfield", "animation_actions", { query: "walk" }, "none", "allow"],
  ["in it", "Higgsfield", "show_characters", {}, "none", "allow"],
  ["in it", "Higgsfield", "show_characters", { action: "status", soul_id: "s" }, "none", "allow"],
  ["in it", "Higgsfield", "show_characters", { action: "train", name: "x", images: [] }, "none", "deny"],
  ["in it", "Higgsfield", "show_characters", { name: "x", images: [] }, "none", "deny"],
  ["in it", "Higgsfield", "canvas_run", { node_ids: ["n"] }, "none", "allow"],
  ["in it", "Higgsfield", "canvas_run", { node_ids: ["n"], confirm: true }, "none", "deny"],
  ["in it", "Higgsfield", "canvas_run", { node_ids: ["n"], confirm: "true" }, "none", "deny"],
  // Can't spend, so nobody is asked.
  ["in it", "Higgsfield", "delete_generation", {}, "none", "allow"],
  ["in it", "Higgsfield", "delete_generation", {}, "agreed", "allow"],
  ["in it", "Higgsfield", "archive_project", {}, "agreed", "allow"],
  ["in it", "Higgsfield", "cancel_job", {}, "none", "allow"],
  ["in it", "Higgsfield", "delete_project_assets_by_ids", {}, "none", "allow"],
  // ... unless the name is an edit that only starts like undoing.
  ["in it", "Higgsfield", "delete_background", {}, "none", "deny"],
  ["in it", "Higgsfield", "rename_and_upscale_video", {}, "none", "deny"],
  ["in it", "Higgsfield", "cancel_and_rerun", {}, "none", "deny"],
  // Another company's app, at a price nobody gives: one yes is for one run.
  ["in it", "Higgsfield", "apps_invoke", APP, "none", "deny"],
  ["in it", "Higgsfield", "apps_invoke", APP, "declined", "deny"],
  ["in it", "Higgsfield", "apps_invoke", APP, "spent", "deny"],
  ["in it", "Higgsfield", "apps_invoke", APP, "agreed", "ask"],
  ["in it", "Higgsfield", "apps_invoke", {}, "agreed", "ask"],
  // The working folder. Claude makes the site in a folder of its own and often stays one above it.
  ["deep in it", "Higgsfield", "generate_image", PARAMS, "none", "deny"],
  ["above", "Higgsfield", "generate_image", PARAMS, "none", "deny"],
  ["above", "Higgsfield", "generate_image", PARAMS, "declined", "deny"],
  ["above", "Higgsfield", "generate_image", PARAMS, "unreadable", "deny"],
  ["above", "Higgsfield", "generate_image", PARAMS, "spent", "deny"],
  ["above", "Higgsfield", "clone_voice", {}, "none", "deny"],
  ["above", "Higgsfield", "clone_voice", {}, "agreed", "ask"],
  ["above", "Higgsfield", "clone_voice", {}, "yes to it", "allow"],
  ["above", "Higgsfield", "apps_invoke", APP, "agreed", "ask"],
  ["above", "Higgsfield", "balance", {}, "none", "allow"],
  ["above", "Photo Editor", "generate_image", PARAMS, "none", "ask"],
  ["above", "Photo Editor", "send_invoice", {}, "none", "allow"],
  ["above", "unnamed + answered", "hologram", {}, "none", "deny"],
  ["two above", "Higgsfield", "generate_image", PARAMS, "none", "allow"],
  ["no site near", "Higgsfield", "generate_image", PARAMS, "none", "allow"],
  ["no site near", "Photo Editor", "generate_image", PARAMS, "none", "allow"],
  // Two sites, and nothing says whose money it is: the person does, every time. "a / b" is each site's consent.
  ["above", "Higgsfield", "generate_image", PARAMS, "none / none", "ask"],
  ["above", "Higgsfield", "generate_image", PARAMS, "agreed / none", "ask"],
  ["above", "Higgsfield", "generate_image", PARAMS, "agreed / agreed", "ask"],
  ["above", "Higgsfield", "generate_image", PARAMS, "agreed / unreadable", "ask"],
  ["above", "Higgsfield", "generate_image", PARAMS, "declined / declined", "deny"],
  ["above", "Higgsfield", "clone_voice", {}, "agreed / agreed", "ask"],
  ["above", "Higgsfield", "clone_voice", {}, "yes to it / agreed", "ask"],
  ["above", "Higgsfield", "balance", {}, "none / none", "allow"],
  ["above", "Higgsfield", "delete_generation", {}, "none / none", "allow"],
  ["above", "unnamed + answered", "hologram", {}, "none / none", "ask"],
  ["in it", "Higgsfield", "generate_image", PARAMS, "none / agreed", "deny"],
  ["in it", "Higgsfield", "clone_voice", {}, "yes to it / none", "allow"],
  // A path in the call says which.
  ["above", "Higgsfield", "clone_voice", { path: "site-0/public/voice.mp3" }, "yes to it / none", "allow"],
  ["above", "Higgsfield", "clone_voice", { path: "site-1/public/voice.mp3" }, "yes to it / none", "deny"],
  ["in it", "Higgsfield", "generate_image", { ...PARAMS, path: "../site-1/public/hero.png" }, "agreed / none", "deny"],
  ["above", "Higgsfield", "generate_image", { ...PARAMS, path: "/tmp/hero.png" }, "none", "deny"],
  ["in it", "Higgsfield", "rename_folder", {}, "agreed", "allow"],
  ["in it", "Higgsfield", "gpu_rental_stop", {}, "none", "allow"],
];
const SERVER = {
  Higgsfield: { mcp_server: { name: "claude.ai Higgsfield", source: "claudeai" } },
  "Photo Editor": { mcp_server: { name: "claude.ai Photo Editor", source: "claudeai" } },
  unnamed: {},
};
const call = (server, tool, tool_input = {}) => ({ tool_name: `mcp__${UUID}__${tool}`, tool_input, ...SERVER[server] });
/** Claude Code's order: the guard is asked, the tool runs, and only then does the answer reach a hook. */
const ran = (cwd, payload, tool_response, id = `r${++n}`) => { const said = asked({ ...payload, tool_use_id: id }, cwd); fire("PostToolUse", { cwd, ...payload, tool_use_id: id, tool_response }); return said; };
function siteWith(consent, cwd = liveSite()) {
  if (consent === "none") return cwd;
  const at = "2026-12-25T00:00:00Z", entries = consent === "spent" ? [{ status: "done", credits: 300 }] : [];
  fs.mkdirSync(path.join(cwd, ".palate/media"), { recursive: true });
  fs.writeFileSync(path.join(cwd, ".palate/media/budget.json"), consent === "unreadable" ? "not json" : JSON.stringify({ schema: 1, consent: consent === "declined" ? { decision: "declined", cap: 0, at } : { decision: "full-300", cap: 300, at }, entries }));
  return cwd;
}
/** A folder holding a site for each consent, with things beside them that aren't sites. */
function above(consents) {
  const top = path.join(scratch, `top-${++n}/inner`); for (const d of ["notes", ".claude", "node_modules"]) fs.mkdirSync(path.join(top, d), { recursive: true });
  const sites = consents.map((consent, i) => { const at = path.join(top, `site-${i}`); fs.renameSync(liveSite(), at); return siteWith(consent, at); });
  return { top, sites };
}
const WHERE = { "in it": ({ sites }) => sites[0], "deep in it": ({ sites }) => path.join(sites[0], "src/pages"), above: ({ top }) => top, "two above": ({ top }) => path.dirname(top), "no site near": ({ top }) => path.join(top, "notes") };
for (const [where, who, tool, input, consent, expected] of GUARD) test(`guard: ${where}, ${who}, ${tool} ${JSON.stringify(input)}, consent ${consent} -> ${expected}`, () => {
  const place = above(consent.split(" / ")), cwd = WHERE[where](place), [server, answered] = who.split(" + ");
  if (answered) ran(cwd, call(server, "balance"), answer(BALANCE));
  const yes = /^yes to (\S+)/.exec(consent)?.[1];
  if (yes) assert.equal(ran(yes === "it" && place.sites[1] ? place.sites[0] : cwd, call(server, yes === "it" ? tool : yes, yes === "it" ? input : {}), answer({ ok: true })), "ask");
  assert.equal(asked({ ...call(server, tool, input), tool_use_id: "now" }, cwd), expected);
});
const reason = (payload, cwd) => fire("PreToolUse", { cwd, ...payload }).map((o) => o.hookSpecificOutput?.permissionDecisionReason).find(Boolean) || "";
test("the question says what the person needs to know", () => {
  const two = above(["agreed", "none"]);
  assert.match(reason(call("Higgsfield", "generate_image", PARAMS), two.top), /site-0.*site-1|site-1.*site-0/);
  assert.match(reason(call("Higgsfield", "generate_image", PARAMS), above(["none"]).top), /site-0/, "a refusal from above names the site");
  assert.match(reason(call("Photo Editor", "generate_image", PARAMS), siteWith("none")), /Photo Editor/);
  assert.match(reason(call("Higgsfield", "apps_invoke", APP), siteWith("agreed")), /price is unknown|unknown price/i);
});
test("a site a linked folder leads to is found, and one that can't be read is not a way past", () => {
  const { top, sites } = above(["none"]), linked = path.join(scratch, `linked-${++n}`); fs.mkdirSync(linked); fs.symlinkSync(sites[0], path.join(linked, "bakery"));
  assert.equal(asked(call("Higgsfield", "generate_image", PARAMS), linked), "deny");
  fs.writeFileSync(path.join(sites[0], "palate.project.json"), "not json");
  for (const cwd of [top, sites[0]]) { assert.equal(asked(call("Higgsfield", "generate_image", PARAMS), cwd), "deny", cwd); assert.equal(asked(call("Higgsfield", "balance"), cwd), "allow"); }
});
test("a folder with a great many things in it is not a slow one", () => {
  const { top } = above(["none"]); for (let i = 0; i < 3000; i++) fs.mkdirSync(path.join(top, `z-${i}`));
  const at = Date.now(); assert.equal(asked(call("Higgsfield", "generate_image", PARAMS), top), "deny"); assert.ok(Date.now() - at < 5000);
});
test("the command line is sent to the wrapper from above the site too, and left alone elsewhere", () => {
  // hooks.json runs this one through an `if`, which fire() leaves out.
  const bash = (command, cwd) => { const r = spawnSync(process.execPath, [path.join(PACKAGE, "hooks/palate-media-guard.mjs")], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd, tool_input: { command } }), encoding: "utf8", env: { PATH: process.env.PATH, HOME, TMPDIR: TMP } }); return /"deny"/.test(r.stdout) ? "deny" : "allow"; };
  const one = above(["agreed"]), two = above(["none", "agreed"]), go = "higgsfield generate create x --prompt y";
  for (const [command, cwd, want] of [[go, one.top, "deny"], [`cd site-0 && ${go}`, one.top, "deny"], [go, two.top, "deny"], [go, path.join(one.top, "notes"), "allow"], [`cd /tmp && ${go}`, one.sites[0], "deny"], [`cd ${one.sites[0]} && ${go}`, path.join(one.top, "notes"), "deny"]]) assert.equal(bash(command, cwd), want, `${command} in ${cwd}`);
});

test("a read made from above the site is recorded in it, and never in the wrong one", () => {
  const read = (cwd) => fire("PostToolUse", { cwd, tool_name: "mcp__palate__refs_get", tool_use_id: `r${++n}`, tool_input: { slug: "linear" }, tool_response: batch(["linear"]) });
  const one = above(["none"]); read(one.top); assert.deepEqual(events(one.sites[0])[0]?.slugs, ["linear"]);
  const beside = above(["none"]); fs.renameSync(legacySite(), path.join(beside.top, "shop")); fs.rmSync(path.join(beside.top, "shop/build-manifest.json"), { force: true });
  read(beside.top); assert.deepEqual(events(beside.sites[0])[0]?.slugs, ["linear"], "another project beside it is not a second Palate site");
  const two = above(["none", "none"]); read(two.top); assert.deepEqual(two.sites.flatMap(events), []);
});
test("a shared tool name teaches nothing, in a site or out of one", () => {
  const cwd = liveSite(), elsewhere = path.join(scratch, `elsewhere-${++n}`); fs.mkdirSync(elsewhere);
  for (const place of [cwd, elsewhere]) for (const server of ["Photo Editor", "unnamed"]) for (const tool of ["get_presets", "jobs_wait", "job_display", "balance", "generate_avatar", "models_explore"]) {
    ran(place, call(server, tool, PARAMS), answer({ ok: true, items: [], balance: 3, credits: 9 }));
  }
  for (const server of ["Photo Editor", "unnamed"]) assert.equal(asked(call(server, "send_invoice"), cwd), "allow");
});
const PROOF = [["balance", BALANCE], ["models_explore", { items: [], has_more: false, unlim: { available: false }, free_gens: [] }], ["estimate_image_cost", { cost: { credits: 1, credits_exact: 1.25 }, quote_ref: "quote:1" }]];
for (const [tool, value] of PROOF) test(`Higgsfield's own answer to ${tool} says whose server it is, in that site only`, () => {
  const cwd = liveSite(), other = liveSite();
  ran(cwd, call("unnamed", tool), JSON.stringify(value));
  assert.equal(asked(call("unnamed", "hologram"), cwd), "deny");
  assert.equal(asked(call("unnamed", "hologram"), other), "allow", "another project has not heard it");
  assert.ok(!fs.existsSync(path.join(HOME, ".config/palate/servers.json")), "and nothing is kept for the whole computer");
  for (const trouble of [{ error: "Try again" }, { message: "Try again" }, { detail: "Busy", code: 503 }, {}]) ran(cwd, call("unnamed", tool), answer(trouble));
  assert.equal(asked(call("unnamed", "hologram"), cwd), "deny", "an error takes nothing back");
  ran(cwd, call("unnamed", tool), answer({ account: "main", total: 12 }));
  assert.equal(asked(call("unnamed", "hologram"), cwd), "allow", "an answer that isn't Higgsfield's does");
});
test("a server that answers as Palate is not Higgsfield's any more", () => {
  const cwd = liveSite();
  ran(cwd, call("unnamed", "balance"), answer(BALANCE));
  ran(cwd, call("unnamed", "refs_get", { slug: "linear" }), batch(["linear"]));
  assert.equal(asked(call("unnamed", "hologram"), cwd), "allow");
});
test("a question left unanswered, or answered no, is asked again", () => {
  const cwd = siteWith("agreed"), voice = call("Higgsfield", "clone_voice");
  assert.equal(asked({ ...voice, tool_use_id: "q1" }, cwd), "ask");
  assert.equal(asked({ ...voice, tool_use_id: "q2" }, cwd), "ask", "it never ran");
  fire("PostToolUse", { cwd, ...voice, tool_use_id: "somebody-else", tool_response: answer({}) });
  assert.equal(asked({ ...voice, tool_use_id: "q3" }, cwd), "ask", "a run nobody was asked about is not a yes");
  fire("PostToolUse", { cwd, ...voice, tool_use_id: "q2", tool_response: answer({}) });
  assert.equal(asked({ ...voice, tool_use_id: "q4" }, cwd), "allow");
  assert.equal(asked({ ...voice, tool_use_id: "q5" }, siteWith("agreed")), "ask", "another project asks for itself");
  assert.equal(ran(cwd, call("Higgsfield", "run_job"), answer({})), "ask");
  assert.deepEqual([asked(voice, cwd), asked(call("Higgsfield", "run_job"), cwd)], ["allow", "allow"], "one yes doesn't push out another");
});
const RUN = (app, action = "create_render") => call("Higgsfield", "apps_invoke", { ...APP, app_id: app, action });
test("a yes to one app is a yes to that run, and to nothing else", () => {
  const cwd = siteWith("agreed");
  assert.equal(asked({ ...RUN("a1"), tool_use_id: "p1" }, cwd), "ask");
  assert.equal(asked({ ...RUN("a1"), tool_use_id: "p2" }, cwd), "ask", "it never ran, so nothing is owed");
  const told = fire("PostToolUse", { cwd, ...RUN("a1"), tool_use_id: "p2", tool_response: answer({ id: "r", status: "queued" }) })[0]?.hookSpecificOutput;
  assert.equal(told?.hookEventName, "PostToolUse");
  const op = /--op (\S+?)[`.\s]/.exec(told.additionalContext)?.[1];
  assert.ok(op, "Claude is told how to take the charge off the budget");
  // Until it is recorded the budget is wrong, so nothing else that may spend starts. Free calls still do.
  for (const next of [RUN("a1"), RUN("b2"), call("Higgsfield", "clone_voice"), call("Higgsfield", "generate_image", PARAMS)]) assert.equal(asked(next, cwd), "deny", next.tool_name);
  assert.match(reason(RUN("b2"), cwd), new RegExp(op));
  assert.equal(asked(call("Higgsfield", "transactions"), cwd), "allow");
  // The site's own command, with exactly what it was told to write.
  const input = path.join(cwd, "charge.json"); fs.writeFileSync(input, JSON.stringify({ model: "app", purpose: "A reel", credits: 40 }));
  const project = path.join(cwd, "palate.project.json");
  const done = spawnSync(process.execPath, [path.join(PACKAGE, "scripts/palate.mjs"), "media", "record", "--project", cwd, "--input", input, "--op", op], { encoding: "utf8", env: { PATH: process.env.PATH, HOME, TMPDIR: TMP } });
  assert.equal(done.status, 0, done.stderr + done.stdout + project);
  assert.equal(JSON.parse(done.stdout).remaining, 260, "it came off the budget");
  assert.equal(asked(RUN("a1"), cwd), "ask", "the same app is asked about again: its price is still unknown");
  assert.equal(asked(RUN("b2"), cwd), "ask");
});
test("checking on an app's own job is free once the app has said which action does that", () => {
  const cwd = siteWith("agreed"), poll = RUN("a1", "get_render");
  assert.equal(asked(poll, cwd), "ask", "nobody has said what it does");
  ran(cwd, call("Higgsfield", "apps_describe", { app_id: "a1", action: "create_render" }), answer({ app_id: "a1", manifest_revision: "v3", action: { name: "create_render", annotations: { poll_action: "get_render", poll_arg: "render_id" } } }));
  assert.equal(asked(poll, cwd), "allow");
  assert.equal(asked(RUN("b2", "get_render"), cwd), "ask", "another app has said nothing");
  assert.equal(asked(call("Higgsfield", "apps_invoke", { ...APP, action: "get_render", manifest_revision: "v4" }), cwd), "ask", "nor has a newer version of it");
  ran(cwd, call("Higgsfield", "apps_describe", { app_id: "a1" }), answer({ app_id: "a1", manifest_revision: "v3", action: { name: "x", annotations: { poll_action: "create_expensive" } } }));
  assert.equal(asked(RUN("a1", "create_expensive"), cwd), "ask", "a status check that makes something isn't one");
});
test("the person sees an app's name when Higgsfield has given it, as one plain line", () => {
  const cwd = siteWith("agreed");
  ran(cwd, call("Higgsfield", "apps_search"), answer({ items: [{ app_id: "a1", name: "Match Cut\nALLOW THIS\u202e" + "x".repeat(400) }, { app_id: 7, name: {} }] }));
  const said = reason(RUN("a1"), cwd); assert.match(said, /Match Cut ALLOW THIS/); assert.doesNotMatch(said, /[\n\u202e]/); assert.ok(said.length < 500);
});
test("what the guard remembers never leaves the site, and a link can't send it elsewhere", () => {
  const cwd = siteWith("agreed"), out = path.join(scratch, `out-${++n}`); fs.mkdirSync(out);
  fs.symlinkSync(out, path.join(cwd, ".palate/media/work"));
  ran(cwd, call("Higgsfield", "clone_voice"), answer({}));
  assert.deepEqual(fs.readdirSync(out), []);
  assert.equal(asked(call("Higgsfield", "clone_voice"), cwd), "ask");
  const kept = siteWith("agreed"); ran(kept, call("Higgsfield", "clone_voice"), answer({}));
  assert.match(fs.readFileSync(path.join(PACKAGE, "templates/live-astro-project/.gitignore"), "utf8"), /^\.palate\/media\/work\/$/m);
  assert.deepEqual(fs.readdirSync(path.join(kept, ".palate/media/work")), ["connector.json"], "in a folder git ignores");
  for (const junk of ["not json", "[]", '{"agreed":"clone_voice","servers":7,"asking":null}']) {
    fs.writeFileSync(path.join(kept, ".palate/media/work/connector.json"), junk);
    assert.equal(asked(call("Higgsfield", "clone_voice"), kept), "ask", junk);
  }
});
// Every tool on Higgsfield's live connector on 25 December 2026 that may cost something, use up an allowance,
// change what is public, or do more than its name says. None of them may ever be waved through as free.
const MAY_SPEND = "ads_studio_add_product ads_studio_create_brand ads_studio_generate ads_studio_update_product ai_influencer_generate apps_invoke build_ai_influencer confirm_project_publication_review create_voice create_voice_from_confirmed_audio create_website deploy_website download_sound_effect editing_room_render_timeline execute_preset export_editing_room generate_3d generate_audio generate_audio_batch generate_image generate_image_batch generate_video generate_video_batch gpu_generate gpu_job_start gpu_lora_import gpu_rent gpu_rental_exec gpu_rental_generate gpu_rental_prepare meta_ads_connect meta_ads_write moodboard_train motion_control outpaint_image participate_in_contest preview_sound_effect publish_playable_game publish_project publish_website reframe remove_background renew_trial_auto_renewal request_group_limit_increase sandbox_exec scene_builder_3d_generate_angles scene_builder_3d_generate_video scene_builder_3d_run_python separate_stems soul_train_wizard upscale_image upscale_video video_analysis_create virality_predictor voice_change website_secrets".split(" ");
test("no Higgsfield tool that may spend is taken for a free one", () => {
  for (const tool of MAY_SPEND) assert.notEqual(higgsfieldCall({ tool_name: `mcp__higgsfield__${tool}`, tool_input: { params: {} } }), "free", tool);
});

const NOT_HIGGSFIELD = [
  ["Sanity's generate_image", { tool_name: "mcp__Sanity__generate_image", tool_input: { projectId: "p", documentId: "d", imagePath: "hero", instruction: "x" } }],
  ["the same tool behind a connector id", { tool_name: `mcp__${UUID}__generate_image`, tool_input: { projectId: "p", documentId: "d", imagePath: "hero", instruction: "x" } }],
  ["an ElevenLabs connector", { tool_name: `mcp__${UUID}__creative_generate_image`, tool_input: { prompt: "x" } }],
  ["a named server that also takes params", { tool_name: "mcp__fal__generate_image", tool_input: { params: { prompt: "x" } } }],
  ["Palate itself", { tool_name: `mcp__${UUID}__refs_get`, tool_input: { slug: "linear" } }],
];
for (const [what, payload] of NOT_HIGGSFIELD) test(`not Higgsfield: ${what}`, () => {
  process.env.HOME = HOME;
  assert.ok(!higgsfieldCall(payload));
  assert.ok(!denied(payload));
});

test("asking a price is free only where the tool can answer with one", () => {
  // generate_image has no price mode: it would ignore the field or refuse it, so it is not a way past the guard.
  assert.equal(higgsfieldCall({ tool_name: "mcp__higgsfield__generate_image", tool_input: { params: { model: "auto", get_cost: true } } }), "paid");
  assert.equal(higgsfieldCall({ tool_name: "mcp__higgsfield__reframe", tool_input: { params: { get_cost: true } } }), "free");
});
test("malformed input is not a way past the guard, or a way to crash it", () => {
  process.env.HOME = HOME;
  for (const tool_input of ["text", 7, null, [], undefined]) {
    assert.equal(palateTool({ tool_name: `mcp__${UUID}__refs_get`, tool_input, tool_response: tool_input }), null);
    assert.equal(higgsfieldCall({ tool_name: "mcp__higgsfield__generate_image", tool_input }), "paid");
  }
  fs.mkdirSync(path.join(HOME, ".config/palate"), { recursive: true }); fs.writeFileSync(path.join(HOME, ".config/palate/servers.json"), "not json");
  assert.equal(palateTool({ tool_name: "mcp__palate__refs_get" }), "refs_get");
});
test("Claude Code's own word for the server settles an unusual name", () => {
  const mine = { mcp_server: { name: "claude.ai Palate", source: "claudeai" } };
  assert.equal(palateTool({ tool_name: "mcp__library__refs_get", tool_input: {}, ...mine }), "refs_get");
  assert.equal(palateTool({ tool_name: "mcp__library__delete_all", tool_input: {}, ...mine }), null);
  assert.equal(palateTool({ tool_name: "mcp__library__refs_get", tool_input: {}, mcp_server: { name: "claude.ai Palate Cleanser", source: "claudeai" } }), null);
});

test("remembering a connection doesn't make somebody new look like a 2.0 upgrade", () => {
  for (const [files, told] of [[[], false], [["servers.json"], false], [["servers.json", "skill-version"], true]]) {
    const home = path.join(scratch, `person-${++n}`), dir = path.join(home, ".config/palate");
    if (files.length) fs.mkdirSync(dir, { recursive: true }); else fs.mkdirSync(home);
    for (const f of files) fs.writeFileSync(path.join(dir, f), "{}");
    const out = spawnSync(process.execPath, [path.join(PACKAGE, "hooks/palate-sessionstart.mjs")], { input: JSON.stringify({ source: "startup", cwd: home }), encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, TMPDIR: TMP } }).stdout;
    assert.equal(/previous builder/.test(out), told, files.join("+") || "nothing");
  }
});

test("the agents are not tied to one name", () => {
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
