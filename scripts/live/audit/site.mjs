// Reads a finished site from disk: its pages, its files, its facts and its host settings.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parse, all, walk, words, label } from './html.mjs';

export const LIMIT = 6_000_000;
const LOCAL = /^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[?::1?\]?|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2})$|\.(?:localhost|local|internal|test|invalid)$/i;
export const isLocal = host => LOCAL.test(host);
/** One spelling for an address, so /page and /page/ are the same page. */
export function samePage(value) {
  let out = value.split(/[?#]/)[0];
  try { out = decodeURIComponent(out); } catch { /* compared as written */ }
  out = out.replace(/\/{2,}/g, '/').replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '');
  return out.length > 1 ? out.replace(/\/+$/, '') || '/' : '/';
}
function files(root, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, prefix), { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...files(root, name)); else if (entry.isFile()) out.push(name);
  }
  return out;
}
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { return error.code === 'ENOENT' ? null : { unreadable: true }; } };

/** Newest change to anything that ends up on the site. */
function newest(project) {
  let time = 0, name = '';
  const see = file => { const at = fs.statSync(path.join(project, file)).mtimeMs; if (at > time) { time = at; name = file; } };
  for (const folder of ['src', 'public']) if (fs.existsSync(path.join(project, folder))) for (const file of files(path.join(project, folder))) if (!/^(?:directions|style-guide)\//.test(file) && !/(?:^|\/)\.DS_Store$/.test(file)) see(`${folder}/${file}`);
  for (const file of ['astro.config.mjs', 'astro.config.ts', 'package-lock.json']) if (fs.existsSync(path.join(project, file))) see(file);
  return { time, name };
}

export function readPage(html, address) {
  const tree = parse(html), elements = [...walk(tree)], byId = new Map();
  for (const item of elements) if (item.attrs.id && !byId.has(item.attrs.id)) byId.set(item.attrs.id, item);
  const meta = name => elements.filter(item => item.tag === 'meta' && (item.attrs.name || item.attrs.property || '').toLowerCase() === name).map(item => (item.attrs.content || '').trim());
  const rel = kind => elements.filter(item => item.tag === 'link' && (item.attrs.rel || '').toLowerCase().split(/\s+/).includes(kind));
  const main = elements.find(item => item.tag === 'main' || item.attrs.role === 'main');
  const jsonLd = [];
  for (const item of elements) if (item.tag === 'script' && /^application\/ld\+json/i.test((item.attrs.type || '').trim())) { try { jsonLd.push({ value: JSON.parse(item.raw) }); } catch { jsonLd.push({ broken: true }); } }
  const refresh = elements.find(item => item.tag === 'meta' && /^refresh$/i.test(item.attrs['http-equiv'] || ''));
  return {
    address, key: samePage(address), html, tree, elements, byId, meta, rel, main, jsonLd,
    of: (...tags) => all(tree, ...tags),
    text: words(elements.find(item => item.tag === 'body') || tree), mainText: main ? words(main) : '',
    name: item => label(item, byId),
    title: elements.filter(item => item.tag === 'title' && item.parent?.tag !== 'svg').map(item => words(item)),
    lang: elements.find(item => item.tag === 'html')?.attrs.lang?.trim() || '',
    base: elements.find(item => item.tag === 'base')?.attrs.href || '',
    redirect: refresh ? /url\s*=\s*['"]?([^'"]+)/i.exec(refresh.attrs.content || '')?.[1]?.trim() ?? '' : null,
    lost: ['404', '500'].includes(samePage(address).split('/').pop()),
  };
}

export async function readSite(project) {
  const root = ['dist/client', 'dist'].map(name => path.join(project, name)).find(dir => fs.existsSync(dir) && files(dir).length);
  if (!root) return { missing: 'no_build' };
  const names = files(root), has = new Map(names.map(name => [`/${name}`, path.join(root, name)]));
  const pages = [], redirects = [], unread = [];
  for (const name of names.filter(one => /\.html?$/i.test(one)).sort()) {
    const file = path.join(root, name), address = `/${name}`.replace(/\/index\.html?$/i, '/').replace(/^\/index\.html?$/i, '/');
    if (fs.statSync(file).size > LIMIT) { unread.push(address); continue; }
    const html = fs.readFileSync(file, 'utf8');
    if (!html.trim()) { unread.push(address); continue; }
    const page = readPage(html, address);
    if (page.redirect !== null) redirects.push({ from: page.key, to: page.redirect }); else pages.push({ ...page, file });
  }
  if (!pages.length) return { missing: 'no_pages', unread };
  let facts = null, factsProblem = null;
  const factsFile = ['src/site.ts', 'src/site.mjs', 'src/site.js'].map(name => path.join(project, name)).find(file => fs.existsSync(file));
  if (factsFile) try { facts = (await import(`${pathToFileURL(factsFile).href}?at=${fs.statSync(factsFile).mtimeMs}`)).site; } catch (error) { factsProblem = error.message; }
  if (!facts || typeof facts !== 'object') { factsProblem ||= 'missing'; facts = {}; }
  const text = name => (has.has(name) && fs.statSync(has.get(name)).size <= LIMIT ? fs.readFileSync(has.get(name), 'utf8') : null);
  const changed = newest(project), builtAt = Math.max(...pages.map(page => fs.statSync(page.file).mtimeMs));
  const pageSources = fs.existsSync(path.join(project, 'src/pages')) ? files(path.join(project, 'src/pages')) : [];
  const server = pageSources.filter(name => /\.(?:astro|ts|js|mjs|md|mdx)$/.test(name) && /export\s+const\s+prerender\s*=\s*false/.test(fs.readFileSync(path.join(project, 'src/pages', name), 'utf8')))
    .map(name => ({ page: name.endsWith('.astro'), pattern: `/${name.replace(/\.(?:astro|ts|js|mjs|md|mdx)$/, '').replace(/(?:^|\/)index$/, '')}` }))
    .map(item => ({ ...item, test: new RegExp(`^${item.pattern.split('/').map(part => (/^\[\.\.\./.test(part) ? '.*' : part.split(/\[[^\]]+\]/).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+'))).join('/')}/?$`) }));
  return {
    project, root, names, has, pages, redirects, unread, facts, factsProblem, text, server,
    // Every fixed page the source holds, built or not.
    sources: new Set(pageSources.filter(name => /\.(?:astro|md|mdx)$/.test(name) && !/\[|(?:^|\/)_/.test(name)).map(name => samePage(`/${name.replace(/(?:index)?\.\w+$/, '')}`))),
    stale: changed.time > builtAt + 2000 ? changed.name : null,
    keys: new Map(pages.map(page => [page.key, page])),
    map: readJson(path.join(project, 'src/redirects.json')),
    vercel: readJson(path.join(project, 'vercel.json')),
    onVercel: /\bvercel\b/.test(JSON.stringify(readJson(path.join(project, 'package.json'))?.scripts ?? {})),
    state: readJson(path.join(project, 'palate.project.json')),
    size: name => fs.statSync(has.get(name)).size,
    bytes: name => fs.readFileSync(has.get(name)),
  };
}
