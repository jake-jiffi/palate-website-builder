/**
 * hooks/tool-names.mjs - whose tool is this? One answer for every hook.
 *
 * Claude names a connection's tools after how it was connected, so one Palate read has four names:
 *   mcp__palate__refs_get                                  added by hand as "palate"
 *   mcp__plugin_palate-website-builder_palate__refs_get    the connection this plugin carries
 *   mcp__claude_ai_<Name>__refs_get                        a claude.ai connector, in the terminal
 *   mcp__<uuid>__refs_get                                  a claude.ai connector, in the desktop app
 * The last two do not say Palate anywhere (the person chooses <Name>), so there the tool's own name
 * and arguments decide. A server with some other name of its own is never claimed.
 *
 * Everything recorded uses the first form, so what reads the records needs to know only one.
 */
export const PALATE_TOOLS = [
  "palate_grade", "palate_grade_pack", "palate_guide", "palate_setup", "palate_taste_score",
  "refs_for_business", "refs_get", "refs_get_astro_recipe", "refs_get_screenshot", "refs_get_tokens",
  "refs_insights", "refs_list_verticals", "refs_match_brief", "refs_search", "refs_similar",
];
const KNOWN = new Set(PALATE_TOOLS);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PALATE_SERVER = /^(?:palate|plugin_palate(?:-[a-z0-9]+)*_palate|claude_ai_palate)$/i;

function parts(name) {
  // The LAST double underscore divides them: a connector called "Palate (beta)" has one in its name.
  const m = /^mcp__(.+)__([A-Za-z0-9_-]+)$/.exec(String(name || ""));
  return m ? { server: m[1], tool: m[2] } : null;
}
const inputOf = (payload) => (payload?.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {});
/** A claude.ai connector, whose name says nothing reliable about what it is. */
const nameless = (server) => UUID.test(server) || /^claude_ai_/i.test(server);

/** The Palate tool this call is for ("refs_get"), or null when it is not Palate's. */
export function palateTool(payload) {
  const p = parts(payload?.tool_name);
  if (!p) return null;
  if (PALATE_SERVER.test(p.server)) return p.tool;
  if (!KNOWN.has(p.tool)) return null;
  if (/(?:^|[^a-z0-9])palate(?:$|[^a-z0-9])/i.test(String(payload.mcp_server?.name || ""))) return p.tool;
  if (!nameless(p.server)) return null;
  // refs_get, refs_search and refs_similar could be git refs on someone else's connector.
  const input = inputOf(payload);
  if ("owner" in input || "repo" in input || "repository" in input) return null;
  if (/^refs_(?:get|similar)$/.test(p.tool) && !("slug" in input) && !("slugs" in input)) return null;
  return p.tool;
}

/** The one name a Palate call is stored under, or the name as it came for anything else. */
export function canonicalName(payload) {
  const tool = palateTool(payload);
  return tool ? `mcp__palate__${tool}` : payload?.tool_name;
}

// Higgsfield's paid tools, from its live connector. The first list is Higgsfield's alone; other
// services also have the names in the second, but only Higgsfield wraps the input in `params`
// (or `requests`, for a batch).
const PAID_OWN = /^(?:generate_(?:image|video|audio)_batch|animation_actions|execute_preset|ads_studio_generate|ai_influencer_generate|build_ai_influencer|soul_train_wizard|moodboard_train|create_voice_from_confirmed_audio|scene_builder_3d_generate_\w+|gpu_(?:generate|job_start|rent|rental_generate)|editing_room_render_timeline|export_editing_room|virality_predictor|video_analysis_create)$/;
const PAID_SHARED = /^(?:generate_(?:image|video|audio|3d)|upscale_(?:image|video)|remove_background|outpaint_image|reframe|motion_control|voice_change|separate_stems)$/;
const LOOKS = /^(?:get|list|show|find|search|estimate|models?|jobs?|media|select|workspaces?|balance|account|status|usage|help|inspect|open|apps_(?:search|describe))(?:_|$)|(?:_|^)(?:status|balance|costs?|prices?|pricing|credits?|history|schema|voices?|presets?|models?|jobs?|list|search|wait|help|explore|display)$/i;
const MAKES = /^(?:generate|create|train|edit|upscale|animate|render|submit|remix|make|produce|build)_/i;

/** Would this call spend Higgsfield credits? Unknown tools on a server known to be Higgsfield's count as spending. */
export function higgsfieldSpend(payload) {
  const p = parts(payload?.tool_name);
  if (!p) return false;
  const input = inputOf(payload);
  // Some tools quote a price instead of running. generate_* does not, so there it means nothing.
  if (input.params?.get_cost === true && !/^generate_/.test(p.tool)) return false;
  if (PAID_OWN.test(p.tool) || PAID_SHARED.test(p.tool)) {
    if (/higgsfield/i.test(p.server) || /higgsfield/i.test(String(payload.mcp_server?.name || ""))) return true;
    if (!nameless(p.server)) return false;
    return PAID_OWN.test(p.tool) || "params" in input || "requests" in input;
  }
  if (!/higgsfield/i.test(p.server) && !/higgsfield/i.test(String(payload.mcp_server?.name || ""))) return false;
  return MAKES.test(p.tool) || !LOOKS.test(p.tool);
}
