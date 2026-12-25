// Private keys and settings files in what is about to be published. It says what kind and which file,
// and never any part of the key. The kinds come from gitleaks (secret-rules.mjs); a few it leaves out are here.
import fs from 'node:fs';
import path from 'node:path';
import { RULES } from './secret-rules.mjs';

const OWN = [
  // Sanity's say nothing about themselves but `sk` and their length, so it has to be a whole value: some
  // libraries pack their code into long strings that hold anything.
  ['a Sanity token', /(?<=^|["'`\s=>(,/]|["']?\w["']?\s?:\s?["'])sk[A-Za-z0-9]{100,250}(?=$|["'`\s<),;&\\}\]])/g], ['a Supabase key', /sb_secret_[\w-]{20,}/g], ['a Stripe key', /whsec_[A-Za-z0-9+/=]{24,}/g], ['a Google key', /GOCSPX-[\w-]{28}/g], ['a Google key', /ya29\.[\w-]{60,}/g],
  ['a Shopify key', /shp(?:ua|tka|rt)_[a-fA-F0-9]{32}/g], ['a Resend key', /re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{12,}/g], ['an Anthropic key', /sk-ant-[\w-]{40,}/g], ['an OpenAI key', /sk-(?:proj|svcacct|admin)-[\w-]{60,}/g],
  ["a server's key", /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----(?=[\s\S]{0,400}?[A-Za-z0-9+/]{40})/g],
];
const KINDS = [...RULES.map(([, kind, pattern, flags, random]) => [kind, new RegExp(pattern, `g${flags}`), random]), ...OWN];
/** How random it looks, in bits a character. A row of x's is a placeholder. */
const randomness = text => { const count = new Map(); for (const char of text) count.set(char, (count.get(char) || 0) + 1); return [...count.values()].reduce((sum, n) => sum - (n / text.length) * Math.log2(n / text.length), 0); };
const JOINED = /[\w+/=-]/; // the middle of something longer, such as a font written as text
/** Made to be seen: a map or Firebase key in a page, and the name on a signed link. */
function meantToBeSeen(kind, key, text, at) {
  if (kind === 'a Google key' && key.startsWith('AIza')) return /maps\.googleapis\.com|google\.com\/maps|firebaseapp\.com|authDomain|messagingSenderId/.test(text.slice(Math.max(0, at - 600), at + 600));
  return kind === 'an Amazon Web Services key' && /(?:X-Amz-Credential|AWSAccessKeyId)=$/i.test(text.slice(Math.max(0, at - 24), at));
}
/** Supabase gives two long keys that look alike, one for pages and one that can do anything. */
function openToAnything(text) {
  for (const [, body] of text.matchAll(/\beyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{20,}/g)) try { if (JSON.parse(Buffer.from(body, 'base64url').toString('utf8')).role === 'service_role') return true; } catch { /* some other token */ }
  return false;
}
/** What kind of private key some text holds, as "a Stripe key", or null. Never the key. */
export function keyIn(text) {
  if (!text) return null;
  for (const [kind, pattern, random = 2] of KINDS) for (const match of text.matchAll(pattern)) {
    const [key] = match, before = text[match.index - 1] || '';
    // A key starts where it starts. `KEY=` and a path are fine before one; letters mean it's part of something else.
    if (!key.startsWith('-----') && /\w/.test(key[0]) && JOINED.test(before) && !(before === '=' && /[\w"'\]]\s?=$/.test(text.slice(Math.max(0, match.index - 3), match.index))) && !(before === '/' && !/^[\w+/=]{120}$/.test(text.slice(Math.max(0, match.index - 120), match.index)))) continue;
    if (randomness(key) < random || meantToBeSeen(kind, key, text, match.index)) continue;
    return kind;
  }
  return openToAnything(text) ? 'a Supabase key' : null;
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
  if (/^\.env(?:\.|$)/.test(base) && !/\.(?:example|sample|template|dist)$/.test(base)) return /^\s*(?:export\s+)?\w+\s*=\s*\S/m.test(start().toString('utf8')) ? 'private settings' : null;
  if (/\.(?:p12|pfx|jks|keystore)$/.test(base)) return "a server's key";
  // A certificate and a public key are for everyone, and a Keynote file ends in .key too.
  if (/\.(?:pem|key|p8)$/.test(base)) { const head = start(), text = head.toString('latin1'); return head[0] === 0x30 && head[1] === 0x82 ? "a server's key" : /PRIVATE KEY/.test(text) ? "a server's key" : null; }
  return null;
}
/** Everything private under a folder, one line for each file: "a Stripe key in assets/app.js". */
export function privateIn(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { recursive: true }).map(String).sort().flatMap(name => {
    const file = path.join(root, name); if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return [];
    let kind = byName(name, file); if (!kind) for (const text of piecesOf(file)) { kind = keyIn(text); if (kind) break; }
    return kind ? [`${kind} in ${name}`] : [];
  });
}
