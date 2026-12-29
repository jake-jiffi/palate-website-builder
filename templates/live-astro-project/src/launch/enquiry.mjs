// What receives an enquiry. It runs on the host, checks the message came from a person, and emails it
// to the owner. The small files in api/, functions/ and netlify/ hand it to Vercel, Cloudflare or Netlify.
//
// One rule above the rest: nobody is told their message was sent unless the email service took it.
// Whoever is turned away is told so, and given another way to get in touch by the page.
//
// It needs two things. The inbox, in enquiries.json at the top of the project. And a Resend key, called
// RESEND_API_KEY, in the host's own settings and never in this project.
import settings from '../../enquiries.json' with { type: 'json' };

export const TRAP = 'leave_this_empty'; // a box people never see, and robots fill in
const SEND = 'https://api.resend.com/emails', SHARED = 'onboarding@resend.dev';
const QUICKEST = 2000, WINDOW = 10 * 60_000, MOST = 5, UNKNOWN = 20, LONGEST = 5000, FIELDS = 40, BIGGEST = 100_000;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/;
const { at = '', said = '' } = /** @type {Record<string, string>} */ (settings);
/** Where the client's enquiries already go, when there is somewhere: another service, or a receiver on their own host. Never without where that was said. */
export const elsewhere = /^(?:https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]+)$/i.test(at) && said.trim() ? at : '';
/** Whether the form has anywhere to go. Until it does, it says so on the page. With an inbox it asks the host as well, which has the key. */
export const connected = Boolean(elsewhere) || EMAIL.test(settings.to);

/** Who has written lately. Each running copy of this keeps its own, so it slows a flood and isn't a wall. @type {Map<string, number[]>} */
const lately = new Map();
/** @param {string} who @param {number} now */
function tooMany(who, now) {
  // Every host here says who is asking. If one ever doesn't, everybody it doesn't name shares one limit.
  const most = who ? MOST : UNKNOWN;
  if (lately.size > 5000) lately.clear();
  const times = (lately.get(who) || []).filter(at => now - at < WINDOW); lately.set(who, [...times, now].slice(-most - 1));
  return times.length >= most;
}
/** 'preferred-day' becomes 'Preferred day'. @param {string} name */
const label = name => { const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_[\]]+/g, ' ').trim().toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); };
/** @param {string} text */
const oneLine = text => text.replace(/\s+/g, ' ').trim();
/** @param {string} text */
const safe = text => text.replace(/[&<>"]/g, mark => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[mark]);

/** The answers as pairs, however the page sent them. @param {Request} request @returns {Promise<[string, string][]>} */
async function read(request) {
  // Counted as it comes, because a sender can leave its length out.
  const type = request.headers.get('content-type') || '', parts = /** @type {Uint8Array<ArrayBuffer>[]} */ ([]), stream = request.body?.getReader(); let size = 0;
  for (let part = await stream?.read(); part && !part.done; part = await stream?.read()) { size += part.value.length; if (size > BIGGEST) { stream?.cancel().catch(() => {}); throw new Error('too long'); } parts.push(part.value); }
  const sent = new Response(new Blob(parts), { headers: { 'content-type': type } });
  if (/json/.test(type)) {
    const body = await sent.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not a form');
    return Object.entries(body).flatMap(([name, value]) => [value].flat().map(one => /** @type {[string, string]} */ ([name, String(one ?? '')])));
  }
  return [...(await sent.formData()).entries()].map(([name, value]) => { if (typeof value !== 'string') { if (value.size) throw new Error('a file'); return [name, '']; } return [name, value]; });
}

/**
 * @param {Request} request
 * @param {{ key?: string, who?: string, preview?: boolean, now?: number }} host what this host knows: the key, and who is asking
 */
export async function enquiry(request, { key = '', who = '', preview = false, now = Date.now() } = {}) {
  const script = /json/.test(request.headers.get('accept') || '');
  /** @param {number} status @param {string} say @param {string} [more] */
  const answer = (status, say, more = '') => script
    ? Response.json({ ok: status === 200, say }, { status, headers: { 'cache-control': 'no-store' } })
    : new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${safe(say)}</title><body style="font:1.125rem/1.5 system-ui;max-width:32rem;margin:15vh auto;padding:0 1.5rem"><h1 style="font-size:1.5rem">${safe(say)}</h1>${more}<p><a href="/">Go to the home page</a></p></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  // The page asks before anybody writes. An inbox without the key, or a key without an inbox, sends nothing.
  if (request.method === 'GET' && script) return Response.json({ connected: Boolean(key) && EMAIL.test(settings.to) }, { headers: { 'cache-control': 'no-store' } });
  if (request.method !== 'POST') return answer(405, 'This address only takes messages from the form.');
  // Another site's page can't use this one's form.
  const from = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
  // 'null' is a page hiding where it is. The browser says separately whether that's this site.
  if (from && (from === 'null' ? request.headers.get('sec-fetch-site') !== 'same-origin' : URL.parse(from)?.host !== host)) return answer(403, 'That came from another website, so it wasn\'t sent.');

  let given; try { given = await read(request); } catch (error) { return answer(400, /** @type {Error} */ (error).message === 'a file' ? 'This form can\'t take files yet, so nothing was sent. Leave the file off and send it again.' : 'That message couldn\'t be read, so it wasn\'t sent.'); }
  const value = (/** @type {string} */ name) => given.find(([key]) => key === name)?.[1] ?? '', trap = value(TRAP), took = value('_took');
  const said = given.filter(([name, text]) => name !== TRAP && !name.startsWith('_') && text.trim()).map(([name, text]) => /** @type {[string, string]} */ ([name.slice(0, 60), text.trim()]));
  if (!said.length) return answer(400, 'There\'s nothing written in that message yet.');
  if (said.length > FIELDS || said.some(([, text]) => text.length > LONGEST)) return answer(400, 'That message is too long to send. Shorten it and try again.');
  const email = said.find(([name, text]) => /e-?mail/i.test(name) && EMAIL.test(text))?.[1], phone = said.some(([name, text]) => /phone|mobile|tel/i.test(name) && text.replace(/\D/g, '').length >= 6);
  if (!email && !phone) return answer(400, 'Add an email address or a phone number, so we can reply.');
  if (trap) return answer(422, 'We couldn\'t tell that a person wrote this, so it hasn\'t been sent.');
  // Without the page's script nobody knows how long it took, so one more press settles it. Nothing has been
  // sent, so it isn't a 200: a page with a sender of its own reads any 200 as "sent".
  if (!took && !script) return answer(428, 'One more press to send your message', `<form method="post">${[...said, ['_took', String(QUICKEST)]].map(([name, text]) => `<input type="hidden" name="${safe(name)}" value="${safe(text)}">`).join('')}<p><button style="font:inherit;padding:.75em 1.5em">Send my message</button></p></form>`);
  // Its script never says, so pressing again would get the same answer for ever. The words mustn't send anybody round again.
  if (!took) return answer(400, 'This form has a fault, so your message wasn\'t sent.');
  if (!(Number(took) >= QUICKEST)) return answer(400, 'That was very quick. Press send once more.');
  if (tooMany(who, now)) return answer(429, 'You\'ve sent a few messages already, so this one hasn\'t been sent. Try again in ten minutes.');
  if (!key || !EMAIL.test(settings.to)) return answer(503, 'This form isn\'t connected to an inbox yet, so your message wasn\'t sent.');

  const name = oneLine(said.find(([key]) => /name/i.test(key))?.[1] || email || 'your website').slice(0, 80);
  const message = {
    from: `Website enquiries <${EMAIL.test(settings.from) ? settings.from : SHARED}>`, to: [settings.to], ...(email && { reply_to: email }),
    subject: `${preview ? 'Preview: ' : ''}New enquiry from ${name}`,
    text: `${said.map(([name, text]) => `${label(name)}: ${text}`).join('\n')}\n\nSent from ${host}.${email ? ' Reply to this email to answer them.' : ''}`,
  };
  // The same message pressed twice arrives once, whichever copy of this answered.
  const print = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(message)));
  const once = [...new Uint8Array(print)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  try {
    const reply = await fetch(SEND, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': once }, body: JSON.stringify(message), signal: AbortSignal.timeout(8000) });
    if (reply.ok && (await reply.json()).id) return answer(200, 'Thanks. Your message has been sent.');
    console.error(`The enquiry wasn't sent. Resend answered ${reply.status}.`);
  } catch (error) { console.error(`The enquiry wasn't sent: ${/** @type {Error} */ (error).name}.`); }
  return answer(502, 'Something went wrong on our side and your message wasn\'t sent.');
}
