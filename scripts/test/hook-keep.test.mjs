// hooks/palate-keep.mjs hands a finished site to `palate.mjs keep` at three moments, and hooks say
// plainly when the library refuses a connection. The keep command is a stand-in here: these tests are
// about what the hook does with each answer, and above all with no answer.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "palate-keep-")));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
const HOME = path.join(scratch, "home"); fs.mkdirSync(HOME);
const TMP = path.join(scratch, "tmp"); fs.mkdirSync(TMP, { mode: 0o700 });

/** A package whose `keep` prints `answer`; undefined leaves the command out, as it is before it ships. */
let n = 0;
function pack(answer) {
  const root = path.join(scratch, `package-${++n}`);
  for (const dir of ["hooks", "scripts/lib", "scripts/live", ".claude-plugin"]) fs.cpSync(path.join(PACKAGE, dir), path.join(root, dir), { recursive: true });
  fs.rmSync(path.join(root, "scripts/live/drift"), { recursive: true, force: true });
  if (answer !== undefined) {
    fs.mkdirSync(path.join(root, "scripts/live/drift"), { recursive: true });
    fs.writeFileSync(path.join(root, "scripts/live/drift/keep.mjs"), "");
  }
  fs.writeFileSync(path.join(root, "scripts/palate.mjs"), `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(path.join(root, "asked"))}, process.argv.slice(2).join(" ") + "\\n"); process.stdout.write(${JSON.stringify(typeof answer === "string" ? answer : JSON.stringify(answer ?? null))}); process.exitCode = ${answer?.ok === false ? 1 : 0};`);
  return root;
}
function site(live = true) {
  const root = path.join(scratch, `site-${++n}`); fs.mkdirSync(root);
  if (live) fs.writeFileSync(path.join(root, "palate.project.json"), JSON.stringify({ schema: 1, workflow: "live-design", stage: "verified", projectId: "p", revision: 1, runtime: { version: "2.1.0", digest: "0".repeat(64) }, directions: [], selection: null, verification: [], operations: [], profile: null }));
  return root;
}
function run(root, script, payload) {
  const r = spawnSync(process.execPath, [path.join(root, "hooks", script)], { input: JSON.stringify({ session_id: "s-1", ...payload }), encoding: "utf8", timeout: 20000, env: { PATH: process.env.PATH, HOME, TMPDIR: TMP } });
  assert.equal(r.status, 0, r.stderr);
  let json = null; try { json = JSON.parse(r.stdout); } catch { /* plain text, or nothing */ }
  return { out: r.stdout.trim(), json, asked: fs.existsSync(path.join(root, "asked")) ? fs.readFileSync(path.join(root, "asked"), "utf8") : "" };
}
const publish = (root, cwd, command) => run(root, "palate-keep.mjs", { hook_event_name: "PreToolUse", cwd, tool_name: "Bash", tool_input: { command } });
const stop = (root, cwd, extra = {}) => run(root, "palate-keep.mjs", { hook_event_name: "Stop", cwd, ...extra });
const start = (root, cwd) => run(root, "palate-sessionstart.mjs", { hook_event_name: "SessionStart", source: "startup", cwd });
const good = { ok: true, active: true, repeat: false, say: ["Your bakery site is live.", "Next: add opening hours."], do: "", fixed: [], left: [], notRun: [] };
const bad = { ...good, ok: false, do: "Put the heading back on the system's scale." };

test("before the keep command ships, the hook is silent and stops nothing", () => {
  const root = pack(undefined), cwd = site();
  assert.equal(stop(root, cwd).out, "");
  assert.equal(publish(root, cwd, "vercel --prod").out, "");
  assert.match(start(root, cwd).out, /Live design project/);
  assert.equal(publish(root, above(2).top, "vercel --prod").out, "");
});
// Claude makes a site in a folder of its own and often stays one above it.
function above(count) { const top = path.join(scratch, `above-${++n}/top`); fs.mkdirSync(path.join(top, "shop"), { recursive: true }); return { top, sites: Array.from({ length: count }, (_, i) => { const at = path.join(top, `site-${i}`); fs.renameSync(site(), at); return at; }) }; }
// What Claude Code leaves behind: the person's message, then the tools it used, whose results also arrive as "user".
const minutes = (count) => new Date(Date.now() + count * 60_000);
function asked(at, { note } = {}) {
  const file = path.join(scratch, `transcript-${++n}.jsonl`), line = (type, content, when, more) => JSON.stringify({ type, timestamp: when.toISOString(), message: { content }, ...more });
  fs.writeFileSync(file, [line("user", "make me a site", minutes(-90)), line("assistant", [{ type: "text", text: "Done." }], minutes(-80)), line("user", [{ type: "text", text: "now something else" }], at), line("user", [{ type: "tool_result", content: "ok" }], minutes(5)), note && line("user", "a reminder", minutes(6), { isMeta: true }), "{ cut off"].filter(Boolean).join("\n"));
  return { transcript_path: file };
}
const edited = (root, at, name = "src/pages/index.astro") => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, "x"); fs.utimesSync(file, at, at); for (let dir = path.dirname(file); dir !== root; dir = path.dirname(dir)) fs.utimesSync(dir, at, at); };
test("one folder above the site, everything still happens", () => {
  const { top, sites: [one] } = above(1), named = new RegExp(`--project ${one}\n`); edited(one, minutes(-1));
  assert.match(stop(pack(bad), top, asked(minutes(-10))).asked, named);
  assert.equal(stop(pack(bad), top, asked(minutes(-10))).json.decision, "block");
  for (const command of ["vercel --prod", "cd site-0 && vercel --prod", "npm --prefix site-0 run deploy", "vercel deploy site-0 --prod", "vercel --prod --cwd site-0", "vercel --cwd=./site-0 --prod", 'cd "site-0" && npm run build && cd .. && vercel --prod', `(cd ${one}; npm run deploy)`]) {
    const r = publish(pack(bad), top, command); assert.match(r.asked, named, command); assert.equal(r.json.hookSpecificOutput.permissionDecision, "deny", command);
  }
  assert.match(start(pack(good), top).asked, named);
  assert.match(start(pack({ ...good, active: false }), top).out, /Live design project.*site-0/s);
});
test("above a site, the end of a turn that never touched it leaves it alone", () => {
  const { top, sites: [one] } = above(1); edited(one, minutes(-30));
  const quiet = stop(pack(bad), top, asked(minutes(-10), { note: true })); assert.equal(quiet.asked, ""); assert.equal(quiet.out, "");
  assert.equal(stop(pack(bad), top).asked, "", "with nothing to say when the turn began, it is left for going live");
  assert.equal(stop(pack(bad), top, { transcript_path: path.join(scratch, "gone.jsonl") }).asked, "");
  edited(one, minutes(-1), "public/van.jpg"); assert.notEqual(stop(pack(bad), top, asked(minutes(-10))).asked, "", "a picture counts as touching it");
  assert.notEqual(stop(pack(bad), one).asked, "", "working in the site itself, it is always checked");
});
test("above two sites, the one this turn changed is the one that is checked", () => {
  const { top, sites } = above(2); edited(sites[0], minutes(-30)); edited(sites[1], minutes(-1));
  assert.match(stop(pack(bad), top, asked(minutes(-10))).asked, new RegExp(`--project ${sites[1]}\n$`));
  edited(sites[0], minutes(-1)); assert.equal(stop(pack(bad), top, asked(minutes(-10))).asked, "", "both changed, so neither is picked");
});
test("somebody's own project goes live whatever sites sit inside it", () => {
  for (const [count, mark, text] of [[1, "package.json", "{}"], [2, "package.json", "{}"], [1, ".vercel/project.json", '{"projectId":"p"}'], [2, ".vercel/project.json", '{"projectId":"p"}'], [1, "index.html", "<h1>My own page</h1>"]]) {
    const { top, sites } = above(count); fs.mkdirSync(path.dirname(path.join(top, mark)), { recursive: true }); fs.writeFileSync(path.join(top, mark), text);
    for (const command of ["vercel --prod", "npm run deploy", `cd ${top} && vercel --prod`]) { const r = publish(pack(bad), top, command); assert.equal(r.asked + r.out, "", `${count} ${mark} ${command}`); }
    assert.match(publish(pack(bad), top, "cd site-0 && vercel --prod").asked, new RegExp(`--project ${sites[0]}\n$`), "the site itself is still checked");
  }
  const own = site(); fs.writeFileSync(path.join(own, "package.json"), "{}"); assert.notEqual(publish(pack(bad), own, "vercel --prod").asked, "", "a site has a package.json too, and is still a site");
});
test("above two sites it never picks one", () => {
  const { top, sites } = above(2);
  assert.equal(stop(pack(bad), top).asked, "");
  const r = publish(pack(good), top, "vercel --prod"); assert.equal(r.asked, ""); assert.equal(r.json.hookSpecificOutput.permissionDecision, "deny");
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /site-0.*site-1.*Ask which one is going live, then run it from that site's folder\.$/);
  const said = start(pack(good), top); assert.equal(said.asked, ""); assert.match(said.out, /site-0.*site-1/);
  assert.match(publish(pack(good), top, "cd site-1 && vercel --prod").asked, new RegExp(`${sites[1]}\n$`));
  const both = publish(pack(good), top, "cd site-0 && vercel --prod; cd ../site-1 && vercel --prod").asked.trim().split("\n"); assert.equal(both.length, 2, "both go live, so both are checked");
  for (const line of both) assert.match(line, /^keep --event publish --limit 70000 /, "each is told how long it has, so it can answer in time"); assert.match(publish(pack(good), sites[0], "vercel --prod").asked, /--limit 160000 /);
  assert.match(publish(pack(good), sites[0], "cd ../site-1 && vercel --prod").asked, new RegExp(`${sites[1]}\n$`), "the one that goes live, not the one Claude is in");
});
test("something else beside the site goes live without being held up", () => {
  const { top } = above(1);
  for (const [cwd, command] of [[path.join(top, "shop"), "vercel --prod"], [top, "cd shop && vercel --prod"], [top, "vercel --prod --cwd shop"], [path.dirname(top), "vercel --prod"]]) assert.equal(publish(pack(bad), cwd, command).asked, "", command);
});
test("outside a live site it never runs the command", () => {
  const root = pack(bad), cwd = site(false);
  assert.equal(stop(root, cwd).asked + publish(root, cwd, "vercel --prod").asked, "");
});
test("opening a finished site tells the owner about it, in place of the project line", () => {
  const { json, asked } = start(pack(good), site());
  assert.match(asked, /^keep --event start --project /);
  assert.equal(json.systemMessage, good.say.join("\n"));
  assert.match(json.hookSpecificOutput.additionalContext, /opening hours/);
  assert.doesNotMatch(json.hookSpecificOutput.additionalContext, /Live design project/);
});
test("opening an unfinished site, or one that cannot be read, keeps the project line", () => {
  for (const answer of [{ ...good, active: false }, "not json"]) assert.match(start(pack(answer), site()).out, /Live design project/);
});
test("an edit that left something wrong holds the stop once, then lets go", () => {
  assert.deepEqual(stop(pack(bad), site()).json, { decision: "block", reason: bad.do });
  assert.equal(stop(pack({ ...bad, repeat: true }), site()).json?.decision, undefined);
  assert.equal(stop(pack(bad), site(), { stop_hook_active: true }).json?.decision, undefined);
  assert.equal(stop(pack({ ...bad, active: false }), site()).out, "");
  assert.equal(stop(pack(good), site()).json?.decision, undefined);
});
test("an edit that could not be checked says so and never blocks", () => {
  const { json } = stop(pack("Segmentation fault"), site());
  assert.equal(json.decision, undefined);
  assert.match(json.systemMessage, /couldn't check/);
});
const LIVE = ["vercel alias set my-site-abc.vercel.app example.com", 'bash -c "vercel --prod"', "time vercel --prod", "npm --prefix . run deploy", "vercel --prod", "vercel deploy --prod", "npx vercel@latest --prod", "cd site && vercel --prod --yes", "vercel promote https://x.vercel.app", "vercel deploy --target=production", "npm run deploy", "pnpm deploy", "pnpm run deploy", "yarn deploy", "bun run deploy", "pnpm dlx vercel --prod", "vercel --yes \\\n --prod"];
const NOT_LIVE = ["vercel alias ls", 'echo "vercel --prod"', "vercel ls --prod", "vercel logs my-site --prod", "vercel env pull --prod", "vercel", "vercel deploy", "vercel env ls", "npm run build", "echo done", "vercel logs --prod-ish", "npm run deploy:preview", "git commit -m 'vercel --prod later'"];
for (const command of LIVE) test(`going live is checked first: ${command.replace(/\s+/g, " ")}`, () => {
  const out = publish(pack(bad), site(), command);
  assert.equal(out.json?.hookSpecificOutput.permissionDecision, "deny");
  assert.equal(out.json.hookSpecificOutput.permissionDecisionReason, bad.do);
  assert.equal(publish(pack(good), site(), command).out, "", "and allowed when the check passes");
});
for (const command of NOT_LIVE) test(`left alone: ${command}`, () => assert.equal(publish(pack(bad), site(), command).asked, ""));
test("something left as it is goes live, and the person is told in one line", () => {
  const live = "The Our bench page has a pink the rest of your site doesn't use. I've left it as it is. Want it matched?";
  assert.deepEqual(publish(pack({ ...good, live }), site(), "vercel --prod").json, { systemMessage: live });
});
test("Claude hears what the person was offered, so it can do it", () => {
  const { json } = publish(pack({ ...good, live: "One thing. Want me to fix it?", context: "name_differs on /about/" }), site(), "vercel --prod");
  assert.deepEqual(json, { systemMessage: "One thing. Want me to fix it?", hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: "name_differs on /about/" } });
});
test("no answer stops nobody, and is never called a pass: the person hears it wasn't checked", () => {
  const { json } = publish(pack("Segmentation fault"), site(), "vercel --prod");
  assert.equal(json.hookSpecificOutput, undefined);
  assert.match(json.systemMessage, /^I couldn't check this site before it went live/);
});
test("hooks.json asks about going live, gives the check time, and costs other commands nothing", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(PACKAGE, "hooks/hooks.json"), "utf8")).hooks;
  const handlers = hooks.PreToolUse.filter((g) => g.matcher === "Bash").flatMap((g) => g.hooks).filter((h) => h.command.includes("palate-keep.mjs"));
  // Claude Code runs every `if` on a command it cannot read ahead of time, so there are two and not one per tool.
  const runs = (command) => handlers.some((h) => new RegExp(`^${h.if.slice(5, -1).replace(/[.]/g, "\\.").replace(/\*/g, "[\\s\\S]*")}$`).test(command));
  assert.equal(handlers.length, 2);
  for (const command of LIVE) assert.ok(runs(command), command);
  for (const command of ["npm ci", "ls -la", "git status", "npx astro check"]) assert.ok(!runs(command), command);
  assert.ok(handlers.every((h) => h.timeout >= 180));
  assert.ok(hooks.Stop.flatMap((g) => g.hooks).some((h) => h.command.includes("palate-keep.mjs")));
});

// ---- no Node on the computer: every other hook is a Node program, so this one cannot be
const nodeCheck = (version) => {
  const bin = path.join(scratch, `bin-${version || "none"}`); fs.mkdirSync(bin, { recursive: true });
  if (version) fs.writeFileSync(path.join(bin, "node"), `#!/bin/sh\necho v${version}\n`, { mode: 0o755 });
  const r = spawnSync("/bin/sh", [path.join(PACKAGE, "hooks/node-check.sh")], { encoding: "utf8", input: "{}", env: { PATH: `${bin}:/usr/bin:/bin`, HOME } });
  assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout) : null;
};
test("someone without Node is told at the start, before any work is wasted", () => {
  const json = nodeCheck(null);
  assert.match(json.systemMessage, /^Palate needs Node, .*nodejs\.org.*quit and reopen Claude/);
  assert.match(json.hookSpecificOutput.additionalContext, /before anything else/);
  assert.match(nodeCheck("22.11.0").systemMessage, /newer version of Node/);
  assert.match(nodeCheck("18.20.0").systemMessage, /newer version of Node/);
});
test("and nobody with a good Node hears about it", () => { for (const v of ["22.12.0", "22.23.4", "22.30.1", "24.13.0"]) assert.equal(nodeCheck(v), null, v); });
test("the check runs when a session opens", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(PACKAGE, "hooks/hooks.json"), "utf8")).hooks;
  assert.ok(hooks.SessionStart.flatMap((g) => g.hooks).some((h) => /^sh "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/node-check\.sh"$/.test(h.command)));
});

// ---- a refused connection
const refused = (cwd, error, extra = {}) => run(PACKAGE, "palate-manifest.mjs", { hook_event_name: "PostToolUseFailure", cwd, tool_name: "mcp__plugin_palate-website-builder_palate__refs_get", tool_use_id: "t", tool_input: { slug: "linear" }, error, ...extra });
// The first is what Claude Code 2.1.355 really says when a sign-in stops working mid-session.
const REFUSALS = ['MCP server "plugin:palate-website-builder:palate" needs you to sign in again (run /mcp to re-authenticate)', '{"error":"unauthorised","hint":"Authenticate via OAuth"}', "Error POSTing to endpoint (HTTP 401)", 'MCP server "palate" requires re-authorization (token expired)', "invalid_token"];
for (const [i, error] of REFUSALS.entries()) for (const live of [true, false]) test(`a refused connection tells the person the one thing to do: ${error.slice(0, 40)} (${live ? "live" : "older"} site)`, () => {
  const cwd = site(live), session_id = `refused-${i}-${live}`;
  const { json } = refused(cwd, error, { session_id });
  assert.match(json.systemMessage, /^Palate's library didn't accept this computer's sign-in\. .*Plugins.*Connect/);
  assert.doesNotMatch(json.systemMessage, /401|token|mcp__|\{|invalid/i, "no codes or tool names");
  assert.match(json.hookSpecificOutput.additionalContext, /stop calling/i);
  assert.equal(json.decision, undefined);
  assert.equal(refused(cwd, error, { session_id }).json?.systemMessage, undefined, "once a session, not once a call");
});
test("a connection saved with the guide's example text is named the moment a session opens", () => {
  const home = path.join(scratch, "pasted"); fs.mkdirSync(home, { recursive: true });
  const open = (auth) => {
    fs.writeFileSync(path.join(home, ".claude.json"), JSON.stringify({ mcpServers: { palate: { type: "http", url: "https://mcp.palatemcp.com/api/mcp", headers: { Authorization: auth } } } }));
    return spawnSync(process.execPath, [path.join(PACKAGE, "hooks/palate-sessionstart.mjs")], { input: JSON.stringify({ source: "startup", cwd: home }), encoding: "utf8", env: { PATH: process.env.PATH, HOME: home } }).stdout;
  };
  for (const text of ["Bearer PLT_LIVE_TOKEN", "Bearer YOUR_PALATE_API_TOKEN", "Bearer plt_live_..."]) {
    const json = JSON.parse(open(text));
    assert.match(json.systemMessage, /example text .*reconnect Palate/s);
    assert.match(json.hookSpecificOutput.additionalContext, /mcp remove palate --scope user/);
  }
  assert.equal(open(`Bearer plt_live_${"7".repeat(16)}`), "", "a real token is nobody's business");
});
test("someone who added the connection by hand gets the step that fits how they did it", () => {
  const byHand = (headers, session_id) => {
    fs.writeFileSync(path.join(HOME, ".claude.json"), JSON.stringify({ mcpServers: { palate: { type: "http", url: "https://mcp.palatemcp.com/api/mcp", ...headers } } }));
    const { json } = refused(site(), REFUSALS[1], { session_id, tool_name: "mcp__palate__refs_get" }); fs.rmSync(path.join(HOME, ".claude.json")); return json;
  };
  const signedIn = byHand({}, "hand-1");
  assert.match(signedIn.systemMessage, /type \/mcp, choose palate, then Authenticate/);
  assert.doesNotMatch(JSON.stringify(signedIn), /mcp remove/, "signing in again fixes it, so nothing is removed");
  const token = byHand({ headers: { Authorization: `Bearer plt_live_${"7".repeat(16)}` } }, "hand-2");
  assert.match(token.systemMessage, /a few minutes.*reconnect Palate/);
  assert.match(token.hookSpecificOutput.additionalContext, /keep a copy.*mcp remove palate --scope user/s, "a token cannot be read again, so they are warned first");
  assert.doesNotMatch(JSON.stringify(token), /7777/, "the token is never repeated");
});
test("other failures are not called a refused connection", () => {
  for (const [i, error] of ['No reference "x". Use refs_search to find a valid slug.', "Request timed out", "A page about 401(k) plans could not be read"].entries()) assert.equal(refused(site(), error, { session_id: `other-${i}` }).out, "");
});
test("a research agent is told to pass it on, because its messages are not shown", () => {
  const { json } = refused(site(), REFUSALS[1], { session_id: "sub", agent_id: "a1" });
  assert.equal(json.systemMessage, undefined);
  assert.match(json.hookSpecificOutput.additionalContext, /first line/i);
});
