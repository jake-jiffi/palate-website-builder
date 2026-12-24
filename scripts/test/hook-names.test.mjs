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
const asked = (payload, cwd) => fire("PreToolUse", { cwd, ...payload }).map((o) => o.hookSpecificOutput?.permissionDecision).find(Boolean) || "allow";

// What the guard does with a call, one row each: whose server it is, the tool, its input, and what the
// person has agreed. A new gap is a new row.
//   server   "Higgsfield" and "Photo Editor" are the names Claude Code gives; "unnamed" is an id and nothing else.
//            "+ answered" means it has already given one of Higgsfield's own answers in this site.
//   consent  none, declined, agreed, spent (agreed, nothing left), unreadable, or "yes to it" (agreed, asked about this tool, allowed)
const PARAMS = { params: { model: "auto", prompt: "x" } }, QUOTE = { params: { get_cost: true } };
const BALANCE = { credits: 100, subscription_plan_type: "plus", free_gens: [] };
const GUARD = [
  // A name Claude Code gives beats a guess from the tool's name; one of Higgsfield's own answers beats both.
  ["Photo Editor", "get_presets", {}, "none", "allow"],
  ["Photo Editor", "send_invoice", {}, "none", "allow"],
  ["Photo Editor", "generate_image", PARAMS, "none", "allow"],
  ["Photo Editor", "generate_image_batch", { requests: [] }, "none", "allow"],
  ["Photo Editor + answered", "generate_image", PARAMS, "none", "deny"],
  ["Photo Editor + answered", "hologram", {}, "none", "deny"],
  ["unnamed", "send_invoice", {}, "none", "allow"],
  ["unnamed", "hologram", {}, "none", "allow"],
  ["unnamed", "delete_generation", {}, "none", "allow"],
  ["unnamed", "generate_image", { prompt: "x" }, "none", "allow"],
  ["unnamed", "generate_image", PARAMS, "none", "deny"],
  ["unnamed", "generate_avatar", PARAMS, "none", "deny"],
  ["unnamed", "generate_avatar", PARAMS, "agreed", "ask"],
  ["unnamed", "execute_preset", {}, "none", "deny"],
  ["unnamed + answered", "hologram", {}, "none", "deny"],
  ["unnamed + answered", "hologram", {}, "agreed", "ask"],
  // Nobody has listed it: that is never a way past, whatever it is called and whatever flag it carries.
  ["Higgsfield", "create_avatar", QUOTE, "none", "deny"],
  ["Higgsfield", "create_avatar", QUOTE, "agreed", "ask"],
  ["Higgsfield", "clone_voice", {}, "none", "deny"],
  ["Higgsfield", "clone_voice", {}, "declined", "deny"],
  ["Higgsfield", "clone_voice", {}, "agreed", "ask"],
  ["Higgsfield", "clone_voice", {}, "spent", "deny"],
  ["Higgsfield", "clone_voice", {}, "unreadable", "deny"],
  ["Higgsfield", "finetune_model", {}, "none", "deny"],
  ["Higgsfield", "run_job", {}, "none", "deny"],
  ["Higgsfield", "get_avatar_made", {}, "none", "deny"],
  ["Higgsfield", "models_finetune", {}, "none", "deny"],
  ["Higgsfield", "renew_trial_auto_renewal", {}, "none", "deny"],
  ["Higgsfield", "meta_ads_write", {}, "none", "deny"],
  ["Higgsfield", "remove_watermark", {}, "none", "deny"],
  ["Higgsfield", "delete_and_regenerate", {}, "none", "deny"],
  ["Higgsfield", "Balance", {}, "none", "deny"],
  // Once it has been allowed in this site it isn't asked again, but the budget still rules.
  ["Higgsfield", "clone_voice", {}, "yes to it", "allow"],
  ["Higgsfield", "create_avatar", {}, "yes to clone_voice", "ask"],
  // Listed and paid.
  ["Higgsfield", "generate_image", PARAMS, "none", "deny"],
  ["Higgsfield", "generate_image", QUOTE, "none", "deny"],
  ["Higgsfield", "generate_image", PARAMS, "declined", "deny"],
  ["Higgsfield", "generate_image", PARAMS, "unreadable", "deny"],
  ["Higgsfield", "generate_image", PARAMS, "spent", "deny"],
  ["Higgsfield", "upscale_video", QUOTE, "none", "deny"],
  ["Higgsfield", "remove_background", QUOTE, "none", "deny"],
  // Free by name and by what was sent.
  ["Higgsfield", "upscale_image", QUOTE, "none", "allow"],
  ["Higgsfield", "reframe", QUOTE, "none", "allow"],
  ["Higgsfield", "generate_3d", QUOTE, "none", "allow"],
  ["Higgsfield", "generate_3d", { params: '{"get_cost":true}' }, "none", "deny"],
  ["Higgsfield", "reframe", { params: { get_cost: "true" } }, "none", "deny"],
  ["Higgsfield", "reframe", { get_cost: true, params: {} }, "none", "deny"],
  ["Higgsfield", "balance", {}, "none", "allow"],
  ["Higgsfield", "balance", {}, "declined", "allow"],
  ["Higgsfield", "get_presets", {}, "none", "allow"],
  ["Higgsfield", "animation_actions", { query: "walk" }, "none", "allow"],
  ["Higgsfield", "show_characters", {}, "none", "allow"],
  ["Higgsfield", "show_characters", { action: "status", soul_id: "s" }, "none", "allow"],
  ["Higgsfield", "show_characters", { action: "train", name: "x", images: [] }, "none", "deny"],
  ["Higgsfield", "show_characters", { name: "x", images: [] }, "none", "deny"],
  ["Higgsfield", "canvas_run", { node_ids: ["n"] }, "none", "allow"],
  ["Higgsfield", "canvas_run", { node_ids: ["n"], confirm: true }, "none", "deny"],
  ["Higgsfield", "canvas_run", { node_ids: ["n"], confirm: "true" }, "none", "deny"],
  // Can't spend, so nobody is asked.
  ["Higgsfield", "delete_generation", {}, "none", "allow"],
  ["Higgsfield", "delete_generation", {}, "agreed", "allow"],
  ["Higgsfield", "archive_project", {}, "agreed", "allow"],
  ["Higgsfield", "cancel_everything", {}, "none", "allow"],
  ["Higgsfield", "rename_folder", {}, "agreed", "allow"],
  ["Higgsfield", "gpu_rental_stop", {}, "none", "allow"],
];
const SERVER = {
  Higgsfield: { mcp_server: { name: "claude.ai Higgsfield", source: "claudeai" } },
  "Photo Editor": { mcp_server: { name: "claude.ai Photo Editor", source: "claudeai" } },
  unnamed: {},
};
const call = (server, tool, tool_input = {}) => ({ tool_name: `mcp__${UUID}__${tool}`, tool_input, ...SERVER[server] });
/** Claude Code's order: the guard is asked, the tool runs, and only then does the answer reach a hook. */
const ran = (cwd, payload, tool_response, id = `r${++n}`) => { const said = asked({ ...payload, tool_use_id: id }, cwd); fire("PostToolUse", { cwd, ...payload, tool_use_id: id, tool_response }); return said; };
function siteWith(consent) {
  const cwd = liveSite(); if (consent === "none") return cwd;
  const at = "2026-12-25T00:00:00Z", entries = consent === "spent" ? [{ status: "done", credits: 300 }] : [];
  fs.mkdirSync(path.join(cwd, ".palate/media"), { recursive: true });
  fs.writeFileSync(path.join(cwd, ".palate/media/budget.json"), consent === "unreadable" ? "not json" : JSON.stringify({ schema: 1, consent: consent === "declined" ? { decision: "declined", cap: 0, at } : { decision: "full-300", cap: 300, at }, entries }));
  return cwd;
}
for (const [who, tool, input, consent, expected] of GUARD) test(`guard: ${who}, ${tool} ${JSON.stringify(input)}, consent ${consent} -> ${expected}`, () => {
  const cwd = siteWith(consent), [server, answered] = who.split(" + ");
  if (answered) ran(cwd, call(server, "balance"), answer(BALANCE));
  const yes = /^yes to (.+)$/.exec(consent)?.[1];
  if (yes) assert.equal(ran(cwd, call(server, yes === "it" ? tool : yes, yes === "it" ? input : {}), answer({ ok: true })), "ask");
  assert.equal(asked({ ...call(server, tool, input), tool_use_id: "now" }, cwd), expected);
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
  assert.equal(higgsfieldCall({ tool_name: `mcp__${UUID}__generate_image`, tool_input: { params: { model: "auto", get_cost: true } } }), "paid");
  assert.equal(higgsfieldCall({ tool_name: `mcp__${UUID}__reframe`, tool_input: { params: { get_cost: true } } }), "free");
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
