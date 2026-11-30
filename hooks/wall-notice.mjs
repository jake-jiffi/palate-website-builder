/**
 * hooks/wall-notice.mjs - show the person the upgrade link ITSELF, not through the model.
 *
 * When a deep read is refused, the person cannot see the tool error, and the assistant often
 * withholds a signed link ("buying is your call"). So the plugin writes the line to the person
 * directly, as a hook systemMessage. A refusal inside a subagent raises PostToolUseFailure there,
 * but a subagent's systemMessage is not shown; a Stop hook's is. So the refusal is RECORDED
 * (per session, in the OS temp directory) and the Stop hook shows it once.
 *
 * The link identifies one customer. It is never written into the project, the manifest,
 * .palate/events or any log, and it is only shown when its origin is Palate's own: this text goes
 * straight to a person, so a tampered tool result must not be able to put another URL there.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ORIGINS = ["https://app.palatemcp.com", "https://palatemcp.com"];
const DAY_MS = 86_400_000;

/**
 * Origins a person may be sent to. PALATE_WALL_EXTRA_ORIGINS is a test seam for a local stub, and
 * a repository's own settings can set environment variables for hooks, so it is held to a name
 * nobody can register: an https origin whose hostname ends in ".test" (reserved for testing).
 * Anything else it lists is ignored, however it is spelled.
 */
function extraOrigins() {
  const out = [];
  for (const raw of String(process.env.PALATE_WALL_EXTRA_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)) {
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" && !u.username && !u.password && u.origin === raw.replace(/\/$/, "") &&
          u.hostname.endsWith(".test") && u.hostname.length > ".test".length) out.push(u.origin);
    } catch { /* not a URL */ }
  }
  return out;
}
function allowedOrigins() {
  return [...ORIGINS, ...extraOrigins()];
}

/** The link exactly as received, or null. Never a normalised or rebuilt URL. */
export function acceptLink(link) {
  if (typeof link !== "string" || !link || link.length > 600) return null;
  if (/[\s\u0000-\u001f\u007f<>"'`\\]/.test(link)) return null;
  let u;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  return allowedOrigins().includes(u.origin) ? link : null;
}

/** "US$9 a month for unlimited deep reads", only when the refusal states a price in that plain shape. */
export function priceFrom(text) {
  const m = /\bPro\s+(?:is|costs)\s+(.{1,100}?)(?:\.(?:\s|$)|\n|:)/.exec(String(text || ""));
  if (!m) return null;
  const phrase = m[1].replace(/\s+(?:and|,)\s+cancel.*$/i, "").trim();
  return /^(?:[A-Z]{1,3}\$|[€£])\d{1,4}(?:\.\d{2})?\s*(?:a|per|\/)\s*(?:month|year)(?: for [a-z ]{1,40})?$/i.test(phrase) ? phrase : null;
}

export function noticeText(link, price) {
  return `Palate: you have used this month's free deep reads.${price ? ` Pro is ${price}.` : ""} Upgrade here: ${link}`;
}

function sessionId(raw) {
  const id = String(raw ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
  return id || null;
}
function recordPath(sid) {
  return path.join(os.tmpdir(), `palate-wall-${sid}.json`);
}

/** Is this path something we may trust? A regular file we own, private, not a link, fresh. */
function readable(file) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink()) return false;
  if (typeof process.getuid === "function" && st.uid !== process.getuid()) return false;
  if ((st.mode & 0o077) !== 0) return false;
  if (Date.now() - st.mtimeMs > DAY_MS) return false;
  return true;
}

/**
 * Record a refusal for this session. Returns true only when THIS call created the record, which
 * is the first refusal of the session. An existing record, a symlink or any failure returns
 * false and writes nothing. `shown` marks a link already put in front of the person, so the Stop
 * hook deletes it without showing it a second time.
 */
export function recordWall(rawSession, link, price, shown) {
  const sid = sessionId(rawSession);
  const url = acceptLink(link);
  if (!sid || !url) return false;
  const file = recordPath(sid);
  try {
    // A stale record from a previous day makes way for a fresh one.
    try { if (!readable(file) && !fs.lstatSync(file).isSymbolicLink()) fs.unlinkSync(file); } catch { /* absent */ }
    const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    try { fs.writeFileSync(fd, JSON.stringify({ v: 1, url, price: price || null, shown: Boolean(shown) })); } finally { fs.closeSync(fd); }
    return true;
  } catch {
    return false;
  }
}

/** The line to show for this session, once. The record is deleted whether or not it is shown. */
export function takeWall(rawSession) {
  const sid = sessionId(rawSession);
  if (!sid) return null;
  const file = recordPath(sid);
  try {
    if (!readable(file)) {
      // Never follow or delete through a link; remove only our own expired or unsafe plain file.
      try { if (fs.lstatSync(file).isFile()) fs.unlinkSync(file); } catch { /* nothing */ }
      return null;
    }
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let rec;
    try { rec = JSON.parse(fs.readFileSync(fd, "utf8")); } finally { fs.closeSync(fd); }
    fs.unlinkSync(file);
    if (!rec || rec.shown) return null;
    const url = acceptLink(rec.url);
    return url ? noticeText(url, typeof rec.price === "string" && priceFrom(`Pro is ${rec.price}.`) ? rec.price : null) : null;
  } catch {
    return null;
  }
}
