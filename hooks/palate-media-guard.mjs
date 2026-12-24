#!/usr/bin/env node
/**
 * hooks/palate-media-guard.mjs - keeps Higgsfield spend inside the budget a person agreed for
 * a live-design site (PreToolUse on Bash and Higgsfield MCP tools, PostToolUse on the tools).
 *
 * Outside a live-design project it does nothing, so a person's own Higgsfield work elsewhere is
 * untouched. Inside one, a direct `higgsfield generate create` is refused in favour of
 * `palate.mjs media generate`, which prices the job and records it; a spending MCP tool is
 * refused until consent exists and while budget remains, whatever name the connection gave it
 * (see tool-names.mjs). Which site it is about: see live-site.mjs. What the person is asked:
 *   a tool with no known price           once per site
 *   an app from Higgsfield's marketplace every run: another company's app, and no price to go by. Its
 *                                        charge has to be recorded before anything else that spends starts
 *   a paid call from a connector nobody can identify, or with two sites and no way to tell which
 *                                        every call, and nothing is remembered
 * What it learns comes from answers and from calls that ran, and stays in the site's .palate/media/work,
 * which git ignores. A shell script that calls the CLI is not visible here, which is why the doctrine
 * routes every generation through the wrapper.
 */
import fs from "node:fs";
import path from "node:path";
import * as media from "../scripts/live/media.mjs";
import { siteNames, sitesFor } from "./live-site.mjs";
import { answers, higgsfieldCall, provesHiggsfield, serverName, serverOf } from "./tool-names.mjs";
import { plain } from "./wall-notice.mjs";

const SPEND_COMMAND = /(?:^|[\s;&|(`'"])(?:\S*\/)?(?:higgsfield|higgs)\s+(?:generate\s+(?:create|workflow)|soul-id\s+create|marketing-studio|product-photoshoot)\b/;
function answer(permissionDecision, permissionDecisionReason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason } }) + "\n");
  process.exit(0);
}
const deny = (reason) => answer("deny", reason);

let payload;
try { payload = JSON.parse(fs.readFileSync(0, "utf8")); } catch { process.exit(0); }
const tool = String(payload.tool_name || "");
const isBash = tool === "Bash";
if (isBash && !SPEND_COMMAND.test(String(payload.tool_input?.command || ""))) process.exit(0);
const sites = sitesFor(payload);
if (!sites.length) process.exit(0);

if (isBash) deny(`In this Palate site, generate media with \`node scripts/palate.mjs media generate --input <file> --op <id>\`, run in the folder of the site it's for (${siteNames(sites)}), so the job is priced and counted against the budget the person agreed (see references/generated-media.md). If the person wants this outside the site's budget, they can run it themselves with \`! higgsfield ...\`.`);

// ---- what a site has learned: { servers: [id], agreed: [tool], asking: [[call id, tool]], apps: { id: name },
//      polls: [app/action/version], owed: [op] }
const FOLDERS = [".palate", ".palate/media", ".palate/media/work"], MEMORY = `${FOLDERS[2]}/connector.json`;
function recall({ root }) {
  let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(root, MEMORY), "utf8")) || {}; } catch { /* nothing yet */ }
  const list = (v) => (Array.isArray(v) ? v : []);
  return { servers: list(m.servers), agreed: list(m.agreed), asking: list(m.asking).filter(Array.isArray), apps: Object.entries(m.apps && typeof m.apps === "object" ? m.apps : {}), polls: list(m.polls), owed: list(m.owed) };
}
function keep({ root }, memory) {
  try {
    // A link here could point outside the site, so nothing is written through one.
    for (const f of [...FOLDERS, MEMORY]) { try { if (fs.lstatSync(path.join(root, f)).isSymbolicLink()) return; } catch { /* not there yet */ } }
    fs.mkdirSync(path.join(root, FOLDERS[2]), { recursive: true });
    const file = path.join(root, MEMORY), next = `${file}.${process.pid}`;
    fs.writeFileSync(next, JSON.stringify({ ...memory, apps: Object.fromEntries(memory.apps.slice(-50)), polls: memory.polls.slice(-50) }) + "\n", { mode: 0o600 });
    fs.renameSync(next, file);
  } catch { /* it asks again */ }
}
const server = serverOf(payload), action = tool.split("__").pop(), id = payload.tool_use_id;
const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};
const isApp = action === "apps_invoke", appRun = (app, does, version) => [app, does, version].join("/");
const appName = (memory) => plain(String(memory.apps.find(([k]) => k === input.app_id)?.[1] || input.app_id || "an app it doesn't name"), 80);

if (payload.hook_event_name === "PostToolUse") {
  const proof = provesHiggsfield(payload), said = answers(payload.tool_response);
  for (const site of sites.filter((s) => !s.error)) {
    const memory = recall(site), before = JSON.stringify(memory);
    if (proof !== null) memory.servers = [...memory.servers.filter((s) => s !== server), ...(proof ? [server] : [])];
    const theirs = Boolean(higgsfieldCall(payload, memory.servers.includes(server)));
    if (theirs && action === "apps_search") for (const app of said.flatMap((v) => (Array.isArray(v.items) ? v.items : []))) {
      if (typeof app?.app_id === "string" && typeof app.name === "string") memory.apps = [...memory.apps.filter(([k]) => k !== app.app_id), [app.app_id, plain(app.name, 80)]];
    }
    // An app says which of its actions only checks on a job. That one costs nothing to call.
    if (theirs && action === "apps_describe") for (const v of said) {
      const poll = v.action?.annotations?.poll_action;
      if (typeof poll === "string" && poll !== v.action.name && /^(?:get|check|poll|status|read)(?:_|$)/.test(poll)) memory.polls = [...new Set([...memory.polls, appRun(v.app_id, poll, v.manifest_revision)])];
    }
    // It ran after the person was asked about this very call, so they said yes.
    if (sites.length === 1 && id && memory.asking.some(([call, name]) => call === id && name === action)) {
      memory.asking = memory.asking.filter(([call]) => call !== id);
      if (isApp) {
        const op = `app-${String(id).replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 100)}`;
        memory.owed = [...memory.owed, op];
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `Higgsfield gave no price for this run of "${appName(memory)}", so it isn't in the site's budget yet. ${settle(op)}` } }) + "\n");
      } else memory.agreed = [...new Set([...memory.agreed, action])];
    }
    if (JSON.stringify(memory) !== before) keep(site, memory);
  }
  process.exit(0);
}
function settle(op) {
  return `Look up what it charged with Higgsfield's transactions tool, write {"model":"<the app>","purpose":"<what it made>","credits":<the charge, or 0>} to a file in the site's .palate/media/work, and in the site's folder run \`node scripts/palate.mjs media record --input <file> --op ${op}\` . Nothing else that may spend credits starts until that is done.`;
}

const memories = sites.map(recall);
const kind = higgsfieldCall(payload, memories.some((m) => m.servers.includes(server)));
if (!kind || kind === "free") process.exit(0);
if (isApp && memories.some((m) => m.polls.includes(appRun(input.app_id, input.action, input.manifest_revision)))) process.exit(0);

// Nobody can say whose this is. Refusing would stop somebody's own photo service for good; silence could
// spend their credits. So the person says, for this one call.
if (kind === "unidentified") answer("ask", `"${action}" on ${serverName(payload) ? `"${plain(serverName(payload), 60)}"` : "a connector with no name"} looks like a paid Higgsfield call, and Palate can't tell whose connector it is. If it is Higgsfield, it may spend credits, and they won't come off this site's budget. Allow this one call?`);

const states = sites.map((site) => {
  if (site.error) return { error: `palate.project.json can't be read (${site.error})` };
  try { return media.summary(media.readBudget(site.root)); } catch (error) { return { error: `The site's media budget cannot be read (${error.message})` }; }
});
if (states.every((s) => s.consent?.decision === "declined")) deny(`The person declined generated media for this site${where()}. Build without it.`);
if (sites.length > 1) answer("ask", `"${action}" may spend Higgsfield credits, and Palate can't tell which site they're for: ${siteNames(sites)}. They won't come off either budget. Allow this one call? To use a site's own budget, say no and tell Claude which site it is.`);

const [site] = sites, [state] = states, [memory] = memories;
/** " (bakery)" when Claude isn't working inside the site. */
function where() { const rel = path.relative(sites[0].root, fs.existsSync(payload.cwd || "") ? fs.realpathSync(payload.cwd) : process.cwd()); return rel.startsWith("..") || path.isAbsolute(rel) ? ` (${siteNames(sites)})` : ""; }
const SPENT = `The agreed ${state.cap}-credit budget for this site${where()} is spent. Continue without generated media, or ask whether to raise the cap.`;
if (state.error) deny(`${state.error}. No Higgsfield spend until it is repaired.`);
if (!state.consent) deny(`Nobody has agreed to Higgsfield spend on this site${where()} yet${kind === "unknown" ? `, and Palate doesn't know what "${action}" costs` : ""}. Ask once with AskUserQuestion (see references/generated-media.md) and record the answer with \`node scripts/palate.mjs media consent\` in the site's folder first.`);
const owed = memory.owed.find((op) => !state.entries.some((entry) => entry.op === op));
if (owed) deny(`An app that ran earlier hasn't been taken off this site's budget. ${settle(owed)}`);
// No known price, so no reservation can speak for it. The person can.
if (kind === "unknown") {
  if (state.remaining <= 0) deny(SPENT);
  if (!isApp && memory.agreed.includes(action)) process.exit(0);
  if (id) keep(site, { ...memory, asking: [...memory.asking, [id, action]].slice(-20) });
  answer("ask", isApp
    ? `This runs "${plain(String(input.action || "an action"), 60)}" in "${appName(memory)}", an app on Higgsfield. Its price is unknown. ${state.remaining} of the ${state.cap} credits you agreed are left, and whatever it charges comes off them afterwards. Allow this one run?`
    : `This uses Higgsfield, and Palate doesn't know what "${action}" costs. It may spend credits outside the ${state.cap} you agreed. If you allow it, Palate won't ask about "${action}" again for this site${where()}.`);
}
// Where the budget can hold a priced reservation for this exact call, it needs one. The reservation
// already counts against the cap, so the cap is not checked twice; consent always is.
if (typeof media.connectorRefusal === "function") {
  let why;
  try { why = media.connectorRefusal(site.root, tool, input); } catch (error) { why = `The site's media budget cannot be read (${error.message}). No Higgsfield spend until it is repaired.`; }
  if (why) deny(why);
} else if (state.remaining <= 0) deny(SPENT);
process.exit(0);
