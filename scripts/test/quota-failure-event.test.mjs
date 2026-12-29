/**
 * The wall on current Claude Code: a refused MCP call arrives as PostToolUseFailure.
 *
 * An MCP result with isError no longer raises PostToolUse. It raises PostToolUseFailure with an
 * `error` string (the result's text) and no tool_response, so the quota stop never fired and the
 * person never got the upgrade link. The payloads below are the shape captured from Claude Code
 * 2.1.326; the text is the server's own words, with a synthetic link.
 *
 *   node --test scripts/test/quota-failure-event.test.mjs
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "..");
const HOOK = path.join(ROOT, "hooks", "palate-manifest.mjs");
const LINK = "https://app.palatemcp.com/u/1.AbC-def_123.1799999999.sig-9";
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "palate-failure-tmp-"));
const made = [TMP];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const REFUSAL =
  "You've used all 20 deep reads in your free monthly allowance. The allowance resets on the 1st (UTC).\n\n" +
  `Pro is US$9 a month for unlimited deep reads and cancels in one click. This opens checkout with no sign-in, and the link is valid for 7 days:\n${LINK}`;

function project() {
  const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "palate-failure-"));
  made.push(d);
  fs.mkdirSync(path.join(d, "src", "pages"), { recursive: true });
  fs.writeFileSync(path.join(d, "package.json"), '{"name":"site"}\n');
  return d;
}
/** An older-style project Palate set up, which is where a call is put on the record. */
function started() {
  const d = project();
  execFileSync("node", [HOOK, "--init-legacy", "--project", d], { env: { ...process.env, PALATE_PROJECT_DIR: "" }, stdio: ["ignore", "pipe", "pipe"] });
  return d;
}
function failure(cwd, error, id = "toolu_1", tool = "mcp__palate__refs_get") {
  return { session_id: "s", cwd, hook_event_name: "PostToolUseFailure", tool_name: tool, tool_input: { slug: "pluck" }, tool_use_id: id, error, is_interrupt: false, duration_ms: 4 };
}
function run(payload) {
  const out = execFileSync("node", [HOOK], {
    input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, PALATE_PROJECT_DIR: "", TMPDIR: TMP }, stdio: ["pipe", "pipe", "pipe"],
  });
  return out.trim() ? JSON.parse(out.trim().split("\n").pop()) : null;
}
const manifest = (d) => JSON.parse(fs.readFileSync(path.join(d, "build-manifest.json"), "utf8"));

test("a refusal raised as PostToolUseFailure stops the build and hands over the exact link", () => {
  const d = run(failure(project(), REFUSAL));
  assert.equal(d?.decision, "block");
  assert.ok(d.reason.includes(LINK), "the link is copied character for character");
  assert.ok(d.reason.includes(`QUOTA-EXCEEDED ${LINK}`));
  assert.match(d.reason, /all 20 deep reads in your free monthly allowance/);
  assert.doesNotMatch(d.reason, /refs_for_business|refs_match_brief/);
});

test("the link survives sentence punctuation without losing its own dots and dashes", () => {
  const d = run(failure(project(), `You've used all 20 deep reads. Open ${LINK}.`));
  assert.ok(d.reason.includes(`QUOTA-EXCEEDED ${LINK}"`), "the sentinel carries the bare link, without the full stop");
  assert.ok(d.reason.includes(`exactly as written: ${LINK}\n`));
});

test("a refusal with no link falls back to the billing page", () => {
  const d = run(failure(project(), "You've used all 20 deep reads in your free monthly allowance."));
  assert.ok(d.reason.includes("https://app.palatemcp.com/dashboard/billing"));
});

test("an ordinary failure is recorded and not walled", () => {
  const cwd = started();
  const d = run(failure(cwd, "MCP server palate: connection refused"));
  assert.equal(d, null, "a dropped connection is not the allowance wall");
  assert.equal(manifest(cwd).mcp_failures.length, 1, "but it is still a failure on the record");
});

test("a successful result that quotes 'Upgrade to Pro' is not a refusal", () => {
  const cwd = project();
  const d = run({
    cwd, hook_event_name: "PostToolUse", tool_name: "mcp__palate__refs_get", tool_input: { slug: "linear" }, tool_use_id: "toolu_ok",
    tool_response: { content: [{ type: "text", text: JSON.stringify({ record: { slug: "linear" }, sections: { notes: "Pricing page says Upgrade to Pro for more seats. " + "x".repeat(300) } }) }] },
  });
  assert.equal(d, null);
});

test("a refusal counts once however many events a client raises for the call", () => {
  const cwd = started();
  run(failure(cwd, REFUSAL, "toolu_dup"));
  run(failure(cwd, REFUSAL, "toolu_dup"));
  run({ cwd, hook_event_name: "PostToolUse", tool_name: "mcp__palate__refs_get", tool_input: { slug: "pluck" }, tool_use_id: "toolu_dup", tool_response: { isError: true, content: [{ type: "text", text: REFUSAL }] } });
  assert.equal(manifest(cwd).mcp_failures.length, 1);
  run(failure(cwd, REFUSAL, "toolu_other"));
  assert.equal(manifest(cwd).mcp_failures.length, 2, "a different call is a different failure");
});

test("an older client's PostToolUse with isError and prose only also stops", () => {
  const d = run({ cwd: project(), hook_event_name: "PostToolUse", tool_name: "mcp__palate__refs_get", tool_input: { slug: "pluck" }, tool_use_id: "t", tool_response: { isError: true, content: [{ type: "text", text: REFUSAL }] } });
  assert.equal(d?.decision, "block");
  assert.ok(d.reason.includes(LINK));
});

test("a live-design project stops the same way and records the call as not ok", () => {
  const cwd = project();
  fs.writeFileSync(path.join(cwd, "palate.project.json"), JSON.stringify({ schema: 1, workflow: "live-design", stage: "designing", projectId: "live-quota", revision: 1, runtime: { version: "2.1.0", digest: "0".repeat(64) }, directions: [], selection: null, verification: [], operations: [], profile: null }));
  const d = run(failure(cwd, REFUSAL, "toolu_live"));
  assert.equal(d?.decision, "block");
  assert.ok(d.reason.includes(LINK));
  assert.equal(fs.existsSync(path.join(cwd, "build-manifest.json")), false, "a live project gets no legacy manifest");
  const events = fs.readdirSync(path.join(cwd, ".palate", "events")).map((f) => JSON.parse(fs.readFileSync(path.join(cwd, ".palate", "events", f), "utf8")));
  assert.equal(events.length, 1);
  assert.equal(events[0].ok, false);
  run(failure(cwd, REFUSAL, "toolu_live"));
  assert.equal(fs.readdirSync(path.join(cwd, ".palate", "events")).length, 1, "the same call is not recorded twice");
});

test("the plugin registers PostToolUseFailure for Palate tools", () => {
  const h = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  const forPalate = (x) => x.matcher?.startsWith("^mcp__") && new RegExp(x.matcher).test("mcp__palate__refs_get");
  const g = h.PostToolUseFailure?.find(forPalate);
  assert.ok(g, "PostToolUseFailure must be registered");
  assert.match(g.hooks[0].command, /palate-manifest\.mjs/);
  assert.ok(h.PostToolUse.some(forPalate), "PostToolUse stays for older clients");
});
