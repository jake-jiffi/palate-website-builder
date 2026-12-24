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
  const proofs = [batch(["linear"]), answer({ record: record("linear"), sections: {} }), answer({ total: 1, results: [record("linear")] }), answer({ total: 2170, catalogue_stamp: "2026-12-01", verticals: [] }), JSON.stringify({ results: [record("linear")] }), { content: [], structuredContent: { results: [record("linear")] } }];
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
const asked = (payload, cwd) => fire("PreToolUse", { cwd, ...payload }).map((o) => o.hookSpecificOutput?.permissionDecision).find(Boolean) || null;
function agreed() {
  const cwd = liveSite(); fs.mkdirSync(path.join(cwd, ".palate/media"), { recursive: true });
  fs.writeFileSync(path.join(cwd, ".palate/media/budget.json"), JSON.stringify({ schema: 1, consent: { decision: "full-300", cap: 300, at: "2026-12-25T00:00:00Z" }, entries: [] })); return cwd;
}
const NEW_TOOL = { tool_name: `mcp__${UUID}__generate_avatar`, tool_input: { params: { model: "auto" } } };
test("a paid tool nobody has heard of is stopped, however the connection is named", () => {
  assert.equal(asked({ ...NEW_TOOL, mcp_server: { name: "claude.ai Higgsfield", source: "claudeai" } }, liveSite()), "deny", "the server is named");
  forget(); assert.equal(asked(NEW_TOOL, liveSite()), "deny", "the call has Higgsfield's shape");
  forget(); const cwd = liveSite();
  assert.equal(asked({ tool_name: `mcp__${UUID}__hologram`, tool_input: {} }, cwd), null, "a server that has shown nothing is left alone");
  assert.equal(asked({ tool_name: `mcp__${UUID}__models_explore`, tool_input: { action: "list" } }, cwd), null);
  assert.equal(asked({ tool_name: `mcp__${UUID}__hologram`, tool_input: {} }, cwd), "deny", "after one of Higgsfield's own tools, the rest of that server is known");
});
test("with a budget agreed, the person is asked about a tool whose price nobody knows", () => {
  const cwd = agreed(), mcp_server = { name: "claude.ai Higgsfield", source: "claudeai" };
  assert.equal(asked({ ...NEW_TOOL, mcp_server }, cwd), "ask");
  assert.equal(asked({ tool_name: `mcp__${UUID}__balance`, tool_input: {}, mcp_server }, cwd), null);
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
