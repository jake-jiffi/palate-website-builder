// Builds many palettes, throws out the ones that fail, and keeps a few that differ. Every candidate
// is three colours at 60/30/10 with words on them: ground (60), panel (30), accent (10).
import { lchOf, oklch, maxChroma, contrast, distance, random, hueGap, rgbToHsb, parseHex, clamp } from './colour.mjs';
import { goldenAngle, fibonacci, atLightness, GOLDEN_ANGLE } from './methods.mjs';
import { tells, isPurple, bringsPurple, RULES } from './tells.mjs';
import { nameOf } from './names.mjs';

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

/**
 * Why these three colours don't work together, or null. `ease` relaxes it, one step at a time, for a
 * client whose real colours are close to each other: they still need a palette, so the accent and the
 * tints do the separating.
 */
function weakness({ ground, panel, accent }, ease = 0, own = () => false) {
  if (ease > 2) return null;
  const [g, p, a] = [ground, panel, accent].map(lchOf), soft = [1, 0.7, 0.4][ease];
  if (distance(accent, ground) < 0.2 * soft || distance(accent, panel) < 0.13 * soft) return 'the accent disappears';
  if (distance(ground, panel) < 0.12 * soft) return 'the ground and the panel look the same';
  // Two of the client's own colours are never told they buzz. That is what their brand looks like.
  if (!ease) for (const [x, y, one, two] of [[g, p, ground, panel], [g, a, ground, accent], [p, a, panel, accent]]) if (!(own(one) && own(two)) && x.c > 0.13 && y.c > 0.13 && Math.abs(x.l - y.l) < 0.09 && Math.abs(hueGap(x.h, y.h)) > 60) return 'two strong colours buzz against each other';
  if (Math.max(g.c, p.c, a.c) < (ease ? 0.04 : 0.08)) return 'nothing in it is a colour';
  return null;
}
// Rotating a hue lands on orchid far more often than a person would choose it. It has to come from the start.
const orchid = hex => { const { c, h } = lchOf(hex); return c > 0.1 && h > 288 && h < 343; };

// The ways three colours can share a page. Each takes a main colour, an accent and sometimes a second
// colour, and says who gets the room. `native` is the theme the idea was made for.
const LAYOUTS = {
  flood: { name: 'One colour fills the page', native: main => (lchOf(main).l < 0.62 ? 'dark' : 'light'), light: (m, a) => (lchOf(m).l < 0.62 ? { ground: pale(m, 0.05, 0.93), panel: m, accent: a } : { ground: m, panel: deep(m, 0.27), accent: a }), dark: (m, a) => (lchOf(m).l < 0.62 ? { ground: m, panel: pale(m, 0.03, 0.965), accent: a } : { ground: deep(m, 0.27, 0.06), panel: m, accent: a }) },
  tinted: { name: 'Pale paper that is clearly a colour', native: () => 'light', light: (m, a) => ({ ground: pale(m, 0.045, 0.945), panel: m, accent: a }), dark: (m, a) => ({ ground: deep(m, 0.25, 0.055), panel: m, accent: a }) },
  white: { name: 'White, with a great deal of one colour', native: () => 'light', light: (m, a) => ({ ground: '#FFFFFF', panel: m, accent: a }), dark: (m, a) => ({ ground: deep(m, 0.24, 0.05), panel: m, accent: a }) },
  night: { name: 'Deep colour instead of black', native: () => 'dark', light: (m, a) => ({ ground: pale(m, 0.04, 0.94), panel: deep(m, 0.3, 0.07), accent: a }), dark: (m, a) => ({ ground: deep(m, 0.29, 0.07), panel: pale(m, 0.05, 0.9), accent: a }) },
  tonal: { name: 'One hue, from pale to deep', native: () => 'light', light: (m, a) => ({ ground: atLightness(m, 0.84, 0.13), panel: deep(m, 0.31, 0.07), accent: a }), dark: (m, a) => ({ ground: deep(m, 0.31, 0.07), panel: atLightness(m, 0.84, 0.13), accent: a }) },
  pair: { name: 'Two colours of equal weight', native: () => 'light', light: (m, a, second) => ({ ground: atLightness(m, 0.9, 0.09), panel: second, accent: a }), dark: (m, a, second) => ({ ground: deep(m, 0.27, 0.065), panel: second, accent: a }) },
};
const METHODS = {
  golden: 'The accent is a golden angle (137.5 degrees) back round the wheel from the main hue. Its brightness is then lifted to 95 so it points: a choice, not part of the angle.',
  fibonacci: 'The accent is 144 degrees on from the main hue, at Fibonacci steps of saturation and brightness.',
  three: 'Three colours, 60/30/10, with the accent picked from the places on the wheel that set off the main hue.',
  tonal: 'The accent is a shade or tint of the main colour, its hue shifted the way pigment shifts.',
};
function accentFor(main, method, rng) {
  const { h } = lchOf(main);
  if (method === 'golden') return printable(goldenAngle(main).accent);
  if (method === 'fibonacci') return fibonacci(rgbToHsb(parseHex(main)).h).accent;
  if (method === 'tonal') return lchOf(main).l > 0.6 ? atLightness(main, 0.5) : atLightness(main, 0.8);
  return vivid(h + rng.pick([180, 150, -150, 100, -100, 60, -60, GOLDEN_ANGLE * 2]), rng.next() < 0.75 ? 0 : 1);
}
const MAIN = ['ground', 'panel', 'accent'];
const isNear = (hex, start) => start.some(own => isColour(own) && Math.abs(hueGap(lchOf(own).h, lchOf(hex).h)) < 28);

/** What is true of the finished palette, in words for somebody who has never made a website. */
function describe({ three, main, start, brand, source, added, unused }) {
  const does = { ground: 'fills the page', panel: 'takes about a third of the page', accent: 'does the pointing' }, said = [];
  if (brand.length) {
    const own = MAIN.filter(role => brand.includes(three[role]));
    if (own.length === 3) return 'Every colour is your own.';
    said.push(`Your ${own.map(role => `${nameOf(three[role])} ${does[role]}`).join(', and your ')}.`);
    // Two colours can share a name, and codes mean nothing to the person reading.
    const called = hex => { const same = brand.filter(one => nameOf(one) === nameOf(hex)); return same.length > 1 ? `${['first', 'second', 'third'][same.indexOf(hex)] || 'other'} ${nameOf(hex)}` : nameOf(hex); };
    if (unused.length) said.push(`It leaves out your ${unused.map(called).join(' and your ')}.`);
    if (!added.length && MAIN.every(role => brand.includes(three[role]) || isColour(three[role]))) said.push(`The rest ${MAIN.length - own.length > 1 ? 'are lighter and darker versions' : 'is a lighter or darker version'} of your own ${brand.length > 1 ? 'colours' : 'colour'}.`);
  } else if (source && isNear(three.ground, [main]) | isNear(three.panel, [main])) said.push(`It starts from the ${source}.`);
  const from = lchOf(three.panel).c > lchOf(three.ground).c ? three.panel : three.ground, gap = Math.abs(hueGap(lchOf(from).h, lchOf(three.accent).h));
  if (isColour(from) && isColour(three.accent)) said.push(gap > 150 ? `The accent is nearly opposite the ${nameOf(from)} on the colour wheel.` : gap > 80 ? `The accent is a long way round the colour wheel from the ${nameOf(from)}.` : gap > 45 ? `The accent is some way round the colour wheel from the ${nameOf(from)}.` : gap > 28 ? `The accent is a neighbour of the ${nameOf(from)} on the colour wheel.` : `The accent is the same kind of colour as the ${nameOf(from)}, lighter or darker.`);
  return said.join(' ') || `Nearly all of it is quiet, and the ${nameOf(three.accent)} does the pointing.`;
}

function build({ layout, method, main, accent, second, brand, start, source, ease, given = null }) {
  const shape = LAYOUTS[layout], native = given ? (lchOf(given.ground).l < 0.62 ? 'dark' : 'light') : shape.native(main), own = new Map(brand.map(hex => [hex.toUpperCase(), hex])), neutral = brand.filter(hex => !isColour(hex));
  const strong = brand.filter(isColour), mine = strong.length ? strong : brand, purple = start.some(bringsPurple);
  // A tint of a blue can slide into purple by itself. Hold it on the blue side, or the pink one. With a blue to
  // begin from it always goes back to blue, and even a hint of lilac in the paper is held.
  const blue = isColour(main) && lchOf(main).h > 225 && lchOf(main).h < 285;
  const hold = hex => { if (purple || own.has(hex.toUpperCase())) return hex; const { l, c, h } = lchOf(hex); if (!isPurple(hex) && !(blue && c > 0.012 && h > 276 && h < 327)) return hex; return oklch(l, c, blue || h < 300 ? 258 : 338); };
  // The client's colours, and the shades and tints worked out from them, count as theirs.
  const theirs = hex => brand.some(one => distance(one, hex) < 0.01 || (isColour(one) && isColour(hex) && Math.abs(hueGap(lchOf(one).h, lchOf(hex).h)) < 14));
  const threes = {}, looks = new Set();
  for (const mode of ['light', 'dark']) {
    const three = !given ? shape[mode](main, accent, second) : mode === native ? { ...given } : { ...given, ground: mode === 'dark' ? deep(given.ground, 0.27, 0.05) : pale(given.ground, 0.04, 0.945) };
    // The client's own light neutral is used where white is wanted.
    if (three.ground === '#FFFFFF') three.ground = neutral.find(hex => lchOf(hex).l > 0.93) || three.ground;
    for (const role of ['ground', 'panel']) three[role] = hold(three[role]);
    // A shade of the client's colour is not the client's colour. If the real one isn't in the three, it
    // takes the place of whichever of them is closest to it. A dark colour can't be the paper of the light one.
    if (brand.length && !MAIN.some(role => mine.some(hex => hex.toUpperCase() === three[role].toUpperCase()))) {
      const swaps = MAIN.flatMap(role => mine.map(hex => ({ role, hex, gap: distance(hex, three[role]) + (role === 'ground' && (lchOf(hex).l < 0.62) !== (mode === 'dark') ? 9 : 0) }))).sort((a, b) => a.gap - b.gap);
      three[swaps[0].role] = swaps[0].hex;
    }
    // For a client's brand only the theme they'll see first is judged on strength; for anything else, both.
    const weak = (mode === native || !brand.length) && weakness(three, ease, hex => own.has(hex.toUpperCase())); if (weak) return { problem: weak };
    for (const look of tells(three, theirs)) if (look.theirs) looks.add(look.name); else return { problem: look.name };
    threes[mode] = Object.fromEntries(MAIN.map(role => [role, own.get(three[role].toUpperCase()) || three[role]]));
  }
  const themes = {};
  for (const mode of ['light', 'dark']) {
    const three = threes[mode], words = Object.fromEntries(MAIN.map(role => [role, [...neutral].sort((a, b) => contrast(b, three[role]) - contrast(a, three[role]))[0]]));
    // A client's hex is handed back exactly as they wrote it.
    themes[mode] = Object.fromEntries(Object.entries(roles({ ...three, tone: main, words })).map(([role, hex]) => [role, own.get(hex.toUpperCase()) || (MAIN.includes(role) ? hex : hold(hex))]));
    // Moving a tint off purple changes how it reads, by a hair or by enough. Whatever no longer reads falls back.
    for (const { words: role, on, needs, ok } of checks(themes[mode])) if (!ok) themes[mode][role] = [themes[mode][`${on}-ink`], '#FFFFFF', '#000000'].find(hex => contrast(hex, three[on]) >= needs) || themes[mode][role];
    if (!purple && Object.values(themes[mode]).some(hex => isPurple(hex) && !own.has(hex.toUpperCase()))) return { problem: 'purple-indigo' };
  }
  const pairs = Object.fromEntries(Object.entries(themes).map(([mode, theme]) => [mode, checks(theme)]));
  if (Object.values(pairs).flat().some(pair => !pair.ok)) return { problem: 'words that cannot be read' };
  const three = threes[native], added = start.length ? [...new Set(MAIN.map(role => three[role]))].filter(hex => isColour(hex) && !own.has(hex.toUpperCase()) && !isNear(hex, start)) : [];
  // Rotating a hue lands on orchid far more often than a person would choose it. It has to come from them.
  if (MAIN.some(role => orchid(three[role]) && !own.has(three[role].toUpperCase()) && !isNear(three[role], start))) return { problem: 'an orchid purple nobody asked for' };
  // Left out: a colour of theirs that isn't one of the three. A white, a black or a grey counts if it's the words.
  const unused = brand.filter(hex => !(isColour(hex) ? MAIN.map(role => three[role]) : Object.values(themes[native])).includes(hex));
  return { layout, method, title: given ? 'Your own colours, side by side' : shape.name, native, themes, checks: pairs, shares: SHARES, main, source: source || null, why: describe({ three, main, start, brand, source, added, unused }), how: three.accent.toUpperCase() === accent.toUpperCase() && !own.has(accent.toUpperCase()) ? METHODS[method] : null, added, unused, ownLooks: [...looks], problem: null };
}

/** Plain measurements of the theme people see first. The pick and its reasons both come from these. */
function measure(candidate, brand) {
  const theme = candidate.themes[candidate.native], [g, p, a] = MAIN.map(role => lchOf(theme[role])), steps = [g.l, p.l, a.l].sort((x, y) => x - y);
  return {
    steps: Math.min(steps[1] - steps[0], steps[2] - steps[1]), // still a palette in greyscale
    commitment: g.c * 0.6 + p.c * 0.3 + a.c * 0.1,
    pointing: distance(theme.accent, theme.ground),
    reading: Math.min(...MAIN.map(role => contrast(theme[`${role}-ink`], theme[role]))),
    brand: MAIN.reduce((sum, role) => sum + (brand.includes(theme[role]) ? SHARES[role] : 0), 0),
  };
}
function score(candidate, brand) {
  const real = measure(candidate, brand);
  const total = clamp(real.steps / 0.22) * 0.25 + clamp(real.commitment / 0.11) * 0.25 + clamp((real.pointing - 0.2) / 0.3) * 0.2 + clamp((real.reading - 4.5) / 6) * 0.15 + (brand.length ? real.brand / 100 : 0.5) * 0.15;
  return { total, real };
}
// Said only when it is true: this palette measures higher on it than every other one on the page.
const REASONS = {
  brand: ["it gives your own colours the most room", 1], steps: ['its three colours stay furthest apart in black and white', 0.01], commitment: ['it uses the strongest colour over the page', 0.004],
  pointing: ['the accent stands out most', 0.01], reading: ['its words are the easiest to read', 0.1],
};
function reasonsFor(best, list, brand) {
  const holds = Object.entries(REASONS).filter(([key, [, by]]) => (key !== 'brand' || brand.length) && list.every(item => item === best || best.real[key] > item.real[key] + by)).map(([, [words]]) => words);
  return list.length > 1 && holds.length ? `Of these, ${holds.slice(0, 2).join(', and ')}.` : 'Nothing measured separates it clearly from the others, so choose by eye.';
}
function apart(a, b) {
  const x = a.themes[a.native], y = b.themes[b.native];
  return distance(x.ground, y.ground) * 0.5 + distance(x.panel, y.panel) * 0.35 + distance(x.accent, y.accent) * 0.25 + (a.layout === b.layout ? 0 : 0.06);
}

/**
 * Every way of putting two or three of the client's colours in the same palette. Whatever is still
 * missing is a tint, a shade, white, or an accent worked out from one of them. The strictest tests that
 * leave anything standing are the ones used, and colours too alike to pass any of them still get one.
 */
function together(brand, start, rng) {
  const three = brand.slice(0, 3), orders = three.length === 3 ? [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(order => Object.fromEntries(order.map((at, i) => [MAIN[i], three[at]])))
    : MAIN.flatMap(gap => { const [x, y] = MAIN.filter(role => role !== gap), [a, b] = three; return [[a, b], [b, a]].flatMap(([one, two]) => [a, b].flatMap(from => [
      '#FFFFFF', pale(from, 0.03, 0.965), pale(from, 0.045, 0.945), deep(from, 0.27), atLightness(from, 0.84, 0.13), atLightness(from, 0.5), ...(gap === 'accent' ? Object.keys(METHODS).filter(method => method !== 'tonal').map(method => accentFor(from, method, rng)) : []),
    ]).map(hex => ({ [x]: one, [y]: two, [gap]: hex }))); });
  const seen = new Set(), unique = orders.filter(item => { const key = MAIN.map(role => item[role]).join(); return !seen.has(key) && seen.add(key); });
  for (let ease = 0; ease < 4; ease++) {
    const good = unique.map(given => build({ layout: 'pair', method: 'three', main: three.find(isColour) || three[0], accent: given.accent, brand, start, ease, given })).filter(item => !item.problem && three.every(hex => !item.unused.includes(hex)));
    if (good.length) return good.map(item => ({ ...item, ...score(item, brand) }));
  }
  return [];
}

/**
 * brand: the client's own hexes, never changed. colours: [{ name, hex }] from a photo, a word or the
 * subject, which are only a place to begin.
 */
export function candidates({ brand = [], colours = [], seed = 1, count = 4 }) {
  const rng = random(seed), pool = [], rejected = {}, start = brand.length ? brand : colours.map(item => item.hex);
  const mains = brand.filter(isColour), wheel = rng.between(0, 360);
  // Real brand colours can sit too close together to make a palette the first way. They get easier tests,
  // never a refusal. The looks we don't make and words that can't be read are not eased.
  for (let ease = 0; ease < 3 && pool.length < count * 3; ease++) for (let i = 0; i < 160; i++) {
    let main, second, accent, source, method = rng.pick(Object.keys(METHODS));
    const layout = rng.pick(Object.keys(LAYOUTS));
    if (brand.length) {
      main = mains.length ? rng.pick(mains) : rng.pick(brand);
      const others = mains.filter(hex => hex !== main), way = rng.next();
      if (others.length) {
        second = rng.pick(others);
        if (way < 0.6) accent = others.find(hex => hex !== second) || second;
        else if (way < 0.8) { method = 'tonal'; accent = atLightness(rng.pick(mains), rng.pick([0.28, 0.42, 0.8, 0.92])); }
      }
    } else if (colours.length) {
      const begin = rng.pick(colours), at = lchOf(begin.hex);
      // A colour from a photo is dulled by its light. Most of the time, give it back some strength and keep its hue.
      main = rng.next() < 0.4 || at.c < 0.03 ? begin.hex : printable(oklch(at.l, Math.max(at.c, maxChroma(at.l, at.h) * rng.between(0.7, 0.95)), at.h));
      source = begin.name;
      const others = colours.filter(item => isColour(item.hex) && Math.abs(hueGap(lchOf(item.hex).h, at.h)) > 35);
      if (others.length && rng.next() < 0.5) { const o = lchOf(rng.pick(others).hex); accent = printable(oklch(o.l, maxChroma(o.l, o.h) * 0.92, o.h)); method = 'three'; }
    } else main = vivid(wheel + i * GOLDEN_ANGLE + rng.between(-8, 8), rng.next() < 0.6 ? 0 : 1, rng.between(0.75, 1));
    accent ||= accentFor(main, method, rng);
    second ||= layout === 'pair' ? vivid(lchOf(main).h + rng.pick([GOLDEN_ANGLE * 2, 70, -70, 40, 160]), rng.next() < 0.5 ? 0 : 1) : main;
    const item = build({ layout, method, main, accent, second, brand, start, source, ease });
    if (item.problem) rejected[item.problem] = (rejected[item.problem] || 0) + 1; else pool.push({ ...item, ...score(item, brand) });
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
  // However the picks fell, one of them has all the client's colours in it.
  const fits = Math.min(3, brand.length), whole = item => brand.length - item.unused.length >= fits;
  if (brand.length > 1 && !chosen.some(whole)) {
    const others = chosen.slice(0, count - 1), full = together(brand, start, rng).sort((a, b) => b.total - a.total), gap = item => Math.min(1, ...others.map(other => apart(item, other)));
    const best = full.slice(0, Math.max(3, Math.ceil(full.length / 3))).reduce((top, item) => (!top || gap(item) > gap(top) ? item : top), null);
    if (best) chosen.splice(0, chosen.length, ...others, { ...best, total: Math.min(best.total, 0.6) });
  }
  const list = chosen.map((item, index) => ({ id: String.fromCharCode(97 + index), ...item }));
  if (!list.length) return { seed, candidates: list, rejected, pick: null };
  const best = list.reduce((top, item) => (item.total > top.total ? item : top));
  return { seed, candidates: list, rejected, pick: { id: best.id, why: reasonsFor(best, list, brand) } };
}
export const lookSays = name => RULES[name]?.says;
