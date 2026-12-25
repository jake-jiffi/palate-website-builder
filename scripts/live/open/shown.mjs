// What a change did to the finished pages: every line a visitor or a search engine now reads differently.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parse, walk, all } from '../audit/html.mjs';
import { staleBuild, menuWords, labelled, readBuilt } from '../drift/built.mjs';
import { readState } from '../project.mjs';

const root = project => ['dist', 'dist/client'].map(name => path.join(project, name)).find(at => fs.existsSync(path.join(at, 'index.html')));
const BREAKS = new Set('address article aside blockquote body button details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr label legend li main nav ol option p pre section summary table td th tr ul br'.split(' '));
const SILENT = new Set(['script', 'style', 'template', 'noscript', 'svg', 'head']);
const menu = node => { for (let up = node.parent; up; up = up.parent) if (up.tag === 'nav') return true; return false; };
/** Lines a visitor reads, then the ones only search engines and screen readers get. */
export function linesOf(html) {
  const tree = parse(html), out = []; let line = '';
  const end = () => { const said = line.replace(/\s+/g, ' ').trim(); if (said) out.push(said); line = ''; };
  const visit = node => { if (node.text !== undefined) { line += node.text; return; } if (SILENT.has(node.tag)) return; if (/^d[td]$/.test(node.tag)) line += ' '; const breaks = BREAKS.has(node.tag) || (node.tag === 'a' && menu(node)); if (breaks) end(); node.children.forEach(visit); if (breaks) end(); };
  for (const item of all(tree, 'body')) visit(item); end();
  for (const item of walk(tree)) {
    if (item.tag === 'meta' && /^(?:description|og:description)$/.test(item.attrs.name || item.attrs.property || '')) out.push(`The description search engines show: ${item.attrs.content}`);
    if (item.tag === 'title' && item.parent?.tag !== 'svg') out.push(`The page's title: ${item.raw?.trim()}`);
    if (item.attrs.alt) out.push(`A picture's description: ${item.attrs.alt}`);
    if (item.tag === 'a' && /^(?:tel|mailto):/.test(item.attrs.href || '')) out.push(`The link that ${/^tel/.test(item.attrs.href) ? 'dials' : 'emails'} you: ${item.attrs.href.replace(/^\w+:/, '')}`);
    if (item.tag === 'script' && /ld\+json/.test(item.attrs.type || '')) try { facts(JSON.parse(item.raw), ''); } catch { /* the audit says so */ }
  }
  function facts(value, name) {
    if (Array.isArray(value)) { if (value.every(one => typeof one !== 'object')) facts(value.join(', '), name); else for (const one of value) facts(one, name); }
    else if (value && typeof value === 'object') { if (value.validFrom && value.opens) facts(`${value.validFrom} ${value.opens === value.closes ? 'closed' : `${value.opens} to ${value.closes}`}`, 'a day that differs'); else for (const [key, one] of Object.entries(value)) facts(one, key); }
    else if (/^(?:telephone|email|openingHours|price|minPrice|streetAddress|postalCode|addressLocality|name|text|description|a day that differs)$/.test(name)) out.push(`What Google is told (${name.replace('openingHours', 'opening hours').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}): ${value}`);
  }
  return [...new Set(out)];
}
export function readLines(project) {
  const at = root(project), out = new Map(); if (!at) return out;
  for (const name of fs.readdirSync(at, { recursive: true }).map(String)) if (name.endsWith('.html')) { const html = fs.readFileSync(path.join(at, name), 'utf8'); if (!/http-equiv="refresh"/i.test(html)) out.set(`/${name.replace(/(?:^|\/)index\.html$/, '/').replace(/^\//, '')}`, linesOf(html)); }
  if (fs.existsSync(path.join(at, 'llms.txt'))) out.set('answer engines', fs.readFileSync(path.join(at, 'llms.txt'), 'utf8').split('\n').map(line => line.replace(/^[-#>\s]+/, '').trim()).filter(Boolean));
  return out;
}
const said = line => new Set(line.toLowerCase().split(/[^\p{L}\p{N}:]+/u).filter(Boolean));
/** How much of two lines is the same words. What each is about, such as "What Google is told", has to match. */
function alike(a, b) {
  const label = line => /^(?:What Google is told \([^)]*\)|The [^:]{4,40}|A picture's description):/.exec(line)?.[0] || ''; if (label(a) !== label(b)) return 0;
  const x = said(a), y = said(b), both = [...x].filter(word => y.has(word)).length; return both / Math.max(x.size, y.size, 1) + (label(a) ? 0.3 : 0);
}
/** Each difference once, with every page it is on: { pages, was, now }. A line is paired with the one it turned into. */
export function differences(before, after) {
  const seen = new Map(), note = (was, now, page) => { const key = JSON.stringify([was, now]); seen.set(key, [...(seen.get(key) || []), page]); };
  for (const [page, lines] of after) {
    const old = before.get(page) || [], gone = old.filter(line => !lines.includes(line)), fresh = lines.filter(line => !old.includes(line));
    const pairs = gone.flatMap((was, i) => fresh.map((now, j) => ({ i, j, was, now, score: alike(was, now) }))).filter(pair => pair.score >= 0.4).sort((a, b) => b.score - a.score), used = [new Set(), new Set()], matched = new Map();
    for (const { i, j, was } of pairs) if (!used[0].has(i) && !used[1].has(j)) { used[0].add(i); used[1].add(j); matched.set(j, was); }
    gone.forEach((was, i) => { if (!used[0].has(i)) note(was, '', page); }); fresh.forEach((now, j) => note(matched.get(j) || '', now, page));
  }
  return [...seen].map(([key, pages]) => { const [was, now] = JSON.parse(key); return { pages, was, now }; });
}
const canBuild = project => Boolean(root(project)) && fs.existsSync(path.join(project, 'node_modules'));
/** Builds the site again after a change, and says what now reads differently. Null where it can't be built here. */
export function around(project) {
  const ready = canBuild(project), fresh = ready && !staleBuild(project, readState(project).selection?.optionId), before = ready ? readLines(project) : null;
  return () => {
    if (!ready) return null;
    const run = spawnSync('npm', ['run', 'build'], { cwd: project, encoding: 'utf8', timeout: 170000, maxBuffer: 32 * 1024 * 1024 });
    if (run.status !== 0) return { failed: `${run.stderr || ''}\n${run.stdout || ''}`.replace(/\u001b\[[\d;]*m/g, '').split('\n').filter(line => /error|isn't|There's no/i.test(line)).slice(0, 3).join(' ') || 'no reason given' };
    return { shows: differences(before, readLines(project)), others: !fresh };
  };
}
/** What the owner calls each page. */
export function namer(project) {
  let pages = []; try { ({ pages } = readBuilt(project, { heads: true })); } catch { /* not built */ }
  const label = labelled(menuWords(pages.find(page => page.route === '/'))), on = route => { const page = pages.find(one => one.route === (route.endsWith('/') ? route : `${route}/`)); return page ? `the ${label(page)}` : route === 'answer engines' ? 'the summary for answer engines like ChatGPT' : /404/.test(route) ? 'the page-not-found page' : route; };
  const count = pages.filter(page => !page.error && !page.redirect && !/404|500/.test(page.route)).length;
  return routes => (count > 2 && routes.filter(route => route.endsWith('/')).length >= count ? 'every page' : routes.length > 4 ? `${routes.slice(0, 3).map(on).join(', ')} and ${routes.length - 3} more` : routes.map(on).join(', '));
}
export const tell = (project, shows) => { const where = namer(project); return shows.map(({ pages, was, now }) => { const on = where(pages), short = text => (text.length > 170 ? `${text.slice(0, 167)}...` : text); return `${on[0].toUpperCase()}${on.slice(1)}: ${was && now ? `"${short(was)}" is now "${short(now)}"` : now ? `now says "${short(now)}"` : `no longer says "${short(was)}"`}`; }); };
