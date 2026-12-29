// What a build has found out about the business, saved a few answers at a time. Nothing that isn't named ever goes. Only
// one thing stops a save: the same words as a saved entry, round a different email or phone number. "Phone: X" and then
// "Phone: Y" is a correction, or a second phone, and nobody can tell which. Everything else is saved, and the record says what's newer.
import { fail, stable } from './project.mjs';
import { allowedArtefact } from './checkpoint.mjs';

const KINDS = ['service', 'portfolio', 'editorial', 'saas-marketing', 'commerce', 'hybrid', 'unknown'], LISTS = ['facts', 'identity', 'assets', 'routes', 'journeys', 'integrations', 'unresolved', 'artefacts'];
/** The lists that say things about the business, where a new entry can contradict an old one. Two routes never do. */
const SAID = ['facts', 'identity', 'integrations'];
const same = (one, other) => stable(one) === stable(other), shown = list => { const all = list.map(one => JSON.stringify(one)).join(', '); return all.length > 1500 ? `${all.slice(0, 1500)}... and more, cut short here: all of it is in palate.project.json` : all; };
const words = one => (Array.isArray(one) ? one.map(words).join('; ') : one && typeof one === 'object' ? Object.entries(one).filter(([name]) => !['status', 'basis', 'source'].includes(name)).map(([name, value]) => `${name} ${words(value)}`).join('; ') : String(one ?? ''));
/** Dates, and hours like 0700-1700, which are laid out like phone numbers. */
const WHEN = /\b(?:\d{1,4}([/-])\d{1,2}\1\d{1,4}|(?:[01]\d|2[0-4])[0-5]\d\s*-\s*(?:[01]\d|2[0-4])[0-5]\d)\b/g;
/** The emails and phone numbers in an entry. A number is a phone when it starts like one, or the entry says it's one. */
function contacts(one) {
  const text = words(one), called = /\b(?:phone|tel|telephone|ring|call|mobile|sms|whatsapp|fax)\b/i.test(text), other = !called && /\b(?:abn|acn|licen[cs]e|registration)\b/i.test(text);
  const phones = (text.replace(WHEN, ';').match(/\+?\(?\d[\d ()-]{6,}\d/g) || []).map(raw => ({ raw, digits: raw.replace('(0)', '').replace(/\D/g, '') })).filter(({ raw, digits }) => !other && digits.length >= 8 && digits.length <= 15 && (called || /^(?:\+|\(|0|1[38]00)/.test(raw)));
  return [...(text.match(/[^\s"'<>,;:()/]+@[^\s"'<>,;:()]+\.[a-z]{2,}/gi) || []).map(raw => ({ kind: 'email', raw, key: raw.toLowerCase() })), ...phones.map(({ raw, digits }) => ({ kind: 'phone number', raw, key: raw.startsWith('+') ? `+${digits}` : digits.replace(/^0+/, '') }))];
}
/** 02 5550 0100 and +61 2 5550 0100 are one number: past the country's own code, they end the same. */
const alike = (a, b) => { const [short, long] = [a.key, b.key].sort((one, two) => one.length - two.length); return a.kind === b.kind && (short === long || (a.kind !== 'email' && long.startsWith('+') && !short.startsWith('+') && long.endsWith(short) && long.length - short.length <= 4)); };
const holds = (one, contact) => contacts(one).some(item => alike(item, contact));
/** An entry's words with its emails and numbers taken out: "phone" for "Phone: 02 5550 0100". */
const around = one => contacts(one).reduce((text, { raw, kind }) => text.replace(raw, ` #${kind} `), words(one)).toLowerCase().replace(/[^\p{L}\p{N}#]+/gu, ' ').trim();
/** Every email saved about the business, each once. Which one enquiries go to is the owner's to say. */
export const emailsIn = profile => SAID.flatMap(key => (profile?.[key] || []).flatMap(contacts)).filter(one => one.kind === 'email').filter((one, at, all) => all.findIndex(other => alike(one, other)) === at).map(one => one.raw);
const example = changes => JSON.stringify({ change: changes });
function noSecrets(value) {
  if (!value || typeof value !== 'object') return;
  for (const [key, nested] of Object.entries(value)) { if (/^(?:password|secret|token|accessToken|apiKey|authorization|cookie)$/i.test(key)) fail('Credentials do not belong in the public project record.'); noSecrets(nested); }
}

/** { profile, newer, evidence, ... }: the profile with this save on top of it, which entries came later than the first, and what to say. */
export function saveProfile(input, old = null, newer = []) {
  const productKind = input?.productKind ?? old?.productKind, platform = input?.platform ?? old?.platform, change = input?.change ?? [], both = input?.both ?? [];
  if (!input || !KINDS.includes(productKind) || typeof platform !== 'string' || !platform.trim()) fail('Source needs productKind and an observed platform, or platform "unknown".');
  noSecrets(input); // before any message says back what was sent
  for (const key of LISTS) if (input[key] !== undefined && !Array.isArray(input[key])) fail(`Source ${key} must be an array.`);
  const profile = { productKind, platform, ...Object.fromEntries(LISTS.map(key => [key, [...(old?.[key] || [])]])) };
  if (!Array.isArray(change) || change.some(one => !one || !LISTS.includes(one.in) || one.from === undefined || ('to' in one && (one.to === null || (typeof one.to === 'string' && !one.to.trim()))))) fail(`Source "change" names one saved entry at a time: ${example([{ in: 'facts', from: 'the entry, exactly', to: "what's true now" }])}. Leave "to" out to take the entry out. "in" is one of ${LISTS.join(', ')}. Nothing was saved.`);
  if (!Array.isArray(both)) fail('Source "both" is an array of the entries in this save that are right as well as the saved ones. Nothing was saved.');
  for (const { in: key, from, to } of change) {
    const at = profile[key].findIndex(one => same(one, from)); if (at < 0) fail(`Nothing saved under ${key} is exactly ${JSON.stringify(from)}, so nothing was saved. There now: ${shown(profile[key]) || 'nothing'}.`);
    const rest = profile[key].filter(one => !same(one, from)); if (to !== undefined && !rest.some(one => same(one, to))) rest.splice(at, 0, to); profile[key] = rest;
  }
  const saved = () => SAID.flatMap(key => profile[key].map(entry => ({ in: key, entry }))), long = JSON.stringify(input).length > 3000;
  // A whole old website printed back three times would bury the question, so a long save is only told what to add.
  const send = more => (long ? `put this in what you sent, over any "both" or "change" already there, and send it all again: ${JSON.stringify(more)}` : `send this: ${JSON.stringify({ ...input, ...more })}`);
  const list = found => found.map(one => `${JSON.stringify(one.entry)} under ${one.in}`).join(', ');
  // Both ways on are whole saves to copy. An entry put in another's place is only held to what that one said: a second branch's own number is nobody's mistake.
  const check = (entry, from) => {
    const own = contacts(entry), rivals = both.some(one => same(one, entry)) ? [] : saved().filter(one => own.some(now => !holds(one.entry, now)) && around(one.entry) === around(entry) && (from === undefined || contacts(from).some(old => holds(one.entry, old))));
    if (!own.length || !rivals.length) return;
    const alikes = one => rivals.filter(other => contacts(other.entry).every(item => holds(one.entry, item))), each = rivals.filter(one => alikes(one)[0] === one);
    fail(`Nothing was saved. ${JSON.stringify(entry)} has the same words as ${list(rivals)}, and a different ${own.find(now => !holds(rivals[0].entry, now)).kind}. If ${each.length > 1 ? 'they are all' : 'both are'} right, ${send({ both: [...both, entry] })} ${each.map(one => `If it replaces ${JSON.stringify(one.entry)}, ${send({ change: [...change, ...alikes(one).map(old => ({ in: old.in, from: old.entry, to: entry }))] })}`).join(' ')}`, 'WHICH_IS_RIGHT');
  };
  for (const { in: key, from, to } of change) if (SAID.includes(key) && to !== undefined) check(to, from);
  const added = Object.fromEntries(LISTS.map(key => [key, (input[key] || []).filter(one => !profile[key].some(other => same(one, other)) && !change.some(item => item.in === key && same(item.from, one)))]));
  for (const key of SAID) for (const entry of added[key]) check(entry);
  // Any other email or number goes in, and the answer names the ones that were there, whichever list they're in.
  const fresh = [...change.filter(one => one.to !== undefined && SAID.includes(one.in)).map(one => one.to), ...SAID.flatMap(key => added[key])], there = saved().filter(one => !fresh.some(entry => same(entry, one.entry))), kinds = fresh.flatMap(contacts).filter(now => !there.some(one => holds(one.entry, now))).map(now => now.kind), others = there.filter(one => contacts(one.entry).some(item => kinds.includes(item.kind)));
  const beside = LISTS.filter(key => key !== 'unresolved' && added[key].length && profile[key].length); for (const key of LISTS) profile[key].push(...added[key]);
  for (const name of profile.artefacts) allowedArtefact(name);
  // A later session never saw what this save answered, so what came after the first one is kept in the record, with when.
  const at = new Date().toISOString(), late = [...change.filter(one => one.to !== undefined && SAID.includes(one.in)).map(one => ({ in: one.in, entry: one.to, at })), ...beside.filter(key => SAID.includes(key)).flatMap(key => added[key].map(entry => ({ in: key, entry, at })))];
  const changed = old ? ['productKind', 'platform'].filter(key => old[key] !== profile[key]).map(key => `${key} was "${old[key]}" and is now "${profile[key]}".`).join(' ') : '';
  const kept = beside.map(key => `Under ${key} there was already: ${shown(profile[key].slice(0, profile[key].length - added[key].length))}.`).join(' ');
  return { profile, newer: [...newer.filter(one => !late.some(item => item.in === one.in && same(item.entry, one.entry))), ...late].filter(one => profile[one.in].some(entry => same(entry, one.entry))),
    ...(changed && { changed }),
    ...(others.length && { others: `Saved already, with a different email or phone number: ${list(others)}. If one is out of date, correct it with "change", or take it out.` }),
    ...(kept && { kept: `${kept} Both are saved, and "newerEntries" in palate.project.json says which came later. If one of those isn't true any more, name it: {"change":[{"in":"${beside[0]}","from":<that entry, exactly>,"to":<what's true now>}]}, or leave "to" out to take it out.` }),
    ...(old && profile.unresolved.length && { open: `Still saved as open, and the owner will be told so: ${shown(profile.unresolved)}. Take each one out once it's settled: ${example([{ in: 'unresolved', from: profile.unresolved[0] }])}.` }),
    evidence: [...new Set([...(input.artefacts || []), ...change.filter(one => one.in === 'artefacts' && one.to !== undefined).map(one => one.to)])].filter(name => profile.artefacts.includes(name)) };
}
