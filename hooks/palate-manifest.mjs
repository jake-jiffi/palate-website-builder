#!/usr/bin/env node
/**
 * hooks/palate-manifest.mjs - the build-manifest keystone (PostToolUse).
 *
 * Registered at the USER level (~/.claude/settings.json) by scripts/install.sh,
 * matched on Palate's tools under every name they can have (hooks/tool-names.mjs) and
 * `Edit|Write|MultiEdit`. On every matched tool
 * call it appends real telemetry to `build-manifest.json` in the PROJECT directory,
 * so the depth gate reads what the build ACTUALLY did, not what the agent claims.
 * This is the source of truth every other gate hangs off.
 *
 * IT USED TO WRITE TO THE SESSION CWD, and that is a different directory from the one
 * gate-done.sh reads. gate-done derives the project from the manifest's own directory and
 * looks for dist/, verify-report.json and .palate-shots/ beside it, while SKILL.md builds
 * under WORK_ROOT/{slug}-site and nothing ever changes directory. When the two disagree the
 * done gate hits "no renderable preview" and skips, so the whole visual half of the suite
 * evaluates against nothing. The shared resolver in hooks/project-dir.mjs is now the single
 * answer to "which project is this", and the manifest is MOVED, once, when the project
 * directory first appears (a build diverges before it scaffolds, so early telemetry
 * legitimately lands in the cwd and must not be orphaned there).
 *
 * A MANIFEST BELONGS TO ONE BUILD. It records the project it is for, and refuses to keep
 * appending once that project changes: the live proof of the old behaviour was one manifest
 * in this repo's root holding 188 files_written across three unrelated repositories and /tmp.
 *
 * PostToolUse delivers the tool RESULT in the payload. The field is `tool_response`
 * in current Claude Code; we also read `tool_output`/`toolResponse` defensively so
 * a field-name change cannot silently empty the manifest.
 *
 * GROUNDING IS READ FROM THE RESULT, NOT THE REQUEST. A refused or empty refs_* call used to
 * be recorded exactly like a successful one, so "this build drew on the library" could be
 * true of a build that never received a single reference. A call now counts as grounding only
 * when its result actually carried content; refusals and empty results are recorded in
 * `mcp_failures` instead, which keeps them visible rather than erasing them.
 *
 * Never blocks (PostToolUse cannot, apart from the quota stop below). Also registered for
 * PostToolUseFailure, which is where Claude Code sends an MCP result with isError. Exit 0 always;
 * failures are swallowed so the hook can never wedge a build.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OTHER_APPS, STARTED, canLink, command, isRecorded, linkTo, markOf, otherApps, real, resolveBuildContext, sameFolder, setUpByPalate, startedOrRecorded, whichSite } from "./project-dir.mjs";
import { handleLiveWorkflow } from "./live-workflow.mjs";
import { acceptLink, bounded, firstLink, firstTime, isRefusalText, noticeText, plain, priceFrom, recordWall, safeFreeTools, safeResetAt } from "./wall-notice.mjs";
import { canonicalName, palateTool, slugsRead } from "./tool-names.mjs";
import { connectionNotice, isRefusedConnection } from "./connection-notice.mjs";
import { inspectWorkflow } from "../scripts/lib/workflow-route.mjs";
import { pluginRootRefusal } from "./project-dir.mjs";

function readStdin() {
  try {
    const raw = fs.readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ABSENT AND UNREADABLE ARE NOT THE SAME THING, and treating them alike is how a build's whole
// survey disappears without a word. Absent means a fresh start, which is correct. Unreadable
// means evidence EXISTS and we are about to write over it: archive it first and say so.
//
// The symlink rung is not hypothetical. On a real build an agent replaced the manifest with a
// symlink to a sibling path to "unify" two locations; the target had already been moved away, so
// every subsequent write went through a dangling link and silently created a fresh default
// manifest. Follow a live link (its target is the real file), and clear a dead one so the write
// lands on a real file rather than conjuring one at the far end of a broken pointer.
function load(manifestPath) {
  try {
    const st = fs.lstatSync(manifestPath);
    if (st.isSymbolicLink()) {
      let target = null;
      try {
        target = fs.realpathSync(manifestPath);
      } catch {
        /* dangling */
      }
      if (!target) {
        process.stderr.write(
          `[palate] ${manifestPath} is a DANGLING symlink; removing it so telemetry lands on a real file.\n`,
        );
        try {
          fs.unlinkSync(manifestPath);
        } catch {
          /* cannot remove: the write below will fail loudly enough */
        }
        return null;
      }
      process.stderr.write(
        `[palate] ${manifestPath} is a symlink to ${target}; following it. A manifest should be a real file: two paths for one build is how evidence gets lost.\n`,
      );
    }
  } catch {
    return null; // genuinely absent
  }

  let raw;
  try {
    raw = fs.readFileSync(manifestPath, "utf8");
  } catch {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Corrupt, but NOT empty. Keep it: it is the only copy of whatever it recorded.
    const bak = `${manifestPath}.corrupt-${Date.now()}.json`;
    try {
      fs.writeFileSync(bak, raw);
      process.stderr.write(
        `[palate] build-manifest.json did not parse. The unreadable copy is kept at ${bak} and a fresh manifest starts now. Any survey recorded in it is NOT counted.\n`,
      );
    } catch {
      process.stderr.write("[palate] build-manifest.json did not parse and could not be archived; a fresh manifest starts now.\n");
    }
    return null;
  }
}

function blank() {
  return {
    schema: 3, // was 2
    created_at: new Date().toISOString(),
    // The project this manifest is FOR. Set on first write and checked on every write after,
    // so telemetry from an unrelated repo cannot keep accumulating into one file.
    project: null,
    project_resolved_by: null,
    business: null,
    signature_move: null,
    // WHAT THIS BUILD WAS BUILT WITH. The same brief run twice can produce two different
    // sites because the plugin, the MCP or the library underneath moved, and until these
    // fields existed nothing in the record said so. Three are read locally; the library's
    // stamp can only come from the server, which is the one party that knows what its
    // catalogue currently holds.
    plugin_version: null,
    mcp_version: null,
    library: null,            // { references, catalogue_stamp } from the MCP's own answer
    library_unverified: true, // until the MCP sends a stamp. A missing one is never a verified one
    rubric_version: null,
    // TRUE until the vendored rubric exports a version. It does not yet: rubric.mjs is
    // byte-identical to the grader's copy and hash-pinned in both repos, so the constant has
    // to be added grader-side and read from here. Recording the absence is the point; a
    // manifest that simply had no field would read as a build nobody thought about.
    rubric_unverified: true,
    mcp_calls: [],
    // Palate calls that were REFUSED or came back empty. They are not grounding (the depth
    // gate counts mcp_calls, and a call that returned nothing taught the build nothing), but
    // deleting them would hide a broken connection behind a quiet manifest.
    mcp_failures: [],
    references_surveyed: [],
    inner_pages_viewed: [],
    layers_read: [], // R2: intent-named refs_get layers actually pulled (depth signal)
    files_written: [],
    // Writes that landed OUTSIDE the resolved project (a scratch file in /tmp, a note in
    // another repo). Recorded, never counted as part of the build. Only ever populated when
    // the project was actually DETECTED: with no detection there is no authority to filter,
    // and quietly dropping every write would turn the Stop gate off without saying so.
    files_written_outside: [],
    sections: [],
    // --- schema 3 evidence blocks (agent/verifier/script-set, NOT hook-set) ---
    // ANTI-REWARD-HACKING: the hook NEVER sets visual.pass, novelty.pass or
    // verifier.pass. Those pass/fail verdicts are computed by SCRIPTS from real
    // artefacts (PNGs, rendered HTML, gate exit codes) and folded in by
    // scripts/manifest-merge.mjs. The agent may set the DESCRIPTIVE fields it
    // genuinely knows (diverge.concepts, converge.scored, variants[].donor_slugs,
    // signature_move); every pass/fail is machine-checked, never self-claimed.
    // NOTE: diverge/converge are read by TWO gates, not one. The Stop-time novelty
    // gate (scripts/gate-novelty.mjs) reads them at done-time, and the PreToolUse
    // DIVERGE wall (hooks/palate-pretooluse.mjs) reads them at write-time to decide
    // whether a build site may write its first source file. Both judge validity
    // MODE-AWARE off the marker's brandMode, so the agent's diverge.mode / axes_varied /
    // locked / per-concept axis tags below are load-bearing. Do not drop these blocks.
    // diverge is MODE-AWARE (the brand mode comes from .palate-skill-state.json brandMode):
    //   mode: "brand-creation" | "brand-provided" (MUST equal the marker's brandMode)
    //   axes_varied: the axes this set diverged on. brand-creation REQUIRES colour + type
    //     (the full identity space); brand-provided MUST NOT list colour/type (they are locked).
    //   locked: { colour, type, palette_source?, faces? } - true/true in brand-provided.
    //   concepts: each carries conventionality + a creative axis tag, PLUS the per-concept
    //     axis fingerprints distinctness is judged on: brand-creation reads colourway + type
    //     (>= 3 distinct each); brand-provided reads layout/composition/section_logic/motion/
    //     density/art_direction (>= 6 distinct skins, colourway/type constant).
    diverge: null, // { ran, n, mode, axes_varied:[...], locked:{...}, concepts:[{id, mechanic, lens, analogical_seed, conventionality:0..1, colourway, type, layout, motion, density, art_direction}] }
    converge: null, // { ran, scored:[{id, originality:0..5, craft_feasibility:0..5, combined:0..5}], advanced:[id,...] }
    // COMMISSION (the build commission, A.3.5): the ambition bar + the chosen toolkit
    // made explicit after CONVERGE and before EXPLORE, then carried + checked by the
    // verifier. AGENT-set DESCRIPTIVE fields only; the bar's pass/fail stays computed
    // by the gates + the verifier, never self-claimed. Nullable: its absence never
    // blocks a build (fail-open, no hard trap).
    commission: null, // { bar, concept, vision, chosen_mechanisms:[{ name, recipe, precedent_slug, astro_recipe_pulled:bool, fit_reason }], proof:{ viewports:["1440","390"], read_pixels:bool, read_console:bool, mobile_friendly:bool, holds_60fps:bool, honours_reduced_motion:bool }, restraint_note }
    variants: [], // [{ id, route, name, concept_id, donor_slugs:[], html_path }]
    // EXPLORE labels (W1, gap6 item 3): every variant SHOWN in Explore (not just the
    // pick) + the accept/edit signal, with the surface context propensity correction
    // needs. Agent-set DESCRIPTIVE block (like variants[]); persisted to builds.log.json
    // by palate-stop.mjs. Nullable + additive: absence never blocks (calm/edit builds).
    explore: null, // { ran, shown:[{ id, name, donor_slug, position }], picks:[{ surface, variant_id }], edits:[{ surface, variant_id, note }] }
    visual: null, // { ran, pass, iterations:[{i, shots:{desktop_full,mobile_full,sections:{}}, axes:{philosophy..variety}, defects:[{type,location}], score}], console_errors:int }
    novelty: null, // { ran, pass, closest_pair, struct, style, category_distance, recent_build_distance }
    verifier: null, // { ran, pass, verdict, report_path }
    buildability: null, // MOVE 4: { ran, mechanics:[{name, precedent_slug, astro_recipe_pulled:bool, feasible:bool, fallback}] }
    // ARCHITECT substage (W16, gap4 item 1): the page inventory + nav + journey derived from
    // the concept + business type BEFORE Diverge, grounded by page-type coverage. Agent-set
    // descriptive; the done-gate checks its presence for a multi-page build (fail-open).
    architecture: null, // { ran, pages:[{ route, pageType, purpose, donor_slug }], nav:[...], journey:"awareness->...->conversion", rationale }
    // GROUNDING (the third state): did this build actually draw on the Palate MCP at all?
    // SCRIPT-set, NEVER agent-set - hooks/palate-stop.mjs writes it from the exit code of
    // scripts/gate-mcp-depth.sh (0 or 2 = grounded, 3 = UNGROUNDED), so it cannot be
    // self-claimed. Null until the gate has run. UNGROUNDED is a LABEL, not a failure: the
    // build ran without the taste layer, which is allowed but must never be silent, and
    // recording it here is what lets the fact travel past this one session.
    grounding: null, // { state:"grounded"|"ungrounded", mcp_calls:int, checked_at, note }
  };
}

/**
 * THE VERSION STAMPS. A rebuild that quietly differs is the failure these close.
 *
 * The plugin root is where VERSION and the vendored rubric live. `CLAUDE_PLUGIN_ROOT` is what
 * Claude Code sets when it runs this hook, and it wins when it actually points at a plugin;
 * otherwise this file's own directory is the root by construction (hooks/ sits beside VERSION),
 * which keeps the stamps working when the hook is run directly, as the tests do.
 */
function pluginRoot() {
  const env = process.env.CLAUDE_PLUGIN_ROOT;
  if (env) {
    try {
      if (fs.existsSync(path.join(env, "VERSION"))) return env;
    } catch {
      /* an unreadable env root is not a root */
    }
  }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

function readPluginVersion(root) {
  try {
    const v = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
    return v || null;
  } catch {
    return null;
  }
}

/**
 * The rubric's own version, READ rather than added.
 *
 * rubric.mjs is vendored byte-identical from the grader and hash-pinned in both repos, so
 * writing a constant into this copy would fail the grader's own sync test. The plugin reads
 * the export if the grader ever adds one and records null otherwise: an absent version is a
 * fact, and guessing one would put a number on a manifest that nothing measured.
 */
function readRubricVersion(root) {
  try {
    const src = fs.readFileSync(path.join(root, "scripts", "reference-capture", "rubric.mjs"), "utf8");
    const m = src.match(/export\s+const\s+RUBRIC_VERSION\s*=\s*["'`]([^"'`]+)["'`]/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/**
 * The library's stamp, in the MCP's own words.
 *
 * Only the server knows what its catalogue holds, so `refs_list_verticals` carries `total`,
 * `catalogue_stamp` (the newest `updated_at` across the catalogue) and `mcp_version`. An older
 * MCP sends none of it; that returns null here and leaves `library_unverified` standing, which
 * is the honest record of a connection that could not say.
 */
function readLibraryStamp(result) {
  const bodies = [];
  if (result && typeof result === "object") {
    if (result.structuredContent && typeof result.structuredContent === "object") bodies.push(result.structuredContent);
    for (const b of Array.isArray(result.content) ? result.content : []) {
      if (b && b.type === "text" && typeof b.text === "string") {
        try {
          bodies.push(JSON.parse(b.text));
        } catch {
          /* not JSON; nothing to read */
        }
      }
    }
  }
  for (const j of bodies) {
    if (!j || typeof j !== "object") continue;
    const total = Number(j.total);
    if (typeof j.catalogue_stamp === "string" && j.catalogue_stamp.trim() && Number.isFinite(total)) {
      return {
        references: total,
        catalogue_stamp: j.catalogue_stamp,
        mcp_version: typeof j.mcp_version === "string" && j.mcp_version.trim() ? j.mcp_version : null,
      };
    }
  }
  return null;
}

// Walk an arbitrary tool result and collect every `slug` string it contains.
function collectSlugs(node, out, depth = 0) {
  if (!node || typeof node !== "object" || depth > 40) return;
  if (Array.isArray(node)) {
    for (const x of node) collectSlugs(x, out, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(node)) {
    if (k === "slug" && typeof v === "string") out.add(v);
    else collectSlugs(v, out, depth + 1);
  }
}

/**
 * THE HOOK DOES NOT ALWAYS RECEIVE AN OBJECT. On a real build every one of 23 survey calls was
 * journaled with `returned: []` and `refs_search` contributed no slugs, because `tool_response`
 * arrived as the result's JSON TEXT (or as a bare array of content blocks), not as
 * `{ content: [...] }`. `resultEvidence` already called a non-empty string "ok", so the survey
 * counted as grounded while nothing it returned was ever read. Normalise once, before anything
 * looks inside: a string is parsed as JSON where it can be, else kept as one text block; an array
 * is the content list.
 */
function normaliseResult(result) {
  if (typeof result === "string") {
    const t = result.trim();
    if (!t) return result;
    try {
      const parsed = JSON.parse(t);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && (Array.isArray(parsed.content) || parsed.structuredContent)) return parsed;
      return { content: [{ type: "text", text: t }], structuredContent: parsed && typeof parsed === "object" ? parsed : undefined };
    } catch {
      return { content: [{ type: "text", text: t }] };
    }
  }
  if (Array.isArray(result)) return { content: result };
  return result;
}

// MCP results often arrive as { content: [{ type:'text', text:'<json>' }] }; the
// slugs live inside that stringified JSON, so parse text blocks too.
function collectFromMcpResult(result, out) {
  collectSlugs(result, out);
  const blocks = result && Array.isArray(result.content) ? result.content : [];
  for (const b of blocks) {
    if (b && b.type === "text" && typeof b.text === "string") {
      try {
        collectSlugs(JSON.parse(b.text), out);
      } catch {
        /* not JSON; ignore */
      }
    }
  }
}

// WHAT A DEEP READ ACTUALLY CARRIED, per reference and note section. A record the library answers
// for can still hold an untouched template on the section that was asked for (headings and HTML
// comments, no notes), and three of the kit's forty-two cited references did exactly that while
// `returned` said they had been read. Only the substantive character count of each section is
// kept, never the notes themselves, so the survey can tell a read that found notes from a read
// that found a stub.
function substantiveLength(text) {
  // Linear in the text: a regex over a hostile section (unclosed comments, endless blank lines)
  // can take quadratic time, so comments and heading lines are removed by scanning.
  const t = String(text).slice(0, 200_000);
  let out = "";
  for (let i = 0; ;) {
    const open = t.indexOf("<!--", i);
    const close = open < 0 ? -1 : t.indexOf("-->", open + 4);
    if (close < 0) { out += t.slice(i); break; }
    out += t.slice(i, open) + " ";
    i = close + 3;
  }
  let chars = 0;
  let tokens = 0;
  for (const line of out.split("\n")) {
    if (line.trimStart().startsWith("#")) continue;
    for (const word of line.split(/\s+/)) {
      if (!word) continue;
      chars += word.length;
      tokens++;
    }
  }
  return chars + Math.max(0, tokens - 1);
}
function readContent(result) {
  const bodies = [];
  if (result && typeof result === "object") {
    if (result.structuredContent && typeof result.structuredContent === "object") bodies.push(result.structuredContent);
    for (const b of Array.isArray(result.content) ? result.content : []) {
      if (b && b.type === "text" && typeof b.text === "string") {
        try {
          bodies.push(JSON.parse(b.text));
        } catch {
          /* not JSON; nothing to read */
        }
      }
    }
  }
  const out = {};
  const take = (rec) => {
    if (!rec || typeof rec !== "object") return;
    const slug = rec.record && typeof rec.record.slug === "string" ? rec.record.slug : null;
    if (!slug || !rec.sections || typeof rec.sections !== "object") return;
    const per = out[slug] || (out[slug] = {});
    for (const [section, text] of Object.entries(rec.sections)) per[section] = substantiveLength(text);
  };
  for (const j of bodies) {
    if (!j || typeof j !== "object") continue;
    if (Array.isArray(j.records)) j.records.forEach(take);
    else take(j);
  }
  return Object.keys(out).length ? out : null;
}

// A parsed JSON body that carried nothing to read. `{"results":[]}` and `{"ok":true}` are
// well-formed responses that surveyed no reference, and counting them as grounding is how a
// build with an empty library search can report that it drew on the library.
function jsonIsEmpty(j) {
  if (j == null) return true;
  if (Array.isArray(j)) return j.length === 0;
  if (typeof j === "string") return !j.trim();
  if (typeof j !== "object") return false;
  const keys = Object.keys(j);
  if (!keys.length) return true;
  return keys.every((k) => {
    const v = j[k];
    if (v == null) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === "string") return !v.trim();
    // counts and flags describe a response; they are not content that was read
    return typeof v === "number" || typeof v === "boolean";
  });
}

// Did this call actually RETURN CONTENT? Three answers, and the third one matters:
//   "ok"       content came back; this is grounding
//   "empty"    the call was refused, errored, or returned nothing; this is NOT grounding
//   "unknown"  there is no result on the payload at all, so we cannot tell
// "unknown" deliberately still counts. If Claude Code renames the result field again, the
// honest failure is a manifest that over-counts grounding, not one that silently reports every
// build as ungrounded and turns the depth gate into noise on every machine at once.
function resultEvidence(result) {
  if (result === null || result === undefined) return "unknown";
  if (typeof result === "string") return result.trim() ? "ok" : "empty";
  if (typeof result !== "object") return "ok";
  if (result.isError === true || result.is_error === true) return "empty";

  const sc = result.structuredContent;
  if (sc && typeof sc === "object" && typeof sc.error === "string") return "empty";

  const blocks = Array.isArray(result.content) ? result.content : null;
  if (blocks) {
    for (const b of blocks) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "text") {
        const t = typeof b.text === "string" ? b.text.trim() : "";
        if (!t) continue;
        let parsed;
        try {
          parsed = JSON.parse(t);
        } catch {
          return "ok"; // prose came back, so something was read
        }
        if (parsed && typeof parsed === "object" && (parsed.error || parsed.isError)) continue;
        if (jsonIsEmpty(parsed)) continue;
        return "ok";
      } else {
        return "ok"; // an image or an embedded resource is content
      }
    }
    return "empty";
  }

  if (sc && typeof sc === "object") return jsonIsEmpty(sc) ? "empty" : "ok";
  return jsonIsEmpty(result) ? "empty" : "ok";
}

// sec-49r.20: detect the MCP's quota_exceeded refusal in a tool result. The free tier caps
// DEEP READS (enriched/screenshot); search stays free. Without this the build keeps fanning
// doomed deep-read calls. Returns a NORMALISED signal or null: every field that goes on to the
// model or the person is re-checked here (a link must be one of Palate's own exact shapes, tool
// names plain snake_case, the reset a re-printed date), so a tampered result cannot carry anything
// else through.
function normaliseQuota(raw, text) {
  const link = acceptLink(raw.upgradeUrl) || (text ? firstLink(text) : null);
  const personalised = link
    ? link.includes("/u/") && (raw.upgradeUrlIsPersonalised === true || (text ? /no sign-in/i.test(bounded(text)) : false))
    : false;
  return {
    error: "quota_exceeded",
    resetAt: safeResetAt(raw.resetAt),
    searchStillAvailable: raw.searchStillAvailable !== false,
    freeTools: safeFreeTools(raw.freeTools),
    ...(link ? { upgradeUrl: link, upgradeUrlIsPersonalised: personalised } : {}),
  };
}

/** A nested `error: "quota_exceeded"`, looked for within a fixed depth and node budget. */
function findQuotaNode(root) {
  const stack = [[root, 0]];
  let seen = 0;
  while (stack.length && seen < 2000) {
    const [n, depth] = stack.pop();
    if (!n || typeof n !== "object") continue;
    seen++;
    if (n.error === "quota_exceeded") return n;
    if (depth >= 6) continue;
    const kids = Array.isArray(n) ? n : Object.values(n);
    for (let i = 0; i < kids.length && i < 200; i++) if (kids[i] && typeof kids[i] === "object") stack.push([kids[i], depth + 1]);
  }
  return null;
}

function textBlocks(result) {
  const blocks = Array.isArray(result?.content) ? result.content.slice(0, 20) : [];
  return blocks.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => bounded(b.text));
}

function detectQuota(result) {
  if (!result || typeof result !== "object") return null;
  if (result.structuredContent && typeof result.structuredContent === "object" && result.structuredContent.error === "quota_exceeded") {
    return normaliseQuota(result.structuredContent, textBlocks(result).join("\n\n"));
  }
  const texts = textBlocks(result);
  for (const t of texts) {
    if (!t.trimStart().startsWith("{")) continue;
    try { const j = JSON.parse(t); if (j && j.error === "quota_exceeded") return normaliseQuota(j, texts.join("\n\n")); } catch { /* not JSON */ }
  }
  const nested = findQuotaNode(result);
  if (nested) return normaliseQuota(nested, texts.join("\n\n"));
  // A refusal that arrives as PROSE: Claude Code hands a failed MCP call to PostToolUseFailure as
  // one `error` string (the result's text blocks joined), so only the server's own words are
  // left. Only an error result, and only the server's wording at the very start of the text: a
  // captured page can quote "Upgrade to Pro", or a whole refusal, after other words.
  if ((result.isError === true || result.is_error === true) && texts.length) {
    const joined = texts.join("\n\n");
    if (isRefusalText(joined)) return normaliseQuota({}, joined);
  }
  return null;
}

/**
 * The facts, in the MCP's own words.
 *
 * The MCP knows the cap, the window and the reset date, and it deploys independently of this
 * plugin. Quoting it is what stops this directive going stale, which it comprehensively did:
 * it hardcoded "25 deep reference reads", called the cap DAILY and told the user it "resets
 * at midnight UTC", while the real allowance has been 20 A MONTH since pricing v3, resetting
 * on the 1st. A capped user was being told to wait a few hours when the true wait could be
 * thirty days, at the exact moment we most want them to upgrade.
 *
 * Takes the first paragraph only: the MCP's message states what happened, and the call to
 * action after it is composed below rather than quoted twice.
 */
function quotaFacts(result) {
  for (const t of textBlocks(result)) {
    if (!t.trimStart().startsWith("{")) {
      const first = plain(t.split(/\n[ \t\r]*\n/)[0], 300);
      if (first) return first;
    }
  }
  return null;
}

/** When the allowance comes back, and whether waiting is a realistic answer. */
function quotaResetLine(q) {
  const t = Date.parse(q?.resetAt ?? "");
  if (!Number.isFinite(t)) return null;
  const days = Math.round((t - Date.now()) / 86_400_000);
  const on = new Date(t).toISOString().slice(0, 10);
  return days >= 1
    ? `The allowance resets on ${on}, about ${days} day${days === 1 ? "" : "s"} away, so waiting is NOT a fix for this build.`
    : `The allowance resets on ${on}.`;
}

// The hard-stop directive (decision:"block" feeds `reason` to the model, on PostToolUse and on
// PostToolUseFailure). It aligns with SKILL.md 6.1's verbatim stop. The hook is the DETERMINISTIC
// backstop to that prompt instruction: 6.1 tells the model what to say, this makes the model stop.
// Every number in it is read from the MCP signal; nothing about the plan is hardcoded.
const BILLING_PAGE = "https://app.palatemcp.com/dashboard/billing";
function quotaStopDirective(q, result) {
  const facts = quotaFacts(result) || "A Palate deep read was refused: this plan's allowance is spent.";
  // The refusal's own link, character for character. The billing page only when it carries none.
  const url = acceptLink(q && q.upgradeUrl) || BILLING_PAGE;
  // upgradeUrlIsPersonalised means the MCP minted a signed one-click checkout link for THIS
  // customer. Leading with the dashboard billing page instead buries a no-sign-in path under
  // one that needs a login and a six-digit code from an email client.
  const oneClick = Boolean(q && q.upgradeUrlIsPersonalised);
  // Only the tools the refusal itself names as free. refs_for_business and refs_match_brief
  // are charged, so without that list the one tool that is known to be free is refs_search.
  const free = Array.isArray(q?.freeTools) && q.freeTools.length ? q.freeTools : ["refs_search"];
  const searchFree = !q || q.searchStillAvailable !== false;
  const resets = quotaResetLine(q);

  const lines = ["⛔ PALATE ALLOWANCE SPENT — STOP DEEP READS.", "", facts];
  if (resets) lines.push("", resets);
  lines.push(
    "",
    "DO THIS NOW:",
    "1. Stop calling Palate deep reads (refs_get, refs_get_tokens, refs_get_screenshot, refs_get_astro_recipe). They will keep failing. Do not retry them in a loop.",
    oneClick
      ? `2. Tell the user plainly that the build has reached Palate's allowance, and give them this link as a plain URL, exactly as written. It opens checkout directly with no sign-in: ${url}`
      : `2. Tell the user plainly that the build has reached Palate's allowance, and give them this link as a plain URL, exactly as written: ${url}`,
    `   The user cannot see this message or the tool error, so the link only reaches them if you write it in your reply. If you are a research agent or subagent, make the FIRST line of what you return "QUOTA-EXCEEDED ${url}", then what you legitimately read. Whoever receives it must give the user that link in their next message.`,
  );
  let n = 3;
  if (searchFree) lines.push(`${n++}. ${free.join(", ")} ${free.length === 1 ? "is" : "are"} still free. Every other Palate read is charged and will be refused too, so keep to ${free.length === 1 ? "that tool" : "those tools"} if more research helps.`);
  lines.push(
    `${n}. Then either continue with the references already gathered, or pause until they upgrade. Do NOT claim the survey was deeper than it was.`,
  );
  return lines.join("\n");
}

/**
 * ONE place that turns a quota refusal into hook output. PostToolUse and PostToolUseFailure both
 * accept a top-level decision:"block" with a `reason` that reaches the model (proved on Claude
 * Code 2.1.326 with a real run, main agent and subagent), so the shape is shared.
 */
function emitQuotaStop(result, nl = "\n") {
  const q = detectQuota(result);
  if (!q) return false;
  const out = { decision: "block", reason: quotaStopDirective(q, result) };
  // Show the person the link themselves. A subagent's systemMessage is not shown, so the refusal
  // is recorded for the Stop hook; in the main agent it is also shown straight away, and the
  // record is marked shown so the Stop hook does not repeat it. When there is no record
  // directory a repository cannot choose, nothing is recorded and only the main agent shows it.
  const link = q.upgradeUrl;
  if (link && WALL_PAYLOAD) {
    const inMain = !WALL_PAYLOAD.agent_id;
    const price = priceFrom(textBlocks(result).join("\n\n"));
    const r = recordWall(WALL_PAYLOAD, link, price, inMain);
    if (inMain && (r.created || !r.safe)) out.systemMessage = noticeText(link, price);
  }
  process.stdout.write(JSON.stringify(out) + nl);
  return true;
}
let WALL_PAYLOAD = null;

// ---------------------------------------------------------------------------------------
// EVIDENCE SURVIVAL. Everything below exists because a survey is expensive, irreplaceable and,
// until now, deletable by half a dozen ordinary accidents.
// ---------------------------------------------------------------------------------------

/**
 * Is the move from `was` to `now` the same build descending into its scaffold (or climbing back
 * out), rather than a different build entirely? Containment either way, because a manifest can
 * legitimately travel in both directions: down when the scaffold appears, up if a tool call is
 * resolved from the workspace root before the project is detected again.
 */
function isSameBuildMove(was, now) {
  try {
    const a = path.resolve(was);
    const b = path.resolve(now);
    if (a === b) return true;
    const under = (parent, child) => child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);
    return under(a, b) || under(b, a);
  } catch {
    return false;
  }
}

/** Keep a copy before anything is thrown away. Returns the archive path, or null if it failed. */
function archiveManifest(manifestPath, m) {
  const calls = Array.isArray(m?.mcp_calls) ? m.mcp_calls.length : 0;
  const files = Array.isArray(m?.files_written) ? m.files_written.length : 0;
  if (calls === 0 && files === 0) return null; // nothing worth keeping
  const bak = `${manifestPath}.previous-${Date.now()}.json`;
  try {
    fs.writeFileSync(bak, JSON.stringify(m, null, 2) + "\n");
    return bak;
  } catch {
    return null;
  }
}

const JOURNAL_REL = path.join(".palate", "mcp-journal.jsonl");

function journalPath(manifestPath) {
  return path.join(path.dirname(manifestPath), JOURNAL_REL);
}

/**
 * Append one Palate call to the journal, which is the record of last resort.
 *
 * The manifest is a document: it gets rewritten whole on every tool call, moved when the
 * scaffold appears, and is a single file that any number of accidents can empty. The journal is
 * a LOG: one line per call, only ever appended, never rewritten. A survey recorded here survives
 * a manifest that is deleted, blanked, symlinked away or corrupted, which between them account
 * for every way we have actually lost one.
 */
function appendJournal(manifestPath, entry) {
  const jp = journalPath(manifestPath);
  try {
    fs.mkdirSync(path.dirname(jp), { recursive: true });
    fs.appendFileSync(jp, JSON.stringify(entry) + "\n");
  } catch {
    /* the journal is a safety net, never a reason to wedge a build */
  }
}

/** Read the journal back. */
function readJournal(manifestPath) {
  try {
    return callsIn(fs.readFileSync(journalPath(manifestPath), "utf8"));
  } catch {
    return [];
  }
}
/** The calls in a log. Tolerates a torn final line, which append-only files can have. */
const callsIn = (text) =>
  text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
/** What makes a call that call. Two can finish in the same millisecond, so what was asked for is part of it. */
const callKey = (call) => JSON.stringify([call?.tool, call?.ts, call?.args]);
/** Add to a log the lines it doesn't have yet. */
function addLines(to, text) {
  const there = fs.existsSync(to) ? fs.readFileSync(to, "utf8") : "", had = new Set(there.split("\n")), add = text.split("\n").filter((line) => line && !had.has(line) && had.add(line));
  if (add.length) fs.appendFileSync(to, `${there && !there.endsWith("\n") ? "\n" : ""}${add.join("\n")}\n`);
}
/** How much of a log is there already, in bytes. What a build adds comes after it. */
const logSize = (manifestPath) => { try { return fs.statSync(journalPath(manifestPath)).size; } catch { return 0; } };

/** Add what these calls read to the manifest's lists. */
function countReads(m, calls) {
  if (!Array.isArray(m.references_surveyed)) m.references_surveyed = [];
  if (!Array.isArray(m.inner_pages_viewed)) m.inner_pages_viewed = [];
  if (!Array.isArray(m.layers_read)) m.layers_read = [];
  for (const e of calls) {
    for (const s of e.slugs || []) if (!m.references_surveyed.includes(s)) m.references_surveyed.push(s);
    const a = e.args || {};
    if (e.tool === "mcp__palate__refs_get_screenshot" && a.page && a.slug) {
      if (!m.inner_pages_viewed.some((v) => v.slug === a.slug && v.page === a.page)) {
        m.inner_pages_viewed.push({ slug: a.slug, page: a.page });
      }
    }
    if (e.tool === "mcp__palate__refs_get") {
      const layers = Array.isArray(a.layer) ? a.layer.slice() : typeof a.layer === "string" ? [a.layer] : [];
      if (a.format === "design") layers.push("design");
      for (const l of layers) if (!m.layers_read.includes(l)) m.layers_read.push(l);
      if (layers.includes("pages")) {
        for (const s of e.slugs || []) {
          if (!m.inner_pages_viewed.some((v) => v.slug === s && v.page === "pages")) {
            m.inner_pages_viewed.push({ slug: s, page: "pages" });
          }
        }
      }
    }
  }
  return m;
}

/** Take out the calls an app's own log had before the build came to it, and whatever only those calls read. */
function withoutCalls(m, theirs) {
  const out = new Set(theirs.map(callKey)), calls = (m.mcp_calls ?? []).filter((call) => !out.has(callKey(call)));
  const gone = countReads({}, theirs), stay = countReads({}, calls), has = (list, item) => list.some((one) => JSON.stringify(one) === JSON.stringify(item));
  const lists = ["references_surveyed", "inner_pages_viewed", "layers_read"].map((name) => [name, (m[name] ?? []).filter((item) => !has(gone[name], item) || has(stay[name], item))]);
  return { ...m, mcp_calls: calls, ...Object.fromEntries(lists) };
}

/**
 * Put back any Palate call the journal has and the manifest does not.
 *
 * Deliberately additive and idempotent: entries are matched on tool, timestamp and arguments, so a
 * manifest that lost nothing is left byte-identical and a manifest that lost everything is rebuilt.
 * It restores only what the journal actually witnessed, never a count, and a call the journal holds
 * twice is restored once: the depth gate counts these, and half the reads must not pass for all.
 */
function rehydrateFromJournal(m, manifestPath) {
  const journal = readJournal(manifestPath);
  if (!journal.length) return;
  if (!Array.isArray(m.mcp_calls)) m.mcp_calls = [];
  const seen = new Set(m.mcp_calls.map(callKey));
  const missing = journal.filter((e) => !seen.has(callKey(e)) && seen.add(callKey(e)));
  if (!missing.length) return;

  for (const { set_up, ...e } of missing) m.mcp_calls.push(e); // set_up is the journal's own mark
  m.mcp_calls.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));

  countReads(m, missing);
  process.stderr.write(
    `[palate] restored ${missing.length} Palate call(s) from ${JOURNAL_REL}; the manifest had lost them.\n`,
  );
}

// Move a manifest that was started before the project directory existed into the project.
// A build DIVERGES before it SCAFFOLDS, so the first half of a build legitimately writes its
// telemetry beside the session cwd; the moment package.json + src/pages appear, that file
// belongs with the artefacts the gates read. Copy first, remove second, and on any failure
// keep using the old location: losing a diverge block would hard-block the next source write.
function adoptStaleManifest(ctx) {
  if (!ctx.stale || ctx.stale === path.join(ctx.dir, "build-manifest.json")) return ctx.manifest;
  const target = path.join(ctx.dir, "build-manifest.json");
  try {
    const body = fs.readFileSync(ctx.stale, "utf8");
    fs.writeFileSync(target, body);
  } catch {
    return ctx.manifest; // could not copy: stay where the data is
  }
  // The journal moves WITH the manifest, or the survey recorded before the scaffold would be
  // stranded in the workspace root while the manifest that needs it lives in the project.
  try {
    const from = journalPath(ctx.stale);
    const to = journalPath(target);
    if (fs.existsSync(from)) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      // An app can have a log of its own from before. The build's goes after it, and `started_from.log` says where.
      // It can also be a copy of this one, from a move that was cut off or from another hook moving it now.
      if (fs.existsSync(to)) addLines(to, fs.readFileSync(from, "utf8"));
      else fs.copyFileSync(from, to);
      try {
        fs.rmSync(from);
      } catch {
        /* a leftover journal is untidy, not wrong */
      }
    }
  } catch {
    /* never wedge a build over the safety net */
  }
  try {
    fs.rmSync(ctx.stale);
  } catch {
    /* the copy landed; a leftover original is untidy, not wrong (it is gitignored) */
  }
  return target;
}

// An explicit legacy entry preserves surveys that start before a scaffold.
// A generic MCP call in an uninitialised directory does not establish that intent.
//
// `--from <folder>` says this is the site of the build started in that folder, for a site that isn't called {slug}-site.
// What the build has recorded so far moves in with it, or its next page would be held for work it has already done.
// `--not-the-site` is the other answer, and the way back.
function initialiseLegacy() {
  const args = process.argv.slice(2);
  if (args[0] !== "--init-legacy") return false;
  try {
    const linked = args.length === 5 && args[3] === "--from";
    if (!(args.length === 3 || linked) || args[1] !== "--project") throw new Error("Use --init-legacy --project <existing directory>, and --from <the folder the build was started in> when it was started somewhere else");
    const requested = path.resolve(args[2]);
    const dir = fs.realpathSync(requested);
    if (!fs.statSync(dir).isDirectory()) throw new Error("Legacy project must be a directory");
    const route = inspectWorkflow([requested, dir]);
    if (route.kind !== "legacy") throw new Error(route.error || "A live-design project cannot acquire legacy state");
    const refusal = pluginRootRefusal(requested) || pluginRootRefusal(dir);
    if (refusal) throw new Error(refusal);
    const target = path.join(dir, "build-manifest.json");
    const from = linked ? fs.realpathSync(path.resolve(args[4])) : null;
    const done = () => {
      if (!from) return true;
      setOther(from, dir, false);
      process.stdout.write(`Palate will keep a history of ${path.basename(dir)} and run quality checks on it from now on. To undo that, run:\n${command("--not-the-site", dir, from)}\n`);
      return true;
    };
    let link = null;
    if (from) {
      if (linkTo(from, dir)) return done();
      const { why, slug } = canLink(from, dir);
      if (why) throw new Error(`Nothing was changed: ${why}`);
      const record = path.join(from, "build-manifest.json"), had = fs.lstatSync(target, { throwIfNoEntry: false });
      link = { started_from: { folder: path.relative(dir, from), slug, before: !had ? "nothing" : markOf(dir) ? "mark" : "record", log: logSize(target) } };
      if (!had && startedOrRecorded(record)) adoptStaleManifest({ dir, stale: record, manifest: record });
    }
    try {
      const existing = fs.lstatSync(target);
      if (!existing.isFile() || existing.isSymbolicLink()) throw new Error("Existing legacy manifest must be a normal file");
      const kept = JSON.parse(fs.readFileSync(target, "utf8"));
      if (!link && (kept?.started === STARTED || kept?.project_resolved_by === STARTED)) return true;
      if (!isRecorded(kept) && kept?.started !== STARTED) throw new Error("build-manifest.json here belongs to something else, and Palate keeps its own record under that name. Nothing was changed");
      // One an older recorder wrote. Asking for this is what makes it Palate's.
      fs.writeFileSync(target, JSON.stringify({ ...kept, started: STARTED, ...link }, null, 2) + "\n");
      return done();
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    const state = blank();
    state.project = dir;
    state.project_resolved_by = "explicit-legacy";
    // Durable: the recorder rewrites project_resolved_by on every write, and this is what says
    // Palate set the project up once it has (see setUpByPalate).
    state.started = STARTED;
    Object.assign(state, link);
    const fd = fs.openSync(target, "wx", 0o600);
    const owned = fs.fstatSync(fd);
    try {
      fs.writeFileSync(fd, JSON.stringify(state, null, 2) + "\n");
      // Live init activates by replacing an empty directory. If it won after the
      // preflight, remove only our new file from its directory and refuse.
      const current = inspectWorkflow([requested, dir]);
      if (current.kind !== "legacy") throw new Error(current.error || "A live-design project cannot acquire legacy state");
    } catch (error) {
      try {
        const current = fs.lstatSync(target);
        if (current.dev === owned.dev && current.ino === owned.ino) fs.unlinkSync(target);
      } catch { /* Never remove an unproven or replaced record. */ }
      throw error;
    } finally { fs.closeSync(fd); }
    return done();
  } catch (error) {
    process.stderr.write(`[palate] ${args[3] === "--from" ? "" : "Legacy start refused: "}${error.message}\n`);
    process.exitCode = 2;
  }
  return true;
}

/** Replace a file in one step, so a failure partway leaves the one that was there. */
function replace(at, data) {
  const there = fs.existsSync(at), to = there ? fs.realpathSync(at) : at, next = `${to}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(next, data, { mode: there ? fs.statSync(to).mode & 0o777 : 0o644 });
    fs.renameSync(next, to);
  } catch (error) {
    fs.rmSync(next, { force: true });
    throw error;
  }
}
const asText = (value) => JSON.stringify(value, null, 2) + "\n";

/** Remember, or forget, that an app isn't the site of the build started in `place`. */
function setOther(place, dir, other) {
  const slug = markOf(place)?.slug || "", said = otherApps(place), apps = said.filter((app) => app.slug !== slug || !sameFolder(path.join(place, app.name), dir));
  if (other) apps.push({ name: path.basename(dir), slug });
  else if (apps.length === said.length) return;
  fs.mkdirSync(path.join(place, ".palate"), { recursive: true });
  replace(path.join(place, OTHER_APPS), asText({ apps }));
}

/**
 * Take a build's record back out of an app that turned out not to be its site, and leave the app as it was before.
 *
 * The app's own log is the first part of the log there, up to `log` bytes. It's never deleted, and it's never cut until
 * what follows is safely in the build's log. If it's shorter than that, or nothing says how much is the app's, it's all
 * left where it is. Every step can fail and be done again: until the last one, the app's record still says where the
 * build is.
 */
function giveBack(place, dir, { before, log: size }) {
  const file = path.join(dir, "build-manifest.json"), home = path.join(place, "build-manifest.json"), log = journalPath(file), homeLog = journalPath(home);
  const { started_from, ...kept } = JSON.parse(fs.readFileSync(file, "utf8"));
  if (before === "mark") return replace(file, asText(kept)); // it was a Palate project of its own already, and still is
  if (before !== "record" && fs.existsSync(home)) throw new Error(`Nothing was changed: there's already a build-manifest.json in ${place}, and this would replace it. Rename that file, then run this again`);
  const all = fs.existsSync(log) ? fs.readFileSync(log) : Buffer.alloc(0), known = Number.isInteger(size) && size <= all.length, theirs = known ? all.subarray(0, size) : all, ours = all.subarray(theirs.length);
  const inApp = (at) => typeof at === "string" && real(path.resolve(dir, at)).startsWith(dir + path.sep), files_written = (kept.files_written ?? []).filter((at) => !inApp(at));
  const record = asText(withoutCalls({ ...kept, project: place, files_written }, known ? callsIn(theirs.toString("utf8")) : []));
  if (ours.length) {
    fs.mkdirSync(path.dirname(homeLog), { recursive: true });
    addLines(homeLog, ours.toString("utf8"));
    if (theirs.length) replace(log, theirs);
    else { fs.rmSync(log); try { fs.rmdirSync(path.dirname(log)); } catch { /* the app keeps other things there */ } }
  }
  if (before === "record") { const { started, ...older } = kept; return replace(file, asText(older)); }
  replace(home, record);
  try { fs.rmSync(file); } catch (error) { fs.rmSync(home, { force: true }); throw error; }
}

/** `--not-the-site --project <app> --from <folder>`: this app isn't the site of the build started in that folder, whatever was said before. */
function notTheSite() {
  const args = process.argv.slice(2);
  if (args[0] !== "--not-the-site") return false;
  try {
    if (args.length !== 5 || args[1] !== "--project" || args[3] !== "--from") throw new Error("Use --not-the-site --project <the app> --from <the folder the build was started in>");
    const dir = fs.realpathSync(path.resolve(args[2])), place = fs.realpathSync(path.resolve(args[4])), link = linkTo(place, dir);
    if (path.dirname(dir) !== place) throw new Error("Nothing was changed: this project isn't directly inside the --from folder");
    if (!link && !["start", "state"].includes(markOf(place)?.by)) throw new Error("Nothing was changed: no Palate build was started in the --from folder");
    if (link) giveBack(place, dir, link);
    setOther(place, dir, true);
    process.stdout.write(`Palate won't treat ${path.basename(dir)} as the site for the build started in ${place}, and it won't ask again for that build. To change that, run:\n${command("--init-legacy", dir, place)}\n`);
  } catch (error) {
    process.stderr.write(`[palate] ${error.message}\n`);
    process.exitCode = 2;
  }
  return true;
}

/**
 * A file was written in an app that could be the site of a build started in the folder above. Asked once a session for
 * each app. A helper agent's messages don't reach the person, so it's told to pass the question on, and that doesn't use
 * up the one the person sees.
 */
function askWhichSite(p, dir) {
  const line = whichSite(dir), app = createHash("sha256").update(dir).digest("hex").slice(0, 12);
  if (!line || !firstTime(p, `which-site${p.agent_id ? "-helper" : ""}-${app}`)) return;
  const then = p.agent_id ? "The person can't see this from here. Put it in what you return, word for word, so they can be asked. Don't run either command." : "Ask the person which it is, then run the command for their answer. Don't run either one before they answer.";
  process.stdout.write(JSON.stringify({ ...(!p.agent_id && { systemMessage: line }), hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `${line}\n${then}` } }) + "\n");
}

/** A failed tool call: PostToolUseFailure carries `error` (a string) and no tool_response. */
function isFailureEvent(p) {
  return p.hook_event_name === "PostToolUseFailure" ||
    (typeof p.error === "string" && p.tool_response === undefined && p.tool_output === undefined && p.toolResponse === undefined);
}

function main() {
  if (initialiseLegacy() || notTheSite()) return;
  const p = readStdin();
  if (!p) return;
  // The matcher is wider than Palate, because a claude.ai connector's name does not say whose it is.
  // Somebody else's tool stops here. Palate's own is stored and compared under one name from now on.
  const rawName = String(p.tool_name || "");
  const rawEvent = p.hook_event_name;
  if (rawName.startsWith("mcp__")) {
    if (!palateTool(p)) return;
    p.tool_name = canonicalName(p);
  }
  WALL_PAYLOAD = p;
  // CURRENT CLAUDE CODE SENDS A FAILED MCP CALL TO PostToolUseFailure, NOT PostToolUse. An MCP
  // result with isError raises that event with an `error` string and no tool_response (proved on
  // 2.1.326), so a refused deep read never reached this hook and the person never got the stop.
  // Rebuild the result an older client would have sent and carry on down the same path, so a
  // refusal is recorded and stopped identically on either event.
  if (isFailureEvent(p)) {
    p.tool_response = { isError: true, content: [{ type: "text", text: String(p.error ?? "") }] };
    p.hook_event_name = "PostToolUse";
  }
  if (rawName.startsWith("mcp__") && isRefusedConnection(p.tool_response)) {
    const notice = connectionNotice({ ...p, hook_event_name: rawEvent }, rawName, os.homedir());
    if (notice) process.stdout.write(JSON.stringify(notice) + "\n");
  }
  // A live project keeps its own records, but the monthly limit is the person's, not the
  // project's: a refused deep read still stops the build and hands over the upgrade link.
  const live = (extra) => {
    if (!handleLiveWorkflow(p, "PostToolUse", extra)) return false;
    if ((p.tool_name || "").startsWith("mcp__palate__")) {
      const r = normaliseResult(p.tool_response ?? p.tool_output ?? p.toolResponse ?? null);
      emitQuotaStop(r);
    }
    return true;
  };
  if (live()) return;
  const tool = p.tool_name || "";
  const input = p.tool_input || {};
  const result = normaliseResult(p.tool_response ?? p.tool_output ?? p.toolResponse ?? null);
  const written = input.file_path || input.filePath || input.path;

  // ONE answer to "which project is this", shared with palate-stop.mjs and palate-pretooluse.mjs.
  // The file being written is the strongest hint available: a write into src/pages/index.astro
  // names its project even when the session cwd sits two levels above it.
  const ctx = resolveBuildContext(p.cwd || process.cwd(), { hint: written });
  if (live([ctx.dir, ctx.manifest])) return;
  // NEVER RECORD A BUILD INTO THE PLUGIN. This wrote five stray build-manifest.json files into
  // the skill repo, one of them recording 188 files_written across three unrelated
  // repositories, because the resolver fell back to whatever directory the session sat in.
  if (ctx.how === "refused" || !ctx.manifest) {
    // Nothing is recorded, but the person's wall is not this hook's project to hide.
    if (tool.startsWith("mcp__palate__")) emitQuotaStop(result);
    return;
  }
  // NOR INTO A PROJECT PALATE DIDN'T SET UP. An app can have package.json, src/pages and a
  // build-manifest.json of its own, and none of that makes it ours (see setUpByPalate). Nothing is
  // read into, moved, archived or written there. The person's wall is still theirs to hear about.
  const setUp = setUpByPalate(ctx, p.cwd || process.cwd());
  if (!setUp) {
    if (tool.startsWith("mcp__palate__")) emitQuotaStop(result);
    else if (ctx.how === "hint") askWhichSite(p, ctx.dir);
    return;
  }
  if (ctx.how === "fallback" && !fs.existsSync(ctx.manifest) &&
      !fs.existsSync(path.join(ctx.dir, JOURNAL_REL))) {
    // Do not pollute an empty/source-only destination before new init. Known legacy
    // projects, explicit starts, environment targets and journals still record.
    emitQuotaStop(result);
    return;
  }
  const before = fs.existsSync(path.join(ctx.dir, "build-manifest.json")) ? "record" : "nothing", log = logSize(path.join(ctx.dir, "build-manifest.json"));
  const MANIFEST = adoptStaleManifest(ctx);
  const projectDir = ctx.dir;

  let m = load(MANIFEST) ?? blank();
  // A manifest somebody hand-shaped, or one written by an older recorder, can be missing the
  // list fields. Missing lists threw on every call, so the hook exited 1 and the survey was
  // silently unrecorded: normalise rather than trust the shape.
  for (const k of ["mcp_calls", "mcp_failures", "references_surveyed", "inner_pages_viewed", "layers_read", "files_written", "files_written_outside", "sections", "variants"]) {
    if (!Array.isArray(m[k])) m[k] = [];
  }
  // A manifest belongs to ONE build, so telemetry from an unrelated repo must not keep
  // accumulating into one file. But the first version of this check compared the two paths for
  // EQUALITY, and that destroyed the survey of very nearly every build.
  //
  // THE BUILD ORDER IS THE BUG. A Palate build surveys and diverges BEFORE it scaffolds, so for
  // the first hour the only honest project is the session cwd and the manifest records it.
  // The moment `package.json` + `src/pages` appear, the resolver correctly starts answering
  // WORK_ROOT/{slug}-site, the recorded project no longer equals it, and this branch wiped
  // mcp_calls, references_surveyed, inner_pages_viewed and layers_read: the entire survey, on
  // the normal path, silently. Every gate downstream then read the build as ungrounded, which is
  // exactly what happened on a real client build that had called the library and lost the record.
  //
  // A SCAFFOLD IS A DESCENT, A DIFFERENT BUILD IS NOT. So the rule is containment, not equality:
  // if the recorded project contains the new one (or vice versa) this is the same build moving
  // into its scaffold, and the evidence is carried over. Only a genuinely unrelated directory
  // starts fresh, and even then the old file is ARCHIVED first: no path through this hook may
  // destroy the only record of a survey.
  if (typeof m.project === "string" && m.project !== projectDir) {
    if (isSameBuildMove(m.project, projectDir)) {
      process.stderr.write(
        `[palate] the project moved from ${m.project} to ${projectDir} (the scaffold appeared). Carrying the survey across: ${(m.mcp_calls || []).length} Palate call(s), ${(m.references_surveyed || []).length} reference(s).\n`,
      );
    } else {
      const archived = archiveManifest(MANIFEST, m);
      process.stderr.write(
        `[palate] build-manifest.json at ${MANIFEST} was recorded for ${m.project}; the project is now ${projectDir}. Starting a fresh manifest rather than merging two builds.` +
          (archived ? ` The previous one is kept at ${archived}.` : "") +
          "\n",
      );
      m = blank();
    }
  }
  // A manifest that was lost, replaced or started afresh keeps its mark, and so does one whose mark
  // was in the folder above: the next call has to know this project is Palate's.
  if (setUp.by === "start" || setUp.above) m.started = STARTED;
  if (setUp.above) m.started_from = { folder: path.relative(projectDir, setUp.above), slug: setUp.slug, before, log }; // still this build's site if it's renamed
  // Belt and braces for every OTHER way a manifest can lose its history (deleted by hand,
  // replaced by a symlink to a file that was then moved, clobbered by a second writer): the
  // journal is append-only and is the record of last resort.
  //
  // NOT ON EVERY CALL. A Write is the hottest path through this hook and re-parsing the whole
  // log there would cost the build nothing but time. An empty mcp_calls is the catastrophic
  // case and is a free check; a Palate call is the only moment a partial loss actually matters,
  // since depth is measured from these numbers. Between them they cover every case a gate reads.
  const couldHaveLostCalls =
    !Array.isArray(m.mcp_calls) || m.mcp_calls.length === 0 || tool.startsWith("mcp__palate__");
  if (couldHaveLostCalls) rehydrateFromJournal(m, MANIFEST);
  // Record the project, but NEVER demote it to an ancestor. A tool call resolved from the
  // workspace root (a scratch write, a fallback) legitimately answers the parent directory, and
  // rewriting the anchor to it would leave the manifest pointing at the workspace rather than
  // the site, which is what makes a SECOND build in the same workspace look like a continuation
  // of the first. Descending is a real move and is recorded; climbing out is a resolution
  // artefact and is not.
  const climbingOut =
    typeof m.project === "string" && m.project !== projectDir && isSameBuildMove(m.project, projectDir) &&
    m.project.startsWith(projectDir.endsWith(path.sep) ? projectDir : projectDir + path.sep);
  if (!climbingOut) {
    m.project = projectDir;
    m.project_resolved_by = ctx.how;
  }
  if (!Array.isArray(m.layers_read)) m.layers_read = []; // back-compat with schema 1 manifests
  // Upgrade a schema-1/2 manifest in place: add the schema-3 evidence blocks
  // without disturbing any existing field. Never invents a pass; the blocks
  // start null/[] and are filled by the agent/scripts later.
  if ((m.schema ?? 1) < 3) {
    m.diverge ??= null;
    m.converge ??= null;
    m.commission ??= null;
    if (!Array.isArray(m.variants)) m.variants = [];
    m.visual ??= null;
    m.novelty ??= null;
    m.verifier ??= null;
    m.buildability ??= null;
    m.schema = 3;
  }
  // commission is an additive schema-3 block; backfill it on an already-schema-3
  // manifest written before it existed, via the same null-default guard. This keeps
  // every older manifest readable without a schema bump or a hard trap.
  if (!("commission" in m)) m.commission = null;
  // explore is the additive W1 block; backfill it on an older schema-3 manifest the
  // same way, so a build that started before this field exists stays readable.
  if (!("explore" in m)) m.explore = null;
  if (!("architecture" in m)) m.architecture = null; // additive W16 block
  if (!("grounding" in m)) m.grounding = null; // additive third-state label (script-set)
  if (!Array.isArray(m.mcp_failures)) m.mcp_failures = []; // additive: refused/empty calls
  if (!Array.isArray(m.files_written_outside)) m.files_written_outside = [];
  // Additive version stamps. `library_unverified` defaults TRUE on an older manifest: it
  // predates the stamp, so nothing verified its library, and defaulting the other way would
  // quietly certify a build nobody measured.
  if (!("plugin_version" in m)) m.plugin_version = null;
  if (!("mcp_version" in m)) m.mcp_version = null;
  if (!("library" in m)) m.library = null;
  if (!("library_unverified" in m)) m.library_unverified = true;
  if (!("rubric_version" in m)) m.rubric_version = null;
  if (!("rubric_unverified" in m)) m.rubric_unverified = true;
  // Read once and kept: these are what the build STARTED on, and re-reading them every call
  // would let a mid-build plugin update rewrite history.
  if (m.plugin_version == null || m.rubric_version == null) {
    const root = pluginRoot();
    if (m.plugin_version == null) m.plugin_version = readPluginVersion(root);
    if (m.rubric_version == null) m.rubric_version = readRubricVersion(root);
  }
  if (m.rubric_version != null) m.rubric_unverified = false;

  if (tool.startsWith("mcp__palate__")) {
    const evidence = resultEvidence(result);
    if (evidence === "empty") {
      // Refused or empty. Record it so a broken connection is visible, and do NOT let it feed
      // references_surveyed, inner_pages_viewed or layers_read: the request named a slug, the
      // response never delivered it, and a gate that cannot tell those apart can be satisfied
      // by calls that returned nothing at all.
      // A client that raises BOTH events for one call must not count it twice.
      const seen = p.tool_use_id && m.mcp_failures.some((f) => f && f.tool_use_id === p.tool_use_id);
      if (!seen) m.mcp_failures.push({ tool, args: input, ...(p.tool_use_id ? { tool_use_id: p.tool_use_id } : {}), ts: new Date().toISOString() });
      if (!seen && m.mcp_failures.length === 1) {
        process.stderr.write(
          `[palate] a Palate call (${tool}) returned no content; recorded as a failure, not as grounding.\n`,
        );
      }
      try {
        fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + "\n");
      } catch {
        /* never wedge a build over a manifest write */
      }
      emitQuotaStop(result, "");
      return;
    }

    // The library stamp, first answer wins. A re-seed mid-build must not rewrite what the
    // survey actually read.
    if (tool === "mcp__palate__refs_list_verticals" && m.library == null) {
      const stamp = readLibraryStamp(result);
      if (stamp) {
        m.library = { references: stamp.references, catalogue_stamp: stamp.catalogue_stamp };
        m.library_unverified = false;
        if (stamp.mcp_version && m.mcp_version == null) m.mcp_version = stamp.mcp_version;
      }
    }

    const slugs = new Set();
    collectFromMcpResult(result, slugs);
    // What the library actually ANSWERED WITH, kept apart from what was asked for: a batched read
    // under a shared token budget can return fewer references than it was asked for, and a slug
    // that was requested and never came back was not read. The survey snapshot reads `returned`
    // where it exists and falls back to `slugs` on older entries.
    const returned = [...slugs];
    const content = readContent(result);
    for (const s of slugsRead(input, result)) slugs.add(s);
    const slugList = [...slugs];
    const entry = { tool, args: input, slugs: slugList, returned, ...(content ? { content } : {}), evidence, ts: new Date().toISOString() };
    m.mcp_calls.push(entry);
    // The journal is written FIRST-class, beside the manifest, on the same call. If the manifest
    // write below fails, or the file is later blanked, moved or symlinked away, this line is
    // what proves the survey happened.
    // It carries the mark as well, so a project whose manifest is lost is still known to be Palate's.
    appendJournal(MANIFEST, { ...entry, set_up: true });
    for (const s of slugList) if (!m.references_surveyed.includes(s)) m.references_surveyed.push(s);
    // An inner-page view = looking at a specific inner page screenshot.
    if (tool === "mcp__palate__refs_get_screenshot" && input.page && input.slug) {
      const seen = m.inner_pages_viewed.some((v) => v.slug === input.slug && v.page === input.page);
      if (!seen) m.inner_pages_viewed.push({ slug: input.slug, page: input.page });
    }
    // R2 rich-layer depth signal: record which intent-named refs_get layers the
    // build actually pulled (format:"design" counts as the 'design' layer). And
    // layer:"pages" is the LLM-native inner-page read, so it counts as inner-page
    // coverage the same as viewing an inner-page screenshot.
    if (tool === "mcp__palate__refs_get") {
      const layers = Array.isArray(input.layer) ? input.layer.slice() : (typeof input.layer === "string" ? [input.layer] : []);
      if (input.format === "design") layers.push("design");
      for (const l of layers) if (!m.layers_read.includes(l)) m.layers_read.push(l);
      if (layers.includes("pages")) {
        for (const s of slugList) {
          if (!m.inner_pages_viewed.some((v) => v.slug === s && v.page === "pages")) m.inner_pages_viewed.push({ slug: s, page: "pages" });
        }
      }
    }
  } else if (tool === "Write" || tool === "Edit" || tool === "MultiEdit") {
    const fp = written;
    if (fp) {
      // Only file the write under this build when it landed INSIDE the project, and only when
      // the project was actually detected. `how === "fallback"` means nothing was detected, and
      // filtering on a guess would empty files_written, which is what the Stop hook uses to
      // decide a build happened at all: the gates would go quiet without saying why.
      const abs = path.isAbsolute(fp) ? fp : path.resolve(projectDir, fp);
      const inside =
        ctx.how === "fallback" ||
        abs === projectDir ||
        abs.startsWith(projectDir.endsWith(path.sep) ? projectDir : projectDir + path.sep);
      if (inside) {
        if (!m.files_written.includes(fp)) m.files_written.push(fp);
      } else if (!m.files_written_outside.includes(fp)) {
        m.files_written_outside.push(fp);
      }
    }
  } else {
    return; // not a tool we track
  }

  try {
    fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + "\n");
  } catch {
    /* never wedge a build over a manifest write */
  }

  // sec-49r.20 hard-stop: if THIS palate call was refused for quota, feed the model a
  // forceful STOP directive so it does not keep fanning doomed deep-read calls. Only fires
  // on a real quota_exceeded signal; every other call stays silent (exit 0).
  if (tool.startsWith("mcp__palate__")) emitQuotaStop(result, "");
}

try { main(); } catch (error) {
  // A hook must never wedge a build, whatever a tool result looks like.
  process.stderr.write(`[palate] hook skipped: ${error && error.name ? error.name : "error"}\n`);
}
process.exit(process.exitCode || 0);
