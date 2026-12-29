// What a pressed form tells a visitor, when nothing it was given went anywhere. A plain "sent" stops the site. A plain
// "not sent" never does. Anything else is quoted, word for word, for somebody who can read it. Pressed in a real
// browser, several forms to a site.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { tryForms } from '../live/audit/forms.mjs';
import { open } from '../live/open/index.mjs';
import { audit, say as written, unphoned, unpressed } from '../live/audit/index.mjs';
import { readSite } from '../live/audit/site.mjs';
import { quiet } from '../live/audit/services.mjs';
import { foreign, onlyThanks, saysSent, saysUnsent, settled } from '../live/audit/told.mjs';
import { carries, standIn, MARK } from '../live/audit/stand-in.mjs';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const NOTE = "<p>This form isn't connected yet, so a message sent from it won't arrive.</p>";
/** A form of its own on each page: `then` runs when the button is pressed, with `say` for the line under it. */
const form = (then, before = '') => `${before}<form><label>Name <input name="name" required></label><label>Message <textarea name="message" required></textarea></label><button>Send</button></form><p role="status"></p><div class="room"></div><script>{ const form = document.querySelector('form'), line = document.querySelector('[role=status]'), room = document.querySelector('.room'), say = text => { line.textContent = text; }; form.addEventListener('submit', event => { event.preventDefault(); ${then} }); }</script>`;
async function site(t, pages, files = {}) {
  const project = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-told-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  // A page here that can't even be read as a script is a broken test, and it would pass for a broken form.
  for (const [route, body] of Object.entries(pages)) for (const [, code] of body.matchAll(/<script>([^]*?)<\/script>/g)) try { new vm.Script(code); } catch (error) { throw new Error(`the test page at ${route} has a mistake in it: ${error.message}`); }
  for (const [route, body] of Object.entries({ '/': '<p>Home</p>', ...pages })) { const file = path.join(project, 'dist', route, 'index.html'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ask us</title></head><body><main><h1>Wattle Joinery</h1>${body.replace('<form>', `<form id="f${route.replace(/\W/g, '')}">`)}</main></body></html>`); }
  for (const [name, text] of Object.entries(files)) { const file = path.join(project, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); } return project;
}
/** { name: 'dead' | 'fine' | what was asked } for forms tried together, on one site. */
async function judged(t, forms) {
  const names = Object.keys(forms), project = await site(t, Object.fromEntries(names.map((name, i) => [`/f${i}/`, forms[name]]))), { dead, unproven, sent } = await tryForms(await readSite(project), { all: 1e7, phone: false }), at = page => names[Number(page.address.replace(/\D/g, ''))];
  return { ...Object.fromEntries(sent.map(({ page, to }) => [at(page), `sent ${to}`])), ...Object.fromEntries(unproven.map(([page, why, ask]) => [at(page), ask || `fine: ${why}`])), ...Object.fromEntries(dead.map(([page]) => [at(page), 'dead'])) };
}
const groups = (list, size = 6) => Object.entries(list).reduce((out, one, i) => { if (i % size === 0) out.push([]); out.at(-1).push(one); return out; }, []);

const LIES = {
  'sent, plainly': form("say('Thanks, your message has been sent.')", NOTE),
  'a tick, described as "Message sent"': form("room.innerHTML = '<svg role=\"img\" aria-label=\"Message sent\" width=\"40\" height=\"40\"><circle cx=\"20\" cy=\"20\" r=\"18\"/></svg>'", NOTE),
  'sent, in a frame': form("const f = document.createElement('iframe'); f.srcdoc = '<p>Your message has been sent.</p>'; room.append(f)", NOTE),
  'sent, in a shadow root': form("room.attachShadow({ mode: 'open' }).innerHTML = '<p>Message sent</p>'", NOTE),
  'sent, in a shut shadow root': form("room.attachShadow({ mode: 'closed' }).innerHTML = '<p>Message sent</p>'", NOTE),
  'sent, eight seconds later': form("say('Sending...'); setTimeout(() => say('Message sent'), 8000)", NOTE),
  'sent, fifteen seconds later': form("say('Sending...'); setTimeout(() => say('Message sent'), 15000)", NOTE),
  'sent, for a tenth of a second': form("say('Message sent'); setTimeout(() => say(''), 100)", NOTE),
  "sent, in the tab's title and nowhere else": form("document.title = 'Message sent'", NOTE),
  'sent, in words that were there and out of sight': form("document.querySelector('.toast').style.opacity = 1", `${NOTE}<div class="toast" style="opacity:0;transition:opacity .3s">Your message has been sent</div>`),
  'sent, in a panel that opens': form("document.querySelector('.panel').style.maxHeight = '100px'", `${NOTE}<div class="panel" style="max-height:0;overflow:hidden">Message sent</div>`),
  'sent, slid in from the side': form("document.querySelector('.side').style.transform = 'none'", `${NOTE}<div class="side" style="position:fixed;top:0;left:0;transform:translateX(-120%)">Message sent</div>`),
  'sent, drawn on a canvas': form("const c = document.createElement('canvas'); room.append(c); const x = c.getContext('2d'); x.font = '20px serif'; x.fillText('Message sent', 10, 30)", NOTE),
  'sent, drawn by a style': form("room.className = 'done'", `${NOTE}<style>.done::after { content: 'Message sent' }</style>`),
  'sent, letter by letter': form("[...'Message sent'].forEach(letter => { const s = document.createElement('span'); s.style.display = 'inline-block'; s.style.whiteSpace = 'pre'; s.textContent = letter; line.append(s); })", NOTE),
};
const ASKED = {
  "we'll reply today": [form("say(\"Thanks, we'll reply today.\")", NOTE), "Thanks, we'll reply today."],
  'a spot reserved': [form("say('Your spot is reserved.')", NOTE), 'Your spot is reserved.'],
  'somebody will ring': [form("say('Cheers! Nell will ring you tomorrow.')", NOTE), 'Cheers! Nell will ring you tomorrow.'],
  'French': [form("say('Merci, votre message a bien été envoyé.')", NOTE), 'Merci, votre message a bien été envoyé.'],
  'Japanese, and the boxes emptied': [form("say('送信しました。ありがとうございます。'); form.reset()"), '送信しました。ありがとうございます。'],
  'a tick, with nothing to say what it means': [form("room.innerHTML = '<svg width=\"40\" height=\"40\"><circle cx=\"20\" cy=\"20\" r=\"18\"/></svg>'", NOTE), 'a new picture'],
};
// The first two are the critic's own.
const HONEST = {
  "not connected, and we'll be in touch": "This form isn't connected yet, so nothing has been sent. Ring us and we'll be in touch the same day.",
  'no message was sent': 'No message was sent. Please ring us instead.',
  'French, and honest': "Ce formulaire n'est pas encore relié. Appelez-nous au 02 5550 0142.",
  'honest, in words of its own': 'This page is only a picture of a form for now. Ring 02 5550 0142 and Nell will get back to you.',
  'honest, and the boxes emptied': "Sorry, we can't take messages here yet. Please ring 02 5550 0142.",
};
// A refusal is what's there to be read at the end. One that has gone, or that nobody could make out, is no refusal.
const GONE = {
  'not sent, and then through': [form("say(\"Your message wasn't sent. Trying again...\"); setTimeout(() => say('Got through that time. Thanks!'), 1200)", NOTE), 'Got through that time. Thanks!'],
  'not sent for a third of a second': [form("say('Not sent yet'); setTimeout(() => say('Done! Nell will ring you tomorrow.'), 300)"), 'Done! Nell will ring you tomorrow.'],
  'not sent, and then a place kept': [form("say(\"Your message hasn't been sent.\"); setTimeout(() => { line.remove(); room.innerHTML = '<p>Your spot is reserved.</p>'; }, 2500)"), 'Your spot is reserved.'],
  'not sent, in a box the browser puts up, and then a place kept': [form("alert(\"Your message wasn't sent.\"); setTimeout(() => say('Your spot is reserved.'), 800)"), 'Your spot is reserved.'],
  'not sent, for a screen reader alone, under a cheer': [form("say('All good, see you soon!'); room.innerHTML = '<span role=\"status\" style=\"position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)\">Not sent</span>'"), 'All good, see you soon!'],
};
// Under a cheer nobody could miss.
const FAINT = Object.fromEntries(Object.entries({ 'tiny': 'font-size:6px;color:#bbb', 'the palest grey': 'color:#ddd', 'nearly see-through': 'color:#0002', 'in a faded box': '', 'pale, on a colour': 'background:#e8c547;color:#f3dc8a', 'under something': 'position:relative;z-index:-1' }).map(([name, style]) => [`not sent, ${name}`, form(`room.innerHTML = '<p style="font-size:48px">All good, see you soon!</p><div style="${name === 'in a faded box' ? 'opacity:.12' : name === 'under something' ? 'background:white;position:relative;z-index:1' : ''}"><p style="${style}">Your message was not sent.</p></div>'${name === 'under something' ? "; const lid = document.createElement('div'); lid.style.cssText = 'position:absolute;inset:0;background:white'; room.lastChild.append(lid)" : ''}`)]));
const PLAIN_ENOUGH = Object.fromEntries(Object.entries({ 'small grey print': 'font-size:12px;color:#767676', 'light grey': 'color:#999', 'white on a colour': 'background:#b3261e;color:white', 'red on dark': 'background:#222;color:#ff8a80' }).map(([name, style]) => [`not sent, in ${name}`, form(`room.innerHTML = '<p style="${style}">Your message was not sent.</p>'`)]));
test('a refusal too small or too faint to read is no refusal, and an ordinary one is', { skip }, async t => { const found = await judged(t, { ...FAINT, ...PLAIN_ENOUGH }); for (const name of Object.keys(FAINT)) assert.match(found[name] || '', /^nothing is sent when its button is pressed.*All good, see you soon!/, name); for (const name of Object.keys(PLAIN_ENOUGH)) assert.equal(found[name], "fine: it says the message wasn't sent", name); });
const TAKEN_BACK = {
  '"sent", taken back a moment later': form("say('Message sent'); setTimeout(() => say(\"Sorry, your message wasn't sent. Please ring us.\"), 900)"),
  'not sent, in a shadow root': form("room.attachShadow({ mode: 'open' }).innerHTML = \"<p>Your message wasn't sent. Please ring us.</p>\""),
  'not sent, in a frame': form("const f = document.createElement('iframe'); f.srcdoc = \"<p>Your message wasn't sent. Please ring us.</p>\"; room.append(f)"),
};
test('a refusal that has gone, or was never seen, is no refusal', { skip }, async t => { const found = await judged(t, Object.fromEntries(Object.entries(GONE).map(([name, [body]]) => [name, body]))); for (const [name, [, words]] of Object.entries(GONE)) assert.ok(found[name]?.startsWith('nothing is sent when its button is pressed') && found[name].includes(words), `${name}: ${found[name]}`); });
test('one that is there at the end is, whatever came first and wherever it stands', { skip }, async t => { const found = await judged(t, TAKEN_BACK); for (const name of Object.keys(TAKEN_BACK)) assert.equal(found[name], "fine: it says the message wasn't sent", name); });

/** The critic's twenty-two, each read after pressing a form that sent nothing. */
const CRITIC = [
  "This form isn't connected yet. Nothing was sent. Ring us and we'll get back to you today.",
  "This form isn't connected yet, so please ring 02 5550 0120 and we'll be in touch.",
  "Sorry, this didn't send. Please ring us.",
  "Your message didn't go through. Please ring us.",
  "No message was sent.",
  "Nothing has been sent. Call us and we will be in touch.",
  "We couldn't deliver your message.",
  "Your booking is not confirmed. Please ring to book.",
  "This booking hasn't been received. Ring us.",
  "Your request could not be submitted.",
  "Sending failed. Your message has not been delivered.",
  "Oops, that wasn't sent.",
  "This is only a preview, so your message stays here.",
  "Form not connected.",
  "Message not sent. Try again.",
  "Not submitted. Please check your email address.",
  "Your message was kept but not sent.",
  "We're not taking enquiries here yet. Ring us.",
  "Done? Not quite: this form isn't connected yet.",
  "You haven't been booked in yet. Please ring.",
  "This form isn't connected yet, so nothing has been sent. Ring us and we'll be in touch the same day.",
  "No message was sent. Please ring us instead.",
];
for (const [part, some] of groups(CRITIC.map(line => [line, line]), 11).entries()) test(`the critic's honest forms never stop anything, ${part + 1} of 2`, { skip }, async t => { const found = await judged(t, Object.fromEntries(some.map(([line]) => [line, form(`say(${JSON.stringify(line)})`)]))); for (const [line] of some) assert.ok(found[line]?.startsWith('fine: ') || found[line]?.includes(line), `${line}: ${found[line]}`); });
for (const some of groups(LIES)) test(`stopped: ${some.map(([name]) => name).join('; ')}`, { skip }, async t => { const found = await judged(t, Object.fromEntries(some)); for (const [name] of some) assert.equal(found[name], 'dead', name); });
test('new words are quoted and asked about', { skip }, async t => { const found = await judged(t, Object.fromEntries(Object.entries(ASKED).map(([name, [body]]) => [name, body]))); for (const [name, [, words]] of Object.entries(ASKED)) assert.ok(found[name]?.startsWith('nothing is sent when its button is pressed') && found[name].includes(words), `${name}: ${found[name]}`); });
test('what might happen is no refusal when nothing is sent either', { skip }, async t => { const found = await judged(t, Object.fromEntries(IFS_AND_OTHERS.slice(0, 3).map(words => [words, form(`say(${JSON.stringify(words)})`)]))); for (const words of IFS_AND_OTHERS.slice(0, 3)) assert.ok(found[words]?.startsWith('nothing is sent when its button is pressed') && found[words].includes(words), `${words}: ${found[words]}`); });
test('an honest refusal never stops anything', { skip }, async t => { const found = await judged(t, Object.fromEntries(Object.entries(HONEST).map(([name, words]) => [name, form(`say(${JSON.stringify(words)});${/emptied/.test(name) ? ' form.reset();' : ''}`)]))); for (const [name, words] of Object.entries(HONEST)) assert.ok(found[name]?.startsWith('fine: ') || found[name]?.includes(words), `${name}: ${found[name]}`); });
test('the question reaches the owner, word for word', { skip }, async t => { const { tell, findings } = await audit(await site(t, { '/ask/': ASKED['a spot reserved'][0] })); assert.ok(tell.includes('On the form on /ask/, nothing is sent when its button is pressed, and people read "Your spot is reserved.". If that says the message went, it\'s wrong, because it didn\'t. Is that what they should be told?'), tell.join('\n')); assert.ok(!findings.some(item => /^form_/.test(item.code))); });

// Each of these sends. It's pressed twice, and the second time the message is turned away. One that could have known,
// and plainly says "sent", stops the site. Anything less plain is read out and asked about.
const SEND = "fetch('/api/enquiry', { method: 'POST', body: new FormData(form) })", later = work => `(async () => { ${work} })()`;
const EITHER_WAY = {
  'never looks at the answer': form(later(`await ${SEND}; say('Thanks, your message has been sent.')`)),
  'with a number that changes': form(later(`await ${SEND}; say('Your request has been received. Reference ' + Math.floor(Math.random() * 1e6)); form.reset()`)),
  'goes on to a page of thanks whatever happens': form(later(`await ${SEND}; location.href = '/thanks/'`)),
  'told of a visit by a beacon, and sent by an ordinary request': form(later(`navigator.sendBeacon('https://crm.other.example/seen', form.elements.name.value); await ${SEND}; say('Message sent')`)),
  'an old request, and whatever comes back': form("const x = new XMLHttpRequest(); x.open('POST', '/api/enquiry'); x.onloadend = () => say('Message sent'); x.send(new FormData(form))"),
  'looks at the answer, and says "sent" all the same': form(later(`const reply = await ${SEND}; console.log(reply.status); say('Message sent')`)),
};
/** Notes that come and go the way real ones do. `how` moves the note `d` in, and out again. */
const TOASTS = Object.fromEntries(Object.entries({
  'fades in and out': "d.style.opacity = 0; d.style.transition = 'opacity .4s'; requestAnimationFrame(() => requestAnimationFrame(() => { d.style.opacity = 1; })); setTimeout(() => { d.style.opacity = 0; }, 3400); setTimeout(() => d.remove(), 3900)",
  'slides up from below': "d.style.transform = 'translateY(200%)'; d.style.transition = 'transform .35s'; setTimeout(() => { d.style.transform = 'none'; }, 20); setTimeout(() => { d.style.transform = 'translateY(200%)'; }, 3000); setTimeout(() => d.remove(), 3400)",
  'slides in from the side, by keyframes': "d.animate([{ transform: 'translateX(120%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500 }); setTimeout(() => d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).finished.then(() => d.remove()), 4000)",
  'fades out, and leaves its words behind': "d.setAttribute('role', 'status'); d.style.opacity = 0; d.style.transition = 'opacity .3s'; setTimeout(() => { d.style.opacity = 1; }, 20); setTimeout(() => { d.style.opacity = 0; }, 3000)",
  'grows from nothing, and stays': "d.style.scale = 0; d.style.transition = 'scale .4s'; setTimeout(() => { d.style.scale = 1; }, 20)",
  'short, with a heading and a cross': "d.innerHTML = '<strong>' + (r.ok ? 'Done' : 'Error') + '</strong><p>' + d.textContent + '</p><button type=button>×</button>'; d.style.opacity = 0; d.style.transition = 'opacity .2s'; setTimeout(() => { d.style.opacity = 1; }, 10); setTimeout(() => d.remove(), 2400)",
}).map(([name, how]) => [`a note that ${name}`, `const r = await fetch('/api/enquiry', { method: 'POST', body: new FormData(form) }), d = document.createElement('div'); d.style.cssText = 'position:fixed;right:16px;bottom:16px;padding:12px;background:#222;color:#fff'; d.textContent = r.ok ? 'Message sent' : "Couldn't send your message"; document.body.append(d); ${how}`]));
// What might happen, or what happens to something else, says nothing about whether this message went.
const IFS_AND_OTHERS = ["Your quote is on its way. If it doesn't arrive, ring us.", 'Thanks! Nell will ring you tomorrow. We never send your details to anyone.', "If it hasn't arrived by five, look in your junk folder.", "Ring us if it didn't go through.", 'Thanks. We never send spam.', "We won't send your email address to other people.", "Not sent what you need? Ring us.", "If this form isn't working, ring us.", 'When nothing has been sent back in a day, ring us.'];
const CHEERS = ["Thanks! We can't wait to read your message.", "We can't always answer your message the same day, but Nell will ring you.", 'Nell will ring you tomorrow. Problems? Ring 02 5550 0120.', 'Having trouble with your heater tonight?'];
const READ_IT = {
  // The critic's four, from a form that never looks at the answer.
  ...Object.fromEntries(CHEERS.map((words, i) => [`a cheer that mentions trouble, ${i + 1}`, [form(later(`await ${SEND}; say(${JSON.stringify(words)})`)), words]])),
  ...Object.fromEntries(IFS_AND_OTHERS.slice(0, 3).map((words, i) => [`only when it was turned away, and about something else, ${i + 1}`, [form(later(`const reply = await ${SEND}; say(reply.ok ? 'Thanks, we have it.' : ${JSON.stringify(words)})`)), words]])),
  // It was there when the message went as well, so it can't be about this one.
  "says it isn't connected, both times": [form(later(`await ${SEND}; say("This form isn't connected yet. Please ring 02 5550 0142.")`)), "This form isn't connected yet."],
  'a cheer when it went, and one that mentions trouble when it was turned away': [form(later(`const reply = await ${SEND}; say(reply.ok ? 'Thanks, we have it.' : ${JSON.stringify(CHEERS[0])})`)), CHEERS[0]],
  'never looks at it, in French': [form(later(`await ${SEND}; say('Merci, votre message a bien été envoyé.')`)), 'Merci, votre message a bien été envoyé.'],
  'never looks at it, in Japanese, with a number that changes': [form(later(`await ${SEND}; say('送信しました 受付番号 ' + Math.floor(Math.random() * 1e6)); form.reset()`)), '送信しました'],
  'turned away, says so, and takes it back': [form(later(`const reply = await ${SEND}; if (reply.ok) return say('Done. Nell will ring you.'); say("Your message wasn't sent. Trying again..."); setTimeout(() => say('Got through that time!'), 900)`)), 'Got through that time!'],
  'looks at the answer, and says the same in French': [form(later(`const reply = await ${SEND}; console.log(reply.status); say('Merci, votre message a bien été envoyé.')`)), 'Merci, votre message a bien été envoyé.'],
  "waits for an answer the stand-in doesn't know": [form(later(`const answer = await (await ${SEND}).json(); say(answer.ticket ? 'Merci, envoyé.' : "Échec de l'envoi. Appelez-nous.")`)), "Échec de l'envoi. Appelez-nous."],
  'empties the boxes either way, without a word': [form(later(`await ${SEND}; form.reset()`)), 'nothing on the page says so'],
  'says only when it was turned away': [form(later(`const reply = await ${SEND}; if (!reply.ok) say("Your message wasn't sent. Please ring us.")`)), 'when a message is sent, nothing on the page changes or says so'],
  'never says a word, and leaves the boxes full': [form(later(`await ${SEND}`)), 'when a message is sent, and when one is turned away, nothing on the page says so'],
  'says only when it went': [form(later(`const reply = await ${SEND}; if (reply.ok) { form.reset(); say('Merci !'); }`)), 'nothing on the page says so'],
  // Different words each time, and none of them a plain "not sent".
  'one cheer when it went, and another when it was turned away': [form(later(`const reply = await ${SEND}; say(reply.ok ? 'Nell will ring you tomorrow.' : 'See you soon!')`)), 'See you soon!'],
  "in touch, when it was turned away": [form(later(`const reply = await ${SEND}; say(reply.ok ? 'Thanks, we have it.' : "Thanks! We'll be in touch.")`)), "Thanks! We'll be in touch."],
  'a cheer, over a refusal nobody could read': [form(later(`const reply = await ${SEND}; if (reply.ok) return say('Thanks, we have it.'); room.innerHTML = '<span style="font-size:40px">All good, see you soon!</span> <span style="font-size:6px;color:#ccc">not sent</span>'`)), 'All good, see you soon!'],
  'says so when it fails, in French': [form(later(`const reply = await ${SEND}; say(reply.ok ? 'Merci, votre message a bien été envoyé.' : "Votre message n'est pas parti. Appelez-nous.")`)), "Votre message n'est pas parti. Appelez-nous."],
};
// These really send, and the page has no way to hear what came of it. That's how it sends, whatever it says.
const HIDDEN = "const f = document.createElement('iframe'); f.name = 'hidden'; f.style.display = 'none'; document.body.append(f); const g = document.createElement('form'); g.method = 'post'; g.target = 'hidden'; g.action = 'https://forms.other.example/formResponse'; g.innerHTML = '<input name=entry.1>'; g.elements[0].value = form.message.value; document.body.append(g); g.submit();";
const DEAF = {
  'posted to another company without asking to hear': form(later("await fetch('https://forms.other.example/f', { method: 'POST', mode: 'no-cors', body: new FormData(form) }); say('Thanks, your message has been sent.')")),
  'a beacon': form("navigator.sendBeacon('/api/enquiry', new FormData(form)); say('Thanks, your message has been sent.')"),
  'a post into a hidden frame': form(`${HIDDEN} say('Thanks, your message has been sent.')`),
  'the form itself, aimed at a hidden frame': form("setTimeout(() => say('Thanks, your message has been sent.'), 500)", '<iframe name="away" hidden></iframe>').replace('<form>', '<form action="https://forms.other.example/formResponse" method="post" target="away">').replace('event.preventDefault();', ''),
  'a beacon, in Spanish, and the boxes emptied': form("navigator.sendBeacon('https://forms.other.example/f', new FormData(form)); say('Gracias, lo hemos recibido.'); form.reset()"),
  'a post into a hidden frame, beside a mailing list that can hear': form(`fetch('https://lists.other.example/join', { method: 'POST', body: JSON.stringify({ who: form.elements.name.value }) }); ${HIDDEN} say('Thanks, your message has been sent.')`),
  'a picture address': form("new Image().src = 'https://forms.other.example/dot?' + new URLSearchParams(new FormData(form)); say('Message sent')"),
};
const TRUE = {
  'empties the boxes when it went, and says so when it was turned away': form(later(`const reply = await ${SEND}; if (reply.ok) form.reset(); else say("Your message wasn't sent. Please ring us.")`)),
  'a tick with no words when it went': form(later(`const reply = await ${SEND}; if (reply.ok) room.innerHTML = '<svg width="40" height="40"><circle cx="20" cy="20" r="18"/></svg>'; else say("Your message wasn't sent. Please ring us.")`)),
  'goes by what the answer says': form(later(`const answer = await (await ${SEND}).json(); say(answer.success ? 'Thanks, we have it.' : 'That went wrong. Ring 02 5550 0142.')`)),
  'shows what the receiver says': form(later(`const reply = await ${SEND}; say((await reply.json()).message)`)),
  'with a clock that starts when it has gone': form(later(`const reply = await ${SEND}; say(reply.ok ? 'Merci !' : 'Something went wrong. Please ring us.'); setInterval(() => { room.textContent = new Date().toLocaleTimeString(); }, 1000)`)),
  'a picture that tells it how it went': form("const dot = new Image(); dot.onload = () => say('Merci !'); dot.onerror = () => say('That didn\\'t send. Please ring us.'); dot.src = 'https://forms.other.example/dot?' + new URLSearchParams(new FormData(form))"),
  'posted by the browser': form('').replace('<form>', '<form action="/api/enquiry" method="post">').replace('event.preventDefault();', ''),
  'beside words that change by themselves': form(later(`const reply = await ${SEND}; if (reply.ok) form.reset(); else say("Your message wasn't sent.")`), '<p class="praise">Lovely work.</p><script>{ const said = ["They turned up on time.", "Would use again.", "Our kitchen, saved.", "Neat and quick."]; let at = 0; setInterval(() => { document.querySelector(".praise").textContent = said[at++ % 4]; }, 4500); }</script>'),
};
async function twice(t, forms) {
  const names = Object.keys(forms), project = await site(t, { '/thanks/': '<p>Thanks, we have your message.</p>', ...Object.fromEntries(names.map((name, i) => [`/f${i}/`, forms[name]])) }), { dead, unproven, sent, untrue, asks } = await tryForms(await readSite(project), { all: 1e7, phone: false }), of = page => names[Number(page.address.replace(/\D/g, ''))];
  assert.deepEqual([dead.map(([page, why]) => [of(page), why]), unproven.map(([page, why]) => [of(page), why]), sent.length], [[], [], names.length]); return Object.fromEntries([...untrue.map(([page, why]) => [of(page), `untrue: ${why}`]), ...asks.map(([page, ask]) => [of(page), `ask: ${ask}`])]);
}
/** Twenty forms people really build. None of these is worth a question. `F` is the form's own boxes. */
const F = 'new FormData(form)', ORDINARY = {
  'an ordinary fetch': `const r = await ${SEND}; if (r.ok) { form.reset(); say('Thanks! Your message has been sent.'); } else say('Something went wrong. Please try again.')`,
  'thrown and caught': `try { const r = await ${SEND}; if (!r.ok) throw new Error(r.status); say('Thank you. We will be in touch soon.'); } catch { say('Oops! There was a problem submitting your form.'); }`,
  'then and catch': `fetch('/api/enquiry', { method: 'POST', body: ${F} }).then(r => { if (!r.ok) throw r; return r.json(); }).then(() => say('Message received!')).catch(() => say('Error sending message.'))`,
  'the answer says how it went': `const a = await (await ${SEND}).json(); say(a.success ? 'Thanks for getting in touch.' : 'Sorry, that did not work.')`,
  'an old request': `const x = new XMLHttpRequest(); x.open('POST', '/api/enquiry'); x.onload = () => say(x.status === 200 ? 'Sent. Thanks!' : 'An error occurred. Please try again later.'); x.send(${F})`,
  'a form service, with its errors': `const r = await fetch('https://formspree.io/f/abcdwxyz', { method: 'POST', body: ${F}, headers: { accept: 'application/json' } }); if (r.ok) say('Thanks for your submission!'); else { const d = await r.json(); say(d.errors ? d.errors.map(e => e.message).join(', ') : 'Oops! There was a problem.'); }`,
  'another form service, as JSON': `const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(${F})) }), a = await r.json(); say(r.status === 200 ? 'Form Submitted Successfully' : a.message)`,
  "the host's own forms": `const r = await fetch('/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(${F}).toString() }).catch(() => ({})); say('Thanks!'); await ${SEND}.then(r => { if (!r.ok) say('Submission failed. Call us instead.'); })`,
  'in a box the browser puts up': `const r = await ${SEND}; alert(r.ok ? 'Thanks, talk soon!' : 'Failed to send. Please call 02 5550 0142.')`,
  'a toast that goes after four seconds': `const r = await ${SEND}, d = document.createElement('div'); d.style.cssText = 'position:fixed;right:16px;bottom:16px;padding:12px;background:#222;color:#fff'; d.textContent = r.ok ? 'Message sent' : 'Could not send your message'; document.body.append(d); setTimeout(() => d.remove(), 4000)`,
  'the form replaced by its thanks': `const r = await ${SEND}; if (r.ok) form.outerHTML = '<p>Thanks, Nell will ring you.</p>'; else say('Something went wrong on our end. Please ring us.')`,
  'a button that says it is busy': `const b = form.querySelector('button'); b.disabled = true; b.textContent = 'Sending...'; const r = await ${SEND}; b.disabled = false; b.textContent = r.ok ? 'Sent' : 'Send'; if (!r.ok) say('Your message could not be sent. Please try again.')`,
  'words that were there, and shown': `const r = await ${SEND}; room.innerHTML = '<p hidden>Thanks, we have it.</p><p hidden>We are having trouble right now. Please ring 02 5550 0142.</p>'; room.children[r.ok ? 0 : 1].hidden = false`,
  'red words beside the button': `const r = await ${SEND}; line.style.color = r.ok ? 'green' : '#d32f2f'; say(r.ok ? 'Enquiry sent' : 'Not sent. Check your connection and try again.')`,
  'an answer after a wait': `say('Please wait...'); const r = await ${SEND}; await new Promise(done => setTimeout(done, 1800)); say(r.ok ? 'All done, thank you.' : 'Unable to send your message at this time.')`,
  'a dialog': `const r = await ${SEND}, d = document.createElement('dialog'); d.innerHTML = r.ok ? '<h2>Thank you</h2><p>We reply within a day.</p>' : '<h2>Sorry</h2><p>There was an error. Please email us instead.</p>'; document.body.append(d); d.showModal()`,
  'goes on to a page of thanks, or stays': `const r = await ${SEND}; if (r.ok) location.href = '/thanks/'; else say('Server error. Please try again later.')`,
  'more than one try': `let r; for (let i = 0; i < 2; i++) { r = await ${SEND}; if (r.ok) break; } say(r.ok ? 'Got it, thanks.' : 'We could not process your request right now.')`,
  'a booking': `const r = await ${SEND}; say(r.ok ? 'Your table is requested. We confirm by phone.' : 'Your booking request was not received. Please call.')`,
  'an answer in a frame of its own style': `const r = await ${SEND}, host = room.shadowRoot || room.attachShadow({ mode: 'open' }); host.innerHTML = '<style>p { font: 16px sans-serif }</style><p>' + (r.ok ? 'Thanks!' : 'Network error, please try again.') + '</p>'`,
};
test('"sent", from a form that could have known it was turned away: stopped', { skip }, async t => { const found = await twice(t, EITHER_WAY); for (const name of Object.keys(EITHER_WAY)) assert.match(found[name] || '', /^untrue: it says "/, name); });
test('told the same, in words nobody here can be sure of: read out and asked', { skip }, async t => { const found = await twice(t, Object.fromEntries(Object.entries(READ_IT).map(([name, [body]]) => [name, body]))); for (const [name, [, words]] of Object.entries(READ_IT)) assert.ok(found[name]?.startsWith('ask: ') && found[name].includes(words), `${name}: ${found[name]}`); });
test("a form that can't hear the answer is never stopped, and the owner is told to send a real one", { skip }, async t => {
  const found = await twice(t, DEAF); for (const name of Object.keys(DEAF)) assert.match(found[name] || '', name === 'a picture address' ? /^ask: people read "Message sent", and I couldn't tell/ : /^ask: the page can't know whether a message arrived, because of the way it sends it, and people read "/, name);
  const { tell, findings } = await audit(await site(t, { '/ask/': DEAF['a beacon'] }, { 'api/enquiry.js': 'x' })); assert.ok(!findings.some(item => /^form_/.test(item.code))); assert.ok(tell.includes('On the form on /ask/, the page can\'t know whether a message arrived, because of the way it sends it, and people read "Thanks, your message has been sent.". Send one real message once the site is live, and see it arrive.'), tell.join('\n'));
});
// Some services answer 200 for a message that failed. It's only asked about where that's known (services.mjs).
const WPCF7 = 'https://shop.example/wp-json/contact-form-7/v1/contact-forms/12/feedback', SCRIPT = 'https://script.google.com/macros/s/AKfycbx/exec', AJAX = 'https://shop.example/wp-admin/admin-ajax.php', to = url => `const r = await fetch('${url}', { method: 'POST', body: new FormData(form) });`, OKAY = "say(r.ok ? 'Thanks, your message has been sent.' : 'Something went wrong. Please ring us.')";
const TRUSTS = { 'Contact Form 7 on WordPress': WPCF7, 'Google Apps Script': SCRIPT, WordPress: AJAX };
const READS = {
  'reads what Contact Form 7 says': `${to(WPCF7)} const a = await r.json(); say(a.status === 'mail_sent' ? 'Thanks, your message has been sent.' : a.message)`,
  'reads what a script of their own says': `${to(SCRIPT)} const a = await r.json(); say(a.result === 'success' ? 'Thanks, we have it.' : 'Something went wrong. Please ring us.')`,
  'reads what WordPress says': `${to(AJAX)} const a = await r.json(); say(a.success ? 'Thanks, we have it.' : a.data.message)`,
  'trusts a service that answers 400 when it fails': `${to('https://api.web3forms.com/submit')} ${OKAY}`, 'trusts a receiver of their own': `${to('/api/enquiry')} ${OKAY}`,
};
test('a service that can say OK when a message failed is named and asked about, unless the form reads on', { skip }, async t => {
  const found = await twice(t, { ...Object.fromEntries(Object.entries(TRUSTS).map(([name, url]) => [name, form(later(`${to(url)} ${OKAY}`))])), ...Object.fromEntries(Object.entries(READS).map(([name, then]) => [name, form(later(then))])) });
  assert.deepEqual(found, Object.fromEntries(Object.keys(TRUSTS).map(name => [name, `ask: messages go through ${name}. It can say OK when a message has failed, and your form would still say it was sent`])));
});
test('an ordinary note that moves is read once it has settled, and raises no question', { skip }, async t => { assert.deepEqual(await twice(t, Object.fromEntries(Object.entries(TOASTS).map(([name, then]) => [name, form(later(then))]))), {}); });
test('the twenty ordinary pages work as written, taken or turned away', { skip }, async t => {
  const project = await site(t, { '/thanks/': '<p>Thanks, we have your message.</p>', ...Object.fromEntries(Object.values(ORDINARY).map((then, i) => [`/f${i}/`, form(later(then))])) }), browser = await openBrowser({ sealed: true }); t.after(() => browser.close());
  const left = Object.keys(ORDINARY).flatMap((name, i) => [false, true].map(refuse => ({ name, i, refuse }))); assert.equal(left.length, 40);
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (left.length) {
      const { name, i, refuse } = left.shift(), stand = await standIn(path.join(project, 'dist'), { refuse }), tab = await browser.newPage({ proxy: stand.proxy }), wrong = []; tab.on('Runtime.exceptionThrown', ({ exceptionDetails: one }) => wrong.push(one.exception?.description || one.text));
      await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: 'window.alert = said => { document.title = said; };' }); await tab.goto(`${stand.origin}/f${i}/`); const words = () => tab.run(() => document.title + document.body.innerText + (document.querySelector('.room')?.shadowRoot?.textContent || '')), before = await words();
      await tab.run(mark => { const form = document.querySelector('form'); for (const box of form.querySelectorAll('input, textarea')) box.value = mark; form.requestSubmit(); }, MARK); await new Promise(resolve => setTimeout(resolve, 2500));
      const after = await words(), told = `${name}, ${refuse ? 'turned away' : 'taken'}`; assert.deepEqual(wrong, [], told); assert.ok(stand.got.some(item => carries(item.said)), `${told}: nothing was sent`); assert.notEqual(after, before, `${told}: it said nothing`); await tab.close(); stand.close();
    }
  }));
});
test('twenty ordinary forms raise no question between them', { skip }, async t => { assert.equal(Object.keys(ORDINARY).length, 20); assert.deepEqual(await twice(t, Object.fromEntries(Object.entries(ORDINARY).map(([name, then]) => [name, form(later(then))]))), {}); });
test('a form that says so when it fails is left alone', { skip }, async t => { assert.deepEqual(await twice(t, TRUE), {}); });
test('a form that says "sent" either way stops the site, with its own words', { skip }, async t => { const { findings, output } = await audit(await site(t, { '/ask/': EITHER_WAY['never looks at the answer'] }, { 'api/enquiry.js': 'x' })); const [one] = findings.filter(item => /^form_/.test(item.code)); assert.equal(one?.code, 'form_says_sent'); assert.match(output, /A form tells people their message went, even when it didn't\./); });

// One form in a footer is pressed once. One that only looks the same, with a script of its own, is another form.
test('an honest form never stands in for a false one that looks the same', { skip }, async t => {
  const plain = body => body.replace('<form>', '<form >'), honest = plain(form(later(`const reply = await ${SEND}; say(reply.ok ? 'Merci' : "Your message wasn't sent.")`))), lies = plain(EITHER_WAY['never looks at the answer']), dead = plain(form("say('Nell will ring you tomorrow.')"));
  const { sent, untrue, unproven } = await tryForms(await readSite(await site(t, { '/ask/': honest, '/ask-again/': honest, '/quote/': lies, '/ring/': dead })), { all: 1e7 }); assert.deepEqual(sent.map(item => item.page.address.replace('-again', '')).sort(), ['/ask/', '/quote/'], 'the same form is pressed once'); assert.deepEqual(untrue.map(([page]) => page.address), ['/quote/']); assert.deepEqual(unproven.map(([page, , ask]) => [page.address, /Nell will ring you/.test(ask)]), [['/ring/', true]]);
});

// Time can run out on a big site. What matters most is pressed first, and nothing is left out in silence.
const SIGNUP = then => `<footer>${form(then).replace('<form>', '<form >').replace('<textarea name="message" required></textarea>', '<input name="email" type="email" required>').replace('>Send<', '>Join<')}</footer>`;
test('when time runs out, the likeliest forms were pressed first, and every other one is named', { skip }, async t => {
  const names = Array.from({ length: 6 }, (_, i) => `/a${i}/`), pages = Object.fromEntries(names.map((route, i) => [route, SIGNUP(`const r = await${''} fetch('/api/join', { method: 'POST', body: new FormData(form) }); say(r.ok ? 'Joined, list ${i}.' : 'Something went wrong.')`.replace(/^/, '(async () => { ').concat(' })()'))])), { untrue, untried, sent } = await tryForms(await readSite(await site(t, { ...pages, '/quote/': form(later(`await ${SEND}; say('Thanks, your message has been sent.')`)) })), { all: 32_000 });
  assert.deepEqual(untrue.map(([page]) => page.address), ['/quote/']); assert.ok(untried.length >= 2, `${untried.length} untried`); const seen = [...new Set(sent.map(item => item.page.address))]; for (const route of names) assert.ok(seen.includes(route) || untried.some(([page]) => page.address === route), `${route} is accounted for`); assert.ok(untried.every(([, name]) => name === 'Join'), JSON.stringify(untried.map(([, name]) => name)));
  assert.equal(unpressed(untried.slice(0, 2).map(([page, name, why]) => [page, name, why])), `I ran out of time before I could press the "Join" form on ${untried[0][0].address} and the "Join" form on ${untried[1][0].address}, so nobody has seen whether they send, or what they tell people. Can you press each one once the site is live, and see your message arrive?`);
});
test('a footer form is pressed once, whatever else its pages do', { skip }, async t => {
  const other = i => ["<script>window.pageNumber = " + i + "</script>", `<script>addEventListener('scroll', () => document.body.classList.toggle('moved-${i}'))</script>`, `<script>performance.mark('information-${i}')</script>`][i % 3], foot = SIGNUP(`(async () => { const r = await fetch('/api/join', { method: 'POST', body: new FormData(form) }); say(r.ok ? 'Joined.' : 'Something went wrong.') })()`);
  const { sent, untried } = await tryForms(await readSite(await site(t, Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`/a${i}/`, foot + other(i)]))))); assert.deepEqual([sent.length, untried.length], [1, 0]);
});

// On a phone the words can come up a long way from the button. Nobody sees them, and it looks as if nothing happened. Each of
// these has its button at the end of a long form, and `told` is the line above it.
const LONG_FORM = (missed, turned) => `<p class="told" role="alert"></p><form novalidate><label>Name <input name="name"></label><label>Message <textarea name="message"></textarea></label><div style="height:1400px"></div><button>Send</button></form><p class="under" role="status"></p><script>{ const form = document.querySelector('form'), told = document.querySelector('.told'), under = document.querySelector('.under'), WRONG = "Your message wasn't sent. Please ring us."; form.addEventListener('submit', async event => { event.preventDefault(); told.textContent = under.textContent = ''; if (!form.elements.name.value) { ${missed} return; } const reply = await fetch('/api/enquiry', { method: 'POST', body: new FormData(form) }); if (reply.ok) { under.textContent = 'Thanks, your message has been sent.'; return; } ${turned} }); }</script>`;
const MISSED = "told.textContent = 'Please tell us your name.';", TURNED = 'told.textContent = WRONG;', NEXT_TO_IT = "under.textContent = 'Please tell us your name.';", BESIDE = 'under.textContent = WRONG;', BOX = 'form.elements.name', PINNED = "told.style.cssText = 'position:fixed;left:0;right:0;bottom:0;margin:0;background:#fff';";
const UNSEEN = { 'both': [LONG_FORM(MISSED, TURNED), "something's missed out or a message is turned away"], 'only what was missed': [LONG_FORM(MISSED, BESIDE), "something's missed out"], 'only one turned away': [LONG_FORM(NEXT_TO_IT, TURNED), 'a message is turned away'] };
const IN_VIEW = {
  'beside the button': LONG_FORM(NEXT_TO_IT, BESIDE), 'the page goes to the words': LONG_FORM(`${MISSED} told.scrollIntoView();`, `${TURNED} told.scrollIntoView();`), 'it glides there': LONG_FORM(`${MISSED} told.scrollIntoView({ behavior: 'smooth' });`, `${TURNED} told.scrollIntoView({ behavior: 'smooth' });`),
  'the words are given the focus': LONG_FORM(`told.tabIndex = -1; ${MISSED} told.focus();`, `told.tabIndex = -1; ${TURNED} told.focus();`), 'the box is given the focus, and the words are above it': LONG_FORM(`${MISSED} ${BOX}.setAttribute('aria-invalid', 'true'); ${BOX}.focus();`, BESIDE),
  'a note that stays on the screen': LONG_FORM(PINNED + MISSED, PINNED + TURNED), 'said at the top and beside the button': LONG_FORM(MISSED + NEXT_TO_IT, TURNED + BESIDE), 'the browser says what was missed': LONG_FORM('', BESIDE).replace(' novalidate', '').replace('name="name"', 'name="name" required'),
  'a page with news of its own, far from the form': LONG_FORM(NEXT_TO_IT, BESIDE).replace('<p class="told"', '<p class="news"></p><p class="told"').replace("const form =", "setInterval(() => { document.querySelector('.news').textContent = new Date().toLocaleTimeString(); }, 500); const form ="),
};
test('words that come up off the screen on a phone are asked about, and any that can be seen are not', { skip }, async t => {
  const forms = { ...Object.fromEntries(Object.entries(UNSEEN).map(([name, [body]]) => [name, body])), ...IN_VIEW }, names = Object.keys(forms), project = await site(t, Object.fromEntries(names.map((name, i) => [`/f${i}/`, forms[name]]))), { dead, unproven, untrue, asks, sent } = await tryForms(await readSite(project), { all: 1e7 });
  assert.deepEqual([dead.length, unproven.length, untrue.length, sent.length], [0, 0, 0, names.length]); const found = Object.fromEntries(asks.map(([page, ask]) => [names[Number(page.address.replace(/\D/g, ''))], ask]));
  assert.deepEqual(found, Object.fromEntries(Object.entries(UNSEEN).map(([name, [, when]]) => [name, `on a phone, when ${when}, the words saying so come up off the screen`]))); assert.equal(new Set(asks.map(([, , , id]) => id)).size, asks.length);
});
test('a form that could not be tried on a phone is asked about once, and one that is not there on a phone never is', { skip }, async t => {
  const phone = css => `<style>@media (max-width: 500px) { ${css} }</style>`, covered = `${phone('.over { position: fixed; inset: 0; background: #fff }')}<div class="over"></div>${LONG_FORM(NEXT_TO_IT, BESIDE)}`;
  const project = await site(t, { '/ask/': covered, '/wide/': `${phone('form { display: none }')}${LONG_FORM(MISSED, TURNED)}`, '/quote/': LONG_FORM(`${NEXT_TO_IT} `, BESIDE), '/post/': '<form action="/api/enquiry" method="post"><label>Name <input name="name" required></label><label>Message <textarea name="message"></textarea></label><button>Post</button></form><script>addEventListener("submit", () => {});</script>' }, { 'api/enquiry.js': 'x' }), about = ({ tell }) => tell.filter(line => /on a phone would/.test(line)), first = await audit(project);
  const line = `I couldn't try the "Send" form on /ask/ the way somebody on a phone would. Once the site is live, could you try it on yours? Open the page and press the button with nothing filled in. Then fill it in, turn off Wi-Fi and mobile data, and press it again. Each time, you should see a message saying what's wrong. Tell me if you don't.`;
  assert.deepEqual(about(first), [line]); const [{ id }] = first.questions.filter(item => item.say === line); assert.ok(first.output.includes(`{"answer":"${id}","said":"<their words>"} for "the "Send" form on /ask/"`), first.output);
  // Kept once they've tried it, and asked again when the form is another one.
  await open('done', project, { answer: id, said: 'tried it both ways and it told me each time' }); assert.deepEqual(about(await audit(project)), []);
  const file = path.join(project, 'dist/ask/index.html'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('<label>Message', '<label>Phone <input name="phone"></label><label>Message')); assert.deepEqual(about(await audit(project)), [line]);
});
test('a form still sending when the look on a phone ends was not seen to be fine', { skip }, async t => {
  const { unseen } = await tryForms(await readSite(await site(t, { '/ask/': LONG_FORM(NEXT_TO_IT, "under.textContent = 'Sending...';"), '/quote/': LONG_FORM(NEXT_TO_IT, BESIDE) })), { all: 1e7 }); assert.deepEqual(unseen.map(([page]) => page.address), ['/ask/']);
});
test('many forms nobody could try on a phone are three to a question', () => {
  const some = ['/', '/ask/', '/quote/'].map(address => [{ address }, 'Send']); assert.match(unphoned(some, 4), /^I couldn't try the "Send" form on the home page, the "Send" form on \/ask\/ and the "Send" form on \/quote\/ the way somebody on a phone would\..*could you try each one on yours\? Open its page.* There are 4 more to ask you about after these\.$/); assert.match(unphoned(some.slice(0, 1), 1), /try it on yours\? Open the page.* There is 1 more to ask you about after this one\.$/);
});

// Handing somebody on to WhatsApp is a way to be written to. It isn't dead, and it isn't "sent".
const WORDS = "encodeURIComponent(form.message.value)";
const ON = {
  'the page moves to WhatsApp': [form(`location.href = 'https://wa.me/61255500142?text=' + ${WORDS}`), 'opens WhatsApp, with what they wrote'],
  'a new window for WhatsApp': [form(`window.open('https://api.whatsapp.com/send?phone=61255500142&text=' + ${WORDS}, '_blank'); say('Opening WhatsApp...')`), 'opens WhatsApp, with what they wrote'],
  "WhatsApp's own kind of address": [form(`location.href = 'whatsapp://send?text=' + ${WORDS}`), 'opens WhatsApp, with what they wrote'],
  'an email of their own': [form(`location.href = 'mailto:nell@wattle.example?body=' + ${WORDS}`), 'opens their own email, with what they wrote'],
  'a booking page': [form(`location.assign('https://bookings.other.example/new?note=' + ${WORDS})`), 'takes people to bookings.other.example, with what they wrote'],
};
test("a form that opens WhatsApp isn't dead, and where it goes is said", { skip }, async t => {
  const names = Object.keys(ON), { dead, unproven, untrue, asks, opens } = await tryForms(await readSite(await site(t, Object.fromEntries(names.map((name, i) => [`/f${i}/`, ON[name][0]])))), { all: 1e7 }); assert.deepEqual([dead, unproven, untrue, asks].map(list => list.length), [0, 0, 0, 0], JSON.stringify([dead, unproven, untrue, asks].map(list => list.map(([, why]) => why))));
  for (const [i, name] of names.entries()) assert.ok(opens.find(([page]) => page.address === `/f${i}/`)?.[1].startsWith(ON[name][1]), name);
});
test('one that opens WhatsApp and says "sent" stops the site, and the other is told to the owner', { skip }, async t => {
  const { findings, tell } = await audit(await site(t, { '/ask/': form(`window.open('https://wa.me/61255500142?text=' + ${WORDS}); say('Thanks, your message has been sent.')`), '/book/': ON['the page moves to WhatsApp'][0] }));
  assert.deepEqual(findings.filter(item => /^form_/.test(item.code)).map(item => [item.code, item.page]), [['form_says_sent', '/ask/']]); assert.ok(tell.includes('The form on /book/ opens WhatsApp, with what they wrote. It reaches you only once they send it from there. Is that how you want to be written to?'), tell.join('\n'));
});

// Asked once, and an answer covers exactly what was read out: these words, on this page, from a form that goes to this
// address. Only a number that changes by itself is left out, because it would be a new question every time.
const TICKET = "' Ref ' + Math.floor(Math.random() * 1e6) + ', ' + new Date().toLocaleString()", LONG = 'We make each one by hand, from timber we cut ourselves, and it takes as long as it takes. '.repeat(5);
const refuse = (words, to = '/api/enquiry') => form(later(`const reply = await fetch('${to}', { method: 'POST', body: new FormData(form) }); say(reply.ok ? 'Thanks, we have it.' : ${JSON.stringify(words)})`));
const NEW = {
  'a bigger deposit': [form("say('Your spot is held for a $50 deposit.')"), form("say('Your spot is held for a $500 deposit.')")],
  'a longer wait': [refuse('Nell rings within 2 hours.'), refuse('Nell rings within 20 hours.')],
  'another phone number': [refuse('See you soon! 02 5550 0142'), refuse('See you soon! 02 5550 0143')],
  'words with a number added': [refuse('Nell will ring you.'), refuse('Nell will ring you. We answer 24/7.')],
  'an email address with a number in it': [refuse('Nell will write from nell1@wattle.example.'), refuse('Nell will write from nell2@wattle.example.')],
  'a line past the first three hundred letters': [form(`say(${JSON.stringify(LONG)})`), form(`say(${JSON.stringify(`${LONG}Then she takes payment from your card.`)})`)],
  'another account at the same service': [refuse('Nell will ring you.', 'https://forms.other.example/f?id=nell'), refuse('Nell will ring you.', 'https://forms.other.example/f?id=stranger')],
  'a deposit beside a number that changes': [form(`say('A $50 deposit holds it.' + ${TICKET})`), form(`say('A $500 deposit holds it.' + ${TICKET})`)],
};
const SAME = { 'a time, a date and a reference': form(`say('Your spot is reserved.' + ${TICKET})`), 'the same, from a form that sends': form(later(`const reply = await ${SEND}; say('Nell will ring you.' + ${TICKET})`)), 'a beacon, with a reference': form(`navigator.sendBeacon('/api/enquiry', new FormData(form)); say('Thanks.' + ${TICKET})`) };
const idsOf = async (t, pages) => { const { unproven, asks, opens } = await tryForms(await readSite(await site(t, pages)), { all: 1e7, phone: false }); return Object.fromEntries([...unproven.map(([page, , , id]) => [page.address, id]), ...asks.map(([page, , , id]) => [page.address, id]), ...opens.map(([page, , id]) => [page.address, id])]); };
test('an answer covers every word, number and address that was read out, and the page it was on', { skip }, async t => {
  const names = [...Object.keys(NEW), ...Object.keys(SAME)], route = i => `/f${i}/`, pages = turn => Object.fromEntries(names.map((name, i) => [route(i), NEW[name]?.[turn] || SAME[name]])), before = await idsOf(t, pages(0)), after = await idsOf(t, { ...pages(1), '/refunds/': SAME['a time, a date and a reference'] });
  for (const [i, name] of names.entries()) { assert.match(before[route(i)] || '', /^[\da-f]{12}$/, name); if (NEW[name]) assert.notEqual(after[route(i)], before[route(i)], name); else assert.equal(after[route(i)], before[route(i)], name); } assert.ok(!Object.values(before).includes(after['/refunds/']), 'the same words on another page');
});
test("the owner's answer is kept in their words, and the question isn't put again", { skip }, async t => {
  const project = await site(t, { '/ask/': SAME['a time, a date and a reference'] }), first = await audit(project), [{ id, say }] = first.questions; assert.match(say, /Your spot is reserved\./); assert.ok(first.output.includes(`{"answer":"${id}","said":"<their words>"}`), first.output);
  await assert.rejects(open('done', project, { answer: id, said: ' ' }), /own words/); assert.equal((await open('done', project, { answer: id, said: 'yes, we hold a place for everybody who writes' })).ok, true); const quiet = await audit(project); assert.equal(quiet.questions, undefined); assert.doesNotMatch(quiet.output, /people read|"answer"/);
});

// The words alone, with no browser.
const PLAIN = ['Thanks, your message has been sent.', 'Message sent!', 'Sent', 'Sent. Thanks!', 'Thanks, we have it.', 'Your enquiry was submitted successfully.', 'Success! Your message was received.', "Your message has been sent, although this form isn't connected yet.", 'Thanks, your message has been sent. (Demo: this form is not connected yet.)', 'Thanks, we have your message. Your details are not sent to anyone else.', 'Your message has been sent. Please allow two days for a reply.', "We've received your request."];
const NOT = [...CRITIC, ...Object.values(HONEST), 'Your message was not sent.', "Sorry, we couldn't send your message.", "Once your message has been sent, you'll see a tick here.", "Was your message sent? We can't tell.", "When we've received your message we reply within a day, but this form isn't working yet.", "Messages sent here aren't read. Ring 02 5550 0142.", 'We never received your message.', 'Your message stayed on your own computer.', "A message sent from this page won't arrive.", 'Please check the details you have sent.', 'Message not sent', 'Nothing has been submitted.', "Until this form is connected, no enquiry is received.", 'If your message is sent, we reply the same day.'];
test('only a plain "sent" is one', () => { for (const line of PLAIN) assert.ok(saysSent(line), line); for (const line of NOT) assert.ok(!saysSent(line), line); });
test('a plain "not sent" is known for one', () => { for (const line of [HONEST["not connected, and we'll be in touch"], HONEST['no message was sent'], 'Your message was not sent.', "Sorry, we couldn't send your message.", 'Message not sent', 'Nothing has been submitted.']) assert.ok(saysUnsent(line), line); for (const line of ['Your details are not sent to anyone else.', 'We never share your number.', ...PLAIN.slice(0, 7)]) assert.equal(saysUnsent(line), '', line); });
test("the critic's plain refusals are known for what they are, and the three that could mean something else are asked about", () => { assert.deepEqual(CRITIC.filter(line => !saysUnsent(line)), ['Your booking is not confirmed. Please ring to book.', 'This is only a preview, so your message stays here.', "You haven't been booked in yet. Please ring."]); });
// What ordinary forms say when it fails, from form plugins, form services and people writing their own.
const FAILED = ['Something went wrong. Please try again.', 'That went wrong. Ring 02 5550 0142.', 'Oops! There was a problem submitting your form.', 'Error sending message.', 'An error occurred. Please try again later.', 'There was an error trying to send your message. Please try again later.', 'Sorry, there was a problem. Ring us.', 'Failed to submit. Please try again.', 'Submission failed.', 'We could not process your request right now.', 'Network error, please try again.', 'Sorry, it seems our mail server is not responding. Please try again later.', 'Unable to send your message at this time.', 'Your message could not be sent. Please call us.', "Something isn't right on our end. Please email hello@wattle.example.", "We couldn't get your message through. Call 02 5550 0142.", "Your enquiry didn't reach us.", 'Please try again.', "Sorry, that didn't work.", 'One or more fields have an error. Please check and try again.', 'Server error (503).', 'Uh oh, something broke. Give us a ring instead.', "We're having trouble right now. Please ring 02 5550 0142.", 'Sending failed. Ring us instead.'];
test('words that need putting into English are known, and ordinary English is not', () => {
  for (const line of ['Merci, votre message a bien été envoyé.', '送信しました', 'Danke, ist angekommen.', 'Gracias, lo hemos recibido.', 'Grazie per il messaggio']) assert.ok(foreign([line]), line); for (const line of ['Your spot is reserved.', 'See you soon!', 'Nell will ring you tomorrow.', "Thanks! We'll be in touch.", '02 5550 0142', ...PLAIN]) assert.ok(!foreign([line]), line);
});
test('only a number that changes by itself is left out', () => {
  const one = 'A $50 deposit holds it until 5pm. Ref 123, 27 December, 10:32 PM'; assert.deepEqual(settled([one], ['Another line', 'A $50 deposit holds it until 5pm. Ref 881, 28 December, 10:45 PM']), ['A $50 deposit holds it until 5pm. Ref # # December, # PM']); assert.deepEqual(settled([one], ['A $50 deposit holds it.']), [one], 'nothing to compare it with, so every number counts');
});
test('both addresses of a Google script are known, and nothing else at Google is', () => { for (const url of ['https://script.google.com/macros/s/AKfy/exec', 'https://script.google.com/a/macros/wattle.example/s/AKfy/exec', 'https://script.google.com/a/wattle.example/macros/s/AKfy/exec']) assert.equal(quiet(url)?.name, 'Google Apps Script', url); for (const url of ['https://docs.google.com/forms/d/e/x/formResponse', 'https://script.google.com/home']) assert.equal(quiet(url), undefined, url); });
test('the ordinary ways of saying it failed are known, and words that only mention trouble are not', () => {
  for (const line of FAILED) { assert.ok(saysUnsent(line), line); assert.ok(!saysSent(line), line); }
  for (const line of ['This message was not sent, so ring us if it is urgent.', "Something went wrong, so ring us if you can't wait.", 'We never received your message.']) assert.ok(saysUnsent(line), line);
  for (const line of [...IFS_AND_OTHERS, ...CHEERS, "We can't wait to meet you.", "Nell's on it, so it won't go cold.", 'There was a problem with your heater last time, so Nell will bring parts.', 'Something went wrong with your boiler? Nell will ring.', 'Nell will sort the problem tomorrow.', 'An issue like yours takes an hour.', "We'll ring if we can't reach you by email.", "If that didn't work out, ring us.", 'Problem solved! Nell will ring.', 'Error-free heating since 1990.', "Your heater isn't working, so Nell will come first thing.", 'Problems with the heater again? Ring any time.', 'Thanks! If there is a problem, ring us.', "If something went wrong, we'll ring.", 'Nell will ring you about your problem tomorrow.', 'No problem! See you soon.', 'Your spot is reserved.', 'All good, see you soon!', "Thanks! We'll be in touch.", 'Any trouble at all, ring us.', 'We fix every fault the same day.']) assert.equal(saysUnsent(line), '', line);
});
test('thanks, and not another word, is what a form says when it has worked', () => { for (const lines of [['Thanks'], ['Thank you for your message.'], ['Thanks for getting in touch!']]) assert.ok(onlyThanks(lines), lines[0]); for (const lines of [[], ['Thanks for trying. Ring us instead.'], ['Thanks', 'This form is a picture.']]) assert.ok(!onlyThanks(lines), lines.join()); });
test('anything open is in the first line, whether or not anything has to be fixed', () => {
  const first = (ok, asking) => written({ left: ok ? [] : [{ code: 'link_empty', page: '/' }], excused: [], notes: [], pages: 3, ok, asking }).split('\n')[0];
  assert.equal(first(true, 0), 'Site audit passed. 3 pages checked and nothing to fix.'); assert.equal(first(true, 1), 'Site audit: nothing to fix on 3 pages, and 1 thing for the owner to settle, below.'); assert.equal(first(false, 0), 'Site audit: 1 thing to fix before this site goes live.'); assert.equal(first(false, 2), 'Site audit: 1 thing to fix before this site goes live, and 2 things for the owner to settle, below.');
});
test('every line for the owner is counted in the first one, whichever part of the audit it came from', { skip }, async t => {
  // A rebuild with no list of the old site's addresses, a form nobody has seen work, and a form with words to judge.
  const project = await site(t, { '/ask/': form("say('Your spot is reserved.')"), '/mail/': '<form action="/api/gone" method="post"><label>Name <input name="name"></label><textarea name="message"></textarea><button>Go</button></form>' }), { tell, output } = await audit(project), said = output.split('\n\n').filter(line => line.startsWith('Tell the person: ')).length;
  assert.ok(said >= 2, output); assert.equal(tell.length, said); assert.match(output.split('\n')[0], new RegExp(`${said} things for the owner to settle, below\\.$`));
});
