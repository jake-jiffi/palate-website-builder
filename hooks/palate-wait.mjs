#!/usr/bin/env node
/**
 * hooks/palate-wait.mjs - with nobody there to answer, a build ends its turn only when it can tell the truth (Stop).
 *
 * 1. Not while its critic is working. Claude Code stops background agents ten minutes after the last turn and
 *    throws their reports away, so the turn is held for as long as one is running, and Claude is told to wait in
 *    the foreground. Claude Code says what's running in `background_tasks`. It wakes Claude itself when a
 *    background command ends, and a preview server never does, so commands aren't waited for.
 * 2. Not calling a site finished that Palate's own record says isn't. A built site is held once, to be verified.
 *    It's held once more if the answer still doesn't open by saying it isn't finished, and then let go.
 *    One that has passed is held once if the answer leaves out that the critic never saw the last repairs, or that
 *    nobody graded the design.
 *
 * With somebody there the session stays open, the report always arrives and they can ask, so nothing is held.
 */
import fs from "node:fs";
import path from "node:path";
import { invokedDirectly } from "../scripts/lib/invoked-directly.mjs";
import { sitesIn, touchedSince, turnBegan } from "./live-site.mjs";

const alone = (payload, entrypoint) => payload.hook_event_name === "Stop" && /^sdk/.test(entrypoint || "") && Array.isArray(payload.background_tasks);
/** The sites this could be about: from where Claude is now, or from where it was started. */
const sitesOf = (payload, home) => { const found = new Map(); for (const folder of new Set([payload.cwd || process.cwd(), home].filter(Boolean))) try { for (const site of sitesIn(folder)) found.set(site.root, site); } catch { /* not a folder to look in */ } return [...found.values()]; };

/** Why the turn can't end while something is running, or null when it can. */
export function hold(payload, entrypoint = "", home = "") {
  if (!alone(payload, entrypoint)) return null;
  const busy = payload.background_tasks.filter((task) => ["subagent", "workflow"].includes(task?.type) && task.status === "running"); if (!busy.length) return null;
  if (!busy.some((task) => /(^|:)palate-/.test(task.agent_type || "")) && !sitesOf(payload, home).length) return null;
  const names = [...new Set(busy.map((task) => String(task.agent_type || task.name || "an agent").replace(/[^\w: -]/g, "").slice(0, 60)))];
  return `Don't end your turn yet: ${names.join(", ")} ${names.length > 1 ? "are" : "is"} still working, and nobody is here to start you again. Claude Code would stop the work and lose its report. Wait in the foreground: run \`sleep 240\`, and again until the report arrives. A critic can need 20 minutes, so don't hurry it. If it's still going after 45, stop it and say plainly that the site isn't finished, and what wasn't checked.`;
}

const RECORD = "Palate's own record";
/** How often this has already held the turn since the person last spoke. */
function held(transcript, since) {
  try { return fs.readFileSync(transcript, "utf8").split("\n").filter((line) => line.includes("Stop hook feedback") && line.includes(RECORD)).map((line) => { try { return JSON.parse(line); } catch { return {}; } }).filter((entry) => entry.type === "user" && entry.isMeta && !entry.isSidechain && Date.parse(entry.timestamp) >= since).length; } catch { return 0; }
}
const newer = (at, time) => { try { return fs.statSync(at).mtimeMs >= time; } catch { return false; } };
/** What's missing from the record of a built site, or null when nothing is, or when this turn left the site alone. */
async function missing({ root, state }, began) {
  const built = ["dist/index.html", "dist/client/index.html"].map((name) => path.join(root, name)).filter((at) => fs.existsSync(at)); if (!state.selection || !built.length) return null;
  if (!built.some((at) => newer(at, began)) && ![".palate/checks", ".palate/critique"].some((name) => newer(path.join(root, name), began)) && !touchedSince(root, began)) return null;
  const { readStatus } = await import("../scripts/live/project.mjs"), { isFinished } = await import("../scripts/live/drift/check.mjs"), status = readStatus(root), last = status.state.verification.at(-1);
  if (status.validity.verificationCurrent) return Date.parse(last?.at) >= began ? { tell: last.tell || [] } : null;
  // A site finished some other day is palate-keep.mjs's to look after. A small change to it isn't a whole build.
  if (isFinished(root, status.state)) return last && Date.parse(last.at) >= began ? "it has changed since `verify` passed" : null;
  return !last ? "`verify` has never been run on it" : last.result === "passed" ? "it has changed since `verify` passed" : `\`verify\` didn't pass: ${(last.why || []).join(" ").replace(/[.\s]+$/, "").slice(0, 600) || "run it again to see why"}`;
}
/** What verify said the person has to hear, and the words that show they were told. */
const DUE = [[/^(?:The critic (?:raised|hasn't seen|saw the chosen|never saw|didn't say)|No independent critic)/, /critic|review/i], [/wasn't graded against/, /\bgrad(?:e|ed|ing)\b/i]];
const untold = (tell, answer) => tell.filter((line) => DUE.some(([what, word]) => what.test(line) && !word.test(answer)));
const TOLD = /\b(?:isn['\u2019]t|is not|not|wasn['\u2019]t|was not)\s+(?:yet\s+|quite\s+|fully\s+)?(?:finished|complete|done|graded)\b|\b(?:unfinished|incomplete|ungraded)\b/i;

/** Whether `prove` passed on the site as it is now. One that found something, or couldn't tell, still has work in it. */
async function proved(root) {
  const { passedAt } = await import("../scripts/live/prove.mjs"), at = passedAt(root); return at !== null && !touchedSince(root, at);
}
/** What to do about it, with nothing to go and read. */
async function todo({ root }) {
  const { looksAt, NO_MORE } = await import("../scripts/live/critic.mjs"), { looks, left } = looksAt(root), run = "node scripts/palate.mjs";
  if (looks.length && !left) return NO_MORE;
  return `${(await proved(root)) ? `\`${run} prove\` has already passed on this build, so run it again only after a change.` : `Run \`${run} prove\` and fix what it finds in one go.`} ${looks.length ? "Send the critic for its second and last look, with what changed since its first." : "If the critic hasn't looked at the finished site, start it now, in the foreground."} Then run \`${run} verify\`; it needs no input file.`;
}

/** Why a build can't call its site finished yet, or null. */
export async function unfinished(payload, entrypoint = "", home = "") {
  if (!alone(payload, entrypoint) || payload.background_tasks.some((task) => task?.type === "shell" && task.status === "running" && /palate\.mjs["']?\s+(?:prove|look|motion|seo|facts|system|verify)\b/.test(task.command || ""))) return null;
  const sites = sitesOf(payload, home).filter((site) => !site.error); if (!sites.length) return null;
  const known = turnBegan(payload.transcript_path), began = known ?? 0, times = known === null ? (payload.stop_hook_active ? 2 : 0) : held(payload.transcript_path, began); if (times > 1) return null;
  for (const site of sites) {
    const why = await missing(site, began); if (!why) continue;
    if (why.tell) { const left = times ? [] : untold(why.tell, String(payload.last_assistant_message || "")); if (left.length) return `The site passed, and your answer leaves out what ${RECORD} says the client has to hear. Give your answer again with this in it, in plain words: ${left.join(" ")}`; continue; }
    const ending = `open your answer with "The site isn't finished", then what's left and why`;
    if (!times) return `Don't hand this site over yet. ${RECORD} says it isn't finished: ${why}. Nobody is here to ask, so the client will believe whatever you say, and a repair nobody has looked at can break what worked. ${await todo(site)} If something stops you, that's all right: ${ending}.`;
    if (!TOLD.test(String(payload.last_assistant_message || "").slice(0, 300))) return `Your answer doesn't open by saying the site isn't finished, and ${RECORD} still says so: ${why}. The client has only your words to go by. Either pass \`verify\`, or ${ending}.`;
  }
  return null;
}

if (invokedDirectly(import.meta.url)) {
  try {
    const payload = JSON.parse(fs.readFileSync(0, "utf8")), who = [process.env.CLAUDE_CODE_ENTRYPOINT, process.env.CLAUDE_PROJECT_DIR], reason = hold(payload, ...who) || await unfinished(payload, ...who);
    if (reason) process.stdout.write(JSON.stringify({ decision: "block", reason }) + "\n");
  } catch { /* nothing to go by, so nothing is held */ }
}
