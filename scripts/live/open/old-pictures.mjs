// The old site's pictures, at the largest size its owner put up. A page shows a copy cut down to fit, so the address of
// the whole one is worked out from how each platform names its copies, and asked for first. A guess that's wrong costs
// one request, and the next address down is used.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from '../drift/images.mjs';
import { parse, all } from '../audit/html.mjs';
import { bare, drawing, isOrder, orderly } from './old-page.mjs';

const MOST = 160, EACH = 30_000_000, IN_ALL = 400_000_000;
/** The addresses to try for one picture, the whole of it first. */
export function originals(address) {
  let url; try { url = new URL(address); } catch { return []; } const host = url.hostname, out = [], add = one => { if (one && one !== url.href && !out.includes(one)) out.push(one); }, plain = `${url.origin}${url.pathname}`;
  if (/^\/_next\/image$/.test(url.pathname) && url.searchParams.get('url')) { try { add(new URL(url.searchParams.get('url'), url.origin).href); } catch { /* as it is */ } }
  if (/(?:^|\.)wixstatic\.com$/.test(host)) add(/^(https:\/\/[^/]+\/media\/[^/]+)\/v1\//.exec(url.href)?.[1]);
  else if (/^i\d\.wp\.com$/.test(host)) add(`https://${url.pathname.slice(1)}`);
  else if (/(?:^|\.)wsimg\.com$/.test(host)) add(url.href.split('/:/')[0]);
  else if (/(?:^|\.)googleusercontent\.com$/.test(host)) add(url.href.replace(/=[swh]\d[^/]*$/, '=s0'));
  else if (/cloudinary\.com$/.test(host)) add(url.href.replace(/\/upload\/(?:(?:[a-z]{1,3}_[^/]+)\/)+/, '/upload/'));
  if (/\/wp-content\/uploads\/|\/files\/\d{4}\/\d\d\//.test(url.pathname)) { const whole = plain.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, ''); add(whole.replace(/-scaled(?=\.\w+$)/, '')); add(whole); }
  add(/-p-\d{3,4}(?:x\d+q\d+)?(?=\.\w+$)/.test(plain) ? plain.replace(/-p-\d{3,4}(?:x\d+q\d+)?(?=\.\w+$)/, '') : '');
  add(/cdn\.shopify\.com|\/cdn\/shop\//.test(plain) ? plain.replace(/_(?:\d+x\d*|x\d+|pico|icon|thumb|small|compact|medium|large|grande)(?:_crop_\w+)?(?:@\dx)?(?=\.\w+$)/, '') : '');
  // Anything after the question mark that only asks for a size or a shape.
  if (url.search && [...url.searchParams.keys()].every(name => /^(?:w|h|width|height|resize|fit|crop|quality|q|format|fm|auto|dpr|ssl|strip|scale-down-to|fp-[xyz]|ixlib|cs|lossless|v|ver|type|rect|bg|or|ar)$/i.test(name))) add(plain);
  return [...out, url.href];
}
/** Two addresses for one picture have the same name here, whatever size each one is. */
const nameOf = address => { const [whole] = originals(address); try { const url = new URL(whole || address); return decodeURIComponent(`${url.hostname.replace(/^www\./, '')}${url.pathname}`).toLowerCase(); } catch { return address; } };
const kindOf = data => { const at = data.toString('latin1', 0, 16); return data.readUInt32BE(0) === 0x89504e47 ? 'png' : data[0] === 0xff && data[1] === 0xd8 ? 'jpg' : at.startsWith('GIF8') ? 'gif' : at.startsWith('RIFF') && at.slice(8, 12) === 'WEBP' ? 'webp' : /^....ftyp(?:avif|avis|mif1)/s.test(at) ? 'avif' : /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[^]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg\b/i.test(data.toString('utf8', 0, 3000).replace(/^\uFEFF/, '')) ? 'svg' : ''; };
const LIBRARY = [[/shutter_?stock/i, 'Shutterstock'], [/i-?stock(?:photo)?/i, 'iStock'], [/getty[- _]?images/i, 'Getty Images'], [/adobe[- _]?stock|fotolia/i, 'Adobe Stock'], [/deposit-?photos/i, 'Depositphotos'], [/dreamstime/i, 'Dreamstime'], [/123rf/i, '123RF'], [/nsplsh_|(?:^|[^a-z])unsplash/i, 'Unsplash'], [/pexels/i, 'Pexels'], [/pixabay/i, 'Pixabay'], [/freepik/i, 'Freepik'], [/(?:^|[^a-z])(?:stock-?photo|stock_photo|envato|canva)/i, 'a picture library'], [/media\/11062b_/i, 'Wix\'s own library']];
/** Which picture library this came from, by its name or by what's written inside the file. */
export function stockOf(address, data = Buffer.alloc(0)) { const said = `${address} ${data.toString('latin1', 0, 60_000).match(/(?:shutterstock|istockphoto|getty images|adobe stock|depositphotos|dreamstime|123rf)/i)?.[0] || ''}`; return LIBRARY.find(([rule]) => rule.test(said))?.[1] || ''; }

/** One entry for each picture, however many sizes and pages it's on. */
export function gather(pages, behind = []) {
  const list = [], known = new Map(); const see = (page, one, where) => {
    const names = one.urls.map(nameOf); let entry = names.map(name => known.get(name)).find(Boolean); if (!entry) { entry = { urls: [], alt: '', pages: [], near: '', inLogo: false, logoAt: 0, behind: false, wide: 0, hint: '', order: list.length }; list.push(entry); }
    for (const name of names) known.set(name, entry); for (const url of one.urls) if (!entry.urls.includes(url)) entry.urls.push(url); if (one.alt && !entry.alt) entry.alt = one.alt; if (!entry.pages.includes(page.key)) entry.pages.push(page.key); entry.near ||= where; entry.inLogo ||= Boolean(one.inLogo); if (one.inLogo && /header|menu/.test(one.at)) entry.logoAt++; entry.behind ||= Boolean(one.behind); entry.wide = Math.max(entry.wide, one.wide || 0); entry.hint += ` ${one.hint || ''}`; entry.used = !entry.used || entry.used === 'share' ? one.at : entry.used; return entry; };
  for (const page of pages) {
    let near = ''; const heads = new Map(); for (const block of page.blocks) { if (/^h[1-6]$/.test(block.kind)) near = block.text; if (block.picture !== undefined) heads.set(block.picture, near); }
    page.pictures.forEach((one, i) => { if (one.svg !== undefined) { if (!list.some(entry => entry.svg)) list.push({ urls: [], svg: page.svgAt(one.svg), alt: one.alt, pages: [page.key], near: '', inLogo: true, logoAt: 1, hint: 'inline logo', order: list.length, of: [[page.key, i]] }); return; } const entry = see(page, one, heads.get(i) || ''); (entry.of ||= []).push([page.key, i]); });
    for (const one of page.data) { const logo = typeof one.logo === 'string' ? one.logo : one.logo?.url || one.logo?.contentUrl; if (typeof logo === 'string' && /^https?:/.test(logo) && /Organization|Business/.test(String(one['@type']))) see(page, { urls: [logo], alt: '', inLogo: true, at: 'data', hint: 'logo' }, '').logoAt += 0.5; }
    if (page.share) see(page, { urls: [page.share], alt: '', at: 'share', hint: 'share' }, '');
  }
  for (const { page, url } of behind) see(page, { urls: [url], alt: '', behind: true, at: 'main', hint: '' }, '');
  if (pages[0]?.icon.length) { const urls = [...pages[0].icon].sort((a, b) => /apple|\.svg/.test(b) - /apple|\.svg/.test(a)); if (!urls.some(one => known.has(nameOf(one)))) list.push({ urls, alt: '', pages: [pages[0].key], near: '', icon: true, hint: 'site icon', order: list.length }); }
  return list;
}
const CONTROL = /(?:^|[\W_])(?:icons?|arrow|chevron|caret|menu|close|hamburger|search|cart|spinner|loader|loading|sprite|blank|spacer|pixel|emoji|bullet|tick|check|star|quote|play|prev|next|slider|dots?)(?:[\W_\d]|$)/i, FIRM = /logo|wordmark|badge|accredit|certif|member|partner|as-seen|award/i;
/** A drawing with nothing in it that runs: as it came when it's already safe, and taken down to its shapes when it isn't. */
function safeSvg(data) { const said = data.toString('utf8'); if (!/<script|\bon\w+\s*=|javascript:|<foreignObject|<iframe|<!ENTITY|<image|(?:href|src)\s*=\s*["'](?!#)|@import|url\(\s*["']?(?!#)/i.test(said.replace(/xmlns(?::\w+)?\s*=\s*"[^"]*"/g, ''))) return data; const [svg] = all(parse(said), 'svg'); return Buffer.from(drawing(svg)); }
const slug = text => (isOrder(text.replace(/[-_+]+/g, ' ')) ? '' : bare(text)).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

/** Fetches them into `folder`: { pictures, left, failed }. `take(url, limit)` gives { ok, data }, and only ever asks a public address. */
export async function fetchPictures(pages, folder, { take, until, name = '', pause = 150, behind = [] }) {
  const found = gather(pages, behind), firm = bare(name).split(' ').filter(word => word.length > 3), ofFile = one => one.urls.map(url => { try { return decodeURIComponent(new URL(url).pathname.split('/').at(-1)); } catch { return ''; } }).join(' '), out = [], failed = [], left = [], sums = new Map(), stats = { icons: 0 }; let bytes = 0;
  // The one that names the business: at the top of the pages, and called a logo or leading home.
  const weigh = one => (one.logoAt ? 3 + Math.min(one.logoAt, pages.length) / pages.length : 0) + (/logo|brand/i.test(`${ofFile(one)} ${one.hint} ${one.alt}`) && (one.inLogo || one.logoAt) ? 2 : 0) + (firm.some(word => bare(`${one.alt} ${ofFile(one)}`).includes(word)) ? 1.5 : 0) - (one.pages.length < pages.length / 2 ? 1 : 0) - (CONTROL.test(ofFile(one)) ? 4 : 0), logo = found.filter(one => one.inLogo && !one.icon).sort((a, b) => weigh(b) - weigh(a) || a.order - b.order).find(one => weigh(one) >= 3);
  const rank = one => (one === logo ? -2 : one.icon ? -1 : one.used === 'share' ? 3 : /\.svg(?:$|\?)/i.test(one.urls[0] || '') ? 2 : 1), queue = [...found].sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  const one = async entry => {
    if (out.length >= MOST || bytes > IN_ALL || Date.now() > until) { left.push(entry); return; }
    let data = entry.svg ? Buffer.from(entry.svg) : null, from = entry.svg ? 'drawn in the page' : ''; const tries = [...new Set(entry.urls.flatMap(originals))].slice(0, 6);
    if (!entry.svg) for (const url of tries) { if (Date.now() > until) break; const got = await take(url, EACH); if (pause) await new Promise(resolve => setTimeout(resolve, pause)); if (!got.ok || got.data.length < 60 || got.cut) continue; if (!kindOf(got.data)) continue; data = got.data; from = url; break; }
    if (!data) { failed.push(entry); return; } const type = kindOf(data); if (type === 'svg') data = safeSvg(data);
    const sum = crypto.createHash('sha256').update(data).digest('hex'), twin = sums.get(sum); if (twin) { twin.pages = [...new Set([...twin.pages, ...entry.pages])]; (twin.of ||= []).push(...(entry.of || [])); return; }
    const at = path.join(folder, `.part-${sum.slice(0, 12)}`); fs.writeFileSync(at, data); const { width = 0, height = 0 } = imageSize(at) || {}, long = Math.max(width, height), said = `${ofFile(entry)} ${entry.alt}`;
    const kind = entry === logo ? 'logo' : entry.icon ? 'site icon' : (type === 'svg' ? long <= 64 || CONTROL.test(ofFile(entry)) : long < 100) ? 'control' : entry.used === 'share' ? 'share card' : FIRM.test(said) && !/photo/i.test(said) ? 'badge' : type === 'svg' || type === 'gif' ? 'drawing' : 'photo';
    if (kind === 'control') { stats.icons++; fs.rmSync(at); return; }
    const record = { kind, width, height, bytes: data.length, type, alt: entry.alt, near: entry.near, pages: entry.pages, from: orderly(from) ? from : 'its own address has orders in it', ...(entry.behind && { behind: true }), of: entry.of || [], sum, order: entry.order }; sums.set(sum, record); bytes += data.length;
    if (kind === 'photo') { const stock = stockOf(`${from} ${entry.alt}`, data); if (stock) record.stock = stock; if (long < 800) record.small = true; } record.part = at; out.push(record);
  };
  for (let i = 0; i < queue.length; i += 4) await Promise.all(queue.slice(i, i + 4).map(one));
  const photo = item => item.used !== 'share' && !/\.svg(?:$|\?)/i.test(item.urls[0] || '');
  const order = { logo: 0, photo: 1, drawing: 2, badge: 3, 'share card': 4, 'site icon': 5 }; out.sort((a, b) => order[a.kind] - order[b.kind] || a.order - b.order);
  out.forEach((item, i) => { const label = slug(item.kind === 'logo' ? 'logo' : item.alt || decodeSafe(item.from).split(/[?#]/)[0].split('/').at(-1).replace(/\.\w+$/, '').replace(/^[\da-f]{8,}[-_]/i, '')) || item.kind.replace(' ', '-'); item.file = `pictures/${String(i + 1).padStart(3, '0')}-${label}.${item.type}`; fs.renameSync(item.part, path.join(path.dirname(folder), item.file)); delete item.part; delete item.sum; delete item.order; });
  return { pictures: out, left: left.filter(photo).length, drawings: left.filter(item => !photo(item)).length, failed: failed.filter(item => orderly(item.urls[0] || '')).map(item => ({ url: item.urls[0], pages: item.pages })), icons: stats.icons };
}
const decodeSafe = said => { try { return decodeURIComponent(said); } catch { return said; } };
