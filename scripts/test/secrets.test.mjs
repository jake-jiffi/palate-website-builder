// Private keys in what would be published: by kind, by place, and never shown. Every key here is made up,
// and put together as the test runs so that nothing in this file looks like one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { keyIn, privateIn } from '../live/audit/secrets.mjs';
import { RULES } from '../live/audit/secret-rules.mjs';
import { toJs } from '../update-secret-rules.mjs';

const some = (length, from = 'aB3dE5fG7hJ9kLmN2pQrS4tUvW6xYz8C') => { let out = '', at = 7; while (out.length < length) { at = (at * 31 + 17) % 9973; out += from[at % from.length]; } return out; };
const hex = length => some(length, '0123456789abcdef'), digits = length => some(length, '1234567890'), upper = length => some(length, 'ABCDEFGHJKLMNPQRSTUVWXYZ234567');
const jwt = role => ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', Buffer.from(JSON.stringify({ iss: 'supabase', ref: some(20), role })).toString('base64url'), some(43)].join('.');
const block = (kind, body = `${some(64)}\n${some(64)}\n`) => `-----BEGIN ${kind}-----\n${body}-----END ${kind}-----`;
const KEYS = {
  Shopify: ['shp' + 'at_' + hex(32), 'shp' + 'ss_' + hex(32), 'shp' + 'ca_' + hex(32)], GitHub: ['gh' + 'p_' + some(36), 'github' + '_pat_' + some(82), 'gh' + 'o_' + some(36), 'gh' + 's_' + some(36)],
  Stripe: ['sk' + '_live_' + some(24), 'rk' + '_live_' + some(24), 'sk' + '_test_' + some(24), 'wh' + 'sec_' + some(32)], Sanity: ['s' + 'k' + some(178)],
  Google: ['AI' + 'za' + some(35), 'GOC' + 'SPX-' + some(28)], 'Amazon Web Services': ['AK' + 'IA' + upper(16)],
  OpenAI: ['sk' + '-proj-' + some(74) + 'T3Blbk' + 'FJ' + some(74), 'sk' + '-' + some(20) + 'T3Blbk' + 'FJ' + some(20)], Anthropic: ['sk' + '-ant-api03-' + some(93) + 'AA'],
  Slack: ['xo' + 'xb-' + digits(12) + '-' + digits(12) + '-' + some(24), 'xo' + 'xp-' + digits(12) + '-' + digits(12) + '-' + digits(12) + '-' + hex(32)], SendGrid: ['S' + 'G.' + some(22) + '.' + some(43)], Supabase: [jwt('service_role'), 'sb_' + 'secret_' + some(32)],
};
test('every kind of key is recognised, wherever it sits in a file, and never repeated', () => {
  for (const [name, keys] of Object.entries(KEYS)) for (const key of keys) for (const text of [key, `const k="${key}";`, `<p>${key}</p>`, `KEY=${key}\n`, `f(${key},1)`, `{"a":"${key}"}`, `/* ${key} */`]) {
    const said = keyIn(text); assert.ok(said?.includes(name), `${name}: ${key.slice(0, 8)} in ${text.replace(key, '...')} gave ${said}`); assert.ok(!said.includes(key.slice(4, 14)));
  }
  for (const kind of ['PRIVATE KEY', 'RSA PRIVATE KEY', 'EC PRIVATE KEY', 'OPENSSH PRIVATE KEY', 'ENCRYPTED PRIVATE KEY', 'PGP PRIVATE KEY BLOCK']) assert.match(keyIn(block(kind)), /server's key/, kind);
  assert.match(keyIn(JSON.stringify({ private_key: block('PRIVATE KEY') })), /server's key/, 'inside a JSON file');
});
test('what is meant to be public is left alone', () => {
  for (const [name, text] of Object.entries({
    'a Stripe key made for pages': 'pk' + '_live_' + some(24), 'a Supabase key made for pages': jwt('anon'), 'a map': `<script src="https://maps.googleapis.com/maps/api/js?key=${KEYS.Google[0]}"></script>`,
    'an embedded map': `<iframe src="https://www.google.com/maps/embed/v1/place?key=${KEYS.Google[0]}&q=x"></iframe>`, 'Firebase in the page': `{apiKey:"${KEYS.Google[0]}",authDomain:"x.firebaseapp.com",projectId:"x"}`,
    'a signed link to a picture': `https://b.s3.amazonaws.com/a.jpg?X-Amz-Credential=${KEYS['Amazon Web Services'][0]}%2F20261225`, 'a placeholder': 'sk' + '_live_' + 'x'.repeat(24), 'a guide that mentions one': '<code>-----BEGIN PRIVATE KEY-----</code> goes at the top.',
    'a font': `url(data:font/woff2;base64,${Array.from({ length: 60 }, (_, i) => `${some(40 + i)}/sk${some(150)}+`).join('')})`, 'a library with its code packed into a string': `var wasm="b9H79Tebbbe8Fv9Gbb9G:${'s' + 'k'}${some(160)}:x9w8:${'s' + 'k'}${some(130)}.Lb";`, 'a public certificate': block('CERTIFICATE'), 'a public key': block('PUBLIC KEY'), 'plain words': 'We risk-assess every task-list, and ask-anything sessions are free.',
  })) assert.equal(keyIn(text), null, name);
});
const folder = (t, files) => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-secret-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); } return root; };
test('every file that would be published is read, whatever it is called', t => {
  const key = KEYS.Shopify[0], names = ['.env', 'notes', 'a.md', 'b.yaml', 'c.webmanifest', 'd.cjs', 'e.html', 'f/g.csv', '.well-known/x', 'h.js.map', 'i.toml', 'j.php'];
  for (const name of names) { const found = privateIn(folder(t, { [name]: `K=${key}` })); assert.equal(found.length, 1, name); assert.ok(found[0].includes(name)); assert.ok(!found.join().includes(key.slice(6, 16))); }
  const big = privateIn(folder(t, { 'big.txt': `${'a b '.repeat(3_000_000)}${key} ${'c d '.repeat(100)}` })); assert.equal(big.length, 1, 'a very large file');
});
test('files that only ever hold private things stop it by name', t => {
  for (const [name, text] of [['.env', 'ANYTHING=1'], ['.env.production', 'A=b'], ['x/.env.local', 'A=b'], ['server.pem', block('PRIVATE KEY')], ['server.key', block('RSA PRIVATE KEY')], ['server.key', Buffer.from([0x30, 0x82, 4, 0xa4, 2, 1, 0, 0, 0])], ['id_rsa', block('OPENSSH PRIVATE KEY')], ['cert.p12', Buffer.from([0x30, 0x82, 0, 1])], ['store.pfx', Buffer.from([0x30, 0x82, 0, 1])]]) assert.equal(privateIn(folder(t, { [name]: text })).length, 1, name);
  for (const [name, text] of [['.env.example', 'API_KEY='], ['.env', '\n# nothing here\n'], ['chain.pem', block('CERTIFICATE')], ['public.pem', block('PUBLIC KEY')], ['talk.key', Buffer.from('PK\x03\x04 a Keynote file\0')], ['photo.jpg', Buffer.from([0xff, 0xd8, 0, 0, 1])]]) assert.deepEqual(privateIn(folder(t, { [name]: text })), [], name);
});
test('the list from gitleaks still reads as JavaScript, on the oldest Node this supports', () => {
  assert.ok(RULES.length >= 25); for (const [id, kind, pattern, flags] of RULES) { assert.match(kind, /^an? /, id); new RegExp(pattern, flags); assert.doesNotMatch(pattern, /\(\?[ims-]+[:)]/, `${id}: Node 22 can't read that`); }
  assert.deepEqual(toJs(String.raw`(?i)\b(npm_[a-z0-9]{36})(?:[\x60'"\s;]|\\[nr]|$)`), [String.raw`\b(npm_[a-z0-9]{36})(?![\w-])`, 'i']); assert.deepEqual(toJs('(hf_(?i:[a-z]{34}))'), ['(hf_(?:[a-zA-Z]{34}))', '']);
});
const has = spawnSync('gitleaks', ['version'], { encoding: 'utf8' }).status === 0;
test('gitleaks itself agrees about the kinds it knows', { skip: has ? false : 'gitleaks is not installed' }, t => {
  const files = {}; for (const [name, keys] of Object.entries(KEYS)) if (!['Sanity', 'Supabase'].includes(name)) keys.forEach((key, i) => { if (!/^(?:whsec|GOCSPX)/.test(key)) files[`${name.replaceAll(' ', '-')}-${i}.txt`] = `key = "${key}"\n`; });
  const root = folder(t, files), report = path.join(root, '..', `${path.basename(root)}.json`); spawnSync('gitleaks', ['dir', root, '--report-format', 'json', '--report-path', report, '--redact', '--no-banner', '--exit-code', '0'], { encoding: 'utf8' });
  const seen = new Set(JSON.parse(fs.readFileSync(report, 'utf8')).map(item => path.basename(item.File))); fs.rmSync(report, { force: true });
  for (const name of Object.keys(files)) assert.ok(seen.has(name), `gitleaks doesn't see the made-up key in ${name}, so this file's idea of it is wrong`);
});
