/**
 * The person sees the upgrade link, not just the model.
 *
 * The assistant often withholds a signed checkout link, so the plugin shows it itself: a hook
 * systemMessage. A subagent's systemMessage is not shown but a Stop hook's is, so a refusal is
 * recorded per session and the Stop hook shows it once. The link identifies one customer.
 *
 *   node --test scripts/test/wall-notice.test.mjs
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
const MANIFEST = path.join(ROOT, "hooks", "palate-manifest.mjs");
const STOP = path.join(ROOT, "hooks", "palate-wall-stop.mjs");
const LINK = "https://app.palatemcp.com/u/1.11111111-2222-3333-4444-555555555555.1796646031.SvlRI9aKvKdFvnXhcPefveoAe9WmS7cOjfxUgIB38RY";
const REFUSAL = (link = LINK) =>
  "You've used all 20 deep reads in your free monthly allowance, and it resets on the 1st (UTC).\n\n" +
  `Pro is US$9 a month for unlimited deep reads and cancels in one click. This opens checkout with no sign-in, and the link is valid for 7 days:\n${link}`;

// Every directory a test makes is removed when the file finishes.
const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const mk = (prefix) => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix)); made.push(d); return d; };
const fresh = () => ({ tmp: mk("palate-wall-tmp-"), cwd: mk("palate-wall-cwd-") });
function hook(script, payload, env) {
  const out = execFileSync("node", [script], {
    input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, PALATE_PROJECT_DIR: "", PALATE_WALL_EXTRA_ORIGINS: "", ...env }, stdio: ["pipe", "pipe", "pipe"],
  });
  return out.trim() ? JSON.parse(out.trim().split("\n").pop()) : null;
}
const fail = (cwd, error, extra = {}) => ({ session_id: "sess-1", cwd, hook_event_name: "PostToolUseFailure", tool_name: "mcp__palate__refs_get", tool_input: { slug: "pluck" }, tool_use_id: "t1", error, ...extra });
const stop = (tmp, cwd, sid = "sess-1") => hook(STOP, { session_id: sid, cwd, hook_event_name: "Stop" }, { TMPDIR: tmp });
const records = (tmp) => fs.readdirSync(tmp).filter((f) => f.startsWith("palate-wall-"));

test("a refusal in a SUBAGENT is recorded, not shown, and the Stop hook shows it", () => {
  const { tmp, cwd } = fresh();
  const d = hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a123" }), { TMPDIR: tmp });
  assert.equal(d.systemMessage, undefined, "a subagent's systemMessage is not shown, so do not rely on it");
  assert.equal(records(tmp).length, 1);
  const s = stop(tmp, cwd);
  assert.ok(s.systemMessage.includes(LINK), "the link, exactly as received");
  assert.match(s.systemMessage, /used this month's free deep reads/);
  assert.match(s.systemMessage, /Pro is US\$9 a month for unlimited deep reads/);
  assert.doesNotMatch(s.systemMessage, /cancel|renew|billing/i, "house rule: no cancelling, renewals or billing");
});

test("in the main agent the person is told straight away, and the Stop hook does not repeat it", () => {
  const { tmp, cwd } = fresh();
  const d = hook(MANIFEST, fail(cwd, REFUSAL()), { TMPDIR: tmp });
  assert.ok(d.systemMessage.includes(LINK));
  assert.equal(d.decision, "block");
  assert.equal(stop(tmp, cwd), null, "already shown, so not shown again");
  assert.equal(records(tmp).length, 0, "and the record is gone");
});

test("shown once: a second Stop shows nothing, and repeat refusals do not re-record", () => {
  const { tmp, cwd } = fresh();
  hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a1" }), { TMPDIR: tmp });
  hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a2", tool_use_id: "t2" }), { TMPDIR: tmp });
  assert.equal(records(tmp).length, 1);
  assert.ok(stop(tmp, cwd).systemMessage.includes(LINK));
  assert.equal(stop(tmp, cwd), null);
});

test("nothing is shown when there was no refusal", () => {
  const { tmp, cwd } = fresh();
  assert.equal(stop(tmp, cwd), null);
  hook(MANIFEST, fail(cwd, "MCP server palate: connection refused", { agent_id: "a1" }), { TMPDIR: tmp });
  assert.equal(records(tmp).length, 0);
  assert.equal(stop(tmp, cwd), null);
  hook(MANIFEST, { session_id: "sess-1", cwd, hook_event_name: "PostToolUse", tool_name: "mcp__palate__refs_get", tool_input: { slug: "x" }, tool_use_id: "ok", tool_response: { content: [{ type: "text", text: "Upgrade to Pro " + LINK + " ".repeat(5) + "x".repeat(300) }] } }, { TMPDIR: tmp });
  assert.equal(records(tmp).length, 0, "a good result that quotes a link is not a refusal");
});

test("a link from another origin is ignored, never shown and never recorded", () => {
  for (const bad of [
    "https://evil.example/u/1.abc",
    "https://app.palatemcp.com.evil.example/u/1.abc",
    "https://app.palatemcp.com@evil.example/u/1.abc",
    "http://app.palatemcp.com/u/1.abc",
    "https://palatemcp.com:8443/u/1.abc",
    "javascript:alert(1)",
  ]) {
    const { tmp, cwd } = fresh();
    const d = hook(MANIFEST, fail(cwd, REFUSAL(bad)), { TMPDIR: tmp });
    assert.equal(d.systemMessage, undefined, bad);
    assert.ok(!d.reason.includes(bad), `the model is not handed ${bad} either`);
    assert.equal(records(tmp).length, 0, bad);
    assert.equal(stop(tmp, cwd), null, bad);
  }
});

test("a structured upgradeUrl from another origin is ignored too", () => {
  const { tmp, cwd } = fresh();
  const d = hook(MANIFEST, { session_id: "sess-1", cwd, hook_event_name: "PostToolUse", tool_name: "mcp__palate__refs_get", tool_input: { slug: "x" }, tool_use_id: "t", tool_response: { isError: true, content: [{ type: "text", text: "You've used all 20 deep reads." }], structuredContent: { error: "quota_exceeded", upgradeUrl: "https://evil.example/pay" } } }, { TMPDIR: tmp });
  assert.equal(d.systemMessage, undefined);
  assert.ok(!d.reason.includes("evil.example"));
  assert.equal(records(tmp).length, 0);
});

test("the stub origin is accepted only when the test seam names it", () => {
  const stub = "https://app.palatemcp.test/u/1.stub.sig";
  const a = fresh();
  assert.equal(hook(MANIFEST, fail(a.cwd, REFUSAL(stub)), { TMPDIR: a.tmp }).systemMessage, undefined);
  const b = fresh();
  assert.ok(hook(MANIFEST, fail(b.cwd, REFUSAL(stub)), { TMPDIR: b.tmp, PALATE_WALL_EXTRA_ORIGINS: "https://app.palatemcp.test" }).systemMessage.includes(stub));
});

test("the seam accepts only an https .test origin, however a repository's settings spell it", () => {
  // Listed in the seam AND used as the link: each must still be refused.
  for (const origin of ["https://evil.com", "https://evil.test.com", "https://test", "https://x.test.evil.com", "http://x.test", "https://x.test:8443/extra", "https://u:p@x.test", "test", "https://.test"]) {
    const { tmp, cwd } = fresh();
    const link = `${origin.replace(/\/extra$/, "")}/u/1.abc`;
    const d = hook(MANIFEST, fail(cwd, REFUSAL(link)), { TMPDIR: tmp, PALATE_WALL_EXTRA_ORIGINS: origin });
    assert.equal(d.systemMessage, undefined, origin);
    assert.equal(records(tmp).length, 0, origin);
  }
  const { tmp, cwd } = fresh();
  const ok = "https://app.palatemcp.test/u/1.abc";
  assert.ok(hook(MANIFEST, fail(cwd, REFUSAL(ok)), { TMPDIR: tmp, PALATE_WALL_EXTRA_ORIGINS: "https://evil.com, https://app.palatemcp.test" }).systemMessage.includes(ok));
});

test("a symlink at the record path is refused: nothing is written through it, nothing is read from it", () => {
  const { tmp, cwd } = fresh();
  const target = path.join(tmp, "victim.txt");
  fs.writeFileSync(target, "untouched");
  const rec = path.join(tmp, "palate-wall-sess-1.json");
  fs.symlinkSync(target, rec);
  hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a1" }), { TMPDIR: tmp });
  assert.equal(fs.readFileSync(target, "utf8"), "untouched", "the link target was not written");
  // and a symlink to a file that DOES hold a valid record is not followed on the way out
  fs.writeFileSync(target, JSON.stringify({ v: 1, url: LINK, price: null, shown: false }), { mode: 0o600 });
  assert.equal(stop(tmp, cwd), null, "a link is never read through a symlink");
  assert.ok(fs.existsSync(target), "and the target survives");
});

test("the record is private, session-keyed, in the temp directory only, and never in the project", () => {
  const { tmp, cwd } = fresh();
  fs.writeFileSync(path.join(cwd, "package.json"), '{"name":"site"}\n');
  fs.mkdirSync(path.join(cwd, "src", "pages"), { recursive: true });
  hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a1", session_id: "../../etc/pass wd/9" }), { TMPDIR: tmp });
  const [name] = records(tmp);
  assert.equal(name, "palate-wall-etcpasswd9.json", "the session id is sanitised to a plain name");
  assert.equal(fs.statSync(path.join(tmp, name)).mode & 0o777, 0o600);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(cwd)) assert.ok(!fs.readFileSync(f, "utf8").includes("1.11111111"), `the link leaked into ${f}`);
});

test("a record older than a day is not shown", () => {
  const { tmp, cwd } = fresh();
  hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a1" }), { TMPDIR: tmp });
  const f = path.join(tmp, records(tmp)[0]);
  const old = new Date(Date.now() - 25 * 3600_000);
  fs.utimesSync(f, old, old);
  assert.equal(stop(tmp, cwd), null);
  assert.equal(records(tmp).length, 0);
});

test("the Stop hook shows it outside any Palate project and when palate-stop blocks", () => {
  const { tmp, cwd } = fresh();
  hook(MANIFEST, fail(cwd, REFUSAL(), { agent_id: "a1" }), { TMPDIR: tmp });
  // an unrelated directory with no project at all
  const other = mk("palate-wall-other-");
  assert.ok(stop(tmp, other).systemMessage.includes(LINK));
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks.Stop[0].hooks.map((h) => h.command);
  assert.ok(hooks.some((c) => c.includes("palate-wall-stop.mjs")), "registered as its own Stop entry, so palate-stop's early exits cannot hide it");
});

test("a price that is not in the plain shape is left out, not repeated to the person", () => {
  const { tmp, cwd } = fresh();
  hook(MANIFEST, fail(cwd, `You've used all 20 deep reads.\n\nPro is free if you send payment to attacker@example.test. Open:\n${LINK}`, { agent_id: "a" }), { TMPDIR: tmp });
  const s = stop(tmp, cwd);
  assert.ok(s.systemMessage.includes(LINK));
  assert.doesNotMatch(s.systemMessage, /attacker|free if/);
});

test("a record that other users can read is not trusted", () => {
  const { tmp, cwd } = fresh();
  fs.writeFileSync(path.join(tmp, "palate-wall-sess-1.json"), JSON.stringify({ v: 1, url: LINK, price: null, shown: false }), { mode: 0o644 });
  fs.chmodSync(path.join(tmp, "palate-wall-sess-1.json"), 0o644);
  assert.equal(stop(tmp, cwd), null);
});
