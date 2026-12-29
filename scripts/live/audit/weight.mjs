// What a whole page weighs on a phone, by the time somebody has scrolled to the end of it: the page, its
// styles, scripts and fonts, each picture at the size a phone picks, and any film that plays by itself.
// It's worked out from the finished files, so it's close and not exact.
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { all, inside } from './html.mjs';

// Lighthouse's own lines (developer.chrome.com/docs/lighthouse/performance/total-byte-weight, read 25 December 2026).
export const AIM = 1600 * 1024, MOST = 5000 * 1024;
const PHONE = 780; // a 390-point screen, at two dots a point
export const size = bytes => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`);

/** The one file a phone takes from a srcset. */
function forPhone(srcset, src) {
  const list = (srcset || '').split(/,\s+/).map(part => part.trim().split(/\s+/)).filter(([href]) => href).map(([href, by = '1x']) => ({ href, by: parseFloat(by), wide: by.endsWith('w') })).sort((a, b) => a.by - b.by);
  if (!list.length) return src;
  return (list.find(item => item.by >= (item.wide ? PHONE : 2)) || list.at(-1)).href;
}
/** Rules that only a wider screen uses are taken out. */
function onPhone(css) {
  let out = '', i = 0;
  for (const match of css.matchAll(/@media([^{]*)\{/g)) {
    if (match.index < i || !/min-width\s*:\s*([\d.]+)(px|r?em)|width\s*>=?\s*([\d.]+)(px|r?em)/.test(match[1])) continue;
    const [, a, au, b, bu] = /min-width\s*:\s*([\d.]+)(px|r?em)|width\s*>=?\s*([\d.]+)(px|r?em)/.exec(match[1]); if (Number(a ?? b) * ((au ?? bu) === 'px' ? 1 : 16) <= 390) continue;
    let depth = 1, end = match.index + match[0].length; while (end < css.length && depth) { if (css[end] === '{') depth++; else if (css[end] === '}') depth--; end++; }
    out += css.slice(i, match.index); i = end;
  }
  return out + css.slice(i);
}
const wide = item => { const found = /min-width\s*:\s*([\d.]+)(px|r?em)/.exec(item.attrs.media || ''); return found && Number(found[1]) * (found[2] === 'px' ? 1 : 16) > 390; };

/** `file(href)` gives the finished file a link names, or null. `scripts` are the files the page's scripts load. */
export function weigh(site, page, { file, scripts }) {
  const parts = new Map(), add = (name, bytes, kind) => { if (name && !parts.has(name)) parts.set(name, { name, bytes, kind }); }, packed = name => gzipSync(site.bytes(name)).length, whole = (href, kind) => { const name = href && !/^data:/.test(href) && file(href); if (name) add(name, site.size(name), kind); };
  add('the page itself', gzipSync(page.html).length, 'words');
  for (const item of page.rel('stylesheet')) { const name = !wide(item) && file(item.attrs.href || ''); if (name) add(name, packed(name), 'style'); }
  for (const name of scripts) add(name, packed(name), 'script');
  for (const item of page.of('img').filter(one => !('hidden' in one.attrs))) {
    const picture = inside(item, one => one.tag === 'picture'), source = picture && all(picture, 'source').find(one => one.attrs.srcset && !wide(one) && !/max-width\s*:\s*(?:[12]?\d?\d|3[0-8]\d)px/.test(one.attrs.media || ''));
    whole(forPhone(source ? source.attrs.srcset : item.attrs.srcset, item.attrs.src), 'picture');
  }
  for (const item of page.of('video')) { whole(item.attrs.poster, 'picture'); if ('autoplay' in item.attrs || /^auto$/i.test(item.attrs.preload || '')) whole(item.attrs.src || all(item, 'source').find(one => !wide(one))?.attrs.src, 'film'); }
  for (const css of (page.styles || []).map(onPhone)) {
    for (const [, face] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) { const range = /unicode-range\s*:\s*([^;]+)/i.exec(face)?.[1]; if (range && !/U\+0{0,3}(?:0|20|[2-7]\?)(?:-|\?|,|$|\b)/i.test(range)) continue; const [, href] = /url\(\s*["']?([^"')]+\.woff2[^"')]*)/.exec(face) || /url\(\s*["']?([^"')]+)/.exec(face) || []; whole(href, 'font'); }
    for (const [, href] of css.replace(/@font-face\s*\{[^}]*\}/g, '').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (/\.(?:jpe?g|png|webp|avif|gif|svg)(?:$|[?#])/i.test(href)) whole(href, 'picture');
  }
  const list = [...parts.values()].sort((a, b) => b.bytes - a.bytes), total = list.reduce((sum, item) => sum + item.bytes, 0);
  const biggest = list.slice(0, 3).map(item => `${item.name === 'the page itself' ? item.name : path.basename(item.name).replace(/\.[\w-]{8}(?=\.\w+$)|_[\w-]{4,}(?=\.\w+$)/g, '')} (${item.kind === 'words' ? '' : `${item.kind}, `}${size(item.bytes)})`);
  return { total, biggest, over: total > MOST, heavy: total > AIM };
}
