// What the audit means for a site that is already finished. The plugin's rules grow, and a site keeps
// the copy it was made with. So a rule its own copy never had is something to offer, not a reason to
// stop somebody publishing what published yesterday. A site or page nobody can find, and a form that
// sends nothing, stop it whatever its age.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { audit, say, waiting } from './index.mjs';
import { readSite } from './site.mjs';
import { WORDS } from './words.mjs';
import { privateIn } from './secrets.mjs';
import { couldnt } from '../guard.mjs';
import { menuWords, isPlain } from '../drift/built.mjs';

const ADDRESS = new Set(['address_unknown', 'address_mismatch', 'local_address']);
const HARM = new Set(['hidden_from_search', 'home_missing', 'page_forwarded', 'crawler_exclusion_review', 'form_goes_nowhere', 'form_says_sent', 'form_turned_away', 'address_mismatch', 'local_address', 'secret_published', 'settings_published']);
// Something wasn't read, which isn't the same as something being wrong.
const UNREAD = new Set(['check_stopped', 'page_unread', 'facts_unread', 'host_settings_unread', 'redirects_unread']);
const own = (project, name) => path.join(project, '.palate/runtime/live/audit', name);
/** Made with a copy that already asked the audit before publishing, so it was held to it from the start. */
export const heldToIt = project => fs.existsSync(own(project, 'publish.mjs'));

/** The findings, sorted: `stops` it, `newer` than the site, and `unsure`, true when whole-site hiding can't be judged from this build. */
export async function judge(project, { asLive = false, address = null, details = false, until } = {}) {
  const result = await audit(project, { details, until }), held = heldToIt(project), site = await readSite(project);
  // Older sites learn from their host whether they are the real one. Built without that, they hide themselves.
  const launch = fs.existsSync(path.join(project, 'src/launch/environment.mjs'));
  const cannot = code => !held && (asLive ? !address && (ADDRESS.has(code) || (launch && code === 'hidden_from_search')) : ADDRESS.has(code) || code === 'hidden_from_search');
  const menu = site.missing ? new Map() : menuWords({ html: site.keys.get('/')?.html || '' });
  let known = new Set(); const key = item => `${item.code}|${item.page || ''}`;
  if (held) try { known = new Set((await (await import(`${pathToFileURL(own(project, 'index.mjs')).href}?at=${Date.now()}`)).audit(project, { browse: false })).findings.map(key)); } catch { /* its own copy said nothing */ }
  const hides = item => item.code === 'index_exclusion_review' && item.page && !isPlain(item.page) && menu.has(item.page);
  const unread = result.findings.filter(item => UNREAD.has(item.code)), findings = result.findings.filter(item => !cannot(item.code) && !UNREAD.has(item.code)), stops = findings.filter(item => HARM.has(item.code) || item.form || hides(item) || known.has(key(item)));
  const order = Object.keys(WORDS), rank = item => (WORDS[item.code]?.never ? 0 : 1000) + order.indexOf(item.code);
  return { result, stops, newer: findings.filter(item => !stops.includes(item)).sort((a, b) => rank(a) - rank(b)), unsure: findings.length + unread.length < result.findings.length, tell: [...unread.map(item => couldnt(`everything${item.page ? ` on ${item.page}` : ''}. ${WORDS[item.code].wrong}`.replace(/\.$/, ''), "Ask me to look into it once it's up.")), ...(result.tell || [])] };
}

/** Private keys and settings files in what goes online, asked on its own so that nothing else going wrong can hide one. */
export function keysIn(project) {
  // What the host puts online: the pages, not the code a server keeps to itself.
  const client = path.join(project, 'dist/client'), roots = [fs.existsSync(client) ? client : path.join(project, 'dist'), path.join(project, '.vercel/output/static')];
  const all = new Map(roots.flatMap(privateIn).filter(item => item.level !== 'unsure').map(item => [item.detail, item]));
  return [...all.values()].map(({ level, detail }) => ({ code: level === 'private' ? 'secret_published' : 'settings_published', page: null, detail }));
}
export const keyWords = items => `There's a private key or a settings file in the finished site (${[...new Set(items.map(item => item.detail))].slice(0, 4).join('; ')}). Anyone could use it. Take it out, and replace it with the service that issued it, because it can't be trusted now.`;

const listed = (items, result, head) => say({ ...result, left: items, excused: [], notes: [], ok: false, details: true }).replace(/^[^\n]*/, head);
/** `audit` on a finished site that came from an older copy: the same words, with what stops it first. */
export async function auditFinished(project, options) {
  const { result, stops, newer, unsure } = await judge(project, options), parts = [];
  if (!stops.length && !newer.length && !unsure) return { ...result, newer };
  parts.push(stops.length ? listed(stops, result, `This has to be fixed before the site goes live${result.tell?.length ? `, with ${waiting(result.tell.length)}` : ''}.`) : `Nothing here stops this site going live${result.tell?.length ? `, with ${waiting(result.tell.length)}` : ''}.`);
  if (newer.length) parts.push(listed(newer, result, 'Palate checks for more than it did when this site was made. None of these stop it going live. Offer to fix them.'));
  for (const line of result.tell || []) parts.push(`Tell the person: ${line}`);
  if (unsure) parts.push("Couldn't tell from this build whether search engines can find the site. Publishing checks that.");
  for (const note of result.notes) if (!note.startsWith('Tell the person: ')) parts.push(note);
  return { ok: !stops.length, scope: 'audit', origin: result.origin, pages: result.pages, findings: stops, newer, excused: result.excused, notes: result.notes, tell: result.tell, ...(result.questions && { questions: result.questions }), enquiries: result.enquiries, output: parts.join('\n\n') };
}

/** For the owner: one short paragraph. */
export function offer(items) {
  const said = [...new Set(items.map(item => WORDS[item.code]?.wrong).filter(Boolean))]; if (!said.length) return undefined;
  const many = said.length > 1, rest = said.length - 3;
  return `Palate checks for more than it did when your site was made, and it found ${many ? `${said.length} things` : 'something'}. ${said.slice(0, 3).join(' ')}${rest > 0 ? ` There ${rest > 1 ? `are ${rest} smaller ones` : 'is 1 smaller one'} too.` : ''} ${many ? "They don't" : "It doesn't"} stop it going live. Want me to fix ${many ? 'them' : 'it'}?`;
}
export const row = item => `- ${item.code}${item.page ? ` on ${item.page}` : ''}${item.detail ? `: ${item.detail}` : ''}`;
/** For whoever is fixing it: one line for each thing, with the pages it is on. */
export function todo(items) {
  const groups = new Map(); for (const item of items) groups.set(item.code, [...(groups.get(item.code) || []), item]);
  return [...groups].map(([code, all]) => { const where = all.slice(0, 6).map(item => [item.page, item.detail].filter(Boolean).join(': ')).filter(Boolean); return `- ${WORDS[code]?.wrong || code} ${WORDS[code]?.why || ''}${where.length ? `\n  Where: ${where.join('; ')}${all.length > where.length ? `; and ${all.length - where.length} more` : ''}` : ''}`; }).join('\n');
}
