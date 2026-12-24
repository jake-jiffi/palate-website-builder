/**
 * hooks/tool-names.mjs - whose tool is this? One answer for every hook.
 *
 * Claude names a connection's tools after how it was connected, so one Palate read has four names:
 *   mcp__palate__refs_get                                  added by hand as "palate"
 *   mcp__plugin_palate-website-builder_palate__refs_get    the connection this plugin carries
 *   mcp__claude_ai_<Name>__refs_get                        a claude.ai connector, in the terminal
 *   mcp__<uuid>__refs_get                                  a claude.ai connector, in the desktop app
 * The first two are Palate's by name. The last two can be anybody's: the person chooses <Name>, and a
 * reference manager may well have a refs_get of its own. So there the SERVER has to show it is Palate,
 * by an answer only Palate gives. Once it has, it is remembered, because a refused sign-in or a
 * picture says nothing about who sent it. Nothing is claimed on a tool's name alone.
 *
 * Everything recorded uses the first form, so what reads the records needs to know only one.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { firstLink, isRefusalText } from "./wall-notice.mjs";

export const PALATE_TOOLS = [
  "palate_grade", "palate_grade_pack", "palate_guide", "palate_setup", "palate_taste_score",
  "refs_for_business", "refs_get", "refs_get_astro_recipe", "refs_get_screenshot", "refs_get_tokens",
  "refs_insights", "refs_list_verticals", "refs_match_brief", "refs_search", "refs_similar",
];
const KNOWN = new Set(PALATE_TOOLS);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PALATE_SERVER = /^(?:palate|plugin_palate(?:-website-builder|-beta|-classic)?_palate)$/i;
const PALATE_NAMED = /^(?:claude\.ai )?palate$/i; // the connector's own name, exactly

function parts(name) {
  // The LAST double underscore divides them: a connector called "Palate (beta)" has one in its name.
  const m = /^mcp__(.+)__([A-Za-z0-9_-]+)$/.exec(String(name || ""));
  return m ? { server: m[1], tool: m[2] } : null;
}
const inputOf = (payload) => (payload?.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {});
/** A claude.ai connector, whose name says nothing reliable about what it is. */
const nameless = (server) => UUID.test(server) || /^claude_ai_/i.test(server);

// ---- servers that have shown whose they are, by id. One small file for this computer.
const memory = () => path.join(process.env.HOME || os.homedir(), ".config", "palate", "servers.json");
function remembered() {
  try { const m = JSON.parse(fs.readFileSync(memory(), "utf8")); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; } catch { return {}; }
}
function remember(server, whose) {
  try {
    const file = memory(), all = remembered();
    if (all[server] === whose) return;
    const kept = Object.entries(all).filter(([k]) => k !== server).slice(-49);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const next = `${file}.${process.pid}`;
    fs.writeFileSync(next, JSON.stringify(Object.fromEntries([...kept, [server, whose]])) + "\n", { mode: 0o600 });
    fs.renameSync(next, file);
  } catch { /* it will show itself again */ }
}

/** Every JSON object in an MCP answer, whichever way the client hands it over. */
export function answers(response) {
  const texts = typeof response === "string" ? [response] : (Array.isArray(response) ? response : Array.isArray(response?.content) ? response.content : []).map((b) => b?.text);
  const out = response?.structuredContent && typeof response.structuredContent === "object" ? [response.structuredContent] : [];
  for (const t of texts) if (typeof t === "string" && /^\s*[{[]/.test(t)) { try { const v = JSON.parse(t); if (v && typeof v === "object") out.push(v); } catch { /* prose */ } }
  return out;
}
/** A library record: no other service describes a website with these five together. */
const isRecord = (r) => Boolean(r) && ["slug", "vertical", "subtype", "tier", "essence"].every((k) => typeof r[k] === "string");
function provesPalate(payload) {
  const said = typeof payload.error === "string" ? payload.error : answers(payload.tool_response).length ? "" : [payload.tool_response?.content].flat().map((b) => b?.text).filter((t) => typeof t === "string").join("\n");
  if (said && isRefusalText(said) && firstLink(said)) return true;
  return answers(payload.tool_response).some((v) => (typeof v.catalogue_stamp === "string" && Number.isFinite(Number(v.total)))
    || [v, v.record, ...(Array.isArray(v.results) ? v.results.slice(0, 3) : []), ...(Array.isArray(v.records) ? v.records.slice(0, 3).map((r) => r?.record) : [])].some(isRecord));
}

/** The Palate tool this call is for ("refs_get"), or null when it is not Palate's. */
export function palateTool(payload) {
  const p = parts(payload?.tool_name);
  if (!p) return null;
  if (PALATE_SERVER.test(p.server)) return p.tool;
  if (!KNOWN.has(p.tool)) return null;
  if (/^claude_ai_palate$/i.test(p.server) || PALATE_NAMED.test(String(payload.mcp_server?.name || ""))) return p.tool;
  if (!nameless(p.server)) return null;
  if (remembered()[p.server] === "palate") return p.tool;
  if (!provesPalate(payload)) return null;
  remember(p.server, "palate");
  return p.tool;
}

/** Of the references a call asked for, the ones that came back. A picture names none, so there the ask stands. */
export function slugsRead(input, response) {
  const asked = [input?.slug, ...(Array.isArray(input?.slugs) ? input.slugs : [])].filter((s) => typeof s === "string" && s);
  const all = answers(response); const missing = new Set(all.flatMap((v) => (Array.isArray(v.missing) ? v.missing : [])));
  const back = new Set(all.flatMap((v) => [v.slug, v.record?.slug, ...["records", "tokens"].flatMap((k) => (Array.isArray(v[k]) ? v[k].map((r) => r?.slug ?? r?.record?.slug) : []))]).filter(Boolean));
  return [...new Set(asked)].filter((s) => !missing.has(s) && (!back.size || back.has(s)));
}

/** The one name a Palate call is stored under, or the name as it came for anything else. */
export function canonicalName(payload) {
  const tool = palateTool(payload);
  return tool ? `mcp__palate__${tool}` : payload?.tool_name;
}

// Higgsfield's paid tools, from its live connector. Every one in the first list is Higgsfield's alone,
// so using one says whose the server is, as the free ones in OWN_FREE do. Other services have the names
// in the second list too, but only Higgsfield wraps the input in `params` (or `requests`, for a batch).
const PAID_OWN = /^(?:generate_(?:image|video|audio)_batch|animation_actions|execute_preset|ads_studio_generate|ai_influencer_generate|build_ai_influencer|soul_train_wizard|moodboard_train|create_voice_from_confirmed_audio|scene_builder_3d_generate_\w+|gpu_(?:generate|job_start|rent|rental_generate)|editing_room_render_timeline|export_editing_room|virality_predictor|video_analysis_create)$/;
const PAID_SHARED = /^(?:generate_(?:image|video|audio|3d)|upscale_(?:image|video)|remove_background|outpaint_image|reframe|motion_control|voice_change|separate_stems)$/;
const OWN_FREE = /^(?:models_explore|estimate_(?:image|video|audio)_cost|jobs_wait|job_display|show_generation(?:s|_by_ids)|get_preset(?:s|_instructions)|show_plans_and_credits|media_upload_widget)$/;
const LOOKS = /^(?:get|list|show|find|search|estimate|models?|jobs?|media|select|workspaces?|balance|account|status|usage|help|inspect|open|apps_(?:search|describe))(?:_|$)|(?:_|^)(?:status|balance|costs?|prices?|pricing|credits?|history|schema|voices?|presets?|models?|jobs?|list|search|wait|help|explore|display)$/i;
const MAKES = /^(?:generate|create|train|edit|upscale|animate|render|submit|remix|make|produce|build)_/i;

/**
 * What a call to Higgsfield is: "free", "paid", or "unknown" when the server is Higgsfield's and the
 * tool is one nobody has listed. null when it is somebody else's.
 */
export function higgsfieldCall(payload) {
  const p = parts(payload?.tool_name);
  if (!p) return null;
  const input = inputOf(payload);
  const listed = PAID_OWN.test(p.tool) || PAID_SHARED.test(p.tool);
  let theirs = /higgsfield/i.test(p.server) || /higgsfield/i.test(String(payload.mcp_server?.name || ""));
  if (!theirs && nameless(p.server)) {
    const whose = remembered()[p.server];
    if (whose === "palate") return null;
    const shaped = "params" in input || "requests" in input;
    theirs = whose === "higgsfield" || PAID_OWN.test(p.tool) || OWN_FREE.test(p.tool) || (shaped && (PAID_SHARED.test(p.tool) || /^generate_/.test(p.tool)));
    if (theirs) remember(p.server, "higgsfield");
  }
  if (!theirs) return null;
  // Some tools quote a price instead of running. generate_* does not, so there it means nothing.
  if (input.params?.get_cost === true && !/^generate_/.test(p.tool)) return "free";
  if (listed) return "paid";
  return MAKES.test(p.tool) || !LOOKS.test(p.tool) ? "unknown" : "free";
}
