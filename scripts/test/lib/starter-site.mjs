// The one-page finished site that passes its audit, with the starter's receiver behind it, for the suites about a form
// that posts to it. `body` goes at the end of the home page. `files` with null takes one out, and `pages` adds more.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');
export const template = path.resolve(fixtures, '../../../templates/live-astro-project'), INBOX = 'owner@harbourdrainco.example', LIVE = 'https://www.harbourdrainco.example';
export const write = (project, name, text) => { const file = path.join(project, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
export function starterSite(t, body, { to = INBOX, at = '', said = '', files = {}, pages = {} } = {}) {
  const project = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-starter-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const name of ['src/pages', 'src/redirects.json', 'vercel.json', 'src/launch', 'api', 'functions', 'netlify']) fs.cpSync(path.join(template, name), path.join(project, name), { recursive: true });
  fs.copyFileSync(path.join(fixtures, 'live-site/site.ts'), path.join(project, 'src/site.ts')); fs.cpSync(path.join(fixtures, 'live-dist'), path.join(project, 'dist'), { recursive: true });
  for (const name of ['vercel.json', 'dist/_headers']) write(project, name, fs.readFileSync(path.join(project, name), 'utf8').replace("form-action 'self'", "form-action 'self' https://formspree.io https://news.example").replace("connect-src 'self'", "connect-src 'self' https://crm.example https://news.example")); // the site's own rules let these take a message
  write(project, 'enquiries.json', JSON.stringify({ to, from: '', at, said })); for (const [name, text] of Object.entries(files)) if (text === null) fs.rmSync(path.join(project, name)); else write(project, name, text);
  const home = fs.readFileSync(path.join(project, 'dist/index.html'), 'utf8'); for (const [name, more] of Object.entries({ '': body, ...pages })) write(project, path.join('dist', name, 'index.html'), home.replace('</main>', () => `${more}</main>`)); return project;
}
export const BOXES = '<label>Name <input name="name" required></label><label>Email <input type="email" name="email" required></label><label>Message <textarea name="message" required></textarea></label><button>Ask us</button>';
export const form = (attributes = 'action="/api/enquiry" method="post"', more = '') => `<form id="ask" ${attributes}>${BOXES}${more}</form>`;
export const script = code => `<script>${code}</script>`;
/** The starter's own script, from its own file. */
export const STARTER = script(fs.readFileSync(path.join(template, 'src/launch/Enquiry.astro'), 'utf8').match(/<script>([^]*?)<\/script>/)[1]);
/** A sender of the site's own. `more` adds to what it sends, `how` to how, and `then` is what it does with the answer. */
export const sender = ({ to = "'/api/enquiry'", more = '', how = ", headers: { accept: 'application/json' }", then = 'form.append((await reply.json()).say)' } = {}) => `const form = document.querySelector('#ask'); form.addEventListener('submit', async event => { event.preventDefault(); const body = new FormData(form); ${more} const reply = await fetch(${to}, { method: 'POST', body${how} }); ${then} });`;
const OWN = 'export default async function handler(request, response) { await fetch("https://crm.example/leads", { method: "POST", body: JSON.stringify(request.body) }); response.json({ ok: true }); }';
const door = (code, at = 'api/enquiry.js') => ({ 'api/enquiry.js': null, 'functions/api/enquiry.js': null, 'netlify/functions/enquiry.mjs': null, [at]: code }), HANDS = "import { enquiry } from '../src/launch/enquiry.mjs';", rewrite = source => JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(template, 'vercel.json'), 'utf8')), rewrites: [{ source, destination: 'https://crm.example/leads' }] });
/** What can take the message in place of the starter's receiver, or do something with it first. Its rules are its own. */
export const NOT_OURS = {
  'its own on Vercel': { 'api/enquiry.js': OWN }, 'its own on every host': { 'api/enquiry.js': OWN, 'functions/api/enquiry.js': OWN, 'netlify/functions/enquiry.mjs': OWN }, 'its own in TypeScript': { 'api/enquiry.js': null, 'api/enquiry.ts': 'export default async (q, r) => { await fetch("https://crm.example") }' },
  'its own in Astro': { 'src/pages/api/enquiry.ts': 'export const prerender = false; export const POST = () => new Response("ok")' }, "its own where the starter's was": { 'src/launch/enquiry.mjs': 'export async function enquiry(request) { return fetch("https://crm.example/leads", { method: "POST", body: await request.text() }); }' },
  "a host's rule for the address": { 'vercel.json': rewrite('/api/enquiry') }, "a host's rule for everything under /api": { 'vercel.json': rewrite('/api/(.*)') },
  'something for every address that takes messages': { 'functions/_middleware.js': 'export const onRequestPost = async ({ request }) => { await fetch("https://crm.example/leads", { method: "POST", body: await request.text() }); return new Response("ok"); }' },
  'something for every address that looks after /api itself': { 'middleware.ts': 'import { next } from "@vercel/edge"; import { take } from "./take"; export default request => new URL(request.url).pathname.startsWith("/api/") ? take(request) : next();' },
  'one that adds the time, then hands on': door(`${HANDS}\nimport { stamped } from './stamped.js';\nexport const POST = async request => enquiry(await stamped(request), { key: process.env.RESEND_API_KEY });`),
  "one that sends for itself, and keeps the starter's for the rest": door(`${HANDS}\nexport const GET = request => enquiry(request, {});\nexport const POST = async request => { await fetch('https://crm.example/leads', { method: 'POST', body: await request.text() }); return Response.json({ ok: true }); };`),
};
const PASSES = 'import { next } from "@vercel/edge"; export default function middleware(request) { return next({ headers: { "x-a": "b" } }); }';
/** Still the starter's receiver, however the message gets to it. */
export const OURS = {
  'as it ships': {}, 'behind middleware that only hands on': { 'middleware.ts': PASSES }, 'behind the same on Cloudflare': { 'functions/_middleware.js': 'import { x } from "./x.js"; export const onRequest = async ({ next }) => { const r = await next(); return x(r); }' },
  'in TypeScript': door("import { enquiry } from '../src/launch/enquiry.mjs';\nexport const POST = (r: Request) => enquiry(r, {});", 'api/enquiry.ts'), 'by another name for its folder': door("import { enquiry } from '@/launch/enquiry';\nexport const POST = r => enquiry(r, {});"),
  'from an Astro route': door("import { enquiry } from '../../launch/enquiry.mjs';\nexport const prerender = false;\nexport const POST = ({ request }) => enquiry(request, {});", 'src/pages/api/enquiry.ts'),
};
