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
import { walk } from './html.mjs';
import { SILENT } from './press.mjs';

export const RECORD = '.palate/open.json';
const RECEIVER = '/api/enquiry', BEHIND = ['src/launch/enquiry.mjs', 'src/launch/Enquiry.astro', 'api/enquiry.js', 'functions/api/enquiry.js', 'netlify/functions/enquiry.mjs'];
export const NOBODY = "Enquiries aren't reaching anyone yet.";
const UNFINISHED = /your[-_ ]?(?:form|id|key|endpoint)|form[-_]?id\b|x{4,}|placeholder|changeme|^https?:\/\/(?:www\.)?example\.(?:com|org|net)\b|[{}<>]|%7b/i;
const names = root => { try { return fs.readdirSync(root, { recursive: true }).map(name => String(name).split(path.sep).join('/')); } catch { return []; } };
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
/** An address rule from a host's settings, such as /api/:path* or /api/(.*). */
const covers = (rule, address) => { try { return new RegExp(`^${rule.replace(/[.+?^${}|[\]\\]/g, '\\$&').replace(/\/:\w+\*|\/\*|\/\(\.\*\)/g, '(?:/.*)?').replace(/:\w+|\*/g, '[^/]*')}/?$`).test(address); } catch { return true; } };

/** Is there anything in this project to answer a message sent to one of its own addresses? */
function answers(site, to) {
  const { project } = site, address = samePage(to);
  if (site.server.some(route => route.test.test(address))) return true;
  if (/^\/_actions(?:\/|$)/.test(address)) return names(path.join(project, 'src/actions')).length > 0;
  if (/^\/\.netlify\/functions\//.test(address)) return names(path.join(project, 'netlify/functions')).length > 0;
  // A file for it, in the places a host looks: api/ on Vercel, functions/ on Cloudflare, src/pages in Astro.
  for (const [folder, under] of [['api', '/api'], ['functions', ''], ['netlify/edge-functions', ''], ['src/pages', '']]) for (const name of names(path.join(project, folder))) {
    if (!/\.(?:[cm]?[jt]s|py|go|rb|php)$/.test(name)) continue;
    const route = `${under}/${name.replace(/\.\w+$/, '').replace(/(?:^|\/)index$/, '')}`.replace(/\/$/, '');
    if (covers(route.replace(/\[\[?\.\.\.[^\]]+\]\]?/g, '*').replace(/\/\*/g, '/:rest*').replace(/\[[^\]]+\]/g, ':part'), address)) return true;
  }
  const vercel = site.vercel || {}, rules = [...(vercel.rewrites || []), ...(vercel.redirects || []), ...(vercel.routes || [])].map(rule => rule.source || rule.src).filter(Boolean);
  const listed = [...read(path.join(project, 'public/_redirects')).split('\n'), ...read(path.join(site.root, '_redirects')).split('\n')].map(line => line.trim().split(/\s+/)[0]).filter(from => /^\//.test(from || ''));
  const toml = [...read(path.join(project, 'netlify.toml')).matchAll(/^\s*from\s*=\s*"([^"]+)"/gm)].map(match => match[1]);
  return [...rules, ...listed, ...toml].some(rule => covers(rule, address));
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
/** Is this form's proof still about this site? { proven } or { why, say }. */
function judge(site, item, kinds, pressed, silent) {
  const now = stamp(site, item), tests = testsIn(site.project).filter(one => one.form === now.form), same = one => one.boxes === now.boxes && one.sender === now.sender, mine = tests.filter(same), live = liveAt(site);
  const test = mine.findLast(one => one.inbox === now.inbox && one.receiver === now.receiver && one.address === live?.address && one.production) || mine.at(-1), again = 'so it needs one more test.';
  if (!test) {
    const others = kinds.filter(one => one !== item).map(one => stamp(site, one)), gone = tests.some(one => one.seen === true && !others.some(other => other.form === one.form && other.boxes === one.boxes && other.sender === one.sender));
    return gone ? { why: 'form', say: `That form has changed since the last test, ${again}` } : { why: 'untried', say: theirs(site, item.to) ? `The form on ${place(item.page)} sends to ${/^\//.test(item.to) ? samePage(item.to) : item.to}, and nothing in this site answers there. It only works if your host already has it. With your yes, one real message through it will show.` : '' };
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

/** `sent`: what each form was seen to do, as [{ page, form, to }]. `to` is an address, or 'netlify' for a form the host collects. */
export function enquiries(site, { sent = [], dead = [], unproven = [], untried = [], pressed = {}, silent = false } = {}) {
  const known = { ...(json(path.join(site.project, RECORD))?.pressed || {}), ...pressed };
  const kinds = toTheOwner(site, sent), lost = [], never = kinds.filter(item => refused(site, item));
  for (const { page, to } of kinds) {
    if (to === 'netlify' ? elsewhere(site) : /^https?:/i.test(to) ? UNFINISHED.test(to) : /^\//.test(to) && !answers(site, to) && !theirs(site, to)) lost.push({ page, say: to === 'netlify' ? `The form on ${place(page)} is set up for Netlify to collect, and this site is somewhere else.` : /^https?:/i.test(to) ? `The form on ${place(page)} still sends to a stand-in address.` : `The form on ${place(page)} sends to ${samePage(to)}, and nothing in this project answers there.` });
  }
  if (dead.length || lost.length) return { answer: 'no', why: 'nowhere', kinds, say: lost.length ? `${NOBODY} ${[...new Set(lost.map(item => item.say))].slice(0, 2).join(' ')} Want me to connect it to your inbox?` : NOBODY };
  if (never.length) return { answer: 'no', why: 'refused', kinds, refused: never.map(item => item.page), say: `The form on ${place(never[0].page)} has a fault: ${REFUSED}. Want me to add one?` };
  const judged = kinds.map(item => ({ item, ...judge(site, item, kinds, known, silent) })), open = judged.filter(one => !one.proven), worst = open.find(one => one.why === 'lost') || open.find(one => one.say) || open[0], some = judged.some(one => one.proven);
  if (!judged.length) return { answer: 'not proven', why: 'untried', kinds, say: '' };
  if (!worst) { const last = judged.map(one => one.test).sort((a, b) => String(a.at).localeCompare(String(b.at))).at(-1); return [...unproven, ...untried].every(([page]) => kinds.some(item => item.page === page)) ? { answer: 'yes', kinds, say: '', test: last } : { answer: 'not proven', why: 'untried', kinds, say: '' }; }
  return { answer: worst.why === 'lost' ? 'no' : 'not proven', why: worst.why, kinds, next: worst.item, test: worst.test, press: judged.flatMap(one => one.press || []), say: worst.say || (some ? `Nobody has seen an enquiry arrive from the form on ${place(worst.item.page)} yet.` : '') };
}
