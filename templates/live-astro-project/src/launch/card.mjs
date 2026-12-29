// Draws the picture a shared link shows, and the browser-tab icon, in the site's own design.
import fs from 'node:fs';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';

// Public Sans ships with the site, so a picture has its words on a computer with no fonts at all,
// which is what most hosts build on.
const SHIPPED = [['Site fallback', 'fallback.woff2'], ['Site fallback extended', 'fallback-ext.woff2']];
for (const [family, file] of SHIPPED) GlobalFonts.register(fs.readFileSync(new URL(file, import.meta.url)), family);

const loaded = new Map();
/** Registers the site's own font files and returns a font list to draw with. */
function fonts(design, wanted) {
  for (const { family, file } of design.faces) {
    const key = `${family}|${file.slice(0, 200)}`;
    if (loaded.has(key)) continue;
    let ok = false;
    try { ok = Boolean(GlobalFonts.register(file.startsWith('data:') ? Buffer.from(file.slice(file.indexOf(',') + 1), 'base64') : fs.readFileSync(file), family)); } catch { /* a missing file is the audit's to report */ }
    loaded.set(key, ok);
  }
  // "serif" or "system-ui" is a different font on every computer, and none on some, so it isn't asked for.
  return [...wanted.filter(name => GlobalFonts.has(name)), ...SHIPPED.map(([family]) => family)].map(name => `"${name}"`).join(', ');
}
const weight = value => ({ normal: '400', bold: '700' }[value] || (/^\d+$/.test(value) ? value : '700'));

const probe = createCanvas(1, 1).getContext('2d');
/** Any CSS colour as [r, g, b], or null when it can't be read. */
function rgb(value) {
  if (!value) return null;
  probe.fillStyle = '#010203'; probe.fillStyle = value;
  if (probe.fillStyle === '#010203') return null;
  probe.clearRect(0, 0, 1, 1); probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  return a < 250 ? null : [r, g, b];
}
const light = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const css = c => `rgb(${c.join(',')})`;
const readable = (on, ...choices) => choices.filter(Boolean).find(c => contrast(c, on) >= 4.5) || (light(on) > 0.18 ? [17, 17, 17] : [255, 255, 255]);

function colours(design) {
  const background = rgb(design.background) || [255, 255, 255];
  const text = readable(background, rgb(design.text));
  const accent = rgb(design.accent) || text;
  return { background, text, accent };
}
function wrap(ctx, words, width) {
  const lines = [];
  for (const word of words) {
    const line = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(line).width <= width) lines[lines.length - 1] = line; else lines.push(word);
  }
  return lines;
}

/** @param {any} design @param {{title:string, name:string, address:string, picture?:Buffer|null}} page */
export async function shareCard(design, page) {
  const canvas = createCanvas(1200, 630), ctx = canvas.getContext('2d');
  const { background, text, accent } = colours(design);
  ctx.fillStyle = css(background); ctx.fillRect(0, 0, 1200, 630);
  let width = 1200;
  if (page.picture) {
    try {
      const image = await loadImage(page.picture);
      const box = { x: 720, w: 480, h: 630 }, scale = Math.max(box.w / image.width, box.h / image.height);
      const w = box.w / scale, h = box.h / scale;
      ctx.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, box.x, 0, box.w, box.h);
      width = 720;
    } catch { /* drawn without the picture */ }
  }
  ctx.fillStyle = css(accent); ctx.fillRect(0, 606, width, 24);
  const title = design.heading.upper ? page.title.toUpperCase() : page.title;
  const face = fonts(design, design.heading.family), room = width - 144;
  ctx.fillStyle = css(text); ctx.textBaseline = 'alphabetic';
  let size = 112, lines;
  do { size -= 4; ctx.font = `${weight(design.heading.weight)} ${size}px ${face}`; lines = wrap(ctx, title.split(/\s+/), room); }
  while (size > 40 && (lines.length * size * 1.08 > 390 || lines.some(line => ctx.measureText(line).width > room)));
  lines.forEach((line, index) => ctx.fillText(line, 72, 72 + size * 0.86 + index * size * 1.08));
  ctx.font = `500 28px ${fonts(design, design.body.family)}`;
  // A title that already says the business's name doesn't need it twice.
  const feet = page.title.includes(page.name) ? [page.address] : [`${page.name}, ${page.address}`, page.name];
  let line = feet.find(one => ctx.measureText(one).width <= room) || feet.at(-1); while (line.length > 8 && ctx.measureText(line).width > room) line = `${line.slice(0, -2)}…`;
  ctx.fillText(line, 72, 560);
  return canvas.toBuffer('image/jpeg', 88);
}

/** @param {any} design @param {string} name @param {number} size */
export function icon(design, name, size) {
  const canvas = createCanvas(size, size), ctx = canvas.getContext('2d');
  const { background, accent, text } = colours(design);
  const ground = contrast(accent, background) > 1.2 ? accent : text;
  ctx.fillStyle = css(ground); ctx.fillRect(0, 0, size, size);
  const own = rgb(design.onAccent);
  ctx.fillStyle = css(own && ground === accent && contrast(own, ground) >= 3 ? own : readable(ground, background)); ctx.textAlign = 'center';
  ctx.font = `${weight(design.heading.weight)} ${Math.round(size * 0.66)}px ${fonts(design, design.heading.family)}`;
  const letter = [...(name.match(/[\p{L}\p{N}]/u)?.[0] || 'S').toUpperCase()][0];
  const box = ctx.measureText(letter);
  ctx.fillText(letter, size / 2, size / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  return canvas.toBuffer('image/png');
}
