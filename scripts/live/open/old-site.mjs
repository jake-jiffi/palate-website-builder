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
import { outside } from './outside.mjs';

export const LIST = '.palate/old-site.json';
const MOST = 5000, LOOK = 60, EACH = 12000, IN_ALL = 120000, A_PAGE = 3_000_000, A_LIST = 20_000_000;
/** Addresses only a machine asks for, and pictures. A PDF is something people link to. */
const NOISE = /\/(?:wp-(?:admin|json|content|includes|login\.php|cron\.php)|xmlrpc\.php|feed|comments\/feed|cdn-cgi|_next|assets?|static)(?:\/|$)|\.(?:jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|woff2?|ttf|mp4|webm|zip|txt)$/i;
const readList = project => { try { return JSON.parse(fs.readFileSync(path.join(project, LIST), 'utf8')); } catch { return null; } };
const save = (project, list) => { fs.mkdirSync(confined(project, '.palate'), { recursive: true }); atomicJson(confined(project, LIST), list); return list; };
/** One spelling for an old address, with /page/2 read as the page it carries on from. */
const tidy = pathname => { const at = samePage(pathname).replace(/\/page\/\d+$/, ''); return at || '/'; };
/** Some old sites tell their pages apart by a number after the question mark, like /?page_id=12. Anything else there is a search, a tracker or a view. */
const NUMBERED = /^(?:page_?id|p|id|pid|page|pg|view|article|post|product|product_?id|item|item_?id|cat|category|section|content)$/i;
function keyOf(url) {
  const at = tidy(url.pathname), front = at === '/' || /\.(?:php|aspx?|cfm|jsp|cgi)$/i.test(at), said = [...url.searchParams].filter(([name, value]) => NUMBERED.test(name) && value && value.length < 80 && (front || !/^(?:page|pg|p|view)$/i.test(name))).sort(([a], [b]) => a.localeCompare(b));
  return said.length ? `${at}?${said.map(pair => pair.map(encodeURIComponent).join('=')).join('&')}` : at;
}
/** Platforms a business keeps a website on. "static" or "Astro" is only how a site is made, and can be the new one. */
const KEPT_ON = /\b(?:word\s?press|elementor|woo\s?commerce|wix|squarespace|shopify|weebly|webflow|go\s?daddy|joomla|drupal|ghost|hubspot|duda|jimdo|blogger|magento|big\s?commerce|framer|square online|typo3|presta\s?shop|umbraco|kentico|sitecore|craft cms|concrete5|google sites|strikingly|rocketspark|zyro|hostinger)\b/i;
const DENIED = /\b(?:no|not|never|none|without|proposed|planned|maybe|future)\b|n['’]t\b/i, TOLD = /\b(?:old|current|existing|previous)\s+(?:web\s?site|web\s?page|home\s?page)\b|\bold site\b|\b(?:replac\w+|rebuild\w*|redesign\w*)\b[^.]{0,30}\bweb\s?site\b/i;
/** Was there a site before this one? Only when the record says so: its address, a platform people keep a site on, or somebody's own word. When it can't be told, no. */
export function replaces(state) {
  const { platform = '', routes = [], facts = [], identity = [], unresolved = [] } = state?.profile || {}, sure = one => !/proposed|unknown/i.test(one?.status || ''), words = one => (typeof one === 'string' ? one : Object.entries(one || {}).filter(([name, value]) => name !== 'status' && typeof value === 'string').map(([, value]) => value).join('. '));
  if (KEPT_ON.test(platform) && !DENIED.test(platform)) return true;
  if (routes.filter(sure).some(one => /^https?:\/\//i.test(typeof one === 'string' ? one : one?.path || one?.url || one?.value || ''))) return true;
  return [...facts, ...identity, ...unresolved].filter(sure).some(one => words(one).split(/[.!?;]\s+/).some(part => TOLD.test(part) && !DENIED.test(part)));
}

/** One answer, read as it comes and only so far: { ok, status, url, type, text, cut }, or { why } when it couldn't be read. Never throws. */
async function take(get, url, { limit = A_PAGE, time }) {
  const stop = new AbortController(); let timer;
  const late = new Promise(resolve => { timer = setTimeout(() => resolve({ why: 'it took too long to answer' }), Math.max(time, 1)); });
  const work = (async () => {
    const reply = await get(url, { signal: stop.signal }), parts = []; let size = 0, cut = false;
    for await (const part of reply.body || []) { parts.push(Buffer.from(part)); size += part.length; if (size >= limit) { cut = true; break; } }
    return { ok: reply.ok, status: reply.status, url: reply.url || url, type: reply.headers.get('content-type') || '', text: Buffer.concat(parts).toString('utf8'), cut };
  })().catch(error => ({ why: { PRIVATE: 'its address is on a private network, and only a public site can be read', ELSEWHERE: error.message, ADDRESS: error.message, ROUND: error.message }[error.code] || "it didn't answer", code: error.code }));
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); stop.abort(); }
}
/** Reads the old site's own lists of pages, then follows links from its pages for the ones left off them. One page that can't be read costs only its title. */
export async function readOld(address, { get, each = EACH, all: whole = IN_ALL, look = LOOK } = {}) {
  let start; try { start = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`); } catch { fail(`"${address}" isn't a web address.`); }
  if (!/^https?:$/.test(start.protocol) || start.username || start.password) fail(`"${address}" isn't a public web address.`);
  const until = Date.now() + whole, bare = host => host.replace(/^www\./, ''), home = bare(start.hostname), mine = url => /^https?:$/.test(url.protocol) && bare(url.hostname) === home, pages = new Map(), missed = []; let beyond = false, short = false, unlisted = false;
  // Only the site they named is ever asked for anything, whatever its lists and links say.
  get ||= (url, more) => outside(url, { ...more, stay: host => bare(host) === home, bench: process.env.PALATE_STAND_IN ? start.origin : '' });
  const open = async (url, limit) => { const left = until - Date.now(); if (left <= 0) { short = true; return { why: 'there was no time left' }; } if (!URL.canParse(url) || !mine(new URL(url))) return { why: 'it\'s another site' }; const reply = await take(get, url, { limit, time: Math.min(each, left) }); return reply.why || mine(new URL(reply.url)) ? reply : { why: `it sends people on to ${new URL(reply.url).hostname}` }; };
  const put = (key, title) => { if (pages.has(key)) return; if (pages.size >= MOST) { beyond = true; return; } pages.set(key, title); };
  const add = (href, from) => { let url; try { url = new URL(href, from); } catch { return; } if (!mine(url) || NOISE.test(url.pathname)) return; const key = keyOf(url); put(tidy(url.pathname), ''); put(key, ''); };
  const first = await open(start.href); if (!first.ok) return { pages: [], why: first.why || `it answered ${first.status}` };
  add(first.url, start.href);
  const robots = await open(new URL('/robots.txt', start).href, 500_000), declared = robots.ok ? [...robots.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(match => match[1]) : [];
  const maps = declared.length ? declared : ['/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml', '/sitemap-index.xml'].map(name => new URL(name, start).href), opened = new Set(); let mapped = 0;
  while (maps.length && opened.size < 60) {
    const url = maps.shift(); if (opened.has(url)) continue; opened.add(url);
    const reply = await open(url, A_LIST), map = reply.ok && !reply.cut ? readSitemap(reply.text) : { broken: true }; if (map.broken) { if (declared.length || mapped) unlisted = true; continue; }
    if (map.kind === 'index') maps.push(...map.addresses.filter(one => URL.canParse(one))); else for (const one of map.addresses) { add(one, start.href); mapped++; }
  }
  if (maps.length) unlisted = true;
  const walk = async (key, reply) => {
    if (reply.why) { if (!short) missed.push(key); return; }
    if (!reply.ok || !reply.text || !/html/.test(reply.type || 'html')) return;
    // A numbered address that forwards to a proper one is that page, and needs no line of its own.
    const landed = keyOf(new URL(reply.url)); if (key.includes('?') && landed !== key) { pages.delete(key); put(landed, ''); key = landed; } if (!pages.has(key)) return;
    const tree = parse(reply.text), [title] = all(tree, 'title'), [h1] = all(tree, 'h1'); pages.set(key, (words(h1 || { children: [] }) || (title ? words(title).split(/\s+[|–·-]\s+/)[0] : '')).slice(0, 120)); for (const link of all(tree, 'a')) if (link.attrs.href) add(link.attrs.href, new URL(key, start));
  };
  const front = keyOf(new URL(first.url)); await walk(front, first);
  const looked = new Set([front]);
  while (looked.size < look && Date.now() < until) { const next = [...pages.keys()].filter(key => !looked.has(key) && !/\.(?!php|aspx?|cfm|jsp|cgi)\w{2,4}$/.test(key)).slice(0, 4); if (!next.length) break; next.forEach(key => looked.add(key)); await Promise.all(next.map(async key => walk(key, await open(new URL(key, start).href)))); }
  if (Date.now() >= until) short = true;
  return { origin: start.origin, pages: [...pages].map(([from, title]) => ({ from, title })), listed: mapped > 0, more: beyond, missed, short, unlisted, looked: looked.size };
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
    // The part after a question mark never reaches the site's own list of forwards. It's the owner's to know about.
    if (page.from.includes('?')) { Object.assign(page, page.decided === 'drop' ? { to: null, how: 'dropped' } : { to: null, how: 'numbered', like: nearest(page, fresh)?.to || null }); continue; }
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
  return { unread: false, nowhere: list.pages.filter(page => page.how === 'nowhere' || (!page.how && !page.to && !page.from.includes('?'))).map(page => page.from) };
}
export { readList };

const BY_HAND = 'Only the host could send one on. Vercel documents a redirect in vercel.json with "has":[{"type":"query","key":"page_id","value":"12"}], and doesn\'t show it on "/", so try it on a preview and open the old address before telling anybody it works. Netlify documents it for any value of one parameter, not for a set one. Cloudflare Pages can\'t match the part after the question mark.';
/** What the owner can count on from the host they're on. */
const onHost = release => { const said = `${release?.host || ''} ${release?.url || ''}`; return /cloudflare|pages\.dev/i.test(said) ? 'Your host, Cloudflare, can\'t send them on.' : /netlify/i.test(said) ? 'Your host, Netlify, doesn\'t show a way to send each one on.' : /vercel/i.test(said) ? 'Your host, Vercel, may be able to send each one on. Shall I try it?' : 'Some hosts can\'t send them on, so don\'t count on it.'; };
const counted = (list, read = {}) => (list.more ? `more than ${MOST} pages, and I've listed the first ${MOST}` : `${list.pages.length} ${list.pages.length === 1 ? 'page' : 'pages'}`), some = list => `${list.slice(0, 6).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''}`;
/** What the reading couldn't do, so a short list never looks like a whole one. */
const gapsIn = read => [read.missed?.length && `${read.missed.length} ${read.missed.length === 1 ? "page didn't open, so I went by its address" : "pages didn't open, so I went by their addresses"}: ${some(read.missed)}.`, read.unlisted && 'I couldn\'t open all of its own lists of pages, so some may be missing.', read.short && 'It was slow, and I stopped before I\'d opened every page, so some may be missing.'].filter(Boolean);

export async function oldSite(project, input, how = {}) {
  const state = readState(project), given = Object.keys(input).length > 0; let list = readList(project);
  if (typeof input.none === 'string') { if (input.none.trim().split(/\s+/).length < 3) fail('Say why there\'s no old site to keep, in the owner\'s words.'); save(project, { none: input.none.trim(), at: new Date().toISOString() }); return { ok: true, say: ['There\'s no old site to look after.'] }; }
  let read = {}; if (input.url) {
    read = await readOld(String(input.url), how); const before = new Map((list?.pages || []).map(page => [page.from, page]));
    if (!read.pages.length && !input.pages) return { ok: false, say: [`I couldn't read the old site, because ${read.why}.`], next: 'Check the address with the owner. If the old site is gone or shuts tools out, ask for its list of pages (in Google Search Console: Pages, then Export) and run this again with {"url":"...","pages":["/about/","/services/"]}.' };
    list = { url: read.origin || String(input.url), at: new Date().toISOString(), listed: Boolean(read.listed), ...(read.more && { more: true }), pages: read.pages.map(page => ({ ...before.get(page.from), ...page })) };
  }
  if (Array.isArray(input.pages)) { list = { url: input.url || list?.url || '', at: new Date().toISOString(), ...list, pages: list?.pages || [] }; for (const one of input.pages.map(String)) { let from; try { from = keyOf(new URL(one, 'https://old.invalid')); } catch { fail(`"${one}" isn't an address.`); } if (!list.pages.some(page => page.from === from)) list.pages.push({ from, title: '' }); } }
  if (!list?.pages?.length) return { ok: !replaces(state), say: [replaces(state) ? 'This replaces an older site, and nobody has listed its pages yet. People will follow old links and find nothing.' : 'No old site is on record.'], next: 'Find the old address in the brief or ask for it, then run this with {"url":"https://..."}. If there never was one: {"none":"<why, in the owner\'s words>"}.' };
  const at = one => { const key = keyOf(new URL(String(one), 'https://old.invalid')), page = list.pages.find(item => item.from === key); if (!page) fail(`${one} isn't one of the old site's addresses.`); return page; }, fresh = newPages(project);
  for (const [from, to] of Object.entries(input.send || {})) { if (!/^https?:\/\//.test(to) && !fresh.some(page => samePage(page.route) === samePage(to.split('#')[0]))) fail(`${to} isn't a page on the new site, so nothing can be sent there.`); if (at(from).from.includes('?')) fail(`${from} can't be forwarded from the site's own list, which only sees what's before the question mark. ${BY_HAND}`); at(from).decided = to; }
  for (const from of input.drop || []) at(from).decided = 'drop';
  // Before the new pages exist there's nothing to match with, and nothing to ask anybody.
  if (fresh.filter(page => page.route !== '/').length === 0 && !input.send && !input.drop) { save(project, list); return { ok: true, say: [`Your old site has ${counted(list)}. I've kept a list, so their old links can lead to the right place here.`, ...gapsIn(read)], pages: list.pages.map(page => `${page.from}${page.title ? ` (${page.title})` : ''}`), next: 'Read the list: it says what people came to the old site for. Run this again once every page is built, to match them up.' }; }
  if (given || list.pages.some(page => !page.how)) save(project, list); list = forward(project, list);
  const of = how => list.pages.filter(page => page.how === how), row = page => `${page.from}${page.title ? ` (${page.title})` : ''}`, nowhere = of('nowhere'), above = of('above'), count = list.pages.length, numbered = of('numbered'), front = numbered.filter(page => page.from.startsWith('/?')).length;
  let moved = null; try { const { site } = await import('./record.mjs').then(async one => ({ site: await one.readRecord(project) })); const bare = url => new URL(url).hostname.replace(/^www\./, ''); if (site.url && list.url && bare(site.url) !== bare(list.url)) moved = [bare(list.url), bare(site.url)]; } catch { /* no address yet */ }
  return {
    ok: nowhere.length === 0,
    say: [`Your old site has ${counted(list)}. ${[of('same').length && `${of('same').length} kept the same address`, of('near').length + of('chosen').length + above.length && `${of('near').length + of('chosen').length + above.length} now ${of('near').length + of('chosen').length + above.length === 1 ? 'leads' : 'lead'} to the right page here`, of('dropped').length && `${of('dropped').length} you've let go`].filter(Boolean).join(', ')}.`, ...(nowhere.length ? [`${nowhere.length} ${nowhere.length === 1 ? 'has' : 'have'} no match: ${nowhere.slice(0, 8).map(row).join(', ')}${nowhere.length > 8 ? ` and ${nowhere.length - 8} more` : ''}. Which page should ${nowhere.length === 1 ? 'it' : 'each'} lead to, or shall I let ${nowhere.length === 1 ? 'it' : 'them'} go?`] : []),
      ...(numbered.length ? [`${numbered.length} old ${numbered.length === 1 ? 'address ends' : 'addresses end'} in something like ${numbered[0].from.slice(numbered[0].from.indexOf('?'))}, which a page here can't be told apart by. ${front ? `For now ${front === numbered.length ? (front === 1 ? 'it opens' : 'they all open') : `${front} ${front === 1 ? 'opens' : 'open'}`} your home page` : 'For now they lead wherever the rest of their address does'}, not the page people wanted, so I haven't counted ${numbered.length === 1 ? 'it' : 'them'} as kept. ${onHost(state.release)}`] : []), ...gapsIn(read)],
    forwards: list.pages.filter(page => page.to && page.how !== 'same').map(page => `${row(page)} -> ${page.to}${page.how === 'above' ? ' (the page above it: the page itself is gone)' : page.how === 'chosen' ? ' (chosen by hand)' : ''}`),
    nowhere: nowhere.map(row), ...(numbered.length && { byNumber: numbered.map(page => `${row(page)} -> ${page.like || 'no match'}`) }),
    next: [numbered.length && `"byNumber" has the nearest page for each address that ends in a number. ${BY_HAND} Never call one kept until you've opened it on the live site.`, read.looked && count > read.looked && `${read.looked} pages were opened, and the rest matched by their addresses alone. Read those closely.`, !list.listed && count < 5 && 'The old site has no list of its pages, and few links were found. Ask the owner if any are missing, and add them with {"pages":["/..."]}.', nowhere.length && 'Ask the owner about the ones with no match, in one question. Record it: {"send":{"/old/":"/new/"},"drop":["/gone/"]}.', 'Read the forwards yourself and correct any that miss, the same way. Then build the site, because a forward only works in a fresh build.', moved && `The new site has a different address. ${moved[0]} has to point at the new site too, or none of this helps: keep paying for it, and connect both on the host.`].filter(Boolean).join(' '),
  };
}
