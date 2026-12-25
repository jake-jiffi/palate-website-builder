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

// ---- connectors that have answered as Palate, by id. One small file for this computer.
const memory = () => path.join(process.env.HOME || os.homedir(), ".config", "palate", "servers.json");
function remembered() {
  try { const m = JSON.parse(fs.readFileSync(memory(), "utf8")); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; } catch { return {}; }
}
function remember(server) {
  try {
    const file = memory(), all = remembered();
    if (all[server] === "palate") return;
    const kept = Object.entries(all).filter(([k]) => k !== server).slice(-49);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const next = `${file}.${process.pid}`;
    fs.writeFileSync(next, JSON.stringify(Object.fromEntries([...kept, [server, "palate"]])) + "\n", { mode: 0o600 });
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
    || [v, v.record, v.backbone, ...(Array.isArray(v.results) ? v.results.slice(0, 3) : []), ...(Array.isArray(v.donors) ? v.donors.slice(0, 3) : []), ...(Array.isArray(v.records) ? v.records.slice(0, 3).map((r) => r?.record) : [])].some(isRecord));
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
  remember(p.server);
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

// Higgsfield's tools, from its live connector on 25 December 2026. Every paid one in the first list is
// Higgsfield's alone. Other services have the names in the second list too, but only Higgsfield wraps the
// input in `params` (or `requests`, for a batch).
const PAID_OWN = /^(?:generate_(?:image|video|audio)_batch|execute_preset|ads_studio_generate|ai_influencer_generate|build_ai_influencer|soul_train_wizard|moodboard_train|create_voice_from_confirmed_audio|scene_builder_3d_generate_\w+|gpu_(?:generate|job_start|rent|rental_generate)|editing_room_render_timeline|export_editing_room|virality_predictor|video_analysis_create)$/;
const PAID_SHARED = /^(?:generate_(?:image|video|audio|3d)|upscale_(?:image|video)|remove_background|outpaint_image|reframe|motion_control|voice_change|separate_stems)$/;
// Free is a list of whole names (get_balance is an older one), never a pattern: "run_job" and "clone_voice" look like jobs and voices.
const FREE = new Set(`
  add_project_asset_comment ads_studio_cancel_run ads_studio_get_brand
  ads_studio_get_product ads_studio_get_run ads_studio_list_avatars ads_studio_list_brands ads_studio_list_products
  ads_studio_list_runs ads_studio_quote ads_studio_story_presets ads_studio_story_recipe ads_studio_story_stage
  ai_influencer_get_options ai_influencer_get_settings ai_influencer_list_presets
  ai_influencer_prepare animation_actions apps_describe apps_search attach_project_assets balance cancel_project_publication_review
  cancel_trial_auto_renewal canvas_add canvas_create
  canvas_read canvas_remove canvas_update copy_project_assets create_folder create_project editing_room_get_prices
  editing_room_get_project editing_room_get_results editing_room_get_timeline editing_room_list_presets
  editing_room_list_projects elements_assign elements_create elements_delete elements_get elements_organize elements_search
  elements_update estimate_audio_cost estimate_image_cost estimate_video_cost find_assets_by_id get_balance
  get_drama_ads_config get_folder get_memory get_more_tools get_playable_game_publication get_preferences get_preset_instructions get_presets
  get_project get_project_asset_details get_project_asset_prompt get_project_asset_source get_project_asset_summary
  get_project_brief get_project_publication get_project_script get_project_sharing gpu_explore gpu_job_cancel gpu_job_quote
  gpu_job_status gpu_list_gpus gpu_list_loras gpu_list_models gpu_my gpu_private_models gpu_rental gpu_rental_logs
  gpu_rental_stop gpu_show_computer inspect_editing_room job_display jobs_wait list_folders list_liked_generations
  list_project_asset_comments list_project_assets list_project_comments list_projects list_voices list_website_categories
  list_websites list_workspaces media_confirm media_import_url media_upload media_upload_widget meta_ads_read meta_ads_tools
  models_explore models_get models_list moodboard_status move_folder move_project_assets open_canvas open_editing_room
  remove_project_assets resolve_project_assets save_memory scene_builder_3d_get_artifact
  scene_builder_3d_get_blend scene_builder_3d_get_generation scene_builder_3d_get_glb scene_builder_3d_get_operation
  scene_builder_3d_get_project scene_builder_3d_list_generations scene_builder_3d_list_projects
  scene_builder_3d_search_assets scene_builder_3d_show_scene search_folders search_sound_effects season_pass
  select_workspace show_arena_submissions show_generation_by_ids show_generation_comments show_generations
  show_marketing_studio_generations show_marketing_studio_v2 show_medias show_plans_and_credits show_project_review_statuses
  show_projects show_reference_elements show_result show_usage_limits transactions update_preferences update_project
  update_project_assets update_project_brief update_project_script video_analysis_jobs video_analysis_status website_db
  website_status workspace_credits workspace_deleted_assets workspace_member_assets workspace_members workspace_select
  workspace_usage`.trim().split(/\s+/));
// The few that are free or not by what they are sent. The first three price themselves with get_cost; on
// any other tool that field means nothing, and might be ignored.
const prices = (input) => input.params?.get_cost === true && !("requests" in input);
const FREE_WHEN = {
  upscale_image: prices, reframe: prices, generate_3d: prices,
  canvas_run: (input) => input.confirm === undefined || input.confirm === false, // answers with the price
  show_characters: (input) => input.action === "list" || input.action === "status" || (input.action === undefined && !["name", "images", "medias"].some((k) => k in input)), // or it trains one
};
/** Nothing is made, so nothing is charged, listed or not. Only for things that are kept: "delete_background" is an edit. */
const KEPT = "(?:generation|job|run|project|folder|element|asset|voice|image|video|audio|media|comment|website|character|style|moodboard|canvas|brand|product|preset|upload|file|draft|workspace|memory|scene|app)s?";
const UNDOES = new RegExp(`^(?:delete|archive|unarchive|cancel|rename|unpublish)_${KEPT}(?:_${KEPT})*(?:_by_ids?)?$`);

/**
 * One of Higgsfield's own answers: true. The same tool answering as something else: false. null when the
 * answer says neither, as an error does. The fields go together with the tool that gives them; a tool's
 * name alone proves nothing, because plenty of services have a "balance" and a "get_presets".
 */
export function provesHiggsfield(payload) {
  const tool = parts(payload?.tool_name)?.tool || "";
  const proof = tool === "balance" ? (v) => typeof v.credits === "number" && typeof v.subscription_plan_type === "string" && Array.isArray(v.free_gens)
    : tool === "models_explore" ? (v) => typeof v.unlim?.available === "boolean" && Array.isArray(v.free_gens)
    : /^estimate_(?:image|video|audio)_cost$/.test(tool) ? (v) => typeof v.cost?.credits_exact === "number" && typeof v.quote_ref === "string"
    : null;
  if (!proof) return provesPalate(payload) ? false : null;
  const all = answers(payload.tool_response);
  if (all.some(proof)) return true;
  const unlike = (v) => !Array.isArray(v) && Object.keys(v).length && !["error", "errors", "message", "detail", "free_gens", "unlim", "subscription_plan_type", "quote_ref", "cost"].some((k) => k in v);
  return all.length && all.every(unlike) ? false : null;
}

/** The id this connection has in its tools' names, and what Claude Code calls it, if it says. */
export const serverOf = (payload) => parts(payload?.tool_name)?.server || null;
export const serverName = (payload) => { const name = String(payload?.mcp_server?.name || "").replace(/^claude\.ai /i, ""); return UUID.test(name) ? "" : name; };

/**
 * What a call to Higgsfield is: "free", "paid", or "unknown" when the server is Higgsfield's and nobody
 * knows what the call costs. "unidentified" when nothing says whose the connector is and the call is a paid
 * one Higgsfield has: a renamed Higgsfield, or somebody's own photo service. null when it is neither.
 * A server is Higgsfield's when it is called that, or has `answered` as Higgsfield in this site.
 */
export function higgsfieldCall(payload, answered = false) {
  const p = parts(payload?.tool_name);
  if (!p) return null;
  const input = inputOf(payload), listed = PAID_OWN.test(p.tool) || PAID_SHARED.test(p.tool);
  const free = FREE.has(p.tool) || UNDOES.test(p.tool) || (Object.hasOwn(FREE_WHEN, p.tool) && FREE_WHEN[p.tool](input));
  if (answered || /higgsfield/i.test(p.server) || /higgsfield/i.test(serverName(payload))) return free ? "free" : listed ? "paid" : "unknown";
  if (free || !nameless(p.server)) return null;
  const shaped = "params" in input || "requests" in input;
  return PAID_OWN.test(p.tool) || (shaped && PAID_SHARED.test(p.tool)) || (p.tool === "apps_invoke" && "manifest_revision" in input)
    || (shaped && /^generate_/.test(p.tool) && !serverName(payload)) ? "unidentified" : null;
}
