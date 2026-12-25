// `palate.mjs palette`: from a client's colours, a photo, a word or nothing to a few palettes that work,
// shown as pages a person can choose between.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fail, confined, atomicJson } from '../project.mjs';
import { parseHex } from './colour.mjs';
import { lookup } from './words.mjs';
import { candidates } from './candidates.mjs';
import { pixels, mainColours } from './photo.mjs';
import { page, titleOf } from './page.mjs';
import { findBrowser, openBrowser } from '../motion/browser.mjs';
import { nameOf } from './names.mjs';

const OUT = '.palate/palette';
const list = (value, what) => { if (value !== undefined && !Array.isArray(value)) fail(`${what} must be a list.`); return value || []; };
function hex(value, what) {
  if (typeof value !== 'string' || !parseHex(value)) fail(`${what} has a colour I can't read: ${value}. Use codes like #00B2A9.`);
  return value.trim().startsWith('#') ? value.trim() : `#${value.trim()}`;
}
/** Tokens in the site system's two layers: the raw colours, then the roles that point at them. */
export function stylesheet(item) {
  const raw = new Map();
  const token = value => {
    if (!raw.has(value)) { const base = nameOf(value).replace(/\s+/g, '-'), used = [...raw.values()]; let key = base; for (let n = 2; used.includes(key); n++) key = `${base}-${n}`; raw.set(value, key); }
    return `var(--color-${raw.get(value)})`;
  };
  const block = mode => `  color-scheme: ${mode};\n${Object.entries(item.themes[mode]).map(([role, value]) => `  --${role}: ${token(value)};`).join('\n')}`;
  const other = item.native === 'light' ? 'dark' : 'light', first = block(item.native), second = block(other);
  return `/* Shares: ground 60, panel 30, accent 10. The site starts ${item.native}. Put data-theme="${other}" on <html>, or on one section, for the other. */
:root {
${[...raw].map(([value, key]) => `  --color-${key}: ${value};`).join('\n')}${(item.unused || []).map((value, index) => `\n  --color-brand-${index + 1}: ${value}; /* the client's own, and not one of the three here */`).join('')}
}
:root, [data-theme="${item.native}"] {
${first}
}
[data-theme="${other}"] {
${second}
}
`;
}

/** A picture of the page, so it can be looked at without anyone opening a browser. The page is still there without it. */
async function picture(folder) {
  if (!findBrowser()) return false;
  let browser;
  try {
    browser = await openBrowser(); const view = await browser.newPage({ width: 1280, height: 800 });
    await view.goto(pathToFileURL(path.join(folder, 'index.html')).href);
    const tall = () => view.run(() => document.documentElement.scrollHeight); let height = Math.min(await tall(), 9000);
    await view.call('Emulation.setDeviceMetricsOverride', { width: 1280, height, deviceScaleFactor: 1, mobile: false }); await new Promise(resolve => setTimeout(resolve, 300)); height = Math.min(await tall(), 9000);
    fs.writeFileSync(path.join(folder, 'look.png'), await view.shot({ x: 0, y: 0, width: 1280, height, scale: 0.5 }));
    return true;
  } catch { return false; } finally { await browser?.close(); }
}
export async function palette(project, input) {
  const brand = list(input.brand, 'brand').map(item => hex(item, 'brand')), notes = [];
  const colours = list(input.subject, 'subject').map(item => { const value = hex(item?.hex, 'subject'); return { name: String(item.name || nameOf(value)), hex: value }; });
  const count = input.count ?? 4, seed = input.seed ?? crypto.randomInt(1, 2 ** 31);
  if (!Number.isInteger(count) || count < 1 || count > 6) fail('count is a whole number from 1 to 6.');
  if (!Number.isInteger(seed)) fail('seed is a whole number.');
  const local = value => { const file = confined(project, value); if (!fs.existsSync(file)) fail(`I can't find ${value} in the project.`); return file; };
  const photo = input.photo ? local(input.photo) : null;
  if (photo && !brand.length) for (const item of mainColours(await pixels(project, photo))) colours.push({ name: `${nameOf(item.hex)} in the photo`, hex: item.hex });
  if (input.word && !brand.length) {
    const found = lookup(input.word); colours.push(...found);
    if (!found.length && !colours.length) notes.push(`I don't know what colour "${input.word}" is, so these started from chance. Name what it looks like and run it again: "subject":[{"name":"wet slate","hex":"#4E5D6C"}].`);
  }
  if (brand.length && (photo || input.word || colours.length)) notes.push("The client's own colours lead, so nothing else you gave was used for colour.");
  const result = candidates({ brand, colours: brand.length ? [] : colours, seed, count });
  if (!result.candidates.length) fail(`No palette worked from that start (${Object.entries(result.rejected).map(([why, times]) => `${why}: ${times}`).join(', ')}). Try another starting colour.`, 'NO_PALETTE');
  if (result.candidates.length < count) notes.push(`Only ${result.candidates.length} of these were different enough to show.`);

  const text = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);
  const items = list(input.items, 'items').slice(0, 5).map(String);
  const copy = {
    name: text(input.name, 'Hello'), line: text(input.line, 'One plain sentence about what you do'), action: text(input.action, 'Get in touch'),
    items: items.length ? items : ['What we do', 'What it costs', 'When we are open', 'Where to find us'], field: text(input.field, 'Your name'),
    text: text(input.text, 'This is how an ordinary paragraph reads. It should be comfortable for a minute or two, in good light and bad, on a phone as well as at a desk.'), soft: text(input.soft, 'Smaller notes sit back a little, and you can still read them.'),
  };
  const folder = confined(project, OUT), shown = input.object ? local(input.object) : photo, ending = shown && path.extname(shown).toLowerCase();
  if (shown && !/^\.(?:png|jpe?g|webp|svg)$/.test(ending)) fail('The picture needs to be a JPG, PNG, WebP or SVG.');
  fs.mkdirSync(folder, { recursive: true });
  for (const file of fs.readdirSync(folder)) if (/^(?:[a-z]\.css|picture\.\w+|look\.png)$/.test(file)) fs.unlinkSync(path.join(folder, file));
  if (shown) fs.copyFileSync(shown, path.join(folder, `picture${ending}`));
  const image = shown && { src: `picture${ending}`, cut: Boolean(input.object) };
  fs.writeFileSync(path.join(folder, 'index.html'), page(result, copy, image));
  for (const item of result.candidates) fs.writeFileSync(path.join(folder, `${item.id}.css`), stylesheet(item));
  atomicJson(path.join(folder, 'palette.json'), { schema: 1, brand, colours, ...result });
  const seen = await picture(folder);
  return {
    ok: true, look: seen ? `${OUT}/look.png` : null, page: `${OUT}/index.html`, seed, pick: result.pick, notes, rejected: result.rejected,
    candidates: result.candidates.map(item => { return { id: item.id, name: titleOf(item.themes[item.native]), idea: item.title, starts: item.native, why: item.why, how: item.how, added: item.added, unused: item.unused, css: `${OUT}/${item.id}.css` }; }),
    next: `${seen ? `Open ${OUT}/look.png now` : 'Open the page in a browser now'} and look at every one before you choose. The codes aren't listed here on purpose: a colour can't be judged from its code.`+' The pick is only where to start: the numbers know what is readable and distinct, not what suits this business. Say which you would choose and why. Give each design option its own palette, copy that CSS file into it (after the choice it belongs in src/styles/system/, so the style guide shows it), and hold the shares, photographs included: ground 60, panel 30, accent 10. Run it again for other answers, or with the same "seed" for these.',
  };
}
