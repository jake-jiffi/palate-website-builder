#!/usr/bin/env node
/**
 * hooks/palate-media-guard.mjs - keeps Higgsfield spend inside the budget a person agreed for
 * a live-design site (PreToolUse on Bash and Higgsfield MCP tools, PostToolUse on the tools).
 *
 * Outside a live-design project it does nothing, so a person's own Higgsfield work elsewhere is
 * untouched. Inside one, a direct `higgsfield generate create` is refused in favour of
 * `palate.mjs media generate`, which prices the job and records it; a spending MCP tool is
 * refused until consent exists and while budget remains, whatever name the connection gave it
 * (see tool-names.mjs). A tool with no known price is put to the person once per site. What it
 * learns (which connector is Higgsfield's, which tools the person said yes to) comes from answers and
 * from calls that ran, and stays in this site's .palate/media/work, which git ignores. A shell script that calls the CLI is
 * not visible here, which is why the doctrine routes every generation through the wrapper.
 */
import fs from "node:fs";
import path from "node:path";
import { inspectWorkflow } from "../scripts/lib/workflow-route.mjs";
import * as media from "../scripts/live/media.mjs";
import { higgsfieldCall, provesHiggsfield, serverOf } from "./tool-names.mjs";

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
const route = inspectWorkflow([payload.cwd || process.cwd()]);
if (route.kind !== "live") process.exit(0);

// ---- what this site has learned: { servers: [id], agreed: [tool], asking: [[call id, tool]] }
const FOLDERS = [".palate", ".palate/media", ".palate/media/work"], MEMORY = `${FOLDERS[2]}/connector.json`;
function recall() {
  let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(route.root, MEMORY), "utf8")) || {}; } catch { /* nothing yet */ }
  const list = (v) => (Array.isArray(v) ? v : []);
  return { servers: list(m.servers), agreed: list(m.agreed), asking: list(m.asking).filter(Array.isArray) };
}
function keep(memory) {
  try {
    // A link here could point outside the site, so nothing is written through one.
    for (const f of [...FOLDERS, MEMORY]) { try { if (fs.lstatSync(path.join(route.root, f)).isSymbolicLink()) return; } catch { /* not there yet */ } }
    fs.mkdirSync(path.join(route.root, FOLDERS[2]), { recursive: true });
    const file = path.join(route.root, MEMORY), next = `${file}.${process.pid}`;
    fs.writeFileSync(next, JSON.stringify(memory) + "\n", { mode: 0o600 });
    fs.renameSync(next, file);
  } catch { /* it asks again */ }
}
const memory = recall(), server = serverOf(payload), action = tool.split("__").pop(), id = payload.tool_use_id;

if (payload.hook_event_name === "PostToolUse") {
  const before = JSON.stringify(memory), proof = provesHiggsfield(payload);
  if (proof !== null) memory.servers = [...memory.servers.filter((s) => s !== server), ...(proof ? [server] : [])];
  // It ran after the person was asked about this very call, so they said yes.
  if (id && memory.asking.some(([call, name]) => call === id && name === action)) {
    memory.asking = memory.asking.filter(([call]) => call !== id);
    memory.agreed = [...new Set([...memory.agreed, action])];
  }
  if (JSON.stringify(memory) !== before) keep(memory);
  process.exit(0);
}

const kind = isBash ? "paid" : higgsfieldCall(payload, memory.servers.includes(server));
if (!kind || kind === "free") process.exit(0);

if (isBash) deny("In this Palate site, generate media with `node scripts/palate.mjs media generate --input <file> --op <id>` so the job is priced and counted against the budget the person agreed (see references/generated-media.md). If the person wants this outside the site's budget, they can run it themselves with `! higgsfield ...`.");

// Where the budget can hold a priced reservation for this exact call, it needs one. The reservation
// already counts against the cap, so the cap is not checked twice; consent always is.
const reserves = typeof media.connectorRefusal === "function";
let state;
try { state = media.summary(media.readBudget(route.root)); } catch (error) { deny(`The site's media budget cannot be read (${error.message}). No Higgsfield spend until it is repaired.`); }
if (!state.consent) deny(`Nobody has agreed to Higgsfield spend on this site yet${kind === "unknown" ? `, and Palate doesn't know what "${action}" costs` : ""}. Ask once with AskUserQuestion (see references/generated-media.md) and record the answer with \`node scripts/palate.mjs media consent\` first.`);
if (state.consent.decision === "declined") deny("The person declined generated media for this site. Build without it.");
// A tool that is not in the list has no known price, so no reservation can speak for it. The person can, once.
if (kind === "unknown") {
  if (state.remaining <= 0) deny(`The agreed ${state.cap}-credit budget for this site is spent. Continue without generated media, or ask whether to raise the cap.`);
  if (memory.agreed.includes(action)) process.exit(0);
  if (id) keep({ ...memory, asking: [...memory.asking, [id, action]].slice(-20) });
  answer("ask", `This uses Higgsfield, and Palate doesn't know what "${action}" costs. It may spend credits outside the ${state.cap} you agreed. If you allow it, Palate won't ask about "${action}" again for this site.`);
}
if (reserves) {
  let why;
  try { why = media.connectorRefusal(route.root, tool, payload.tool_input || {}); } catch (error) { why = `The site's media budget cannot be read (${error.message}). No Higgsfield spend until it is repaired.`; }
  if (why) deny(why);
} else if (state.remaining <= 0) deny(`The agreed ${state.cap}-credit budget for this site is spent. Continue without generated media, or ask whether to raise the cap.`);
process.exit(0);
