// Proof that an enquiry reaches the owner. One marked message goes through one live form, the way a visitor
// would send it, and only the owner can say it arrived: the email carries two words, and they're kept here as
// a slow fingerprint, so nobody can answer for them. Nothing is sent before they've said yes. How long the
// proof lasts is audit/enquiries.mjs's to say: until the site, the form or the inbox is another one.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicJson, confined, fail, readState } from '../project.mjs';
import { readPage, readSite, isLocal } from '../audit/site.mjs';
import { boxesOf, enquiries, formsOf, liveAt, pressedOn, sendsBy, stamp, testsIn, toOurs, toTheOwner, NOBODY, RECORD } from '../audit/enquiries.mjs';
import { pressForms } from '../audit/forms.mjs';
import { fillAndSend, listen, outcome } from './fill.mjs';
import { press, startBrowser } from '../audit/press.mjs';

const SETTINGS = 'enquiries.json', ADDRESS = '/api/enquiry', TRIES = 5;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/;
const WORDS = 'ANCHOR BANJO BASKET BEACON BISCUIT BUTTON CANDLE CANOE CARAVAN CASTLE CEDAR CHERRY COMPASS COPPER CORAL CRICKET CURTAIN DAISY DOLPHIN FEATHER FERRY GARDEN GINGER GUITAR HAMMOCK HARBOUR HONEY JACKET KETTLE LADDER LANTERN LEMON MAGNET MARBLE MEADOW MITTEN ORCHARD PADDLE PEBBLE PELICAN PEPPER PICNIC PILLOW PLANET POCKET RIBBON ROCKET SADDLE SANDAL TEAPOT THIMBLE TIMBER TRUMPET TULIP TURTLE UMBRELLA VELVET VIOLIN WAGON WALNUT WHISTLE WILLOW WINDOW ZEBRA'.split(' ');
const json = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
export const readOpen = project => json(path.join(project, RECORD)) || {};
export function saveOpen(project, value) { fs.mkdirSync(confined(project, '.palate'), { recursive: true }); atomicJson(confined(project, RECORD), value); return value; }
export const settings = project => json(path.join(project, SETTINGS));

const UNCHECKED = 'Nobody has checked that enquiries reach you.';
/** Where they already go, when that isn't an inbox set here, and where that was said. */
const already = project => { const { at = '', said = '' } = settings(project) || {}; return at && said.trim() ? { at, said: said.trim() } : null; };
/** It's part of the finished pages. Set after they passed, it means passing them again, and `release` would only say no. */
const AGAIN = project => (readState(project).verification?.some(one => one.result === 'passed') ? 'This changes the build that passed, so run `prove` again, refresh the `option`, run `verify`, and only then `release`. ' : 'Run `prove` after this. ');
/** The site's own rules say where its forms may post. This adds the new place and takes the last one out. */
function allow(project, last, next) {
  const from = url => (/^https:/i.test(url || '') ? new URL(url).origin : ''), out = from(last), into = from(next); if (out === into) return;
  for (const name of ['vercel.json', 'public/_headers']) {
    const file = path.join(project, name); if (!fs.existsSync(file)) continue; const text = fs.readFileSync(file, 'utf8');
    const now = text.replace(/form-action ([^;"\n]*)/g, (_, list) => { const kept = list.trim().split(/\s+/).filter(one => one !== out); return `form-action ${[...kept, ...(into && !kept.includes(into) ? [into] : [])].join(' ')}`; }); if (now !== text) fs.writeFileSync(file, now);
  }
}
/** Do enquiries reach the owner? { answer, say, why, to, seenAt, forms, own }. `say` is there until they've seen one. */
export async function reaching(project, { press = true } = {}) {
  const site = await readSite(project), to = settings(project)?.to || '';
  if (site.missing) return { answer: 'not proven', say: NOBODY, to, forms: 0, own: true };
  const sent = formsOf(site), own = sent.some(form => toOurs(site, form.to)) && Boolean(settings(project)); if (!sent.length) return { answer: 'no form', say: '', to, forms: 0, own };
  let found = enquiries(site);
  // Something that sends the form has changed. Press its button once, and remember what came of it.
  if (press && found.press?.length) { const here = new Set(sent.map(one => sendsBy(site, one))), pressed = await pressForms(site, found.press), came = pressedOn(site, pressed.came), open = readOpen(project); if (pressed.silent) found = enquiries(site, { silent: true, pressed: came }); if (Object.keys(came).length) { saveOpen(project, { ...open, pressed: { ...Object.fromEntries(Object.entries(open.pressed || {}).filter(([by]) => here.has(by))), ...came } }); found = enquiries(site, { silent: pressed.silent }); } }
  if (found.answer === 'yes') return { answer: 'yes', say: '', to: found.test.to || to, seenAt: found.test.at, forms: sent.length, own, goes: already(project) };
  // A form an older site sends somewhere else may have worked for years. All that's known is that nobody has checked.
  const say = found.why === 'nowhere' && own && found.say.startsWith(NOBODY) ? NOBODY : found.why === 'nowhere' && /nothing in this project answers/.test(found.say) ? found.say : found.say || (own ? NOBODY : UNCHECKED);
  return { answer: found.answer, why: found.why, say, to, forms: sent.length, own, goes: already(project), next: found.next, waiting: found.why === 'waiting' && (found.test.accepted ? 'sent' : 'tried'), accepted: Boolean(found.test?.accepted), failed: found.why === 'lost' };
}

/** Which inbox, and the address enquiries come from. The sender already set stays unless a new one is given. Or `at`, when they already go somewhere else. */
export function setInbox(project, { to, from, at, said }) {
  const now = settings(project); if (!now) fail('This site was made without the form that emails you, so there\'s no inbox to set.');
  if (at !== undefined) {
    const place = String(at).trim(), who = typeof said === 'string' ? said.trim() : ''; if (!/^(?:https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]+)$/i.test(place) || (/^https/i.test(place) && !URL.canParse(place))) fail(`"${at}" isn't an address a form can post to. It starts with https://, or with / for something on their own host.`);
    if (!who) fail('Say where the client or the project said enquiries go there: {"at":"...","said":"about.md: ..."}. Never assume a place. If nobody has said, ask.');
    fs.writeFileSync(path.join(project, SETTINGS), `${JSON.stringify({ to: '', from: '', at: place, said: who }, null, 2)}\n`); allow(project, now.at, place);
    return { ok: true, say: [`The form will post to ${place}, where enquiries already go. Nobody has seen one arrive that way yet.`], next: `Check the names that place expects for each box, and rename the form's boxes to match. ${AGAIN(project)}Once it's live, and after the owner's yes, \`open test\` shows whether one arrives.` };
  }
  if (!EMAIL.test(String(to || '').trim())) fail(`"${to || ''}" isn't an email address. Ask the owner which inbox enquiries should go to.`);
  const sender = String(from ?? now.from ?? '').trim(); if (sender && !EMAIL.test(sender)) fail(`"${sender}" isn't an email address.`);
  if (from && isShared(sender)) fail(`${sender} is Resend's own shared address, not the owner's. Leave "from" out until their own domain is ready.`);
  fs.writeFileSync(path.join(project, SETTINGS), `${JSON.stringify({ to: to.trim(), from: sender, at: '', said: '' }, null, 2)}\n`); allow(project, now.at, '');
  return { ok: true, say: [`Enquiries will go to ${to.trim()}, from ${sender && !isShared(sender) ? sender : 'Resend\'s shared address for now'}. Nothing has been sent yet.`], next: `${AGAIN(project)}Until the host has the key, the form goes on telling people it isn't connected: \`open\` has the steps. If the site has a privacy page, it should say that Resend carries the message to the inbox.` };
}
/** The address Resend lends out for trying things. It's nobody's own. */
export const isShared = sender => /@(?:[\w-]+\.)*resend\.dev$/i.test(sender || '');

const words = text => String(text).toUpperCase().replace(/[^A-Z]+/g, ' ').trim(), slow = (text, salt) => crypto.scryptSync(words(text), salt, 32, { N: 2 ** 16, r: 8, maxmem: 2 ** 27 }).toString('hex');
const on = page => (page === '/' ? 'the home page' : page), origin = url => { try { return new URL(url).origin; } catch { return ''; } }, wait = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Our receiver says yes in these words, and only once the email service has the message. Any other answer is a no. */
const accepted = ({ status, text }) => { if (status !== 200) return false; try { return JSON.parse(text).ok === true; } catch { return /your message has been sent/i.test(text); } }, answerIn = ({ text }) => { try { return String(JSON.parse(text).say || ''); } catch { return text.replace(/<title>[^]*?<\/title>|<style>[^]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160); } };
/** One message through one live form, after the owner's yes. The next one nobody has seen arrive, unless `form` says which. */
export async function sendTest(project, input, { browse = startBrowser, patience = 60 } = {}) {
  if (typeof input.agreed !== 'string' || !input.agreed.trim()) fail('Ask the owner first: "Can I send one test message through your form, so we know it reaches you?" Then run this with {"agreed":"<what they said>"}.');
  const site = await readSite(project), { to = '' } = settings(project) || {}, release = site.state?.release, live = site.missing ? null : liveAt(site), address = input.url || release?.url || live?.address;
  if (!address) return { ok: false, say: ['The site isn\'t online yet, so there\'s no live form to try.'], next: 'Put it online first, record it with `release`, then try the form. `open` shows the steps.' };
  if (!origin(address)) fail(`"${address}" isn't a web address.`);
  // On a test bench a stand-in on this computer is opened in place of the live address. Nobody else sets this.
  const standIn = process.env.PALATE_STAND_IN, at = origin(address), opened = origin(standIn) || at;
  if (isLocal(new URL(opened).hostname) && !standIn) fail('That address only opens on this computer. The test has to go through the live site, or it proves nothing about it.');
  if (site.missing) fail('Build the site first, so its forms can be found.');
  const can = formsOf(site).filter(item => !/^mailto:/i.test(item.to)), kinds = toTheOwner(site).filter(item => can.some(one => one.form === item.form)), state = enquiries(site), item = input.form ? can.find(one => [one.to, one.page.address].includes(input.form)) : kinds.find(one => one.form === state.next?.form) || kinds[0];
  if (input.form && !item) fail(`No form here sends to ${input.form}, or is on that page.`);
  if (!item) return { ok: false, say: ['There\'s no form here I can test. Send yourself a message the way a customer would, and tell me if it arrives.'] };
  // Their yes was for their own form. Another company's is a question of its own.
  const away = /^https?:/i.test(item.to) && ![at, live?.address, origin(site.facts?.url)].includes(origin(item.to)) ? new URL(item.to).hostname : '';
  if (away && input.form !== item.to) return { ok: false, say: [`The form on ${on(item.page.address)} sends to ${away}, another company. Can I send one test message through it?`], next: `Only after a yes to that: {"agreed":"<what they said>","form":"${item.to}"}.` };
  const word = `${WORDS[crypto.randomInt(WORDS.length)]} ${WORDS[crypto.randomInt(WORDS.length)]}`, index = item.page.of('form').indexOf(item.form), ours = toOurs(site, item.to) && Boolean(settings(project)); let browser, problem = '', said = null, heard = null;
  try {
    try { browser = await browse(); } catch (error) { if (error.code !== 'SILENT') throw error; return { ok: false, sent: false, say: [`I couldn't try the form, because ${error.message}. Nothing was sent.`], next: 'Try once more. If it happens again, ask the owner to fill the form in themselves, and to say when the message arrives.' }; }
    const tab = await browser.newPage({ width: 1280, height: 900 });
    try {
      await tab.goto(new URL(item.page.address, opened).href); await wait(patience * 42);
      const found = await tab.run(async () => ({ html: await fetch(location.href).then(reply => reply.text()), origin: location.origin })), bare = url => new URL(url).host.replace(/^www\./, '');
      const page = readPage(String(found.html), item.page.address), theirs = page.of('form')[index], uses = one => [...one.of('script').map(node => node.attrs.src), ...one.rel('stylesheet').map(node => node.attrs.href)].filter(Boolean);
      if (bare(found.origin) !== bare(opened)) problem = `${new URL(at).host} sends people on to ${new URL(found.origin).host}, so nothing was sent`;
      else if (!theirs || boxesOf(theirs) !== boxesOf(item.form) || uses(item.page).some(one => !uses(page).includes(one))) problem = 'the form on the live page isn\'t the one here, so nothing was sent. Publish the finished site, then try again';
      else { await tab.run(listen, ADDRESS); problem = (await tab.run(fillAndSend, index, { email: to || 'test@example.com', words: `This is a test of your website's form, sent by Claude. The words are ${word}.` }).catch(() => ({}))).problem || await press(tab); }
      for (let i = 0; i < patience && !heard && !(said && !said.sent) && !problem; i++) { await wait(250); const now = await tab.run(outcome, index, ADDRESS).catch(() => null); said = now?.said || said; heard = now?.heard || heard; }
    } finally { await tab.close(); }
  } finally { await browser?.close(); }
  // The page can say what it likes. What the receiver answered is what happened.
  const unset = ours && !to && state.why === 'nowhere', no = heard && !accepted(heard) ? answerIn(heard) || `an answer of ${heard.status}` : said && !said.sent ? said.text || 'it wasn\'t sent' : '', place = on(item.page.address);
  if (problem || no) return { ok: false, sent: false, say: [...(state.answer === 'yes' || (unset && !state.say.startsWith(NOBODY)) ? [] : [(unset ? '' : state.say) || NOBODY]), problem ? `I couldn't test the form on ${place}: ${problem}.` : `The form on ${place} said: "${said?.text || no}"${said?.sent ? ` But no message left, because the answer behind it was "${no}"` : ''}`], next: /isn't connected/.test(no) ? 'The host doesn\'t have the key, or no inbox is set. Do the "inbox" step in `open`, publish again, then send another test.' : problem ? 'Put that right, then send another test.' : /one more press|very quick|has a fault/i.test(no) ? 'This form has a sender of its own that doesn\'t say how long it took to fill in. Use the starter\'s `Enquiry`, or send that time as `_took` in milliseconds, publish, then send another test.' : 'Look at why before trying again. In the Resend dashboard, Emails and Logs show what it refused. While enquiries come from its shared address, the inbox has to be the one the Resend account was made with.' };
  const sent = ours && Boolean(heard);
  const mine = stamp(site, toTheOwner(site).find(one => one.all.some(each => each.form === item.form)) || item), salt = crypto.randomBytes(12).toString('hex'), before = testsIn(project).filter(one => !(one.form === mine.form && one.boxes === mine.boxes && one.sender === mine.sender && one.address === at));
  saveOpen(project, { ...readOpen(project), enquiries: [...before, { ...mine, through: sendsBy(site, item), sent: new Date().toISOString(), to, address: at, host: release?.host || '', production: live?.address === at, seen: null, accepted: sent, salt, word: slow(word, salt), tries: 0 }].slice(-12) });
  return { ok: true, sent, say: [sent ? `I've sent a test through the form on ${place}. It should be ${to ? `at ${to}` : 'in your inbox'} within a minute or two. Look in junk as well. There are two words in it in capital letters: what are they?` : `I filled in the form on ${place} and pressed send. I can't tell whether it was sent. Look in ${ours && to ? to : 'the inbox it goes to'}, and in junk. If a message came, there are two words in it in capital letters: what are they?`], next: 'Wait for the owner. Record the words they give with `open arrived` and {"word":"..."}, or {"arrived":false} if it isn\'t there. You can\'t answer this for them.' };
}
export async function arrived(project, input) {
  const open = readOpen(project), tests = testsIn(project), waiting = tests.filter(one => one.word && one.seen !== true), last = waiting.at(-1), save = (one, change) => saveOpen(project, { ...open, enquiries: tests.map(item => (item === one ? { ...item, ...change } : item)) });
  if (!last) return { ok: false, say: ['No test is waiting for an answer.'], next: 'Send one with `open test`.' };
  if (input.arrived === false) { save(last, { seen: false, at: new Date().toISOString() }); return { ok: false, say: [(await reaching(project)).say], next: `Check with the owner, one at a time: is it in junk; is ${last.to || 'the inbox'} spelt right; is it the address the Resend account was made with. In the Resend dashboard, Emails shows whether it was delivered. Then send another test.` }; }
  if (typeof input.word !== 'string') fail('Give the two words the owner read in the email: {"word":"..."}. If it never came: {"arrived":false}.');
  const right = waiting.find(one => slow(input.word, one.salt) === one.word);
  if (!right) {
    const tries = (last.tries || 0) + 1; if (tries >= TRIES) { save(last, { word: '', tries }); return { ok: false, say: ['That\'s five answers that don\'t match, so that test is closed. Shall I send a new one?'], next: 'Only after their yes: `open test`.' }; }
    save(last, { tries }); return { ok: false, say: ['Those aren\'t the words in the last test. There may be an older test in the inbox: look at the newest one.'], next: `Never guess it. ${TRIES - tries} more and this test is closed.` };
  }
  save(right, { word: '', seen: true, at: new Date().toISOString() }); const now = await reaching(project);
  return { ok: true, say: now.answer === 'yes' ? [`A test enquiry reached you${right.to ? ` at ${right.to}` : ''}, through your live form.`] : ['That one arrived.', now.say] };
}
