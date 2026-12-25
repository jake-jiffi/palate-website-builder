// What every finished site ships with, made from the pages that were actually built: a picture for
// each shared link, the tab icon, the summary for answer engines, and the old addresses that still
// have to lead somewhere.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { site } from '../site.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ICONS = ['icon.svg', 'favicon.svg', 'icon.png', 'favicon.png', 'favicon.ico'];
let output = '', open = false;

const attribute = (html, pattern) => { const tag = html.match(/<meta\b[^>]*>/gi)?.find(one => pattern.test(one)); return tag ? decode(/content="([^"]*)"/i.exec(tag)?.[1] ?? '') : ''; };
const decode = text => text.replace(/&quot;|&#34;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;|&#60;/g, '<').replace(/&gt;|&#62;/g, '>').replace(/&amp;|&#38;/g, '&');
const hidden = html => /noindex/i.test(attribute(html, /name="robots"/i));
const pageFile = pathname => { const name = decodeURIComponent(pathname).replace(/^\/|\/$/g, ''); return [path.join(output, name, 'index.html'), path.join(output, `${name}.html`)].find(file => fs.existsSync(file)); };

/** The sitemap lists every page except the ones that ask to stay out of search. @param {string} address */
export function inSitemap(address) {
  const file = open && pageFile(new URL(address).pathname);
  return !file || !hidden(fs.readFileSync(file, 'utf8'));
}

/** @param {{here: any, redirects: Record<string, string>}} options */
export default function launch({ here, redirects }) {
  return {
    name: 'palate-launch',
    hooks: {
      'astro:config:setup': ({ command, updateConfig, logger }) => {
        if (command === 'build' && here.problem && here.mustBeProduction) throw new Error(`${here.problem} Nothing was built, because a site published without it is hidden from Google.`);
        if (command === 'build' && here.problem) logger.warn(`${here.problem} Until then this copy hides itself from search engines, so don't publish it.`);
        const own = ICONS.find(name => fs.existsSync(path.join(root, 'public', name)));
        updateConfig({ vite: { define: { 'import.meta.env.PUBLIC_SITE_ICON': JSON.stringify(`/${own || 'icon.png'}`) } } });
      },
      'astro:config:done': ({ config }) => {
        output = fileURLToPath(config.output === 'static' && !config.adapter ? config.outDir : config.build.client);
        open = here.name === 'production';
      },
      'astro:build:done': async ({ dir, pages, logger }) => {
        output = fileURLToPath(dir);
        const { pageCss, readDesign } = await import('./design.mjs');
        // The drawing module is a separate file for each kind of computer. Without it the site still
        // gets built, and the audit then stops it going live without its pictures.
        const undrawn = "The pictures for shared links and the tab icon couldn't be drawn on this computer, so they're missing from this copy. Run npm ci, then build again.";
        const { shareCard, icon } = await import('./card.mjs').catch(() => ({}));
        if (!shareCard) logger.warn(undrawn);
        const address = new URL(here.url || 'http://localhost:4321').hostname.replace(/^www\./, '');
        const listed = [];
        let home = null, drawn = 0;
        for (const { pathname } of pages) {
          const file = pageFile(`/${pathname}`);
          if (!file) continue;
          const html = fs.readFileSync(file, 'utf8');
          if (/http-equiv="refresh"/i.test(html)) continue;
          const design = readDesign(pageCss(html, file, output), output);
          if (!home || pathname === '') home = design;
          const title = attribute(html, /property="og:title"/i) || site.name;
          const picture = attribute(html, /property="og:image"/i);
          const target = picture.startsWith(here.url || 'http://localhost:4321') ? new URL(picture).pathname : '';
          if (shareCard && target.startsWith('/social/') && !fs.existsSync(path.join(output, target))) {
            const destination = path.join(output, decodeURIComponent(target));
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            fs.writeFileSync(destination, await shareCard(design, { title: shortTitle(title), name: site.name, address, picture: opening(html) }));
            drawn++;
          }
          if (!hidden(html) || !open) listed.push({ path: `/${pathname}`, title: shortTitle(title), description: attribute(html, /name="description"/i) });
        }
        if (icon && home) for (const [name, size] of [['icon.png', 192], ['apple-touch-icon.png', 180]]) {
          const file = path.join(output, name);
          if (!fs.existsSync(file)) fs.writeFileSync(file, icon(home, site.name, size));
        }
        fs.writeFileSync(path.join(output, 'llms.txt'), summary(listed));
        writeRedirects(redirects, output);
        logger.info(`${shareCard ? `${drawn} link pictures, the site icon and the` : 'The'} answer-engine summary ${shareCard ? 'are' : 'is'} ready.`);
      },
    },
  };
}

const shortTitle = title => { const parts = title.split(/\s+[|–·]\s+/); return parts.length > 1 && parts[parts.length - 1].trim() === site.name ? parts.slice(0, -1).join(' | ') : title; };

/** The page's own opening picture, when it is big enough to be one. */
function opening(html) {
  const main = html.slice(Math.max(0, html.search(/<main\b/i)));
  for (const [tag] of main.matchAll(/<img\b[^>]*>/gi)) {
    const src = /\ssrc="([^"]+)"/i.exec(tag)?.[1], width = Number(/\swidth="(\d+)/i.exec(tag)?.[1]), height = Number(/\sheight="(\d+)/i.exec(tag)?.[1]);
    if (!src?.startsWith('/') || width < 700 || height < 500 || /\.svg/i.test(src)) continue;
    const file = path.join(output, decodeURIComponent(src.replace(/[?#].*$/, '')));
    if (fs.existsSync(file)) return fs.readFileSync(file);
  }
  return null;
}

function summary(listed) {
  const { business, summary: answer } = site;
  const place = Object.values(business.address).filter(Boolean).join(', ');
  const facts = [['Phone', [business.telephone, ...(business.otherPhones || [])].filter(Boolean).join('; ')], ['Email', business.email], ['Address', place], ['Areas served', business.areas.join(', ')], ['Hours', business.hours.join('; ')], ['Prices', business.prices.join('; ')]].filter(([, value]) => value);
  return [`# ${site.name}`, '', `> ${answer || site.description}`, '',
    ...(facts.length ? ['## Facts', ...facts.map(([label, value]) => `- ${label}: ${value}`), ''] : []),
    '## Pages', ...listed.sort((a, b) => a.path.localeCompare(b.path)).map(page => `- [${page.title}](${page.path})${page.description ? `: ${page.description}` : ''}`), ''].join('\n');
}

// Netlify and Cloudflare read _redirects from the finished site. Vercel reads vercel.json from the
// project before it builds, so that list is kept in step here, on the person's own computer. The
// ones added here are written down in .palate/forwards.json, so an address taken off the list stops
// forwarding. Anything somebody added to vercel.json by hand is theirs and stays.
function writeRedirects(redirects, out) {
  const both = Object.entries(redirects).flatMap(([from, to]) => from === '/' || /\.\w+$/.test(from) ? [[from, to]] : [[from.replace(/\/$/, ''), to], [`${from.replace(/\/$/, '')}/`, to]]);
  if (both.length) {
    const file = path.join(out, '_redirects'), force = process.env.NETLIFY ? '!' : '';
    const kept = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd() + '\n' : '';
    fs.writeFileSync(file, kept + both.map(([from, to]) => `${from} ${to} 301${force}`).join('\n') + '\n');
  }
  const config = path.join(root, 'vercel.json'), record = path.join(root, '.palate/forwards.json');
  if (process.env.VERCEL || !fs.existsSync(config)) return;
  const text = fs.readFileSync(config, 'utf8'), vercel = JSON.parse(text);
  const before = fs.existsSync(record) ? JSON.parse(fs.readFileSync(record, 'utf8')) : [];
  const ours = new Set([...before, ...both.map(([from]) => from)]);
  const next = JSON.stringify({ ...vercel, redirects: [...(vercel.redirects || []).filter(rule => !ours.has(rule.source)), ...both.map(([source, destination]) => ({ source, destination, permanent: true }))] }, null, 2) + '\n';
  if (next !== text) fs.writeFileSync(config, next);
  if (!before.length && !both.length) return;
  fs.mkdirSync(path.dirname(record), { recursive: true });
  fs.writeFileSync(record, `${JSON.stringify(both.map(([from]) => from), null, 2)}\n`);
}
