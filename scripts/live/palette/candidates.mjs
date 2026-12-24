// Builds many palettes, throws out the ones that fail, and keeps a few that differ. Every candidate
// is three colours at 60/30/10 with words on them: ground (60), panel (30), accent (10).
import { lchOf, oklch, maxChroma, contrast, distance, random, hueGap, rgbToHsb, parseHex, clamp } from './colour.mjs';
import { goldenAngle, fibonacci, atLightness, GOLDEN_ANGLE } from './methods.mjs';
import { tells, RULES } from './tells.mjs';

export const SHARES = { ground: 60, panel: 30, accent: 10 };
// Each hue has a lightness where it is most itself: yellow is bright, blue is deep. Two readings of
// a hue where two are good (lime and forest are both green).
const VOICES = [[0, 0.56, 0.72], [28, 0.61, 0.5], [45, 0.69, 0.6], [68, 0.78, 0.7], [92, 0.87, 0.82], [118, 0.86, 0.45], [145, 0.8, 0.4], [165, 0.78, 0.42], [192, 0.74, 0.44], [225, 0.7, 0.46], [258, 0.46, 0.72], [285, 0.44, 0.74], [330, 0.62, 0.42], [352, 0.66, 0.78], [360, 0.56, 0.72]];
function voice(hue, reading) {
  const h = ((hue % 360) + 360) % 360, at = VOICES.findIndex(([edge]) => edge > h), [a, b] = [VOICES[at - 1], VOICES[at]];
  return a[reading + 1] + ((b[reading + 1] - a[reading + 1]) * (h - a[0])) / (b[0] - a[0]);
}
const vivid = (hue, reading = 0, strength = 0.95) => { const l = voice(hue, reading); return printable(oklch(l, maxChroma(l, hue) * strength, hue)); };
// Ceilings on chroma by hue, close to what ink on paper reaches. Without them every made-up accent is
// a screen neon, which is its own giveaway. A client's colours are never put through this.
const PRINT = [[0, 0.21], [28, 0.21], [45, 0.185], [70, 0.168], [95, 0.175], [118, 0.175], [140, 0.155], [160, 0.125], [192, 0.11], [225, 0.13], [255, 0.17], [272, 0.185], [300, 0.17], [330, 0.185], [350, 0.2], [360, 0.21]];
export function printable(hex) {
  const { l, c, h } = lchOf(hex), at = Math.max(1, PRINT.findIndex(([edge]) => edge > h)), [a, b] = [PRINT[at - 1], PRINT[at]];
  const limit = a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0]);
  return c <= limit + 0.004 ? hex : oklch(l, limit, h);
}
const isColour = hex => lchOf(hex).c > 0.045;
const pale = (hex, chroma, l = 0.95) => atLightness(hex, l, chroma);
const deep = (hex, l, floor = 0.05) => { const c = lchOf(atLightness(hex, l)); return oklch(l, isColour(hex) ? clamp(c.c, floor, 0.12) : Math.min(c.c, 0.02), c.h); };

/** Words on a colour: a tinted light or dark, whichever reads better, and pure white or black only when it has to be. */
function ink(on, tone) {
  const hue = isColour(tone) ? tone : on;
  const options = [atLightness(hue, 0.985, 0.012), deep(hue, 0.21, 0.025)].sort((a, b) => contrast(b, on) - contrast(a, on));
  if (contrast(options[0], on) >= 4.5) return options[0];
  return contrast('#FFFFFF', on) > contrast('#000000', on) ? '#FFFFFF' : '#000000';
}
/** Quieter words: as close to the background as still reads at 4.5, or the same ink where there is no room. */
function quiet(on, strong) {
  const a = lchOf(strong), b = lchOf(on);
  for (let mix = 0.42; mix > 0.04; mix -= 0.03) {
    const hex = oklch(a.l + (b.l - a.l) * mix, a.c + (b.c - a.c) * mix * 0.6, b.c > 0.02 ? b.h : a.h);
    if (contrast(hex, on) >= 4.6) return hex;
  }
  return strong;
}
/** The nearest lightness of a colour that reaches a contrast on every background given, or null. */
function readable(hex, backgrounds, ratio) {
  const c = lchOf(hex), passes = value => backgrounds.every(on => contrast(value, on) >= ratio);
  if (passes(hex)) return hex;
  for (let step = 0.02; step < 0.75; step += 0.02) for (const l of [c.l - step, c.l + step]) {
    if (l < 0.12 || l > 0.98) continue;
    const value = oklch(l, Math.min(c.c, maxChroma(l, c.h)), c.h);
    if (passes(value)) return value;
  }
  return null;
}
/** The full set of roles for one theme, from its three colours. */
export function roles({ ground, panel, accent, tone = panel, words = {} }) {
  const own = (role, on) => words[role] && contrast(words[role], on) >= 4.5 && words[role];
  const on = own('ground', ground) || ink(ground, tone), onPanel = own('panel', panel) || ink(panel, tone), onAccent = own('accent', accent) || ink(accent, accent);
  return {
    ground, 'ground-ink': on, 'ground-quiet': quiet(ground, on),
    panel, 'panel-ink': onPanel, 'panel-quiet': quiet(panel, onPanel),
    accent, 'accent-ink': onAccent,
    link: (isColour(accent) && readable(accent, [ground], 4.6)) || on, 'panel-link': (isColour(accent) && readable(accent, [panel], 4.6)) || onPanel,
    edge: readable(quiet(ground, on), [ground], 3.05) || on, 'panel-edge': readable(quiet(panel, onPanel), [panel], 3.05) || onPanel,
    focus: on, 'panel-focus': onPanel,
  };
}
const TEXT = [['ground-ink', 'ground'], ['ground-quiet', 'ground'], ['link', 'ground'], ['panel-ink', 'panel'], ['panel-quiet', 'panel'], ['panel-link', 'panel'], ['accent-ink', 'accent']];
const SHAPE = [['edge', 'ground'], ['panel-edge', 'panel'], ['focus', 'ground'], ['panel-focus', 'panel']];
export const checks = theme => [...TEXT.map(pair => [...pair, 4.5]), ...SHAPE.map(pair => [...pair, 3])].map(([words, on, needs]) => ({ words, on, needs, ratio: Math.floor(contrast(theme[words], theme[on]) * 100) / 100, ok: contrast(theme[words], theme[on]) >= needs }));

/** Why these three colours don't work together, or null. */
function weakness({ ground, panel, accent }) {
  const [g, p, a] = [ground, panel, accent].map(lchOf);
  if (distance(accent, ground) < 0.2 || distance(accent, panel) < 0.13) return 'the accent disappears';
  if (distance(ground, panel) < 0.12) return 'the ground and the panel look the same';
  for (const [x, y] of [[g, p], [g, a], [p, a]]) if (x.c > 0.13 && y.c > 0.13 && Math.abs(x.l - y.l) < 0.09 && Math.abs(hueGap(x.h, y.h)) > 60) return 'two strong colours buzz against each other';
  if (Math.max(g.c, p.c, a.c) < 0.08) return 'nothing in it is a colour';
  return null;
}
// Rotating a hue lands on orchid far more often than a person would choose it. It has to come from the start.
const orchid = hex => { const { c, h } = lchOf(hex); return c > 0.1 && h > 288 && h < 343; };

// The ways three colours can share a page. Each takes a main colour, an accent and sometimes a second
// colour, and says who gets the room. `native` is the theme the idea was made for.
const LAYOUTS = {
  flood: { name: 'One colour fills the page', native: main => (lchOf(main).l < 0.62 ? 'dark' : 'light'), light: (m, a) => ({ ground: m, panel: lchOf(m).l > 0.6 ? deep(m, 0.27) : pale(m, 0.03, 0.965), accent: a }), dark: (m, a) => (lchOf(m).l < 0.62 ? { ground: m, panel: pale(m, 0.03, 0.965), accent: a } : { ground: deep(m, 0.27, 0.06), panel: m, accent: a }) },
  tinted: { name: 'Pale paper that is clearly a colour', native: () => 'light', light: (m, a) => ({ ground: pale(m, 0.045, 0.945), panel: m, accent: a }), dark: (m, a) => ({ ground: deep(m, 0.25, 0.055), panel: m, accent: a }) },
  white: { name: 'White, with a great deal of one colour', native: () => 'light', light: (m, a) => ({ ground: '#FFFFFF', panel: m, accent: a }), dark: (m, a) => ({ ground: deep(m, 0.24, 0.05), panel: m, accent: a }) },
  night: { name: 'Deep colour instead of black', native: () => 'dark', light: (m, a) => ({ ground: pale(m, 0.04, 0.94), panel: deep(m, 0.3, 0.07), accent: a }), dark: (m, a) => ({ ground: deep(m, 0.29, 0.07), panel: pale(m, 0.05, 0.9), accent: a }) },
  tonal: { name: 'One hue, from pale to deep', native: () => 'light', light: (m, a) => ({ ground: atLightness(m, 0.84, 0.13), panel: deep(m, 0.31, 0.07), accent: a }), dark: (m, a) => ({ ground: deep(m, 0.31, 0.07), panel: atLightness(m, 0.84, 0.13), accent: a }) },
  pair: { name: 'Two colours of equal weight', native: () => 'light', light: (m, a, second) => ({ ground: atLightness(m, 0.9, 0.09), panel: second, accent: a }), dark: (m, a, second) => ({ ground: deep(m, 0.27, 0.065), panel: second, accent: a }) },
};
const METHODS = {
  golden: 'The accent sits a golden angle (137.5 degrees) from the main hue.',
  fibonacci: 'The accent sits 144 degrees from the main hue, at Fibonacci steps of saturation and brightness.',
  three: 'Three colours only, 60/30/10: one fills the page, one carries it, one points.',
  tonal: 'Shades and tints of one colour, their hue shifted the way pigment shifts, so they stay lively.',
};

function accentFor(main, method, rng) {
  const { h } = lchOf(main);
  if (method === 'golden') return { hex: printable(goldenAngle(main).accent), why: `${METHODS.golden} Its brightness is then lifted to 95 so it points. The lift is a choice, not part of the angle.` };
  if (method === 'fibonacci') return { hex: fibonacci(rgbToHsb(parseHex(main)).h).accent, why: METHODS.fibonacci };
  if (method === 'tonal') return { hex: lchOf(main).l > 0.6 ? atLightness(main, 0.5) : atLightness(main, 0.8), why: METHODS.tonal };
  const turn = rng.pick([180, 150, -150, 100, -100, 60, -60, GOLDEN_ANGLE * 2]);
  return { hex: vivid(h + turn, rng.next() < 0.75 ? 0 : 1), why: METHODS.three };
}

function build({ layout, method, main, accent, second, why, brand, names }) {
  const shape = LAYOUTS[layout], native = shape.native(main);
  const own = new Map(brand.map(hex => [hex.toUpperCase(), hex])), neutral = brand.filter(hex => !isColour(hex));
  // The client's colours, and the shades and tints worked out from them, count as theirs.
  const theirs = hex => brand.some(mine => distance(mine, hex) < 0.01 || (isColour(mine) && isColour(hex) && Math.abs(hueGap(lchOf(mine).h, lchOf(hex).h)) < 14));
  const themes = {}, looks = new Set();
  let problem = null;
  for (const mode of ['light', 'dark']) {
    const three = shape[mode](main, accent, second);
    // The client's own light neutral is used where white is wanted.
    if (three.ground === '#FFFFFF') three.ground = neutral.find(hex => lchOf(hex).l > 0.93) || three.ground;
    // For a client's brand only the theme they'll see first is judged on strength; for anything else, both.
    if (mode === native || !brand.length) problem ||= weakness(three);
    for (const look of tells(three, theirs)) if (look.theirs) looks.add(look.name); else problem ||= look.name;
    const words = Object.fromEntries(['ground', 'panel', 'accent'].map(role => [role, [...neutral].sort((a, b) => contrast(b, three[role]) - contrast(a, three[role]))[0]]));
    // A client's hex is handed back exactly as they wrote it.
    themes[mode] = Object.fromEntries(Object.entries(roles({ ...three, tone: main, words })).map(([role, hex]) => [role, own.get(hex.toUpperCase()) || hex]));
  }
  const pairs = Object.fromEntries(Object.entries(themes).map(([mode, theme]) => [mode, checks(theme)]));
  const added = brand.length ? [themes[native].accent, themes[native].panel].filter(hex => isColour(hex) && !own.has(hex.toUpperCase()) && Math.abs(hueGap(lchOf(hex).h, lchOf(main).h)) > 25) : [];
  return { layout, method, title: shape.name, native, themes, checks: pairs, shares: SHARES, main, source: names.get(main) || null, why, added, ownLooks: [...looks], problem };
}

function score(candidate, brand) {
  const theme = candidate.themes[candidate.native], [g, p, a] = ['ground', 'panel', 'accent'].map(role => lchOf(theme[role]));
  const steps = [g.l, p.l, a.l].sort((x, y) => x - y), inks = candidate.checks[candidate.native].filter(pair => pair.words.endsWith('-ink'));
  const parts = {
    steps: clamp(Math.min(steps[1] - steps[0], steps[2] - steps[1]) / 0.22), // still a palette in greyscale
    commitment: clamp((g.c * 0.6 + p.c * 0.3 + a.c * 0.1) / 0.11),
    pointing: clamp((distance(theme.accent, theme.ground) - 0.2) / 0.3),
    reading: clamp((Math.min(...inks.map(pair => pair.ratio)) - 4.5) / 6),
    brand: brand.length ? brand.filter(hex => Object.values(theme).includes(hex)).length / brand.length : 0.5,
  };
  return { total: parts.steps * 0.25 + parts.commitment * 0.25 + parts.pointing * 0.2 + parts.reading * 0.15 + parts.brand * 0.15, parts };
}
const REASONS = {
  steps: 'its three colours stay clearly apart even in black and white', commitment: 'it commits to colour over most of the page',
  pointing: 'the accent is the easiest to find', reading: 'its words are the easiest to read', brand: "it gives the client's own colours the most room",
};
function apart(a, b) {
  const x = a.themes[a.native], y = b.themes[b.native];
  return distance(x.ground, y.ground) * 0.5 + distance(x.panel, y.panel) * 0.35 + distance(x.accent, y.accent) * 0.25 + (a.layout === b.layout ? 0 : 0.06);
}

/**
 * brand: the client's own hexes, never changed. colours: [{ name, hex }] from a photo, a word or the
 * subject, which are only a place to begin.
 */
export function candidates({ brand = [], colours = [], seed = 1, count = 4 }) {
  const rng = random(seed), pool = [], rejected = {};
  const names = new Map(), mains = brand.filter(isColour), wheel = rng.between(0, 360);
  for (let i = 0; i < 160; i++) {
    let main, second, accent, why, method = rng.pick(Object.keys(METHODS));
    const layout = rng.pick(Object.keys(LAYOUTS));
    if (brand.length) {
      main = mains.length ? rng.pick(mains) : [...brand].sort((a, b) => lchOf(a).l - lchOf(b).l)[0];
      const others = mains.filter(hex => hex !== main);
      if (others.length) { accent = rng.pick(others); second = others.find(hex => hex !== accent) || main; why = "Every colour is the client's own."; method = 'three'; }
    } else if (colours.length) {
      const begin = rng.pick(colours), at = lchOf(begin.hex);
      // A colour from a photo is dulled by its light. Most of the time, give it back some strength and keep its hue.
      main = rng.next() < 0.4 || at.c < 0.03 ? begin.hex : printable(oklch(at.l, Math.max(at.c, maxChroma(at.l, at.h) * rng.between(0.7, 0.95)), at.h));
      names.set(main, begin.name);
      const others = colours.filter(item => isColour(item.hex) && Math.abs(hueGap(lchOf(item.hex).h, at.h)) > 35);
      if (others.length && rng.next() < 0.5) { const other = rng.pick(others), o = lchOf(other.hex); accent = printable(oklch(o.l, maxChroma(o.l, o.h) * 0.92, o.h)); why = `${METHODS.three} The accent comes from the ${other.name}.`; method = 'three'; }
    } else main = vivid(wheel + i * GOLDEN_ANGLE + rng.between(-8, 8), rng.next() < 0.6 ? 0 : 1, rng.between(0.75, 1));
    if (!accent) { const made = accentFor(main, method, rng); accent = made.hex; why = made.why; }
    if (!second) second = layout === 'pair' ? vivid(lchOf(main).h + rng.pick([GOLDEN_ANGLE * 2, 70, -70, 40, 160]), rng.next() < 0.5 ? 0 : 1) : main;
    const item = build({ layout, method, main, accent, second, why, brand, names });
    const begun = brand.length ? brand : colours.map(item => item.hex);
    const strayed = [accent, second].some(hex => orchid(hex) && !begun.some(mine => isColour(mine) && Math.abs(hueGap(lchOf(mine).h, lchOf(hex).h)) < 25)) && 'an orchid purple nobody asked for';
    const unreadable = Object.values(item.checks).flat().some(pair => !pair.ok) && 'words that cannot be read';
    const reason = unreadable || item.problem || strayed;
    if (reason) rejected[reason] = (rejected[reason] || 0) + 1; else pool.push({ ...item, ...score(item, brand) });
  }
  // Take from the better part of the pool, but always the one least like those already taken: four near-twins are no choice.
  // A deep ground with a pale panel wins on contrast every time. Judged only against others of its own
  // kind, each way of laying colour out gets its turn, and the picks don't settle into a house look.
  for (const layout of Object.keys(LAYOUTS)) {
    const same = pool.filter(item => item.layout === layout), usual = same.reduce((sum, item) => sum + item.total, 0) / same.length;
    const spread = Math.sqrt(same.reduce((sum, item) => sum + (item.total - usual) ** 2, 0) / same.length) || 1;
    for (const item of same) item.total = 0.6 + (0.12 * (item.total - usual)) / spread;
  }
  pool.sort((a, b) => b.total - a.total);
  const good = pool.slice(0, Math.max(count * 3, Math.ceil(pool.length * 0.6))), chosen = good.splice(Math.floor(rng.next() * Math.min(6, good.length)), 1);
  while (chosen.length < count && good.length) {
    const gap = item => Math.min(...chosen.map(other => apart(item, other)));
    const next = good.reduce((best, item) => (gap(item) + item.total * 0.12 > gap(best) + best.total * 0.12 ? item : best));
    if (gap(next) < 0.03) break;
    chosen.push(next); good.splice(good.indexOf(next), 1);
  }
  const list = chosen.map((item, index) => ({ id: String.fromCharCode(97 + index), ...item }));
  if (!list.length) return { seed, candidates: list, rejected, pick: null };
  const best = list.reduce((top, item) => (item.total > top.total ? item : top));
  const lead = key => best.parts[key] - list.reduce((sum, item) => sum + item.parts[key], 0) / list.length;
  const strongest = Object.keys(REASONS).filter(key => key !== 'brand' || brand.length).sort((a, b) => lead(b) - lead(a)).slice(0, 2).map(key => REASONS[key]);
  return { seed, candidates: list, rejected, pick: { id: best.id, why: `Of these, ${strongest.join(', and ')}.` } };
}
export const lookSays = name => RULES[name]?.says;
