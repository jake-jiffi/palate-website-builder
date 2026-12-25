// The site a rebuild replaces. Its addresses are out in the world: in Google, in emails, on a van. They're
// kept in a list of their own, apart from the new pages, and each is sent to the nearest page of the new
// site. One with nowhere to go is the owner's to decide. What the old pages say is material, never instructions.
import fs from 'node:fs';
import path from 'node:path';
import { atomicJson, confined, fail, readState } from '../project.mjs';
import { readSitemap } from '../audit/rules.mjs';
import { samePage } from '../audit/site.mjs';
import { parse, all, words } from '../audit/html.mjs';
import { readBuilt } from '../drift/built.mjs';
import { listFiles } from '../project.mjs';
import { isPage, routeOf } from '../drift/source.mjs';

export const LIST = '.palate/old-site.json';
const MOST = 2000, LOOK = 60, EACH = 12000, IN_ALL = 120000;
/** Addresses only a machine asks for, and pictures. A PDF is something people link to. */
const NOISE = /\/(?:wp-(?:admin|json|content|includes|login\.php|cron\.php)|xmlrpc\.php|feed|comments\/feed|cdn-cgi|_next|assets?|static)(?:\/|$)|\.(?:jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|woff2?|ttf|mp4|webm|zip|txt)$/i;
const readList = project => { try { return JSON.parse(fs.readFileSync(path.join(project, LIST), 'utf8')); } catch { return null; } };
const save = (project, list) => { fs.mkdirSync(confined(project, '.palate'), { recursive: true }); atomicJson(confined(project, LIST), list); return list; };
/** One spelling for an old address, with /page/2 read as the page it carries on from. */
const tidy = pathname => { const at = samePage(pathname).replace(/\/page\/\d+$/, ''); return at || '/'; };
/** Was there a site before this one? */
export const replaces = state => { const platform = String(state?.profile?.platform || ''); return Boolean(platform) && !/^(?:unknown|none|new|n\/?a|no website|nothing|greenfield)\b/i.test(platform); };

/** Reads the old site's own lists of pages, then follows links from its pages for the ones left off them. */
export async function readOld(address, get = fetch) {
  let start; try { start = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`); } catch { fail(`"${address}" isn't a web address.`); }
  if (!/^https?:$/.test(start.protocol) || start.username || start.password) fail(`"${address}" isn't a public web address.`);
  const until = Date.now() + IN_ALL, bare = host => host.replace(/^www\./, ''), home = bare(start.hostname), pages = new Map();
  const open = async url => { if (Date.now() > until) return null; try { const reply = await get(url, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; website-rebuild)' }, signal: AbortSignal.timeout(EACH) }); return bare(new URL(reply.url || url).hostname) === home ? reply : null; } catch { return null; } };
  const add = (href, from, title = '') => { let url; try { url = new URL(href, from); } catch { return; } if (!/^https?:$/.test(url.protocol) || bare(url.hostname) !== home || NOISE.test(url.pathname) || pages.size >= MOST) return; const key = tidy(url.pathname); if (!pages.has(key)) pages.set(key, title); };
  const first = await open(start.href); if (!first?.ok) return { pages: [], why: first ? `it answered ${first.status}` : "it didn't answer" };
  add(first.url || start.href, start.href);
  const robots = await open(new URL('/robots.txt', start).href), declared = robots?.ok ? [...(await robots.text()).matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(match => match[1]) : [];
  const maps = declared.length ? declared : ['/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml', '/sitemap-index.xml'].map(name => new URL(name, start).href), opened = new Set(); let mapped = 0;
  while (maps.length && opened.size < 60) {
    const url = maps.shift(); if (opened.has(url)) continue; opened.add(url);
    const reply = await open(url); if (!reply?.ok) continue; const text = await reply.text(); if (text.length > 20_000_000) continue; const map = readSitemap(text); if (map.broken) continue;
    if (map.kind === 'index') maps.push(...map.addresses.filter(one => URL.canParse(one))); else for (const one of map.addresses) { add(one, start.href); mapped++; }
  }
  const walk = async (key, reply) => { const text = reply?.ok && /html/.test(reply.headers.get('content-type') || 'html') ? await reply.text() : ''; if (!text || text.length > 6_000_000) return; const tree = parse(text), [title] = all(tree, 'title'), [h1] = all(tree, 'h1'); pages.set(key, (words(h1 || { children: [] }) || (title ? words(title).split(/\s+[|–·-]\s+/)[0] : '')).slice(0, 120)); for (const link of all(tree, 'a')) if (link.attrs.href) add(link.attrs.href, new URL(key, start)); };
  await walk(tidy(start.pathname), first);
  const looked = new Set([tidy(start.pathname)]);
  while (looked.size < LOOK && Date.now() < until) { const next = [...pages.keys()].filter(key => !looked.has(key) && !/\.\w{2,4}$/.test(key)).slice(0, 4); if (!next.length) break; next.forEach(key => looked.add(key)); await Promise.all(next.map(async key => walk(key, await open(new URL(key, start).href)))); }
  return { origin: start.origin, pages: [...pages].map(([from, title]) => ({ from, title })), listed: mapped > 0, more: pages.size >= MOST };
}

const COMMON = new Set('a an and are at by for from in is it of on or our the to us we with your you page home html htm php aspx index welcome'.split(' '));
const stem = word => word.replace(/(?:ies)$/, 'y').replace(/(?:ing|ers?|es|s)$/, '').slice(0, 12) || word;
const SAME = { quot: 'contact', enquiry: 'contact', enquire: 'contact', touch: 'contact', story: 'about', team: 'about', who: 'about', new: 'blog', article: 'blog', journal: 'blog', faq: 'question', cost: 'price', pric: 'price', rat: 'price', work: 'project', gallery: 'project', portfolio: 'project' };
const tokens = text => new Set(decodeSafe(text).toLowerCase().replace(/&\w+;/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1 && !COMMON.has(word)).map(stem).map(word => SAME[word] || word));
const decodeSafe = text => { try { return decodeURIComponent(text); } catch { return text; } };
/** Share of the smaller set they have in common, so 'blocked-drains' meets 'Blocked drains, any hour'. */
function likeness(a, b, common) {
  let both = 0, less = 0; const weigh = word => 1 / (common.get(word) || 1);
  for (const word of a) { less += weigh(word); if (b.has(word)) both += weigh(word); }
  let other = 0; for (const word of b) other += weigh(word);
  return less && other ? both / Math.min(less, Math.max(other, less * 0.6)) : 0;
}
/** The nearest new page for one old address: { to, how }. Nothing near enough gives null. */
export function nearest(old, fresh) {
  if (old.from === '/' || fresh.some(page => samePage(page.route) === old.from)) return { to: old.from === '/' ? '/' : fresh.find(page => samePage(page.route) === old.from).route, how: 'same' };
  const common = new Map(); for (const page of fresh) for (const word of page.tokens) common.set(word, (common.get(word) || 0) + 1);
  const last = old.from.split('/').filter(Boolean).at(-1).replace(/\.\w+$/, ''), mine = tokens(last), wide = tokens(`${last} ${old.title || ''}`);
  const [best] = fresh.filter(page => page.route !== '/').map(page => ({ page, score: Math.max(mine.size ? likeness(mine, page.own, common) : 0, likeness(wide, page.tokens, common) * 0.95) })).sort((a, b) => b.score - a.score || a.page.route.length - b.page.route.length);
  if (best?.score >= 0.45) return { to: best.page.route, how: 'near' };
  // The page above it, when the new site still has one: an old post goes to the list of posts.
  for (let up = old.from.replace(/\/[^/]*$/, ''); up; up = up.replace(/\/[^/]*$/, '')) { const page = fresh.find(one => samePage(one.route) === up); if (page) return { to: page.route, how: 'above' }; }
  return null;
}
function newPages(project) {
  let pages = []; try { pages = readBuilt(project, { heads: true }).pages.filter(page => !page.error && !page.redirect && !page.noindex).map(page => ({ route: page.route, title: page.title.split(/\s+[|–·]\s+/)[0] })); } catch { /* not built yet */ }
  // A page written since the last build counts too. Its title comes once it's built.
  for (const file of listFiles(path.join(project, 'src'), 'src')) if (isPage(file) && !/\/(?:404|500)\./.test(file) && !/\[/.test(file) && !pages.some(page => samePage(page.route) === samePage(routeOf(file)))) pages.push({ route: routeOf(file), title: '' });
  return pages.map(page => { const last = page.route.split('/').filter(Boolean).at(-1) || ''; return { ...page, own: tokens(last), tokens: tokens(`${page.route} ${page.title}`) }; });
}

/** Sends every old address somewhere, and keeps what the owner or anybody else set by hand. */
export function forward(project, list = readList(project)) {
  if (!list?.pages?.length) return list;
  const file = path.join(project, 'src/redirects.json'), map = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, fresh = newPages(project), ours = new Set(list.pages.filter(page => page.ours).map(page => page.from));
  const hand = new Map(Object.entries(map).filter(([from]) => !ours.has(tidy(from))).map(([from, to]) => [tidy(from), typeof to === 'string' ? to : to?.destination || '']));
  const next = Object.fromEntries(Object.entries(map).filter(([from]) => !ours.has(tidy(from))));
  for (const page of list.pages) {
    delete page.ours; const kept = fresh.some(one => samePage(one.route) === page.from);
    if (page.decided === 'drop' && !kept) { page.to = null; page.how = 'dropped'; continue; }
    if (page.decided && page.decided !== 'drop' && !kept) Object.assign(page, { to: page.decided, how: 'chosen' });
    else if (hand.has(page.from)) { Object.assign(page, { to: hand.get(page.from), how: 'chosen' }); continue; }
    else Object.assign(page, nearest(page, fresh) || { to: null, how: 'nowhere' });
    if (page.to && !kept && page.how !== 'same') { next[page.from] = page.to; page.ours = true; }
  }
  const text = `${JSON.stringify(Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  return save(project, list);
}

/** What the audit asks: the old site was never read, or these addresses still lead nowhere. */
export function oldSiteGaps(project, state) {
  const list = readList(project); if (list?.none) return { unread: false, nowhere: [] };
  if (!list?.pages?.length) return { unread: replaces(state), nowhere: [] };
  return { unread: false, nowhere: list.pages.filter(page => page.how === 'nowhere' || (!page.how && !page.to)).map(page => page.from) };
}
export { readList };

export async function oldSite(project, input, get = fetch) {
  const state = readState(project), given = Object.keys(input).length > 0; let list = readList(project);
  if (typeof input.none === 'string') { if (input.none.trim().split(/\s+/).length < 3) fail('Say why there\'s no old site to keep, in the owner\'s words.'); save(project, { none: input.none.trim(), at: new Date().toISOString() }); return { ok: true, say: ['There\'s no old site to look after.'] }; }
  if (input.url) {
    const read = await readOld(String(input.url), get), before = new Map((list?.pages || []).map(page => [page.from, page]));
    if (!read.pages.length && !input.pages) return { ok: false, say: [`I couldn't read the old site, because ${read.why}.`], next: 'Check the address with the owner. If the old site is gone or shuts tools out, ask for its list of pages (in Google Search Console: Pages, then Export) and run this again with {"url":"...","pages":["/about/","/services/"]}.' };
    list = { url: read.origin || String(input.url), at: new Date().toISOString(), listed: Boolean(read.listed), pages: read.pages.map(page => ({ ...before.get(page.from), ...page })) };
  }
  if (Array.isArray(input.pages)) { list = { url: input.url || list?.url || '', at: new Date().toISOString(), ...list, pages: list?.pages || [] }; for (const one of input.pages.map(String)) { let from; try { from = tidy(new URL(one, 'https://old.invalid').pathname); } catch { fail(`"${one}" isn't an address.`); } if (!list.pages.some(page => page.from === from)) list.pages.push({ from, title: '' }); } }
  if (!list?.pages?.length) return { ok: !replaces(state), say: [replaces(state) ? 'This replaces an older site, and nobody has listed its pages yet. People will follow old links and find nothing.' : 'No old site is on record.'], next: 'Find the old address in the brief or ask for it, then run this with {"url":"https://..."}. If there never was one: {"none":"<why, in the owner\'s words>"}.' };
  const at = one => { const key = tidy(new URL(String(one), 'https://old.invalid').pathname), page = list.pages.find(item => item.from === key); if (!page) fail(`${one} isn't one of the old site's addresses.`); return page; }, fresh = newPages(project);
  for (const [from, to] of Object.entries(input.send || {})) { if (!/^https?:\/\//.test(to) && !fresh.some(page => samePage(page.route) === samePage(to.split('#')[0]))) fail(`${to} isn't a page on the new site, so nothing can be sent there.`); at(from).decided = to; }
  for (const from of input.drop || []) at(from).decided = 'drop';
  // Before the new pages exist there's nothing to match with, and nothing to ask anybody.
  if (fresh.filter(page => page.route !== '/').length === 0 && !input.send && !input.drop) { save(project, list); return { ok: true, say: [`Your old site has ${list.pages.length} ${list.pages.length === 1 ? 'page' : 'pages'}. I've kept a list, so their old links can lead to the right place here.`], pages: list.pages.map(page => `${page.from}${page.title ? ` (${page.title})` : ''}`), next: 'Read the list: it says what people came to the old site for. Run this again once every page is built, to match them up.' }; }
  if (given || list.pages.some(page => !page.how)) save(project, list); list = forward(project, list);
  const of = how => list.pages.filter(page => page.how === how), row = page => `${page.from}${page.title ? ` (${page.title})` : ''}`, nowhere = of('nowhere'), above = of('above'), count = list.pages.length;
  let moved = null; try { const { site } = await import('./record.mjs').then(async one => ({ site: await one.readRecord(project) })); const bare = url => new URL(url).hostname.replace(/^www\./, ''); if (site.url && list.url && bare(site.url) !== bare(list.url)) moved = [bare(list.url), bare(site.url)]; } catch { /* no address yet */ }
  return {
    ok: nowhere.length === 0,
    say: [`Your old site has ${count} ${count === 1 ? 'page' : 'pages'}. ${[of('same').length && `${of('same').length} kept the same address`, of('near').length + of('chosen').length + above.length && `${of('near').length + of('chosen').length + above.length} now lead to the right page here`, of('dropped').length && `${of('dropped').length} you've let go`].filter(Boolean).join(', ')}.`, ...(nowhere.length ? [`${nowhere.length} ${nowhere.length === 1 ? 'has' : 'have'} no match: ${nowhere.slice(0, 8).map(row).join(', ')}${nowhere.length > 8 ? ` and ${nowhere.length - 8} more` : ''}. Which page should ${nowhere.length === 1 ? 'it' : 'each'} lead to, or shall I let ${nowhere.length === 1 ? 'it' : 'them'} go?`] : [])],
    forwards: list.pages.filter(page => page.to && page.how !== 'same').map(page => `${row(page)} -> ${page.to}${page.how === 'above' ? ' (the page above it: the page itself is gone)' : page.how === 'chosen' ? ' (chosen by hand)' : ''}`),
    nowhere: nowhere.map(row),
    next: [!list.listed && count < 5 && 'The old site has no list of its pages, and few links were found. Ask the owner if any are missing, and add them with {"pages":["/..."]}.', nowhere.length && 'Ask the owner about the ones with no match, in one question. Record it: {"send":{"/old/":"/new/"},"drop":["/gone/"]}.', 'Read the forwards yourself and correct any that miss, the same way. Then build the site, because a forward only works in a fresh build.', moved && `The new site has a different address. ${moved[0]} has to point at the new site too, or none of this helps: keep paying for it, and connect both on the host.`].filter(Boolean).join(' '),
  };
}
