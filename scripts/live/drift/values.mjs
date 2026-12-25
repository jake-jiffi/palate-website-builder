// What a CSS value means: a colour as OKLab, a length as pixels, a token as a name a person can read.
const NAMES = 'aliceblue:f0f8ff,antiquewhite:faebd7,aqua:00ffff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,bisque:ffe4c4,black:000000,blanchedalmond:ffebcd,blue:0000ff,blueviolet:8a2be2,brown:a52a2a,burlywood:deb887,cadetblue:5f9ea0,chartreuse:7fff00,chocolate:d2691e,coral:ff7f50,cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:00ffff,darkblue:00008b,darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkgrey:a9a9a9,darkkhaki:bdb76b,darkmagenta:8b008b,darkolivegreen:556b2f,darkorange:ff8c00,darkorchid:9932cc,darkred:8b0000,darksalmon:e9967a,darkseagreen:8fbc8f,darkslateblue:483d8b,darkslategray:2f4f4f,darkslategrey:2f4f4f,darkturquoise:00ced1,darkviolet:9400d3,deeppink:ff1493,deepskyblue:00bfff,dimgray:696969,dimgrey:696969,dodgerblue:1e90ff,firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,fuchsia:ff00ff,gainsboro:dcdcdc,ghostwhite:f8f8ff,gold:ffd700,goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,grey:808080,honeydew:f0fff0,hotpink:ff69b4,indianred:cd5c5c,indigo:4b0082,ivory:fffff0,khaki:f0e68c,lavender:e6e6fa,lavenderblush:fff0f5,lawngreen:7cfc00,lemonchiffon:fffacd,lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,lightgoldenrodyellow:fafad2,lightgray:d3d3d3,lightgreen:90ee90,lightgrey:d3d3d3,lightpink:ffb6c1,lightsalmon:ffa07a,lightseagreen:20b2aa,lightskyblue:87cefa,lightslategray:778899,lightslategrey:778899,lightsteelblue:b0c4de,lightyellow:ffffe0,lime:00ff00,limegreen:32cd32,linen:faf0e6,magenta:ff00ff,maroon:800000,mediumaquamarine:66cdaa,mediumblue:0000cd,mediumorchid:ba55d3,mediumpurple:9370db,mediumseagreen:3cb371,mediumslateblue:7b68ee,mediumspringgreen:00fa9a,mediumturquoise:48d1cc,mediumvioletred:c71585,midnightblue:191970,mintcream:f5fffa,mistyrose:ffe4e1,moccasin:ffe4b5,navajowhite:ffdead,navy:000080,oldlace:fdf5e6,olive:808000,olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,palegoldenrod:eee8aa,palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,peachpuff:ffdab9,peru:cd853f,pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,rebeccapurple:663399,red:ff0000,rosybrown:bc8f8f,royalblue:4169e1,saddlebrown:8b4513,salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,sienna:a0522d,silver:c0c0c0,skyblue:87ceeb,slateblue:6a5acd,slategray:708090,slategrey:708090,snow:fffafa,springgreen:00ff7f,steelblue:4682b4,tan:d2b48c,teal:008080,thistle:d8bfd8,tomato:ff6347,turquoise:40e0d0,violet:ee82ee,wheat:f5deb3,white:ffffff,whitesmoke:f5f5f5,yellow:ffff00,yellowgreen:9acd32';
const NAMED = new Map(NAMES.split(',').map(item => item.split(':')));
const WORDS = new RegExp(`(?<![\\w.#-])(?:${[...NAMED.keys()].join('|')})(?![\\w-])`, 'i');
const FUNCTIONS = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const gamma = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
function fromRgb(r, g, b, alpha = 1) {
  const [x, y, z] = [r, g, b].map(linear);
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z), m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z), s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, alpha };
}
export function toRgb({ L, a, b }) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => gamma(Math.min(1, Math.max(0, v))));
}
export const toHex = colour => `#${toRgb(colour).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
export function parseColour(text) {
  const value = String(text).trim().toLowerCase();
  if (NAMED.has(value)) return parseColour(`#${NAMED.get(value)}`);
  let match = /^#([\da-f]{3,8})$/.exec(value);
  if (match) {
    let hex = match[1]; if (hex.length === 5 || hex.length === 7) return null;
    if (hex.length < 6) hex = [...hex].map(c => c + c).join('');
    const part = i => parseInt(hex.slice(i, i + 2), 16) / 255;
    return fromRgb(part(0), part(2), part(4), hex.length === 8 ? part(6) : 1);
  }
  match = /^(rgba?|hsla?|oklch|oklab)\(([^()]*)\)$/.exec(value);
  if (!match) return null;
  const parts = match[2].split(/[\s,/]+/).filter(Boolean); if (parts.length < 3) return null;
  const number = (item, scale) => item === 'none' ? 0 : item.endsWith('%') ? parseFloat(item) / 100 * scale : parseFloat(item);
  const alpha = parts[3] === undefined ? 1 : number(parts[3], 1); let out;
  if (match[1].startsWith('rgb')) out = fromRgb(...parts.slice(0, 3).map(item => number(item, 255) / 255), alpha);
  else if (match[1].startsWith('hsl')) {
    const h = ((parseFloat(parts[0]) % 360) + 360) % 360, s = parseFloat(parts[1]) / 100, l = parseFloat(parts[2]) / 100, f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    out = fromRgb(f(0), f(8), f(4), alpha);
  } else if (match[1] === 'oklab') out = { L: number(parts[0], 1), a: number(parts[1], 0.4), b: number(parts[2], 0.4), alpha };
  else { const c = number(parts[1], 0.4), h = parseFloat(parts[2]) * Math.PI / 180; out = { L: number(parts[0], 1), a: c * Math.cos(h), b: c * Math.sin(h), alpha }; }
  return Object.values(out).every(Number.isFinite) ? out : null;
}
/** A see-through colour as it looks laid over another. */
export function over(colour, ground) { if (!(colour.alpha < 1)) return colour; const [x, y] = [toRgb(colour), toRgb(ground)]; return fromRgb(...x.map((v, i) => v * colour.alpha + y[i] * (1 - colour.alpha))); }
export const isGrey = ({ a, b }) => Math.hypot(a, b) < 0.03;
export const distance = (x, y) => Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b);
export function contrast(x, y) { const light = colour => { const [r, g, b] = toRgb(colour).map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const [low, high] = [light(x), light(y)].sort((a, b) => a - b); return (high + 0.05) / (low + 0.05); }
/** The everyday word for a colour, for a sentence that starts "That red". */
export function hueWord({ L, a, b }) {
  const chroma = Math.hypot(a, b), hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  if (chroma < 0.03) return L > 0.93 ? 'white' : L < 0.28 ? 'black' : 'grey';
  if (hue >= 40 && hue < 100 && chroma < 0.07) return L > 0.85 ? 'cream' : 'brown';
  if (hue < 12 || hue >= 340) return 'pink';
  if (hue < 40) return L > 0.72 ? 'pink' : 'red';
  if (hue < 75) return L < 0.5 ? 'brown' : 'orange';
  if (hue < 115) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 215) return 'teal';
  if (hue < 282) return 'blue';
  return 'purple';
}

/** Runs `visit(text, start, end)` over each literal colour in a value, never inside var() or url(). */
export function literalColours(value) {
  const found = [];
  for (let i = 0; i < value.length;) {
    const rest = value.slice(i);
    const skip = /^(?:var|url|env|attr)\(/i.exec(rest);
    if (skip && !/[\w-]/.test(value[i - 1] || '')) { i = closing(value, i + skip[0].length - 1) + 1; continue; }
    if (value[i] === '"' || value[i] === "'") { const end = value.indexOf(value[i], i + 1); i = end < 0 ? value.length : end + 1; continue; }
    const hex = /^#[\da-f]{3,8}(?![\w-])/i.exec(rest);
    if (hex) { found.push({ text: hex[0], start: i, end: i + hex[0].length }); i += hex[0].length; continue; }
    if (!/[\w-]/.test(value[i - 1] || '')) {
      if (FUNCTIONS.exec(rest)?.index === 0) {
        const end = closing(value, rest.indexOf('(') + i) + 1, text = value.slice(i, end);
        // rgb(from var(--ink) r g b / 40%) is built on the system's own colour.
        if (!/\(\s*from\s+var\(/i.test(text)) found.push({ text, start: i, end });
        i = end; continue;
      }
      const word = WORDS.exec(rest); if (word?.index === 0) { found.push({ text: word[0], start: i, end: i + word[0].length }); i += word[0].length; continue; }
    }
    i++;
  }
  return found;
}
export function closing(text, open) { let depth = 0; for (let i = open; i < text.length; i++) { if (text[i] === '(') depth++; else if (text[i] === ')' && --depth === 0) return i; } return text.length; }

/** A length in pixels on a 1280 by 800 screen: enough to say which size on a scale is nearest. */
export function pixels(text) {
  const src = String(text).replace(/!important/i, '').trim(); let i = 0;
  const unit = { px: 1, rem: 16, em: 16, vw: 12.8, svw: 12.8, dvw: 12.8, lvw: 12.8, vi: 12.8, cqw: 12.8, cqi: 12.8, vh: 8, svh: 8, dvh: 8, lvh: 8, pt: 4 / 3, ch: 8, vmin: 8, vmax: 12.8, '%': 0.16, '': 1 };
  const space = () => { while (/\s/.test(src[i] || '')) i++; };
  const atom = () => {
    space(); const call = /^(clamp|min|max|calc)?\(/i.exec(src.slice(i));
    if (call) { i += call[0].length; const values = []; do { values.push(sum()); space(); } while (src[i] === ',' && ++i); if (src[i] !== ')') return NaN; i++; const name = call[1]?.toLowerCase(); return name === 'clamp' ? Math.max(values[0], Math.min(values[1], values[2])) : name === 'min' ? Math.min(...values) : name === 'max' ? Math.max(...values) : values[0]; }
    const number = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)/i.exec(src.slice(i)); if (!number || !(number[2].toLowerCase() in unit)) return NaN;
    i += number[0].length; return Number(number[1]) * unit[number[2].toLowerCase()];
  };
  const product = () => { let left = atom(); for (;;) { space(); if (src[i] === '*') { i++; left *= atom(); } else if (src[i] === '/') { i++; left /= atom(); } else return left; } };
  const sum = () => { let left = product(); for (;;) { space(); if (src[i] === '+') { i++; left += product(); } else if (src[i] === '-') { i++; left -= product(); } else return left; } };
  const result = sum(); space(); return i === src.length && Number.isFinite(result) ? result : null;
}

/** `--color-brick-dark` reads as "Brick dark". */
export function spoken(token) {
  const words = token.replace(/^--(?:[a-z]{1,2}-(?=[a-z]))?/, '').split('-').filter(word => word && !/^(?:colou?rs?|clr|base|brand|palette|text|size|font|heading|style|token|once|bg|background)$/i.test(word));
  const name = words.join(' ') || token.replace(/^--/, '').replace(/-/g, ' '); return name[0].toUpperCase() + name.slice(1);
}
