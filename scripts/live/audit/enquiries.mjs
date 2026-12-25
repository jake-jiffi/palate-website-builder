// Do enquiries reach the owner? One question with one answer, for everything that wants to know: 'yes',
// 'no' or 'not proven'. A form can send perfectly and still reach nobody.
//
// Only a message somebody saw arrive makes it 'yes'. Whatever connects an inbox and sends a test records
// it in RECORD, as {"enquiry":{"seen":true,"form":["/api/enquiry"], ...}}: `seen` is the owner's answer
// (true, false, or null while nobody has said), and `form` is each address the test went through, so
// a form added later doesn't inherit an old proof. This only reads it.
import fs from 'node:fs';
import path from 'node:path';
import { samePage } from './site.mjs';

export const RECORD = '.palate/open.json';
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
/** Netlify collects these by itself, and no other host does. */
const elsewhere = site => /vercel|cloudflare|pages\.dev/i.test(`${site.state?.release?.host || ''} ${site.state?.release?.url || ''}`) || (site.onVercel && !fs.existsSync(path.join(site.project, 'netlify.toml')));

/** `sent`: what each form was seen to do, as [{ page, to }]. `to` is an address, or 'netlify' for a form the host collects. */
export function enquiries(site, { sent = [], dead = [], unproven = [] }) {
  let test = null; try { test = JSON.parse(fs.readFileSync(path.join(site.project, RECORD), 'utf8')).enquiry; } catch { /* nobody has sent one */ }
  const place = page => (page.address === '/' ? 'the home page' : page.address), lost = [];
  for (const { page, to } of sent) {
    if (to === 'netlify' ? elsewhere(site) : /^https?:/i.test(to) ? UNFINISHED.test(to) : /^\//.test(to) && !answers(site, to)) lost.push({ page, say: to === 'netlify' ? `The form on ${place(page)} is set up for Netlify to collect, and this site is somewhere else.` : /^https?:/i.test(to) ? `The form on ${place(page)} still sends to a stand-in address.` : `The form on ${place(page)} sends to ${samePage(to)}, and nothing in this project answers there.` });
  }
  if (dead.length || lost.length) return { answer: 'no', say: lost.length ? `${NOBODY} ${[...new Set(lost.map(item => item.say))].slice(0, 2).join(' ')} Want me to connect it to your inbox?` : NOBODY };
  if (test?.seen === false) return { answer: 'no', say: `${NOBODY} A test was sent and it didn't arrive. Want me to find out why?` };
  const proved = test?.seen === true && Array.isArray(test.form) && !unproven.length && sent.length > 0 && sent.every(({ to }) => test.form.includes(to));
  return { answer: proved ? 'yes' : 'not proven', say: '' };
}
