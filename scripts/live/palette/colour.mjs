// Colour maths, no dependencies: sRGB, HSB (the space the published formulas are written in), OKLCH
// (where lightness means what an eye means by it) and WCAG contrast.
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const mod = (value, by) => ((value % by) + by) % by;
/** The short way round from one hue to another, signed, in degrees. */
export const hueGap = (from, to) => mod(to - from + 180, 360) - 180;

export function parseHex(value) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
  if (!match) return null;
  const full = match[1].length === 3 ? [...match[1]].map(char => char + char).join('') : match[1];
  return [0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16));
}
export const toHex = rgb => `#${rgb.map(channel => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

export function rgbToHsb([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const h = !delta ? 0 : max === r ? mod((g - b) / delta, 6) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: h * 60, s: max ? (delta / max) * 100 : 0, b: (max / 255) * 100 };
}
export function hsbToRgb({ h, s, b }) {
  const max = (clamp(b, 0, 100) / 100) * 255, min = max * (1 - clamp(s, 0, 100) / 100), sector = mod(h, 360) / 60;
  const mid = min + (max - min) * (1 - Math.abs((sector % 2) - 1));
  return [[max, mid, min], [mid, max, min], [min, max, mid], [min, mid, max], [mid, min, max], [max, min, mid]][Math.floor(sector) % 6];
}
export const hsb = (h, s, b) => toHex(hsbToRgb({ h, s, b }));

const linear = channel => { const v = channel / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const encode = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export function labOf(hex) {
  const [r, g, b] = parseHex(hex).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const known = new Map(); // the same few hundred colours are measured thousands of times in a run
export function lchOf(hex) {
  let found = known.get(hex);
  if (!found) { const [l, a, b] = labOf(hex), c = Math.hypot(a, b); found = Object.freeze({ l, c, h: c < 0.002 ? 0 : mod((Math.atan2(b, a) * 180) / Math.PI, 360) }); if (known.size > 20000) known.clear(); known.set(hex, found); }
  return found;
}
function lchToLinear({ l, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}
const inGamut = lch => lchToLinear(lch).every(v => v >= -0.0005 && v <= 1.0005);
/** The most chroma sRGB can show at this lightness and hue. */
export function maxChroma(l, h) {
  let low = 0, high = 0.4;
  for (let i = 0; i < 18; i++) { const mid = (low + high) / 2; if (inGamut({ l, c: mid, h })) low = mid; else high = mid; }
  return low;
}
/** Out-of-gamut colours give up chroma, never hue or lightness: clipping channels shifts both. */
export function oklch(l, c, h) {
  const lch = { l: clamp(l), c: Math.max(0, c), h: mod(h, 360) };
  if (!inGamut(lch)) lch.c = Math.min(lch.c, maxChroma(lch.l, lch.h));
  return toHex(lchToLinear(lch).map(v => encode(clamp(v))));
}
export function luminance(hex) { const [r, g, b] = parseHex(hex).map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
/** How different two colours look: distance in OKLab. About 0.02 is just noticeable. */
export function distance(a, b) { const [x, y] = [labOf(a), labOf(b)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); }

/** A small seeded generator, so a run can vary and still be repeated exactly. */
export function random(seed) {
  let state = seed >>> 0;
  const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, between: (low, high) => low + next() * (high - low), pick: list => list[Math.floor(next() * list.length)] };
}
