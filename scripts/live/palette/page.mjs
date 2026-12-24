// The page a person chooses from: the same small website in every palette, at the proportions it would
// really have, so colour is the only thing that changes. No swatches, no codes.
import { lchOf, labOf, distance } from './colour.mjs';
import { atLightness } from './methods.mjs';
import { WORDS } from './words.mjs';

const escape = text => String(text).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
/** A colour's name in ordinary words. */
export function nameOf(hex) {
  const { l, c } = lchOf(hex);
  if (c < 0.012) return l > 0.97 ? 'white' : l < 0.25 ? 'black' : 'grey';
  // Hue counts for more than lightness: a very dark green is a green, not coal.
  const [x, y, z] = labOf(hex), gap = word => { const [l2, a2, b2] = labOf(WORDS[word]); return Math.hypot((x - l2) * 0.45, (y - a2) * 1.6, (z - b2) * 1.6); };
  const name = Object.keys(WORDS).reduce((best, word) => (gap(word) < gap(best) ? word : best)), step = l - lchOf(WORDS[name]).l;
  return step < -0.1 ? `deep ${name}` : step > 0.1 ? `pale ${name}` : name;
}
const variables = theme => Object.entries(theme).map(([role, hex]) => `--${role}:${hex}`).join(';');

// Drawn when there is no photograph to cut out: a jug and two pears, lit from the left, in the palette's own shades.
function still({ ground, panel, accent }) {
  // The jug stands across the ground and the panel, so it takes whichever shade stays clear of both.
  const clear = hex => Math.min(distance(hex, ground), distance(hex, panel)), mid = lchOf(ground).l > 0.6 ? 0.5 : 0.76;
  const body = [atLightness(ground, mid, 0.1), atLightness(panel, mid, 0.1), atLightness(ground, 0.96, 0.02)].reduce((best, hex) => (clear(hex) > clear(best) ? hex : best)), fruit = accent;
  const tone = (hex, step) => atLightness(hex, Math.min(0.97, Math.max(0.16, lchOf(hex).l + step)));
  return `<svg class="object" viewBox="0 0 520 620" aria-hidden="true">
  <path d="M356 214c92-18 128 34 110 104-14 56-66 92-116 98l-6-40c34-6 64-30 72-66 8-38-14-58-54-50z" fill="${tone(body, -0.13)}"/>
  <path d="M150 92c44-22 168-26 214 0l28 6-22 46c-2 54 60 118 60 226 0 130-66 200-172 200S86 500 86 370c0-108 66-172 64-226z" fill="${body}"/>
  <path d="M292 80c36 2 58 6 72 12l28 6-22 46c-2 54 60 118 60 226 0 130-66 200-172 200 70-24 104-96 104-196 0-116-58-160-62-232z" fill="${tone(body, -0.1)}"/>
  <path d="M168 176c-10 62-52 98-52 192 0 48 10 84 26 112-34-92 14-168 44-232 12-26 12-52 8-78z" fill="${tone(body, 0.13)}"/>
  <ellipse cx="257" cy="96" rx="108" ry="22" fill="${tone(body, -0.24)}"/>
  <path d="M70 434c18-4 26-46 48-46s32 38 58 60c30 26 40 58 26 90-14 34-48 50-86 48-46-2-82-34-82-78 0-38 18-70 36-74z" fill="${fruit}"/>
  <path d="M118 388c22 0 32 38 58 60 30 26 40 58 26 90-14 34-48 50-86 48 40-20 60-56 48-94-10-34-40-60-46-104z" fill="${tone(fruit, -0.11)}"/>
  <path d="M116 392c-2-22 4-36 16-46" fill="none" stroke="${tone(fruit, -0.3)}" stroke-width="7" stroke-linecap="round"/>
  <path d="M376 470c10-34 48-46 78-34 22 10 34 4 48 16 26 24 14 78-20 104-32 24-82 24-104-4-18-24-10-56-2-82z" fill="${tone(fruit, -0.05)}"/>
  <path d="M502 452c26 24 14 78-20 104-32 24-82 24-104-4 46 4 84-10 100-42 10-22 14-42 24-58z" fill="${tone(fruit, -0.16)}"/>
</svg>`;
}
const picture = (image, theme) => (image ? `<img class="object${image.cut ? '' : ' framed'}" src="${image.src}" alt="">` : still(theme));

function opening(theme, copy, image) {
  return `<div class="opening" style="${variables(theme)}">
    <p class="word">${escape(copy.name)}</p>
    <div class="say"><p class="line">${escape(copy.line)}</p><p class="go">${escape(copy.action)}</p></div>
    ${picture(image, theme)}
    <ul class="list">${copy.items.map(item => `<li>${escape(item)}</li>`).join('')}</ul>
  </div>`;
}
function reading(theme, copy) {
  return `<div class="reading" style="${variables(theme)}">
    <div class="text"><p class="head">${escape(copy.line)}</p><p>${escape(copy.text)}</p><p class="soft">${escape(copy.soft)} <span class="link">${escape(copy.items[0])}</span></p></div>
    <div class="form"><p class="soft">${escape(copy.field)}</p><p class="box">${escape(copy.name)}</p><p class="act">${escape(copy.action)}</p></div>
  </div>`;
}
export const titleOf = theme => { const [a, b, c] = [theme.ground, theme.panel, theme.accent].map(nameOf); return `${a[0].toUpperCase()}${a.slice(1)}, ${b} and ${c}`; };

export function page(result, copy, image) {
  const sections = result.candidates.map(item => {
    const own = item.themes[item.native], other = item.themes[item.native === 'light' ? 'dark' : 'light'];
    const notes = [item.why, item.added.length && `${item.added.length > 1 ? 'These were added and are' : 'This was added and is'} not from your brand: ${item.added.map(nameOf).join(' and ')}.`, item.ownLooks.length && 'A lot of AI-made sites look like this. It is also your real brand, so it stays.'].filter(Boolean).join(' ');
    return `<section id="${item.id}"><header><h2>${item.id.toUpperCase()}. ${titleOf(own)}</h2><p>${escape(notes)}${item.id === result.pick.id ? ` <strong>This one scores best on the numbers. ${escape(result.pick.why)}</strong>` : ''}</p></header>
    ${opening(own, copy, image)}
    <div class="under">${reading(own, copy)}<div class="small">${opening(other, copy, image)}</div></div></section>`;
  }).join('\n');
  const letters = Math.max(3, copy.name.length);
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(copy.name)}: colours to choose from</title><style>
*{box-sizing:border-box;margin:0;padding:0}body{background:#e9e9e9;color:#222;font:400 1rem/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif}
.top{padding:2.5rem 4vw 1rem;max-width:62rem}h1{font-size:1.75rem;line-height:1.2;margin-bottom:.5rem}section{padding:2.5rem 0 1.5rem}header{padding:0 4vw 1rem;max-width:62rem}h2{font-size:1.25rem}
.opening{position:relative;container-type:size;height:min(88vh,56vw);min-height:30rem;overflow:hidden;background:var(--ground);color:var(--ground-ink)}
.opening::before{content:"";position:absolute;inset:0 0 0 70cqw;background:var(--panel)}
.word{position:absolute;left:2cqw;top:3cqh;font-weight:800;letter-spacing:-.045em;line-height:.86;white-space:nowrap;font-size:min(56cqh,${(118 / letters).toFixed(1)}cqw)}
.object{position:absolute;height:76cqh;bottom:0;left:48cqw}.object.framed{height:62cqh;width:36cqw;bottom:8cqh;object-fit:cover}
.say{position:absolute;left:0;bottom:0;width:36cqw;min-height:27cqh;background:var(--accent);color:var(--accent-ink);padding:2cqw 2.5cqw;display:flex;flex-direction:column;justify-content:space-between;gap:1rem}
.line{font-size:max(1.05rem,1.75cqw);line-height:1.2;font-weight:600;text-wrap:balance}.go{font-weight:700;text-decoration:underline;text-underline-offset:.25em}
.list{position:absolute;right:2.5cqw;bottom:4cqh;width:13cqw;list-style:none;color:var(--panel-ink);font-size:max(.85rem,1.1cqw)}.list li{border-top:1px solid var(--panel-edge);padding:.6em 0}
.under{display:grid;grid-template-columns:7fr 3fr}.reading{background:var(--ground);color:var(--ground-ink);display:grid;grid-template-columns:3fr 2fr}.text{padding:4vw 4vw 4vw 2.5vw;display:grid;gap:1rem;align-content:start}.head{font-size:clamp(1.5rem,2.6vw,2.5rem);line-height:1.1;font-weight:700;text-wrap:balance}
.soft{color:var(--ground-quiet)}.link{color:var(--link);text-decoration:underline;text-underline-offset:.2em}.form{padding:4vw 2.5vw;background:var(--panel);color:var(--panel-ink);display:grid;gap:.6rem;align-content:start}.form .soft{color:var(--panel-quiet)}.box{border:1.5px solid var(--panel-edge);padding:.8rem 1rem}.act{background:var(--accent);color:var(--accent-ink);font-weight:700;padding:.85rem 1rem;text-align:center}
.small{display:grid}.small .opening{height:max(26rem,30vw);min-height:100%}.small .word{font-size:min(30cqh,${(150 / letters).toFixed(1)}cqw)}.small .opening::before{inset:58cqh 0 0 0}.small .object{height:52cqh;left:auto;right:2cqw;bottom:12cqh}.small .object.framed{width:56cqw;height:46cqh}.small .say{width:56cqw;min-height:0;padding:5cqw}.small .list{display:none}
@media(max-width:52rem){.under,.reading{grid-template-columns:1fr}.opening,.small .opening{height:42rem}.small{display:block}.opening::before{inset:62cqh 0 0 0}.word{font-size:min(30cqh,${(150 / letters).toFixed(1)}cqw)}.object{height:48cqh;left:auto;right:3cqw;bottom:20cqh}.object.framed{width:72cqw;height:42cqh}.say{width:72cqw;min-height:0;padding:6cqw}.list{display:none}.text,.form{padding:2.5rem 1.25rem}}
</style></head><body><div class="top"><h1>${escape(copy.name)}: colours to choose from</h1><p>Each one is the same page, so only the colour changes. The words and shapes are stand-ins. The narrow picture shows the same palette with light and dark swapped. Every word has been checked for readability on the colour behind it. Whether a palette is right for the business is for you to judge.</p></div>
${sections}
</body></html>`;
}
