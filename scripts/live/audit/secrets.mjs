// Private keys and settings files in what is about to be published. It says what kind and which file,
// and never any part of the key. The kinds come from gitleaks (secret-rules.mjs); a few it leaves out are here.
//   private   certain: a key that lets whoever holds it act for the owner. It stops the site, with no way past.
//   settings  certain: a file that only ever holds private things. It stops the site, and the owner can say otherwise.
//   unsure    it may be fine: a kind meant to be public, or one that can't be told apart. The owner is told.
import fs from 'node:fs';
import path from 'node:path';
import { RULES } from './secret-rules.mjs';

const OWN = [
  // Sanity's say nothing about themselves but `sk` and their length, so it has to be a whole value: some
  // libraries pack their code into long strings that hold anything.
  ['a Sanity token', /(?<=^|["'`\s=>(,/]|["']?\w["']?\s?:\s?["'])sk[A-Za-z0-9]{100,250}(?=$|["'`\s<),;&\\}\]])/g], ['a Supabase key', /sb_secret_[\w-]{20,}/g], ['a Stripe key', /whsec_[A-Za-z0-9+/=]{24,}/g], ['a Google key', /GOCSPX-[\w-]{28}/g], ['a Google key', /ya29\.[\w-]{60,}/g],
  ['a Shopify key', /shp(?:ua|tka|rt)_[a-fA-F0-9]{32}/g], ['a Resend key', /re_[A-Za-z0-9]{8}_[A-Za-z0-9]{24,}/g], ['an Anthropic key', /sk-ant-[\w-]{40,}/g], ['an OpenAI key', /sk-(?:proj|svcacct|admin)-[\w-]{60,}/g],
  ['an Amazon Web Services key', /(?<=aws_?secret_?(?:access_?)?key["'\s:=]{1,6})[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])/gi],
  ["a server's key", /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----(?=[\s\S]{0,400}?[A-Za-z0-9+/]{40})/g],
];
const KINDS = [...RULES.map(([, kind, pattern, flags, random]) => [kind, new RegExp(pattern, `g${flags}`), random]), ...OWN];
/** How random it looks, in bits a character. A row of x's is a placeholder. */
const randomness = text => { const count = new Map(); for (const char of text) count.set(char, (count.get(char) || 0) + 1); return [...count.values()].reduce((sum, n) => sum - (n / text.length) * Math.log2(n / text.length), 0); };
const JOINED = /[\w+/=-]/; // the middle of something longer, such as a font written as text
/** Printed in a service's own guides, or plainly made up. */
const PUBLISHED = /4eC39HqLyjWDarjtT1zdp7dc|BQokikJOvBiI2HlWgH4olfQ2|wJalrXUtnFEMI/;
const sample = key => {
  if (key.startsWith('-----')) return false; const body = key.replace(/^.*\/services\//, '').replace(/^(?:[a-z]{2,8}[_-]){1,3}(?=\w)/i, '');
  return PUBLISHED.test(key) || /example|your[-_]|sample|dummy|placeholder|changeme|abc123|abcdef|x{5}|0{7}/i.test(key) || randomness(body) < 2.6 || (/^(?:sk|rk)_/.test(key) && body.length < 20);
};
// Google makes one shape for maps, which has to be in the page, and for services that cost money. So each key is judged by
// where it's used itself, and never by what else is on the site. A link to a map, or a map put in a frame, uses no key.
const GOOGLE = /\bAIza[\w-]{35}(?![\w-])/g, MAP = /maps\.[^/\s"'`]{1,24}\/maps\/api\/|\/maps\/embed\/v1\//, VIDEO = /googleapis\.com\/youtube\//, DRAWS = new RegExp(`${MAP.source}|${VIDEO.source}|\\bgoogle\\.maps\\.\\w|\\bimportLibrary\\b|<gmpx?-`);
const PAID = /\b(?:generativelanguage|aiplatform|firebasevertexai|translation|texttospeech|speech|vision|language|videointelligence|documentai|customsearch)\.googleapis\.com|googleapis\.com\/(?:customsearch|language\/translate)\b|\bGoogleGen(?:erative)?AI\b|@google\/gen(?:erative-)?ai\b/;
/** What's written in the same object as this, leaving out any object inside it or round it. */
function beside(text, at) {
  const side = (step, open, shut) => { let out = '', deep = 0; for (let i = step < 0 ? at - 1 : at; i >= 0 && i < text.length && Math.abs(i - at) < 1500; i += step) { const one = text[i]; if (one === shut) { if (!deep) return out; deep--; } else if (one === open) deep++; else if (!deep) out = step < 0 ? one + out : out + one; } return null; };
  const left = side(-1, '}', '{'), right = side(1, '{', '}'); return left === null || right === null ? '' : left + right;
}
/** What one Google key is there for: 'map', 'public' (Firebase, or a list of videos), 'other' for any other service, or '' when nothing beside it says. */
function useOf(text, at) {
  const before = text.slice(Math.max(0, at - 600), at), address = /[^\s"'`<>]*$/.exec(before)[0];
  if (MAP.test(address) || /<gmpx?-[^>]*\skey=["']$/.test(before)) return 'map'; if (VIDEO.test(address)) return 'public';
  if (/googleapis\.com\//.test(address) || /x-goog-api-key["']?\s*[:,]\s*["'`]$/i.test(before) || /\bGoogleGen(?:erative)?AI\(\s*(?:\{[^{}]*)?["'`]$/.test(before)) return 'other';
  // Firebase's, named for a settings file. Its other fields start the same way.
  const [, start] = /(\w*)API_KEY["']?\s*:\s*["'`]$/.exec(before) || []; if (start !== undefined && new RegExp(`\\b${start}(?:AUTH_DOMAIN|MESSAGING_SENDER_ID)\\b`).test(beside(text, at))) return 'public';
  // Another key can sit in the same object under a name of its own, and what's said there isn't about that one.
  if (!/(?:^|[{,\s"'])(?:apiKey|key|\w*maps\w*key)["']?\s*:\s*["'`]$/i.test(before)) return ''; const near = beside(text, at);
  return /authDomain|messagingSenderId|firebaseapp\.com/.test(near) ? 'public' : /\bv(?:ersion)?["']?\s*:\s*["'`](?:weekly|quarterly|beta|alpha|3\.)|\blibraries["']?\s*:/.test(near) ? 'map' : '';
}
/**
 * The Google keys that are meant to be in a page. One that nothing beside it explains is the map's when there's a map drawn
 * with a key, no other key is that map's, and nothing that costs money is asked for. One that's the map's and is somewhere
 * else as well, with nothing to say why, could be what pays when something is.
 */
function forPages(texts) {
  const uses = new Map(); let draws = false, paid = false;
  for (const raw of texts) { const text = raw.replace(/\\+(["'/])/g, '$1').replaceAll('&quot;', '"'); draws ||= DRAWS.test(text); paid ||= PAID.test(text); for (const { 0: key, index } of text.matchAll(GOOGLE)) if (!sample(key)) uses.set(key, (uses.get(key) || new Set()).add(useOf(text, index))); }
  const all = [...uses], spare = all.filter(([, use]) => use.size === 1 && use.has('')), taken = all.some(([, use]) => use.has('map'));
  return new Set(all.filter(([, use]) => !use.has('other') && (use.has('map') || use.has('public') ? !(paid && use.has('')) : spare.length === 1 && draws && !paid && !taken)).map(([key]) => key));
}
/** What a key of this kind can do in a stranger's hands. `pages` gives the Google keys that are meant to be seen. */
function levelOf(kind, key, text, at, pages) {
  if (kind === 'a Google key' && key.startsWith('AIza')) return pages().has(key) ? null : 'unsure';
  // Half of a pair: a name, no use without the secret that goes with it. It's in every signed link.
  if (kind === 'an Amazon Web Services key' && /^(?:A3T|AKIA|ASIA|ABIA|ACCA)/.test(key)) return /(?:X-Amz-Credential|AWSAccessKeyId)=$/i.test(text.slice(Math.max(0, at - 24), at)) ? null : 'unsure';
  if (/^(?:sk|rk)_test_/.test(key)) return 'unsure'; // Stripe's play money
  if (kind === 'a Sanity token' && !/sanity|projectId|SANITY/.test(text)) return 'unsure';
  return 'private';
}
/** Supabase gives two long keys that look alike, one for pages and one that can do anything. */
function openToAnything(text) {
  for (const [, body] of text.matchAll(/\beyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{20,}/g)) try { if (JSON.parse(Buffer.from(body, 'base64url').toString('utf8')).role === 'service_role') return true; } catch { /* some other token */ }
  return false;
}
/** The worst key some text holds, as { kind: "a Stripe key", level }, or null. Never the key. On its own, the text is all there is to judge a Google key by. */
export function keyIn(text, { pages = () => forPages([text]) } = {}) {
  let unsure = null; if (!text) return null;
  for (const [kind, pattern, random = 2] of KINDS) for (const match of text.matchAll(pattern)) {
    const [key] = match, before = text[match.index - 1] || '', newline = /\\[nrt]$/.test(text.slice(Math.max(0, match.index - 2), match.index));
    // A key starts where it starts. `KEY=` and a path are fine before one; letters mean it's part of something else.
    if (!key.startsWith('-----') && /\w/.test(key[0]) && !newline && JOINED.test(before) && !(before === '=' && /[\w"'\]]\s?=$/.test(text.slice(Math.max(0, match.index - 3), match.index))) && !(before === '/' && !/^[\w+/=]{120}$/.test(text.slice(Math.max(0, match.index - 120), match.index)))) continue;
    if (randomness(key) < random || sample(key)) continue;
    const level = levelOf(kind, key, text, match.index, pages); if (level === 'private') return { kind, level }; if (level) unsure ||= { kind, level };
  }
  return openToAnything(text) ? { kind: 'a Supabase key', level: 'private' } : unsure;
}

const PIECE = 8 << 20, OVERLAP = 4096;
/** Reads a file in pieces, so a very large one is still read to the end. A picture or a film isn't text. */
function* piecesOf(file) {
  const handle = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(handle);
    for (let from = 0; from < size; from += PIECE - OVERLAP) {
      const buffer = Buffer.alloc(Math.min(PIECE, size - from)); fs.readSync(handle, buffer, 0, buffer.length, from);
      if (!from && buffer.subarray(0, 8000).includes(0)) return;
      yield buffer.toString('utf8'); if (from + buffer.length >= size) return;
    }
  } finally { fs.closeSync(handle); }
}
/** Files that hold private things whatever is written in them. */
function byName(name, file) {
  const base = path.basename(name).toLowerCase(), start = () => { const handle = fs.openSync(file, 'r'); try { const buffer = Buffer.alloc(4000), read = fs.readSync(handle, buffer, 0, 4000, 0); return buffer.subarray(0, read); } finally { fs.closeSync(handle); } };
  if (/(?:^|\w)\.env(?:\.|$)/.test(base) && !/\.(?:example|sample|template|dist)$/.test(base)) return /^\s*(?:export\s+)?\w+\s*=\s*\S/m.test(start().toString('utf8')) ? { kind: 'private settings', level: 'settings' } : null;
  if (/\.(?:p12|pfx|jks|keystore)$/.test(base)) return { kind: "a file that usually holds a server's key", level: 'settings' };
  // A certificate and a public key are for everyone, and a Keynote file ends in .key too.
  if (/\.(?:pem|key|p8)$/.test(base)) { const head = start(), text = head.toString('latin1'); return (head[0] === 0x30 && head[1] === 0x82 && base.endsWith('.key')) || /PRIVATE KEY/.test(text) ? { kind: "a server's key", level: 'private' } : null; }
  return null;
}
const ORDER = ['private', 'settings', 'unsure'];
const advice = kind => kind === 'a Google key' ? "If it's for a map, it's meant to be there. If it's for anything else, take it out and replace it." : kind === 'an Amazon Web Services key' ? "It's only a name, and harmless without the secret that goes with it. Check that isn't on the site too." : kind === 'a Stripe key' ? "It's a test key, so no money can move. Take it out when you can." : 'If it lets anyone in, take it out and replace it.';
/** Everything of the sort under a folder, worst first: [{ level, detail: "a Stripe key in assets/app.js", say }]. */
export function privateIn(root) {
  if (!fs.existsSync(root)) return [];
  const names = fs.readdirSync(root, { recursive: true }).map(String).sort().filter(name => fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile()), found = [];
  // A key for maps can sit a long way from the map it's for, so the whole site is read, once, and only when there's one to place.
  let seen = null; const everything = function* () { for (const name of names) yield* piecesOf(path.join(root, name)); }, pages = () => seen ??= forPages(everything());
  for (const name of names) {
    const file = path.join(root, name), named = byName(name, file); let worst = named;
    if (named?.level !== 'private') for (const text of piecesOf(file)) { const one = keyIn(text, { pages }); if (one && (!worst || ORDER.indexOf(one.level) < ORDER.indexOf(worst.level))) worst = one; if (worst?.level === 'private') break; }
    if (worst) found.push({ level: worst.level, detail: `${worst.kind} in ${name}`, say: worst.level === 'unsure' ? `There's something that looks like ${worst.kind} in ${name}. ${advice(worst.kind)}` : '' });
  }
  return found.sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
}
