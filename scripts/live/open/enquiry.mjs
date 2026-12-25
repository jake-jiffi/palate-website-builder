// Proof that an enquiry reaches the owner. One marked message goes through the live form, the way a
// visitor would send it, and only the owner can say it arrived: the email carries a word, and the word is
// kept here as a fingerprint, so nobody can answer for them. Nothing is sent before they've said yes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicJson, confined, fail, readState, sha256, stable } from '../project.mjs';
import { readSite, isLocal } from '../audit/site.mjs';
import { walk } from '../audit/html.mjs';
import { enquiries, NOBODY, RECORD } from '../audit/enquiries.mjs';
import { fillAndSend } from './fill.mjs';
import { openBrowser } from '../motion/browser.mjs';

const SETTINGS = 'src/launch/enquiry.json', ADDRESS = '/api/enquiry';
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/;
const WORDS = 'ANCHOR BANJO BASKET BEACON BISCUIT BUTTON CANDLE CANOE CARAVAN CASTLE CEDAR CHERRY COMPASS COPPER CORAL CRICKET CURTAIN DAISY DOLPHIN FEATHER FERRY GARDEN GINGER GUITAR HAMMOCK HARBOUR HONEY JACKET KETTLE LADDER LANTERN LEMON MAGNET MARBLE MEADOW MITTEN ORCHARD PADDLE PEBBLE PELICAN PEPPER PICNIC PILLOW PLANET POCKET RIBBON ROCKET SADDLE SANDAL TEAPOT THIMBLE TIMBER TRUMPET TULIP TURTLE UMBRELLA VELVET VIOLIN WAGON WALNUT WHISTLE WILLOW WINDOW ZEBRA'.split(' ');
const json = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
export const readOpen = project => json(path.join(project, RECORD)) || {};
export function saveOpen(project, value) { fs.mkdirSync(confined(project, '.palate'), { recursive: true }); atomicJson(confined(project, RECORD), value); return value; }
export const settings = project => json(path.join(project, SETTINGS));

/** What the proof was about: the inbox and everything between the form and it. */
const wiring = project => sha256(stable([SETTINGS, 'src/launch/enquiry.mjs', 'api/enquiry.js', 'functions/api/enquiry.js', 'netlify/functions/enquiry.mjs'].map(name => [name, fs.existsSync(path.join(project, name)) ? sha256(fs.readFileSync(path.join(project, name))) : null])));
/** A new inbox or a changed handler starts with nothing proven. */
export function freshen(project) { const open = readOpen(project); if (open.enquiry?.wiring && open.enquiry.wiring !== wiring(project)) { const { enquiry, ...rest } = open; saveOpen(project, rest); return true; } return false; }

/** Where the finished pages' forms go, by reading them: [{ page, to }]. */
export function formsOf(site) {
  return site.pages.filter(page => !page.lost).flatMap(page => page.of('form').filter(form => form.attrs.role !== 'search' && !/^get$/i.test(form.attrs.method || 'get') && form.attrs.action).map(form => ({ page, form, to: /^(?:https?:|mailto:)/i.test(form.attrs.action) ? form.attrs.action : new URL(form.attrs.action, `https://x.invalid${page.address}`).pathname })));
}
/** Forms that ask who somebody is and send by script alone, so reading the page can't say where to. */
const unread = site => site.pages.some(page => !page.lost && page.of('form').some(form => !form.attrs.action && form.attrs.role !== 'search' && [...walk(form)].some(item => item.tag === 'textarea' || (item.tag === 'input' && /^(?:email|tel)$/i.test(item.attrs.type || '')))));
/** Do enquiries reach the owner? { answer, say, to, seenAt, forms, own }. `say` is there until they've seen one. */
export async function reaching(project) {
  freshen(project); const site = await readSite(project), open = readOpen(project).enquiry, to = settings(project)?.to || '';
  if (site.missing) return { answer: 'not proven', say: NOBODY, to, forms: 0, own: true };
  const sent = formsOf(site), own = sent.some(form => form.to === ADDRESS) && Boolean(settings(project)), found = enquiries(site, { sent });
  if (!sent.length && unread(site)) return { answer: 'not proven', say: 'Nobody has checked that enquiries reach you.', to, forms: 1, own: false };
  if (!sent.length) return { answer: 'no form', say: '', to, forms: 0, own };
  if (found.answer === 'yes') return { answer: 'yes', say: '', to: open.to || to, seenAt: open.at, forms: sent.length, own };
  // A form an older site sends somewhere else may have worked for years. All that's known is that nobody has checked.
  const say = found.answer === 'no' && !/nothing in this project answers/.test(found.say) && !own ? found.say : own ? NOBODY : found.answer === 'no' ? found.say : 'Nobody has checked that enquiries reach you.';
  return { answer: found.answer, say, to, forms: sent.length, own, waiting: open?.seen === null && open.sent, failed: open?.seen === false };
}

/** Which inbox. Whoever answers for the shared sender can only be the one the email account was made with. */
export function setInbox(project, { to, from = '' }) {
  const now = settings(project); if (!now) fail('This site was made without the form that emails you, so there\'s no inbox to set.');
  if (!EMAIL.test(String(to || '').trim())) fail(`"${to || ''}" isn't an email address. Ask the owner which inbox enquiries should go to.`);
  if (from && !EMAIL.test(from)) fail(`"${from}" isn't an email address.`);
  fs.writeFileSync(path.join(project, SETTINGS), `${JSON.stringify({ to: to.trim(), from: from.trim() }, null, 2)}\n`); freshen(project);
  return { ok: true, say: [`Enquiries will go to ${to.trim()}${from ? `, from ${from.trim()}` : ''}. Nothing has been sent yet.`], next: 'If the site has a privacy page, it should say that Resend carries the message to the inbox. The host needs the key before anything arrives: `open` has the steps.' };
}

/** One message through each live form, after the owner's yes. */
export async function sendTest(project, input, { browse = openBrowser } = {}) {
  if (typeof input.agreed !== 'string' || !input.agreed.trim()) fail('Ask the owner first: "Can I send one test message through your form, so we know it reaches you?" Then run this with {"agreed":"<what they said>"}.');
  const { to = '' } = settings(project) || {}, release = readState(project).release, address = input.url || (release?.waitingFor || !release ? release?.url : release.url), site = await readSite(project);
  if (!address) return { ok: false, say: ['The site isn\'t online yet, so there\'s no live form to try.'], next: 'Put it online first, record it with `release`, then try the form. `open` shows the steps.' };
  let live; try { live = new URL(address); } catch { fail(`"${address}" isn't a web address.`); }
  if (isLocal(live.hostname) && process.env.PALATE_STAND_IN !== '1') fail('That address only opens on this computer. The test has to go through the live site, or it proves nothing about it.');
  if (site.missing) fail('Build the site first, so its forms can be found.');
  const wanted = new Map(); for (const form of formsOf(site)) if (!wanted.has(form.to) && !/^mailto:/i.test(form.to)) wanted.set(form.to, form);
  if (!wanted.size) return { ok: false, say: ['There\'s no form here I can test. Send yourself a message the way a customer would, and tell me if it arrives.'] };
  const word = WORDS[crypto.randomInt(WORDS.length)], came = [], failed = []; let browser;
  try {
    browser = await browse();
    for (const [target, { page, form }] of wanted) {
      const index = page.of('form').indexOf(form), tab = await browser.newPage({ width: 1280, height: 900 });
      try {
        await tab.goto(new URL(page.address, live.origin).href); await new Promise(resolve => setTimeout(resolve, 2500));
        const done = await tab.run(fillAndSend, index, { email: to || 'test@example.com', words: `This is a test of your website's form, sent by Claude. The word is ${word}.` }).catch(() => ({}));
        if (done.problem) { failed.push([page.address, done.problem]); continue; }
        let said = null; for (let i = 0; i < 60 && !said; i++) { await new Promise(resolve => setTimeout(resolve, 250)); said = await tab.run(at => { const one = document.querySelectorAll('form')[at]; return one?.dataset.result ? { sent: one.dataset.result === 'sent', text: one.querySelector('[data-enquiry-said]')?.textContent || '' } : null; }, index).catch(() => null); }
        if (said && !said.sent) failed.push([page.address, said.text]); else came.push(target);
      } finally { await tab.close(); }
    }
  } finally { await browser?.close(); }
  const where = failed.map(([page, why]) => `The form on ${page === '/' ? 'the home page' : page} said: "${why}"`);
  if (!came.length) return { ok: false, say: [NOBODY, ...where], next: failed.some(([, why]) => /isn't connected/.test(why)) ? 'The host doesn\'t have the key, or no inbox is set. Do the "inbox" step in `open`, publish again, then send another test.' : 'Look at why before trying again. In the Resend dashboard, Emails and Logs show what it refused. While enquiries come from its shared address, the inbox has to be the one the Resend account was made with.' };
  saveOpen(project, { ...readOpen(project), enquiry: { sent: new Date().toISOString(), to, form: came, origin: live.origin, seen: null, word: sha256(word), wiring: wiring(project) } });
  return { ok: true, say: [`I've sent a test through your live form to ${to || 'your inbox'}. It should be there within a minute or two. Look in junk as well. There's a word in it in capital letters: what is it?`, ...where], next: 'Wait for the owner. Record the word they give with `open arrived` and {"word":"..."}, or {"arrived":false} if it isn\'t there. You can\'t answer this for them.' };
}
export function arrived(project, input) {
  const open = readOpen(project), test = open.enquiry; freshen(project);
  if (!test?.sent || !readOpen(project).enquiry) return { ok: false, say: ['No test is waiting for an answer. The form or the inbox may have changed since the last one.'], next: 'Send one with `open test`.' };
  if (input.arrived === false) { saveOpen(project, { ...open, enquiry: { ...test, seen: false, at: new Date().toISOString() } }); return { ok: false, say: [`${NOBODY} The test left your site and didn't arrive.`], next: `Check with the owner, one at a time: is it in junk; is ${test.to} spelt right; is it the address the Resend account was made with. In the Resend dashboard, Emails shows whether it was delivered. Then send another test.` }; }
  if (typeof input.word !== 'string') fail('Give the word the owner read in the email: {"word":"..."}. If it never came: {"arrived":false}.');
  if (sha256(input.word.trim().toUpperCase()) !== test.word) return { ok: false, say: ['That isn\'t the word in the last test. There may be an older test in the inbox: look at the newest one.'] };
  const { word, ...rest } = test; saveOpen(project, { ...open, enquiry: { ...rest, seen: true, at: new Date().toISOString() } });
  return { ok: true, say: [`Enquiries reach you. You saw one arrive at ${test.to}.`] };
}
