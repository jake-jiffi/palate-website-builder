// Do enquiries reach the owner? One question with one answer, for everything that wants to know: 'yes',
// 'no' or 'not proven'. A form can send perfectly and still reach nobody.
//
// Only a message somebody saw arrive makes it 'yes', and only while the site is the one it was sent through.
// Whatever sends a test records it in RECORD, as {"enquiries":[{ ...stamp(site, item), address, host,
// production, accepted, seen }]}: `seen` is the owner's answer (true, false, or null while nobody has said), `accepted`
// is whether the email service took it, `address` and `host` are the live site it went through, and `stamp` is the form, its boxes, the inbox and what answers
// it. Change any of those and the proof has ended. This only reads it, and everything that asks gets this answer.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { samePage } from './site.mjs';
import { patternOf } from './rules.mjs';
import { walk, words } from './html.mjs';
import { SILENT } from './press.mjs';

export const RECORD = '.palate/open.json';
const RECEIVER = '/api/enquiry', BEHIND = ['src/launch/enquiry.mjs', 'src/launch/Enquiry.astro', 'api/enquiry.js', 'functions/api/enquiry.js', 'netlify/functions/enquiry.mjs'];
export const NOBODY = "Enquiries aren't reaching anyone yet.";
const UNFINISHED = /your[-_ ]?(?:form|id|key|endpoint)|form[-_]?id\b|x{4,}|placeholder|changeme|^https?:\/\/(?:www\.)?example\.(?:com|org|net)\b|[{}<>]|%7b/i;
const names = root => { try { return fs.readdirSync(root, { recursive: true }).map(name => String(name).split(path.sep).join('/')); } catch { return []; } };
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
/** Does a rule cover this address, with or without its last slash? One that can't be read might. `exact` is for Vercel's older routes, which are patterns already. */
const covers = (rule, address, exact = false) => { try { const test = exact ? new RegExp(`^(?:${rule})$`) : patternOf(rule); const bare = address.replace(/\/$/, ''); return test.test(bare) || test.test(`${bare}/`); } catch { return true; } };

/** Is this rule for the whole site? */
const whole = (rule, exact) => covers(rule, '/nobody/has/a/page/here', exact);
/** Code that reads what it's sent. */
const reads = code => /\bPOST\b|\bonRequestPost\b|\bformData\b|\.post\(|\breq(?:uest)?\.(?:json|text|body)\b/.test(code);
/** It hands what it's sent to something that can't be seen here: a package, another file, a server. */
const elsewhereToo = code => /\bimport\b|\bfrom\s*["']|\brequire\s*\(|\bfetch\s*\(/.test(code);
/** Certain to leave a message alone. Anything less than certain is asked about. */
const looksOnly = code => !elsewhereToo(code) && !reads(code);
/** Where a host's settings send an address on to: [{ from, to, status, first, asks, hosts, exact }], and `code` in place of `to` for a
 * function they name. `first` is Netlify's way of putting a rule ahead of a page at the same address. */
function rulesOf(site) {
  const vercel = site.vercel || {}, lines = [path.join(site.project, 'public/_redirects'), path.join(site.root, '_redirects')].flatMap(file => read(file).split('\n')).map(line => line.trim().split(/\s+/)).filter(([from]) => /^\//.test(from || ''));
  const blocks = read(path.join(site.project, 'netlify.toml')).split(/^\s*(?=\[)/m).filter(block => /^\[\[(?:redirects|edge_functions)\]\]/.test(block)), set = (block, name) => new RegExp(`^\\s*${name}\\s*=\\s*["']?([^"'\\s#]+)`, 'm').exec(block)?.[1];
  const one = (rule, status) => ({ from: rule.source, to: rule.destination, status, asks: Boolean(rule.has), hosts: [rule.has || []].flat().filter(item => item?.type === 'host').map(item => String(item.value)) });
  const named = name => ['ts', 'js', 'mjs', 'tsx', 'jsx'].map(end => read(path.join(site.project, `netlify/edge-functions/${name}.${end}`))).find(Boolean) || '';
  return [
    ...(vercel.rewrites || []).map(rule => one(rule, 200)), ...(vercel.redirects || []).map(rule => one(rule, rule.statusCode || (rule.permanent ? 308 : 307))),
    // One that sets headers on the way and carries on sends nothing anywhere.
    ...(vercel.routes || []).filter(rule => !rule.continue).map(rule => ({ from: rule.src, to: rule.dest || rule.headers?.Location || rule.headers?.location, status: rule.status || 200, exact: true })).filter(rule => rule.to),
    ...lines.map(([from, ...rest]) => ({ from, to: rest.find(part => /^(?:\/|https?:)/i.test(part)), status: parseInt(rest.find(part => /^\d{3}!?$/.test(part)) || 301, 10), first: rest.some(part => /^\d{3}!$/.test(part)) })),
    ...blocks.map(block => (/^\[\[edge/.test(block) ? { from: set(block, 'path'), code: named(set(block, 'function')) } : { from: set(block, 'from'), to: set(block, 'to'), status: Number(set(block, 'status') || 301), first: set(block, 'force') === 'true' })),
  ].filter(rule => rule.from);
}
/** An address or a rule with whatever it carries over marked the same way, so /:path*, /(.*) and /$1 can be told to be one place. */
const shape = text => text.replace(/^\^|\$$/g, '').replace(/\(\.\*\)|\.\*|:\w+(?:\([^)]*\))?[*+?]?|\*|\$\d+/g, '§').replace(/(.)\/+$/, '$1');
/** Does this rule lead to the site's own name? With www or without, that can be this site or another server. */
function ours(site, { to, hosts = [] }) {
  const bare = url => { try { return new URL(/^https?:/i.test(url) ? url : `https://${url}`).host.replace(/^www\./, ''); } catch { return ''; } };
  return /^https?:/i.test(to || '') && [liveAt(site)?.address, site.facts?.url, ...hosts].filter(Boolean).map(bare).includes(bare(to));
}
/** Could a message sent on by this rule reach anybody? */
function reaches(site, { from, to, status, code, hosts = [], exact }) {
  // One for every address is usually there to look at who's visiting, or to add a header.
  if (code !== undefined) return !whole(from) || !code || !looksOnly(code);
  // Any other answer is a "not found", or sends the visitor on without what they wrote.
  if (![200, 307, 308].includes(status)) return false; if (!to) return true;
  // The whole site moved to one spelling of its address, or to a new one, is the same site when it gets there.
  if (status !== 200 && whole(from, exact)) return false;
  if (/^https?:/i.test(to) && (status === 200 || !ours(site, { to, hosts }))) return true;
  // On this site: a finished page can't take it, and the address it was already at is no further on.
  const at = samePage(to.replace(/^https?:\/\/[^/]*/i, '') || '/'); return !site.keys.has(at) && shape(at) !== shape(from);
}
/** The methods a Cloudflare function is written for. One that names none is taken to answer them all. */
const runsFor = (code, method) => { const named = [...code.matchAll(/\bonRequest(Get|Post|Put|Patch|Delete|Head|Options)?\b/g)].map(match => (match[1] || '').toUpperCase()); return !named.length || named.includes('') || named.includes(method); };
/**
 * Does Astro leave this file running once the site is built? By default it's asked once, at the build, and what it says
 * becomes a file. Its documentation doesn't say what's written for one that only takes messages. `prerender = false` keeps
 * one running (those are in site.server), and `output: 'server'` keeps them all, but for any that say otherwise. A setting
 * that can't be read here might.
 */
function running(project, name) {
  const said = /export\s+const\s+prerender\s*(?::\s*\w+\s*)?=\s*(true|false)/.exec(read(path.join(project, 'src/pages', name)))?.[1]; if (said) return said === 'false';
  // Other tools in the same file have an `output` of their own, and theirs is a list of settings.
  return /\boutput\b["']?\s*(?:[,}]|:\s*(?:(["'`])server\1|[A-Za-z_$(]))/.test(['mjs', 'ts', 'js', 'mts', 'cjs'].map(end => read(path.join(project, `astro.config.${end}`))).join('\n').replace(/^\s*(?:\/\/|\/?\*).*$/gm, ''));
}
/** Code that can hand on what it's sent to the page. */
const handsOn = code => /\bnext\s*\(|\bASSETS\b/.test(code);
/** What a host runs for every address. */
const MINDERS = ['middleware.ts', 'middleware.js', 'middleware.mjs', 'functions/_middleware.ts', 'functions/_middleware.js', 'public/_worker.js'];
/**
 * Is there anything in this project to answer a message sent to one of its own addresses? True or false, or why it can't be
 * told from here: 'perhaps' when it's only passed on by a rule, 'bare' when that rule is for what comes under the address,
 * 'back' when the rule leads to the site's own name, 'anywhere' when all there is covers every address and may be there for
 * something else, and 'built' when Astro only runs it as the site is built. `method` is asked about a finished page's own
 * address, and a page is opened with a GET too: anything that took every GET there would have hidden the page. With `door`, files
 * it knows are passed over, and so is anything for every address that only hands on, to ask what else there is.
 */
export function answers(site, to, method = '', door = null) {
  const { project } = site, address = samePage(to), get = method === 'GET', past = code => Boolean(door) && /\bnext\s*\(/.test(code) && !reads(code) && !/\/api\b/.test(code), everywhere = MINDERS.map(name => read(path.join(project, name))).filter(code => !looksOnly(code) && !past(code)); let built = false, maybe = everywhere.length > 0;
  if (site.server.some(route => route.test.test(address) && !['', '/index'].some(end => ['ts', 'js', 'mjs'].some(kind => door?.(read(path.join(project, `src/pages${route.pattern}${end}.${kind}`))))))) return true;
  if (/^\/_actions(?:\/|$)/.test(address)) return names(path.join(project, 'src/actions')).length > 0;
  if (/^\/\.netlify\/functions\//.test(address)) return names(path.join(project, 'netlify/functions')).length > 0;
  // A file for it, in the places a host looks: api/ on Vercel, functions/ on Cloudflare, src/pages in Astro.
  for (const [folder, under] of [['api', '/api'], ['functions', ''], ['netlify/edge-functions', ''], ['src/pages', '']]) for (const name of names(path.join(project, folder))) {
    if (!/\.(?:[cm]?[jt]s|py|go|rb|php)$/.test(name) || door?.(read(path.join(project, folder, name)))) continue;
    const route = `${under}/${name.replace(/\.\w+$/, '').replace(/(?:^|\/)index$/, '')}`.replace(/\/$/, '');
    if (covers(route.replace(/\[\[[^\]]+\]\]|\[\.\.\.[^\]]+\]/g, '*').replace(/\/\*/g, '/:rest*').replace(/\[[^\]]+\]/g, ':part'), address) && (!method || folder !== 'functions' || runsFor(read(path.join(project, folder, name)), method))) {
      const code = read(path.join(project, folder, name)); if (folder === 'src/pages' && !running(project, name)) built = true;
      else if (folder !== 'functions' || !whole(route.replace(/\[\[[^\]]+\]\]/g, '*'))) return true;
      // One for every address answers them all, unless it hands some on or it can't be seen what it does.
      else if (past(code)) continue; else if (!looksOnly(code) && (handsOn(code) || elsewhereToo(code))) { everywhere.push(code); maybe = true; } else if (!handsOn(code)) return true;
    }
  }
  const named = code => reads(code) && address !== '/' && ['"', "'", '`'].some(quote => [address, `${address}/`].some(one => code.replace(/(^|\s)\/\*[^]*?\*\/|(^|\s)\/\/.*$/gm, ' ').includes(quote + one + quote)));
  // Cloudflare runs this one ahead of any page, and it's written for messages alone.
  if (!get && ['ts', 'js'].some(end => { const code = read(path.join(project, `functions/_middleware.${end}`)); return /\bonRequestPost\b/.test(code) && !/\bnext\s*\(/.test(code) && !elsewhereToo(code); })) return true;
  // Netlify's say their own address inside.
  if (!get) for (const folder of ['netlify/functions', 'netlify/edge-functions']) for (const name of names(path.join(project, folder))) if (/\.[cm]?[jt]s$/.test(name) && !door?.(read(path.join(project, folder, name)))) for (const [, given] of read(path.join(project, folder, name)).matchAll(/\bpath\s*:\s*(\[[^\]]*\]|["'`][^"'`]+["'`])/g)) for (const [, rule] of given.matchAll(/["'`]([^"'`]+)["'`]/g)) if (covers(rule, address)) {
    if (!whole(rule)) return true; const code = read(path.join(project, folder, name)); if (!past(code) && (folder === 'netlify/functions' || !looksOnly(code))) { everywhere.push(code); maybe = true; }
  }
  // It names this very address, so it isn't there for something else.
  if (!get && everywhere.some(named)) return true;
  const rules = rulesOf(site).filter(rule => covers(rule.from, address, rule.exact) && reaches(site, rule) && (!get || rule.asks));
  // None of the hosts says whether /api/* takes in /api itself.
  const under = rule => !/\/$/.test(to) && /[^/]\/(?:\*|:\w+\*|\(\.\*\))$/.test(rule.from) && address === samePage(rule.from.replace(/\/[^/]*$/, ''));
  const meant = rules.filter(rule => !whole(rule.from, rule.exact)); if (meant.some(rule => rule.first && !under(rule) && !ours(site, rule))) return true;
  if (meant.length) return meant.every(under) ? 'bare' : meant.every(rule => rule.status === 200 && ours(site, rule)) ? 'back' : 'perhaps';
  return maybe || rules.length ? 'anywhere' : built && 'built';
}
/**
 * An address on the client's own host that somebody told us about, and that nothing built here answers. The host may
 * have it, and it can't be asked: some old scripts send mail whenever they're opened, and others deny they're there to
 * anything but a message. Only a real one, with the owner's yes, can tell.
 */
const theirs = (site, to) => { const { at = '', said = '' } = json(path.join(site.project, 'enquiries.json')) || {}, own = [liveAt(site)?.address, origin(site.facts?.url)].filter(Boolean), here = url => (/^\//.test(url) ? samePage(url) : own.includes(origin(url)) ? samePage(new URL(url).pathname) : ''); return Boolean(said.trim() && here(at) && here(at) === here(to) && !answers(site, here(to))); };
/** Netlify collects these by itself, and no other host does. Where the site was released settles it. */
const elsewhere = site => { const said = `${site.state?.release?.host || ''} ${site.state?.release?.url || ''}`; return !/netlify/i.test(said) && (/vercel|cloudflare|pages\.dev/i.test(said) || (site.onVercel && !fs.existsSync(path.join(site.project, 'netlify.toml')))); };

const print = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex').slice(0, 24), json = file => { try { return JSON.parse(read(file)); } catch { return null; } };
const boxes = form => [...walk(form)].filter(item => ['input', 'textarea', 'select'].includes(item.tag) && item.attrs.name);
/** A form's boxes, as whoever receives it sees them. Its words can change and it's the same form. */
export const boxesOf = form => print([...new Set(boxes(form).map(({ tag, attrs }) => JSON.stringify([tag, (attrs.type || '').toLowerCase(), attrs.name, 'required' in attrs, 'disabled' in attrs, attrs.pattern || '', attrs.minlength || '', attrs.maxlength || '', attrs.type === 'hidden' ? attrs.value || '' : ''])))].sort().concat((form.attrs.method || '').toLowerCase(), 'data-enquiry' in form.attrs ? 'ours' : ''));
const WORDED = /^(?:data-sent|data-other|data-hours[\w-]*|placeholder|title|aria-label|alt|href|src|srcset|content|datetime)$/, tagOf = node => [node.tag, Object.entries(node.attrs).filter(([name]) => !WORDED.test(name)).sort()];
/** Everything that decides whether a person can press its button and send it: what the page is made of, since anything on it can sit in the way, and its scripts and styles. Words can change, and so can the days that differ in a list of hours. */
export function sendsBy(site, { page, form }) {
  const file = href => (href && !/^(?:https?:)?\/\//.test(href) ? site.text(href.split(/[?#]/)[0]) : null) ?? href ?? '', passing = node => { for (let up = node; up; up = up.parent) if (up.attrs && 'data-hours-day' in up.attrs) return true; return false; }, made = page.elements.filter(node => !['option', 'script', 'style', 'meta', 'link', 'title'].includes(node.tag) && !passing(node)).map(tagOf);
  return print([page.of('form').indexOf(form), made, page.of('script').filter(node => !/json/.test(node.attrs.type || '')).map(node => (node.attrs.src ? file(node.attrs.src) : node.raw || '')), page.rel('stylesheet').map(node => file(node.attrs.href)), page.of('style').map(node => node.raw || '')]);
}
/** A form with a sender of its own depends on the page's scripts as well. */
const sender = ({ page, form }) => ('data-enquiry' in form.attrs ? '' : print(page.of('script').filter(item => !/json/.test(item.attrs.type || '')).map(item => item.attrs.src || item.raw || '')));
/** Where a form says it goes: an address, 'netlify' for one the host collects, or 'script' when only the page's script knows. */
const goesTo = (page, form) => ('netlify' in form.attrs || 'data-netlify' in form.attrs ? 'netlify' : !form.attrs.action ? 'script' : /^(?:https?:|mailto:)/i.test(form.attrs.action) ? form.attrs.action : new URL(form.attrs.action, `https://x.invalid${page.address}`).pathname);
// Always read off the form itself. Trying it out can find another address, and the proof has to have one name.
const formKey = ({ page, form, to }) => (form ? goesTo(page, form) : to);
/** Everything about a form that its proof rests on. A test goes through one page's form. The same form on other pages is taken as it stood that day, until something there changes. */
export function stamp(site, item) { const file = name => path.join(site.project, name); return { form: formKey(item), page: item.page.address, boxes: item.form ? boxesOf(item.form) : '', sender: item.form ? sender(item) : '', inbox: print(json(file('enquiries.json')) || ''), receiver: print(BEHIND.map(name => read(file(name)))), sends: item.form ? [...new Set((item.all || [item]).filter(one => one.form).map(one => sendsBy(site, one)))] : [] }; }
const personal = form => [...walk(form)].some(item => item.tag === 'textarea' || (item.tag === 'input' && /^(?:email|tel)$/i.test(item.attrs.type || '')));
/** Where the finished pages' forms go, by reading them: [{ page, form, to }]. `to` is 'script' when only the page's script knows. */
export function formsOf(site) {
  return site.pages.filter(page => !page.lost).sort((a, b) => a.address.length - b.address.length).flatMap(page => page.of('form').filter(form => form.attrs.role !== 'search' && (form.attrs.action ? !/^get$/i.test(form.attrs.method || 'get') : personal(form))).map(form => ({ page, form, to: goesTo(page, form) })));
}
/** Only an email address to leave, and it goes to another company: a newsletter, not a message to the owner. */
const signUp = ({ form, to }) => Boolean(form) && to !== RECEIVER && !boxes(form).some(item => item.tag === 'textarea' || /^(?:tel)$/i.test(item.attrs.type || '') || /message|enquir|inquir|phone|mobile/i.test(item.attrs.name));
/** The forms people write to the owner with, each kind once. */
export function toTheOwner(site, sent = []) {
  const all = [...sent, ...formsOf(site).filter(item => !sent.some(one => one.form === item.form))], kinds = new Map(); for (const item of all.some(one => !signUp(one)) ? all.filter(one => !signUp(one)) : all) { const { form, boxes, sender } = stamp(site, item), key = JSON.stringify([form, boxes, sender]); kinds.set(key, { ...(kinds.get(key) || { ...item, all: [] }) }); kinds.get(key).all.push(item); }
  return [...kinds.values()].sort((a, b) => a.page.address.length - b.page.address.length);
}
const origin = url => { try { return new URL(url).origin; } catch { return ''; } }, hostName = url => { try { return new URL(url).host; } catch { return url; } }, hostKey = text => /vercel|netlify|cloudflare/i.exec(text || '')?.[0].toLowerCase() || String(text || '').trim().toLowerCase();
/** The site customers open: { address, host }, or null while there isn't one. A preview isn't it. */
export function liveAt({ state, facts }) { const { release, online } = state || {}; return release && release.production !== false ? { address: origin(release.url), host: release.host || '' } : online?.yes && facts?.url ? { address: origin(facts.url), host: '' } : null; }
export const testsIn = project => { const { enquiries } = json(path.join(project, RECORD)) || {}; return Array.isArray(enquiries) ? enquiries.filter(one => one && typeof one === 'object') : []; };
/** What the owner has said about a form's own words, by the question's id. */
export const answeredIn = project => json(path.join(project, RECORD))?.answered || {};
const place = page => (page.address === '/' ? 'the home page' : page.address);

/** Did pressing it send it to where it says it goes? */
const wentHome = ({ item, to }) => { if (!to) return false; const key = formKey(item), at = /^https?:/i.test(to) ? to : samePage(to); return key === 'netlify' || (key === 'script' ? true : /^https?:/i.test(key) ? at.startsWith(key) : at === samePage(key)); };
/** What came of pressing the forms that have changed since they were proven, by what sends them: { [sendsBy]: '' or why not }. */
export const pressedOn = (site, results) => Object.fromEntries(results.map(one => [sendsBy(site, one.item), wentHome(one) ? '' : one.dead ? 'nothing was sent' : one.to ? 'it went somewhere else' : one.why?.startsWith('I pressed') ? 'nothing happened' : one.why || 'nothing happened']));
/** What the owner should hear when nobody can tell from here whether a message gets through, or ''. */
function doubt(site, { page, to }) {
  const how = /^\//.test(to) && answers(site, to), at = how && samePage(to); if (!how || how === true) return ''; const from = `The form on ${place(page)} sends to`;
  // Some hosts look for a page before they look at a rule, and then nobody has the message.
  if (site.keys.has(at)) return `${from} ${at === page.key ? 'its own address' : at}, where there's a page as well. Only a setting on your host passes the message on, and some hosts show the page instead. With your yes, one real message through it will show which.`;
  if (how === 'back') return `${from} ${at}, and nothing in this site answers there. It only works if your host already has it. With your yes, one real message through it will show.`;
  if (how === 'anywhere') return `${from} ${at}. Nothing is set up for that address alone, only something that covers your whole site, and I can't tell whether it takes the message. With your yes, one real message through it will show.`;
  if (how === 'bare') return `${from} ${at}. Your host has a rule for everything under ${at}, and I can't tell whether it covers ${at} itself. With your yes, one real message through it will show.`;
  return how === 'built' ? `${from} ${at}. That part only runs while the site is being built, as far as I can tell, so it may not be there to take a message. Shall I set it to run whenever one comes?` : '';
}
/** Is this form's proof still about this site? { proven } or { why, say }. */
function judge(site, item, kinds, pressed, silent) {
  const now = stamp(site, item), tests = testsIn(site.project).filter(one => one.form === now.form), same = one => one.boxes === now.boxes && one.sender === now.sender, mine = tests.filter(same), live = liveAt(site);
  const test = mine.findLast(one => one.inbox === now.inbox && one.receiver === now.receiver && one.address === live?.address && one.production) || mine.at(-1), again = 'so it needs one more test.';
  if (!test) {
    const others = kinds.filter(one => one !== item).map(one => stamp(site, one)), gone = tests.some(one => one.seen === true && !others.some(other => other.form === one.form && other.boxes === one.boxes && other.sender === one.sender));
    return gone ? { why: 'form', say: `That form has changed since the last test, ${again}` } : { why: 'untried', say: theirs(site, item.to) ? `The form on ${place(item.page)} sends to ${/^\//.test(item.to) ? samePage(item.to) : item.to}, and nothing in this site answers there. It only works if your host already has it. With your yes, one real message through it will show.` : doubt(site, item) };
  }
  if (test.seen === false) return { why: 'lost', test, say: `${NOBODY} ${test.accepted ? 'A test was sent and it didn\'t arrive.' : 'I tried the form and no message came.'} Want me to find out why?` };
  if (test.seen !== true) return { why: 'waiting', test, say: '' };
  const say = test.inbox !== now.inbox ? ['inbox', 'The inbox has changed since the last test'] : test.receiver !== now.receiver ? ['receiver', 'What receives your form has changed since the last test'] : !live ? ['offline'] : !test.production ? ['preview', 'The last test went through a preview and not your live site'] : test.address !== live.address ? ['address', `The last test was at ${hostName(test.address)}, and your site is at ${hostName(live.address)} now`] : hostKey(test.host) !== hostKey(live.host) ? ['host', `Your site has moved to ${({ vercel: 'Vercel', netlify: 'Netlify', cloudflare: 'Cloudflare' })[hostKey(live.host)] || live.host || 'another host'} since the last test`] : null;
  if (!say) for (const each of item.all) {
    const by = sendsBy(site, each), came = pressed[by]; if (test.sends?.includes(by) || came === '') continue; const where = `the form on ${place(each.page)}`;
    return came === undefined ? { why: 'unpressed', test, press: item.all.filter(one => one.form && ![...(test.sends || []), ...Object.keys(pressed)].includes(sendsBy(site, one))), say: silent ? `I couldn't check that ${where} still sends, because ${SILENT}. Its page has changed since the last test, so it needs one more.` : `The page with ${where} has changed since the last test, and nobody has pressed its button to see. It needs that, or one more test.` } : { why: 'pressed', test, say: `I pressed the button on ${where} and it didn't send: ${came}. It needs putting right, then one more test.` };
  }
  return say ? { why: say[0], test, say: say[0] === 'offline' ? 'Your site isn\'t online yet. Once it is, it needs one more test.' : `${say[1]}, ${again}` } : { proven: true, test };
}
/** Our receiver turns away a message with no way to answer it, so a form with no box for one can never send. */
const refused = (site, { form, to }) => to === RECEIVER && Boolean(form) && fs.existsSync(path.join(site.project, BEHIND[0])) && !boxes(form).some(item => /e-?mail|phone|mobile|tel/i.test(item.attrs.name));
export const REFUSED = 'it has no box for an email address or a phone number, so it turns every message away';

/** A file that hands what it's sent to the starter's receiver, and does nothing else with it. */
const door = code => /launch\/enquiry(?:\.\w+)?["']/.test(code) && (code.match(/\bimport\b|\brequire\s*\(/g) || []).length < 2 && !/\bfetch\s*\(|_took/.test(code);
/** The starter's receiver, when that's certainly what answers here and nothing else could take the message first. '' for anybody else's, which has rules of its own. */
const starters = site => (answers(site, RECEIVER) === true && !answers(site, RECEIVER, '', door) ? read(path.join(site.project, BEHIND[0])) : '');
/** The site's own names, as an address starts. */
const here = site => [liveAt(site)?.address, origin(site.facts?.url)].filter(Boolean);
/** Is this the starter's address, however it's written? */
export const toOurs = (site, to) => { const url = URL.parse(to, 'https://x.invalid'); return /^(?:\/|https?:)/i.test(to) && Boolean(url) && (url.host === 'x.invalid' || here(site).includes(url.origin)) && samePage(url.pathname) === RECEIVER; };
const INBOX = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/; // as the receiver reads it
/** It would go to the starter's receiver, which has no inbox to send it on to. */
const unset = (site, { to }) => toOurs(site, to) && !INBOX.test(json(path.join(site.project, 'enquiries.json'))?.to || '') && /enquiries\.json["'][^]*!EMAIL\.test\(settings\.to\)/.test(starters(site));
/**
 * Pressing it sent nothing, and it said it isn't connected: the audit tells the owner that already. The starter's own form says
 * so to visitors, and still counts as sending when it's pressed, so the owner has to hear it here.
 */
const heard = ({ all }, unproven) => all.every(({ page }) => unproven.some(([at, why]) => at === page && /isn't connected/.test(why)));

/**
 * Could the starter's receiver turn these away? It wants to know how long a form took to fill in, to tell a person from a
 * robot. A form the browser sends is asked for one more press, and that says it. One a script sends without it is refused,
 * unless the script does something about that, which can't be told from here. So this is only ever a question. `posts` is every
 * message that left when the form was pressed: [{ url, method, dest, said }]. One with a file on it, or no email address or
 * phone number, is refused for that and not for this, and one that went anywhere else as well may have reached somebody there.
 */
export function turnedAway(site, posts = []) {
  const silent = said => !said.includes('_took') || /name="_took"\r\n(?:[^\r\n]+\r\n)*\r\n\r\n|[\s&]_took=(?:&|$)|"_took":(?:""|null)/.test(said);
  return posts.length > 0 && posts.every(({ url, method, dest, said }) => method === 'POST' && toOurs(site, url) && dest === 'empty' && /(?:name="|[\s&]|[{,]")[^"&=]*(?:e-?mail|phone|mobile|tel)[^"&=]*(?:"|=)/i.test(said) && !/filename="[^"]/.test(said) && silent(said)) && /if \(!\(Number\(took\) >= QUICKEST\)\)/.test(starters(site));
}

/**
 * The most a whole message can weigh on its way to a function on Vercel, in megabytes. It's the default, and a setting raises
 * it: https://vercel.com/docs/functions/limitations. That's usually set on the host, where it can't be read from here.
 */
const VERCEL = 4.5, RAISED = /VERCEL_SUPPORT_LARGE_REQUEST_BODY/;
/**
 * Forms with a place for a file that can't get through, often kept from an old site whose own host took them:
 * [{ page, never, say, id }]. `never` is true when no message can, because it won't send without a file. `id` is there when
 * the owner's answer settles it.
 */
export function filesLost(site, kinds) {
  const ours = /take files yet/.test(read(path.join(site.project, BEHIND[0]))), vercel = (hostKey(liveAt(site)?.host) || (site.onVercel ? 'vercel' : '')) === 'vercel' && !['vercel.json', 'package.json'].some(name => RAISED.test(read(path.join(site.project, name))));
  return kinds.flatMap(({ page, form, to }) => {
    const files = form ? [...walk(form)].filter(item => item.tag === 'input' && /^file$/i.test(item.attrs.type || '') && !('disabled' in item.attrs)) : []; if (!files.length) return [];
    if (to === RECEIVER && ours) return [{ page, never: files.some(item => 'required' in item.attrs), say: `The form on ${place(page)} has a place for a file, and what receives it can't take files yet. Anybody who adds one is told nothing was sent. Shall I take that box out, or send the form somewhere that takes files?` }];
    const most = Math.max(0, ...[...words(form).matchAll(/(\d+(?:\.\d+)?)\s?(?:MB\b|megabytes?\b)/gi)].map(match => Number(match[1])));
    return vercel && most >= VERCEL && /^\//.test(to) && answers(site, to) === true ? [{ page, never: false, id: print([page.address, to, most]).slice(0, 12), say: `The form on ${place(page)} says it takes files up to ${most} MB. Your host, Vercel, stops a message over ${VERCEL} MB by default, with everything in it counted together. Unless you've had that raised, shall I say 4 MB in all, or send files another way?` }] : [];
  });
}
export const NO_FILES = "it won't send without a file, and what receives it can't take one, so no message can get through";

/**
 * The pages with a form that left the time out (`untimed` in `sent`), until a message has been seen to arrive through that very
 * form, as it and what's behind it stand now. Two alike on one page, and the starter's own with another sender, share a proof,
 * so there the test has to have gone `through` this one.
 */
export function untimed(site, { sent = [], pressed = {} } = {}) {
  const known = { ...(json(path.join(site.project, RECORD))?.pressed || {}), ...pressed }, kinds = toTheOwner(site, sent);
  const seen = (one, item) => { const { proven, test } = judge(site, item, kinds, known); return proven && ((stamp(site, item).sender && item.all.filter(({ page }) => page === one.page).length < 2) || test.through === sendsBy(site, one)); };
  return sent.filter(one => one.untimed && !kinds.some(item => item.all.includes(one) && seen(one, item))).map(({ page }) => page);
}
/** `sent`: what each form was seen to do, as [{ page, form, to }]. `to` is an address, or 'netlify' for a form the host collects. */
export function enquiries(site, { sent = [], dead = [], unproven = [], untried = [], pressed = {}, silent = false } = {}) {
  const known = { ...(json(path.join(site.project, RECORD))?.pressed || {}), ...pressed };
  const kinds = toTheOwner(site, sent), lost = [], never = kinds.filter(item => refused(site, item));
  for (const { page, to } of kinds) {
    if (to === 'netlify' ? elsewhere(site) : /^https?:/i.test(to) ? UNFINISHED.test(to) : /^\//.test(to) && !answers(site, to) && !theirs(site, to)) lost.push({ page, say: to === 'netlify' ? `The form on ${place(page)} is set up for Netlify to collect, and this site is somewhere else.` : /^https?:/i.test(to) ? `The form on ${place(page)} still sends to a stand-in address.` : `The form on ${place(page)} sends to ${samePage(to)}, and nothing in this project answers there.` });
  }
  if (dead.length || lost.length) return { answer: 'no', why: 'nowhere', kinds, say: lost.length ? `${NOBODY} ${[...new Set(lost.map(item => item.say))].slice(0, 2).join(' ')} Want me to connect it to your inbox?` : NOBODY };
  if (never.length) return { answer: 'no', why: 'refused', kinds, refused: never.map(item => item.page), say: `The form on ${place(never[0].page)} has a fault: ${REFUSED}. Want me to add one?` };
  const judged = kinds.map(item => ({ item, ...judge(site, item, kinds, known, silent) }));
  for (const one of judged) if (one.why === 'untried' && !one.say && unset(site, one.item) && !heard(one.item, unproven)) Object.assign(one, { why: 'nowhere', say: `${kinds.every(item => unset(site, item)) ? `${NOBODY} ` : ''}The form on ${place(one.item.page)} sends to ${RECEIVER}, and no inbox is set for it. Want me to connect it to your inbox?` }); // another form may well be reaching them
  const open = judged.filter(one => !one.proven), worst = open.find(one => one.why === 'lost') || open.find(one => one.say && one.why !== 'nowhere') || open.find(one => one.say) || open[0], some = judged.some(one => one.proven);
  if (!judged.length) return { answer: 'not proven', why: 'untried', kinds, say: '' };
  if (!worst) { const last = judged.map(one => one.test).sort((a, b) => String(a.at).localeCompare(String(b.at))).at(-1); return [...unproven, ...untried].every(([page]) => kinds.some(item => item.page === page)) ? { answer: 'yes', kinds, say: '', test: last } : { answer: 'not proven', why: 'untried', kinds, say: '' }; }
  return { answer: worst.say?.startsWith(NOBODY) ? 'no' : 'not proven', why: worst.why, kinds, next: worst.item, test: worst.test, press: judged.flatMap(one => one.press || []), say: worst.say || (some ? `Nobody has seen an enquiry arrive from the form on ${place(worst.item.page)} yet.` : '') };
}
