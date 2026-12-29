// The site a rebuild replaces. Its addresses are out in the world: in Google, in emails, on a van. They're
// kept in a list of their own, apart from the new pages, and each is sent to the nearest page of the new
// site. One with nowhere to go is the owner's to decide. What the old pages say is material, never instructions.
import fs from 'node:fs';
import path from 'node:path';
import { atomicJson, confined, fail, readState } from '../project.mjs';
import { allowed, readSitemap } from '../audit/rules.mjs';
import { samePage } from '../audit/site.mjs';
import { parse, all, decode, words } from '../audit/html.mjs';
import { readBuilt } from '../drift/built.mjs';
import { listFiles } from '../project.mjs';
import { isPage, routeOf } from '../drift/source.mjs';
import { outside } from './outside.mjs';
import { flat, isOrder, quoted } from './old-page.mjs';
import { phoneKey, phonesIn } from './old-facts.mjs';
import { collector, whose } from './old-collect.mjs';
import { fillsIn, looksEmpty, oldBrowser } from './old-browser.mjs';
import { carried, report, settle } from './old-check.mjs';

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

// Node reads the old Windows alphabet as if these 32 places in it were empty. They hold the dashes and curly quotes.
const CURLY = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
/** A page's words in the alphabet it was saved in. An old one is often not UTF-8, and says so. */
function written(data, type) { const named = /charset\s*=\s*["']?([\w-]+)/i.exec(type)?.[1] || /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(data.toString('latin1', 0, 3000))?.[1] || 'utf-8'; try { const text = new TextDecoder(named).decode(data); return /^(?:windows-1252|cp1252|iso-?8859-1|latin-?1|us-ascii|ascii)$/i.test(named) ? text.replace(/[\u0080-\u009f]/g, one => CURLY[one.charCodeAt(0) - 128]) : text; } catch { return data.toString('utf8'); } }
/** It's asking whether a person is there. That's for a person to answer, so the reading stops at it. */
const CHECKING = /<title>\s*(?:just a moment|attention required|access denied|are you (?:a )?(?:human|robot)|verify(?:ing)? (?:that )?you are (?:a )?human|security check(?:\s*(?:<|[|–-]|required))|checking (?:your browser|if the site)|one moment, please|ddos-guard|pardon our interruption|robot check|human verification)/i, MARKS = /\bcf-chl-|cf-browser-verification|_Incapsula_Resource|px-captcha|sucuri_cloudproxy_js|\/sgcaptcha\//i, BOX = /\b(?:h-captcha|g-recaptcha|cf-turnstile)\b|hcaptcha\.com\/1\/api|recaptcha\/(?:api|enterprise)\.js/i;
const lengthOf = html => html.replace(/<(script|style|noscript|title)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(word => /\p{L}{2}/u.test(word)).length;
/** A page that only asks who's there. One with real words on it, or a form with a box like that in it, is a page. */
const guards = html => MARKS.test(html.slice(0, 20000)) || (CHECKING.test(html.slice(0, 20000)) && lengthOf(html) < 120) || (BOX.test(html) && lengthOf(html) < 40 && !/<textarea|type=["']?(?:email|tel)/i.test(html));
/** Where a page that only sends people on leads, or null. */
const sendsOn = reply => { const [, on] = /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url\s*=\s*['"]?([^"'>\s]+)/i.exec(reply.text) || []; return on && lengthOf(reply.text) < 60 && URL.canParse(decode(on), reply.url) ? new URL(decode(on), reply.url) : null; };
/** A page that's only a box for a password. */
const locked = html => /<input[^>]+type=["']?password/i.test(html) && lengthOf(html) < 60 && !/<textarea/i.test(html);
/** Pages every site has, so an address like this is one page of a site and not somebody's own corner of a shared one. */
const INNER = /^\/(?:(?:(?:our|the|my)-)?(?:services?|team|story|work|prices?)|about(?:-(?:us|me))?|contact(?:-(?:us|me))?|home|pricing|rates|faqs?|gallery|portfolio|projects|blog|news|testimonials|reviews|menu|shop|products|book(?:ings?|-now)?|areas|privacy(?:-policy)?|terms|solutions|treatments|classes)(?:\.\w{2,5})?\/?$/i;
const USUAL = new Set('home about us me our the my we do what who are is services service work story team prices price pricing rates contact get in touch faq faqs questions gallery portfolio projects blog news testimonials reviews menu shop products book booking bookings online now areas privacy policy terms solutions treatments classes and of for to a an page welcome'.split(' '));
/** Is an inner page plainly part of the site this front page belongs to? It has to carry that site's name, name nobody else, and give no way to reach anybody else. */
function sameSite(html, front, given) {
  const page = one => { const tree = parse(one), meta = all(tree, 'meta').find(item => /og:site_name/i.test(item.attrs.property || ''))?.attrs.content || '', said = text => flat(text).toLowerCase(), title = words(all(tree, 'title')[0] || { children: [] }).split(/\s+[|–—·-]\s+/).map(said).filter(Boolean); return { title, all: ` ${said([words(all(tree, 'body')[0] || tree), ...title, meta, ...all(tree, 'img').map(item => item.attrs.alt || '')].join(' '))} `, names: [...title, said(meta), ...all(tree, 'h1').map(item => said(words(item)))].filter(name => name && name.split(/[^\p{L}\p{N}]+/u).some(word => word && !USUAL.has(word))) }; };
  const [here, home] = [page(html), page(front)], names = home.names.filter(name => name.length < 60 && here.all.includes(name)); if (!names.length) return false; const known = new Set([...USUAL, ...names.join(' ').split(/[^\p{L}\p{N}]+/u), ...given.split(/[^\p{L}\p{N}]+/u)]);
  if (here.title.some(part => part.split(/[^\p{L}\p{N}]+/u).some(word => word && !known.has(word)))) return false; const [mine, theirs] = [contactsOf(html), contactsOf(front)]; return [...mine].every(one => theirs.has(one)) || (!theirs.size && /^\/contact/i.test(given));
}
/** Ways to reach somebody, as a page gives them. */
const contactsOf = html => new Set([...html.matchAll(/(?:href=["']?)(tel|mailto):([^"'?>\s]+)/gi)].map(([, kind, value]) => (/tel/i.test(kind) ? phoneKey(decodeSafe(value)) : decodeSafe(value).toLowerCase())).concat(phonesIn(html.replace(/<[^>]+>/g, ' ')).map(one => one.key)));
const pathsIn = html => new Set(all(parse(html), 'a').map(link => { try { const url = new URL(link.attrs.href || '#', 'https://own.invalid'); return url.hash ? '' : url.pathname.replace(/(.)\/+$/, '$1'); } catch { return ''; } }));
const HUMAN = 'it asks visitors to prove they\'re human, and that isn\'t mine to get round';
/** One answer, read as it comes and only so far: { ok, status, url, type, text, cut }, or { why } when it couldn't be read. Never throws. */
async function take(get, url, { limit = A_PAGE, time, raw = false }) {
  const stop = new AbortController(); let timer;
  const late = new Promise(resolve => { timer = setTimeout(() => resolve({ why: 'it took too long to answer' }), Math.max(time, 1)); });
  const work = (async () => {
    const reply = await get(url, { signal: stop.signal }), parts = []; let size = 0, cut = false;
    for await (const part of reply.body || []) { parts.push(Buffer.from(part)); size += part.length; if (size >= limit) { cut = true; break; } }
    return { ok: reply.ok, status: reply.status, url: reply.url || url, type: reply.headers.get('content-type') || '', ...(raw ? { data: Buffer.concat(parts) } : { text: written(Buffer.concat(parts), reply.headers.get('content-type') || '') }), cut };
  })().catch(error => ({ why: { PRIVATE: 'its address is on a private network, and only a public site can be read', ELSEWHERE: error.message, ADDRESS: error.message, ROUND: error.message }[error.code] || "it didn't answer", code: error.code }));
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); stop.abort(); }
}
const BUILDER = /^(?:wix|wixsite|squarespace|webflow|wordpress|weebly|godaddysites|github)\.(?:com|io|org)$|^sites\.google\.com$/;
/** Where one site ends on an address it shares: { base } is its own folder, and '' is the whole host. { builder } is the company's own site, and nobody's to rebuild. */
export function homeOf(url) {
  const host = url.hostname.replace(/^www\./, ''), parts = url.pathname.split('/').filter(Boolean); if (/\.\w{2,5}$/.test(parts.at(-1) || '')) parts.pop(); const first = count => (parts.length >= count ? { base: `/${parts.slice(0, count).join('/')}` } : { builder: true });
  if (host === 'sites.google.com') return first(parts[0] === 'a' ? 3 : 2); if (host === 'wix.com') return first(Math.max(1, parts.length)); if (/\.wixsite\.com$/.test(host)) return first(1); if (/\.github\.io$/.test(host)) return { base: parts.length ? `/${parts[0]}` : '' };
  return BUILDER.test(host) ? { builder: true } : { base: '' };
}
/** Reads the old site's own lists of pages, then follows links from its pages for the ones left off them. One page that can't be read costs only its title. */
export async function readOld(address, { get, each = EACH, all: whole = IN_ALL, look = LOOK, see, render, shelf, yours = false, pause = 0, bounds = {} } = {}) {
  const all_ = /\/\*$/.test(address); address = String(address).replace(/\/\*$/, ''); let start; try { start = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`); } catch { fail(`"${address}" isn't a web address.`); }
  if (!/^https?:$/.test(start.protocol) || start.username || start.password) fail(`"${address}" isn't a public web address.`);
  const own = homeOf(start); if (own.builder) return { pages: [], builder: true, why: `${start.hostname}${start.pathname} belongs to the company that hosts it. The site's own address has its name in it` };
  const until = Date.now() + whole, bare = host => host.replace(/^www\./, ''), home = bare(start.hostname), mine = url => /^https?:$/.test(url.protocol) && bare(url.hostname) === home, pages = new Map(), missed = [], shut = [], barred = [], away = [], front_ = new Set(); let rules = '', turned = 0, beyond = false, short = false, unlisted = false;
  // Only the site they named is ever asked for anything, whatever its lists and links say.
  const bench = process.env.PALATE_STAND_IN ? start.origin : ''; get ||= (url, more) => outside(url, { ...more, bench });
  // Some sites live in a folder of a shared address, like name.wixsite.com/shop. The neighbours aren't theirs, and neither is what's above. A host's robots.txt is only ever kept at the top, so it's the one thing asked for there.
  let { base } = own, only = null; const bareOf = pathname => pathname.replace(/(.)\/+$/, '$1'), given = bareOf(start.pathname); if (!base && all_ && given !== '/') base = given; const certain = base || given === '/' || /^\/index\.\w+$/.test(given);
  // Nobody can tell from outside where one site ends on an address it may share. Without somebody's word for it, one page is all there is.
  if (!certain) only = new Set([given]); let below = !certain; const within = pathname => (only ? only.has(bareOf(pathname)) || (below && pathname.startsWith(`${given}/`)) : !base || pathname === base || pathname.startsWith(`${base}/`)), stay = (host, url) => mine(url) && (within(url.pathname) || url.pathname === '/robots.txt'); bounds.own = url => stay('', url);
  const open = async (url, limit) => {
    const left = until - Date.now(); if (left <= 0) { short = true; return { why: 'there was no time left' }; } if (!URL.canParse(url) || !stay('', new URL(url))) return { why: 'it\'s another site' }; const kept = shelf?.get(url); if (kept) return kept;
    let reply = await take((at, more) => get(at, { ...more, stay }), url, { limit, time: Math.min(each, left) }); if (reply.why) return reply; if (!stay('', new URL(reply.url))) return { why: `it sends people on to ${new URL(reply.url).hostname}`, code: 'ELSEWHERE' };
    if (guards(reply.text)) reply = { ...reply, ok: false, status: 403, guarded: true }; else if (reply.ok && locked(reply.text)) reply = { ...reply, ok: false, status: 401 }; if (reply.ok) shelf?.put(url, reply); return reply;
  };
  const put = (key, title) => { if (pages.has(key)) return; if (pages.size >= MOST) { beyond = true; return; } pages.set(key, title); };
  // Asked for the way the site writes it, so nothing is forwarded first and its robots.txt is read right.
  const real = new Map(), at = key => real.get(key) || new URL(key, start).href;
  const add = (href, from) => { let url; try { url = new URL(href, from); } catch { return; } if (!mine(url) || !within(url.pathname) || NOISE.test(url.pathname)) return; const key = keyOf(url); if (!real.has(key) && !url.search && !/\/page\/\d+\/?$/.test(url.pathname)) real.set(key, `${start.origin}${url.pathname}`); put(tidy(url.pathname), ''); put(key, ''); };
  const robots = await open(new URL('/robots.txt', start).href, 500_000); if (robots.ok && !yours) rules = robots.text; const may = url => !rules || allowed(rules, 'website-rebuild', `${url.pathname}${url.search}`);
  if (!may(start)) return { pages: [], why: 'its robots.txt asks readers to stay away. If it\'s the owner\'s own site, add "owner" with what they said' };
  let first = await open(start.href); if (!first.ok) return { pages: [], why: first.guarded ? HUMAN : first.status === 401 ? 'it asks for a password' : first.why || `it answered ${first.status}` };
  for (let hop = 0, to; hop < 4 && (to = sendsOn(first)); hop++) { if (!stay('', to)) return { pages: [], why: `it sends people on to ${to.hostname}${to.hostname === start.hostname ? to.pathname : ''}` }; if (to.href === first.url) break; first = await open(to.href); if (!first.ok) return { pages: [], why: first.why || `it answered ${first.status}` }; }
  let swapped = '';
  if (only) {
    below = false; const landed = bareOf(new URL(first.url).pathname); only.add(landed);
    // An ordinary inner page of an ordinary site: it leads to the front page, the front page leads to it, and nothing says they're two businesses.
    if (INNER.test(given) && pathsIn(first.text).has('/')) { only.add('/'); const front = await open(new URL('/', first.url).href), back = front.ok && [...pathsIn(front.text)].some(at => at === given || at === landed); if (back && sameSite(first.text, front.text, given)) { swapped = given; only = null; first = front; start = new URL('/', first.url); } else only.delete('/'); }
  }
  // It answered at its proper address, with www or https or without. Asked for there from now on, nothing is forwarded.
  start = new URL(only ? new URL(first.url).pathname : start.pathname, new URL(first.url).origin); add(first.url, start.href);
  const declared = robots.ok ? [...robots.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(match => match[1]) : [];
  // A shared address lists everybody's pages, so there only its own list is asked for.
  const maps = only ? [] : base ? [...declared.filter(url => url.includes(`${base}/`)), `${start.origin}${base}/sitemap.xml`] : declared.length ? declared : ['/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml', '/sitemap-index.xml'].map(name => new URL(name, start).href), opened = new Set(); let mapped = 0;
  while (maps.length && opened.size < 60) {
    const url = maps.shift(); if (opened.has(url)) continue; opened.add(url);
    const reply = await open(url, A_LIST), map = reply.ok && !reply.cut ? readSitemap(reply.text) : { broken: true }; if (map.broken) { if (declared.length || mapped) unlisted = true; continue; }
    if (map.kind === 'index') maps.push(...map.addresses.filter(one => URL.canParse(one))); else for (const one of map.addresses) { add(one, start.href); mapped++; }
  }
  if (maps.length) unlisted = true;
  // One broken past reading costs only itself.
  const walk = async (key, reply) => { try { await into(key, reply); } catch { missed.push(key); } }, into = async (key, reply) => {
    if (reply.code === 'ELSEWHERE') { away.push({ from: key, to: reply.why.replace(/^.* on to /, '') }); return; } if (reply.why) { if (!short) missed.push(key); return; } if ([401, 403, 429, 503].includes(reply.status)) { shut.push({ from: key, status: reply.status }); turned = reply.status === 429 ? 99 : turned + 1; return; } turned = 0;
    if (!reply.ok || !reply.text || !/html/.test(reply.type || 'html')) return;
    // A numbered address that forwards to a proper one is that page, and needs no line of its own.
    const landed = keyOf(new URL(reply.url)); if (key.includes('?') && landed !== key) { pages.delete(key); put(landed, ''); key = landed; } if (!pages.has(key)) return;
    // One that sends people on by itself has nothing of its own to say.
    const to = sendsOn(reply); if (to) { if (!stay('', to)) { away.push({ from: key, to: `${to.hostname}${to.hostname === start.hostname ? to.pathname : ''}` }); return; } if (keyOf(to) !== key) { add(to.href, reply.url); return; } }
    if (render) reply = await render(new URL(key, reply.url).href, reply) || reply; see?.(key, reply);
    const tree = parse(reply.text), [title] = all(tree, 'title'), [h1] = all(tree, 'h1'); const named = [flat(words(h1 || { children: [] })), flat(title ? words(title).split(/\s+[|–·-]\s+/)[0] : '')].find(one => one && !isOrder(one)) || ''; pages.set(key, named.slice(0, 120)); if (key === front) for (const link of all(tree, 'a')) if (URL.canParse(link.attrs.href || '', reply.url)) front_.add(keyOf(new URL(link.attrs.href, reply.url))); for (const link of all(tree, 'a')) if (link.attrs.href) add(link.attrs.href, new URL(key, start));
  };
  const front = keyOf(new URL(first.url)); await walk(front, first);
  const looked = new Set([front]);
  // When only some can be read, it's the ones a visitor is shown first. Old posts and lists of posts come last.
  const rank = key => (front_.has(key) ? 0 : 1) + key.split('/').length / 10 + (/\/(?:tag|category|author|page)\/|\/20\d\d\//.test(key) ? 9 : /^\/(?:blog|news|journal|posts?|articles?)\//.test(key) ? 5 : 0);
  while (looked.size < look && Date.now() < until && turned < 4) { let next = [...pages.keys()].filter(key => !looked.has(key) && !/\.(?!php|aspx?|cfm|jsp|cgi)\w{2,4}$/.test(key)); if (see) next.sort((a, b) => rank(a) - rank(b)); next = next.filter(key => { if (may(new URL(at(key)))) return true; barred.push(key); looked.add(key); return false; }).slice(0, 4); if (!next.length) break; if (pause) await new Promise(resolve => setTimeout(resolve, pause)); next.forEach(key => looked.add(key)); await Promise.all(next.map(async key => walk(key, await open(at(key))))); }
  if (Date.now() >= until) short = true;
  return { origin: start.origin, pages: [...pages].map(([from, title]) => ({ from, title })), listed: mapped > 0, more: beyond, missed, shut, barred, away, short, unlisted, ...(only && { only: start.pathname }), ...(swapped && { swapped }), looked: looked.size - barred.length };
}

const COMMON = new Set('a an and are at by for from in is it of on or our the to us we with your you page home html htm php aspx index welcome'.split(' '));
const stem = word => word.replace(/(?:ies)$/, 'y').replace(/(?:ing|ers?|es|s)$/, '').slice(0, 12) || word;
const SAME = { quot: 'contact', quote: 'contact', enquiry: 'contact', enquire: 'contact', touch: 'contact', story: 'about', team: 'about', who: 'about', new: 'blog', article: 'blog', articl: 'blog', journal: 'blog', faq: 'question', cost: 'price', pric: 'price', rat: 'price', rate: 'price', work: 'project', gallery: 'project', portfolio: 'project' };
const plain = text => decodeSafe(text).toLowerCase().replace(/&\w+;/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1 && !COMMON.has(word)).map(stem), LEAD = new Set('get meet free request latest list all book see make send say more info page'.split(' ').map(stem));
/** What a page is about, in words that can be compared. "Our team" is about them. "Team communication" is about communication, so a word stands for another only when it's the whole of the name. */
export const wordsIn = text => { const found = plain(text), main = found.filter(word => !LEAD.has(word)), whole = main.length ? new Set(main.map(word => SAME[word] || (Object.values(SAME).includes(word) ? word : ''))) : new Set(); return new Set(whole.size === 1 && [...whole][0] ? whole : found); };
const tokens = wordsIn;
/** Words that name a kind of page and not what one is about. Beside another word, they say nothing. */
const GENERAL = new Set(['about', 'contact', 'blog', 'question', 'price', 'project', 'service', 'product', 'work', 'team', 'story', 'new', 'cost', 'shop', 'event', 'solution', 'client', 'customer', 'guide', 'resource'].flatMap(word => [word, stem(word)]));
const decodeSafe = text => { try { return decodeURIComponent(text); } catch { return text; } };
/** How much of the old page's name the new one is about, from 0 to 1. A word that's on many pages says little. */
function likeness(old, fresh, common) { let both = 0, all = 0; for (const word of old) { const worth = (LEAD.has(word) ? 0.2 : 1) / (common.get(word) || 1); all += worth; if (fresh.has(word)) both += worth; } return all ? both / all : 0; }
/** The nearest new page for one old address: { to, how }. A wrong one is worse than asking, so nothing near enough gives null. */
export function nearest(old, fresh) {
  if (old.from === '/' || fresh.some(page => samePage(page.route) === old.from)) return { to: old.from === '/' ? '/' : fresh.find(page => samePage(page.route) === old.from).route, how: 'same' };
  const common = new Map(); for (const page of fresh) for (const word of page.tokens) common.set(word, (common.get(word) || 0) + 1);
  const last = old.from.split('/').filter(Boolean).at(-1).replace(/\.\w+$/, ''), names = [tokens(last), tokens(old.title || '')].filter(name => name.size && name.size < 9);
  // Most of the old name has to be there. When the new page's own name is only one word of several, it's a passing likeness.
  const score = page => Math.max(0, ...names.map(name => { const share = Math.max(likeness(name, page.own, common), likeness(name, page.tokens, common) * 0.95), shared = [...name].filter(word => page.tokens.has(word)), ownAll = page.own.size && [...page.own].every(word => name.has(word)); return share >= 0.6 || (ownAll && shared.length && name.size === 2 && !GENERAL.has(shared[0])) ? Math.max(share, 0.5) : 0; }));
  const [best] = fresh.filter(page => page.route !== '/').map(page => ({ page, score: score(page) })).sort((a, b) => b.score - a.score || a.page.route.length - b.page.route.length);
  if (best?.score >= 0.5) return { to: best.page.route, how: 'near' };
  // The page above it, when the new site still has one: an old post goes to the list of posts.
  for (let up = old.from.replace(/\/[^/]*$/, ''); up; up = up.replace(/\/[^/]*$/, '')) { const page = fresh.find(one => samePage(one.route) === up); if (page) return { to: page.route, how: 'above' }; }
  return null;
}
function newPages(project) {
  let pages = []; if (['dist', 'dist/client'].some(name => fs.existsSync(path.join(project, name, 'index.html')))) try { pages = readBuilt(project, { heads: true }).pages.filter(page => !page.error && !page.redirect && !page.noindex).map(page => ({ route: page.route, title: page.title.split(/\s+[|–·]\s+/)[0] })); } catch { /* not built yet */ }
  // A page written since the last build counts too. Its title comes once it's built.
  for (const file of listFiles(path.join(project, 'src'), 'src')) if (isPage(file) && !/\/(?:404|500)\./.test(file) && !/\[/.test(file) && !pages.some(page => samePage(page.route) === samePage(routeOf(file)))) pages.push({ route: routeOf(file), title: '' });
  return pages.map(page => { const last = page.route.split('/').filter(Boolean).at(-1) || ''; return { ...page, own: tokens(last), tokens: tokens(`${page.route} ${page.title}`) }; });
}

/** Sends every old address somewhere, and keeps what the owner or anybody else set by hand. */
export function forward(project, list = readList(project)) {
  if (!list?.pages?.length) return list;
  const file = path.join(project, 'src/redirects.json'), map = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, fresh = newPages(project), ours = new Set(list.pages.filter(page => page.ours).map(page => page.from));
  const hand = new Map(Object.entries(map).filter(([from]) => !ours.has(tidy(from))).map(([from, to]) => [tidy(from), typeof to === 'string' ? to : to?.destination || '']));
  const next = Object.fromEntries(Object.entries(map).filter(([from]) => !ours.has(tidy(from)))), went = new Map(Object.entries(map).filter(([from]) => ours.has(tidy(from))).map(([from, to]) => [tidy(from), typeof to === 'string' ? to : to?.destination || '']));
  for (const page of list.pages) {
    // The part after a question mark never reaches the site's own list of forwards. It's the owner's to know about.
    if (page.from.includes('?')) { Object.assign(page, page.decided === 'drop' ? { to: null, how: 'dropped' } : { to: null, how: 'numbered', like: nearest(page, fresh)?.to || null }); continue; }
    delete page.ours; const kept = fresh.some(one => samePage(one.route) === page.from);
    if (page.decided === 'drop' && !kept) { page.to = null; page.how = 'dropped'; continue; }
    if (page.decided && page.decided !== 'drop' && !kept) Object.assign(page, { to: page.decided, how: 'chosen' });
    else if (hand.has(page.from)) { Object.assign(page, { to: hand.get(page.from), how: 'chosen' }); continue; }
    else {
      // A link that works isn't taken away on a guess. It stays where it went until there's a better page for it, or the owner says.
      const match = nearest(page, fresh), before = went.get(page.from), holds = before && fresh.some(one => samePage(one.route) === samePage(before.split(/[?#]/)[0]));
      Object.assign(page, holds && match?.to !== before && !/^(?:same|near)$/.test(match?.how || '') ? { to: before, how: 'before' } : match || { to: null, how: 'nowhere' });
    }
    if (page.to && !kept && page.how !== 'same') { next[page.from] = page.to; page.ours = true; }
  }
  const text = `${JSON.stringify(Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  return save(project, list);
}

/** Keeps every claim nobody could prove, so that once one is gone it can be said that it went. True when there was a new one. */
function remembered_(list, found) { const kept = (list.kept.unproven ||= {}); let added = false; for (const id of Object.keys(kept)) if (found.confirmed.includes(id)) { delete kept[id]; added = true; } for (const one of found.unproven) if (!kept[one.id]) { kept[one.id] = { said: one.said, page: one.page }; added = true; } return added; }
/** The old site's address when anybody has given it, in the record or to this command. Nobody is asked for it twice. */
export function oldAddress(project, state) {
  const url = readList(project)?.url; if (url) return url; const { routes = [], facts = [], identity = [], unresolved = [] } = state?.profile || {}; const text = one => (typeof one === 'string' ? one : Object.values(one || {}).filter(value => typeof value === 'string').join(' '));
  for (const one of routes) { if (/proposed/i.test(one?.status || '')) continue; const [found] = text(one).match(/https?:\/\/[^\s"'<>]+/) || []; if (found) return new URL(found).origin; }
  for (const one of [...facts, ...identity, ...unresolved]) { const said = text(one); if (TOLD.test(said) && !DENIED.test(said)) { const [found] = said.match(/(?:https?:\/\/)?(?:[a-z\d-]+\.)+[a-z]{2,}(?:\/[^\s"'<>]*)?/i) || []; if (found) return found; } } return '';
}
/** The question about links that still go where they went before, though nothing says that's the page for them now. */
export const stillRight = (pages, most = 6) => (!pages.length ? '' : pages.length === 1 ? `${pages[0].from} forwards to ${pages[0].to}. Is that still the right page for it?` : `${pages.length} old addresses still forward to the same pages as before: ${pages.slice(0, most).map(page => `${page.from} to ${page.to}`).join(', ')}${pages.length > most ? ` and ${pages.length - most} more` : ''}. Are they still right?`);
/** What the audit asks: the old site was never read, these addresses still lead nowhere, and what it said was lost or made up. */
export function oldSiteGaps(project, state) {
  const list = readList(project), none = { lost: [], made: [], asks: [], before: [] }; if (list?.none) return { unread: false, nowhere: [], ...none };
  if (!list?.pages?.length) return { unread: replaces(state), nowhere: [], ...none };
  // Once it's live, what the business says is the owner's to change, and the old site stops being the measure.
  const live = (state?.release && state.release.production !== false) || state?.online?.yes, found = () => (list.kept && !live ? carried(project, list) : null);
  // Read only by whoever asks: it means reading every finished page.
  return { unread: false, get lost() { const now = found(); return now ? [...now.lost, ...now.changed] : []; }, get made() { return found()?.added || []; }, get asks() { const now = found(); if (!now) return []; if (remembered_(list, now)) try { save(project, list); } catch { /* it's said now, and only not kept */ } return [...now.ask.map(one => (one.unproven ? `${one.question} If nobody can say, it comes off before the site goes live.` : one.question)), ...now.off]; }, before: list.pages.filter(page => page.how === 'before'), nowhere: list.pages.filter(page => page.how === 'nowhere' || (!page.how && !page.to && !page.from.includes('?'))).map(page => page.from) };
}
export { readList };

const BY_HAND = 'Only the host could send one on. Vercel documents a redirect in vercel.json with "has":[{"type":"query","key":"page_id","value":"12"}], and doesn\'t show it on "/", so try it on a preview and open the old address before telling anybody it works. Netlify documents it for any value of one parameter, not for a set one. Cloudflare Pages can\'t match the part after the question mark.';
/** What the owner can count on from the host they're on. */
const onHost = release => { const said = `${release?.host || ''} ${release?.url || ''}`; return /cloudflare|pages\.dev/i.test(said) ? 'Your host, Cloudflare, can\'t send them on.' : /netlify/i.test(said) ? 'Your host, Netlify, doesn\'t show a way to send each one on.' : /vercel/i.test(said) ? 'Your host, Vercel, may be able to send each one on. Shall I try it?' : 'Some hosts can\'t send them on, so don\'t count on it.'; };
const counted = (list, read = {}) => (list.more ? `more than ${MOST} pages, and I've listed the first ${MOST}` : `${list.pages.length} ${list.pages.length === 1 ? 'page' : 'pages'}`), some = list => `${list.slice(0, 6).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''}`;
/** Old addresses for a person to read: a folder with several in it is one line, and one answer. */
export function grouped(addresses, most = 6) { const folders = new Map(); for (const one of addresses) { const at = one.replace(/[^/]*$/, ''); folders.set(at, [...(folders.get(at) || []), one]); } const out = [...folders].flatMap(([at, inside]) => (at !== '/' && inside.length > 3 ? [`${at}* (${inside.length} pages)`] : inside)); return `${out.slice(0, most).join(', ')}${out.length > most ? ` and ${out.length - most} more` : ''}`; }
/** What the reading couldn't do, so a short list never looks like a whole one. */
/** One page of what may be many, said so nobody takes it for the lot. */
export const onlyOne = read => (read.swapped ? `You gave me ${read.swapped}, so I started at the front page and read the whole site. If only ${read.swapped} is yours, tell me.` : read.only ? `I only read one page, ${read.only}. I can't tell whether the rest of ${new URL(read.origin).hostname} is yours or somebody else's. Give me your front page, or ${read.only.replace(/\/$/, '')}/* if everything under that is yours, and I'll read it all.` : '');
const gapsIn = read => [onlyOne(read), read.missed?.length && `${read.missed.length} ${read.missed.length === 1 ? "page didn't open, so I went by its address" : "pages didn't open, so I went by their addresses"}: ${some(read.missed)}.`, read.unlisted && 'I couldn\'t open all of its own lists of pages, so some may be missing.', read.short && 'It was slow, and I stopped before I\'d opened every page, so some may be missing.'].filter(Boolean);

export async function oldSite(project, input, how = {}) {
  const state = readState(project), given = Object.keys(input).length > 0; let list = readList(project);
  if (typeof input.none === 'string') { if (input.none.trim().split(/\s+/).length < 3) fail('Say why there\'s no old site to keep, in the owner\'s words.'); save(project, { none: input.none.trim(), at: new Date().toISOString() }); return { ok: true, say: ['There\'s no old site to look after.'] }; }
  let read = {}; if (input.url) {
    // Only when somebody has said whose site it is does anything but its addresses get kept.
    const bounds = {}, keeper = collector(project, input, how), browser = keeper && how.browser !== false ? oldBrowser({ bench: process.env.PALATE_STAND_IN ? new URL(input.url).origin : '', tell: how.tell, own: url => bounds.own?.(url) ?? true }) : null;
    // A page that came back empty is opened in a browser, and so are the first few with somebody else's reviews in them. One that was refused never gets here.
    let filled = 0; const render = browser && (async (url, reply) => { if (!looksEmpty(reply.text) && !(fillsIn(reply.text) && ++filled <= 4)) return null; const kept = keeper.shelf.get(`drawn ${url}`); if (kept) return kept; const drawn = await browser.render(url); if (!drawn || drawn.guarded || !URL.canParse(drawn.url) || !bounds.own(new URL(drawn.url))) return null; const full = { ...reply, text: drawn.html, url: drawn.url, drawn: true }; keeper.shelf.put(`drawn ${url}`, full); return full; });
    how = { ...how, bounds }; if (keeper) how = { pause: 250, look: Math.min(Number(input.most) || 150, 400), all: 200_000, ...how, yours: keeper.right.yours, see: keeper.see, shelf: keeper.shelf, render, browser };
    try {
    read = await readOld(String(input.url), how); const before = new Map((list?.pages || []).map(page => [page.from, page]));
    // Its address is worth keeping even when it wouldn't open, so nobody is asked for it again.
    if (!read.pages.length && !input.pages && !read.builder && !list?.pages?.length) save(project, { ...list, url: String(input.url), at: new Date().toISOString(), why: read.why, pages: [] });
    if (!read.pages.length && !input.pages) return { ok: false, say: [`I couldn't read the old site, because ${read.why}.`], next: 'Check the address with the owner. If the old site is gone or shuts tools out, ask for its list of pages (in Google Search Console: Pages, then Export) and run this again with {"url":"...","pages":["/about/","/services/"]}. For its words and pictures, the owner can open each page in their own browser, save it, and give you the files.' };
    list = { url: read.origin || String(input.url), at: new Date().toISOString(), listed: Boolean(read.listed), ...(read.more && { more: true }), pages: read.pages.map(page => ({ ...before.get(page.from), ...page })), ...(list?.kept && { kept: list.kept }), ...(list?.asked && { asked: list.asked }) };
    if (keeper && read.pages.length && !keeper.pages.length) { save(project, list); return { ok: false, say: ['I couldn\'t read the old site: its front page opened, and nothing on it made sense.'], next: 'Open it in a browser. If it looks right there, ask the owner to save its pages and give you the files.' }; }
    if (keeper && read.pages.length) { const get = how.get || ((url, more) => outside(url, { ...more, bench: process.env.PALATE_STAND_IN ? new URL(read.origin).origin : '' })); const done = await keeper.finish({ ...read, onlyOne: onlyOne(read), partly: Boolean(read.only) }, list, { ...how, take: (url, limit) => take(get, url, { limit, time: 30_000, raw: true }) }); save(project, list); if (newPages(project).some(page => page.route !== '/')) forward(project, list); return done; }
    } finally { await browser?.close(); }
  }
  if (Array.isArray(input.pages)) { list = { url: input.url || list?.url || '', at: new Date().toISOString(), ...list, pages: list?.pages || [] }; for (const one of input.pages.map(String)) { let from; try { from = keyOf(new URL(one, 'https://old.invalid')); } catch { fail(`"${one}" isn't an address.`); } if (!list.pages.some(page => page.from === from)) list.pages.push({ from, title: '' }); } }
  if (!list?.pages?.length) return { ok: !replaces(state), say: [replaces(state) ? 'This replaces an older site, and nobody has listed its pages yet. People will follow old links and find nothing.' : 'No old site is on record.'], next: 'Find the old address in the brief or ask for it, then run this with {"url":"https://..."}. If there never was one: {"none":"<why, in the owner\'s words>"}.' };
  const at = one => { const key = keyOf(new URL(String(one), 'https://old.invalid')), page = list.pages.find(item => item.from === key); if (!page) fail(`${one} isn't one of the old site's addresses.`); return page; }, fresh = newPages(project);
  const spread = ([from, to]) => { if (!from.endsWith('/*')) return [[from, to]]; const under = list.pages.filter(page => page.from.startsWith(from.slice(0, -1)) && !page.from.includes('?')); if (!under.length) fail(`${from} isn't one of the old site's folders.`); return under.map(page => [page.from, to]); };
  for (const [from, to] of Object.entries(input.send || {}).flatMap(spread)) { if (!/^https?:\/\//.test(to) && !fresh.some(page => samePage(page.route) === samePage(to.split('#')[0]))) fail(`${to} isn't a page on the new site, so nothing can be sent there.`); if (at(from).from.includes('?')) fail(`${from} can't be forwarded from the site's own list, which only sees what's before the question mark. ${BY_HAND}`); at(from).decided = to; }
  for (const [from, why] of (Array.isArray(input.drop) ? input.drop.map(from => [from, '']) : Object.entries(input.drop || {})).flatMap(spread)) Object.assign(at(from), { decided: 'drop', ...(why && { why: String(why).trim().slice(0, 300) }) }); if (input.left || input.said || input.answer) settle(list, input, (input.answer && list.kept && carried(project, list)?.ask) || []); if (!input.url) { const right = whose(input); if (right) { if (!list.kept) fail('Give the address with it, so there\'s something to read.'); Object.assign(list.kept, { by: right.by, words: right.words }); } }
  // Nobody has said whose it is. That's asked once, and only a person's answer is ever written down.
  const wants = input.url && !list.kept, whoseAsk = wants && !list.asked ? { ask: [{ question: 'Is this your own website, or do you have its owner\'s permission to copy from it?', otherwise: 'Go on what they asked for: run this again with "request" and their request, word for word.' }] } : {}, unsaid = wants ? `Only its addresses were kept. ${list.asked ? 'They\'ve been asked whose it is.' : 'Ask whose it is, unless they\'ve said.'} Run this again with their answer, word for word, as "owner" or "permission". With nobody there, give their own request as "request". Never write the words for them. ` : ''; if (wants) list.asked = true;
  // Before the new pages exist there's nothing to match with, and nothing to ask anybody.
  if (fresh.filter(page => page.route !== '/').length === 0 && !input.send && !input.drop) { save(project, list); return { ok: true, say: [`Your old site has ${counted(list)}. I've kept a list, so their old links can lead to the right place here.`, ...gapsIn(read)], pages: list.pages.map(page => `${page.from}${page.title ? ` (${quoted(page.title)})` : ''}`), ...whoseAsk, next: `${unsaid}Read the list: it says what people came to the old site for. Run this again once every page is built, to match them up.` }; }
  if (given || list.pages.some(page => !page.how)) save(project, list); list = forward(project, list);
  const of = how => list.pages.filter(page => page.how === how), row = page => `${page.from}${page.title ? ` (${quoted(page.title)})` : ''}`, nowhere = of('nowhere'), before = of('before'), above = of('above'), count = list.pages.length, numbered = of('numbered'), front = numbered.filter(page => page.from.startsWith('/?')).length;
  const found = list.kept ? carried(project, list) : null, kept = found && report(found); if (found && remembered_(list, found)) save(project, list);
  let moved = null; try { const { site } = await import('./record.mjs').then(async one => ({ site: await one.readRecord(project) })); const bare = url => new URL(url).hostname.replace(/^www\./, ''); if (site.url && list.url && bare(site.url) !== bare(list.url)) moved = [bare(list.url), bare(site.url)]; } catch { /* no address yet */ }
  return {
    ok: nowhere.length === 0 && kept?.ok !== false,
    say: [...(kept?.say || []), `Your old site has ${counted(list)}. ${[of('same').length && `${of('same').length} kept the same address`, of('near').length + of('chosen').length + above.length && `${of('near').length + of('chosen').length + above.length} now ${of('near').length + of('chosen').length + above.length === 1 ? 'leads' : 'lead'} to the right page here`, of('dropped').length && `${of('dropped').length} you've let go`].filter(Boolean).join(', ')}.`, ...(nowhere.length ? [`${nowhere.length} ${nowhere.length === 1 ? 'has' : 'have'} no match: ${nowhere.length > 8 ? grouped(nowhere.map(page => page.from), 8) : nowhere.map(row).join(', ')}. Which page should ${nowhere.length === 1 ? 'it' : 'each'} lead to, or shall I let ${nowhere.length === 1 ? 'it' : 'them'} go?`] : []), ...(before.length ? [stillRight(before)] : []),
      ...(numbered.length ? [`${numbered.length} old ${numbered.length === 1 ? 'address ends' : 'addresses end'} in something like ${numbered[0].from.slice(numbered[0].from.indexOf('?'))}, which a page here can't be told apart by. ${front ? `For now ${front === numbered.length ? (front === 1 ? 'it opens' : 'they all open') : `${front} ${front === 1 ? 'opens' : 'open'}`} your home page` : 'For now they lead wherever the rest of their address does'}, not the page people wanted, so I haven't counted ${numbered.length === 1 ? 'it' : 'them'} as kept. ${onHost(state.release)}`] : []), ...gapsIn(read)],
    forwards: list.pages.filter(page => page.to && page.how !== 'same').map(page => `${row(page)} -> ${page.to}${page.how === 'above' ? ' (the page above it: the page itself is gone)' : page.how === 'chosen' ? ' (chosen by hand)' : page.how === 'before' ? ' (where it went before)' : ''}`),
    ...(kept?.ask && { ask: kept.ask }), ...(kept?.off.length && { off: kept.off }), ...(kept && { lost: kept.lost, changed: kept.changed, added: kept.added, leftOut: kept.leftOut, settled: kept.settled }), nowhere: nowhere.map(row), ...(numbered.length && { byNumber: numbered.map(page => `${row(page)} -> ${page.like || 'no match'}`) }),
    ...whoseAsk, next: [unsaid.trim(), kept?.next, list.kept && !found && 'Build the site and run this again: it then checks that nothing on the old site was lost or made up.', numbered.length && `"byNumber" has the nearest page for each address that ends in a number. ${BY_HAND} Never call one kept until you've opened it on the live site.`, read.looked && count > read.looked && `${read.looked} pages were opened, and the rest matched by their addresses alone. Read those closely.`, !list.listed && count < 5 && 'The old site has no list of its pages, and few links were found. Ask the owner if any are missing, and add them with {"pages":["/..."]}.', nowhere.length && 'Ask the owner about the ones with no match, in one question. Record it: {"send":{"/old/":"/new/","/folder/*":"/new/"},"drop":{"/gone/":"<why>"}}.', before.length && 'The ones that go where they went before still work. Ask the owner, and record a yes too: {"send":{"/old/":"<where it goes now>"}}.', 'Read the forwards yourself and correct any that miss, the same way. Then build the site, because a forward only works in a fresh build.', moved && `The new site has a different address. ${moved[0]} has to point at the new site too, or none of this helps: keep paying for it, and connect both on the host.`].filter(Boolean).join(' '),
  };
}
