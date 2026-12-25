// The palette command against over a thousand starts, judged from the finished colours with its own
// arithmetic: nothing here asks the code under test whether it did well.
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates } from '../live/palette/candidates.mjs';

const TOTAL = Number(process.env.PALETTE_RUNS || 1200);
const channels = hex => { const h = hex.replace('#', ''), full = h.length === 3 ? [...h].map(c => c + c).join('') : h; return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255); };
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = hex => { const [r, g, b] = channels(hex).map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function lab(hex) {
  const [r, g, b] = channels(hex).map(linear);
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const look = hex => { const [l, a, b] = lab(hex); return { l, c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 }; };
const apart = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
// Navy is a dark, quiet blue that leans a little towards violet. It isn't purple, so purple starts later there.
const navy = ({ l, c }) => l < 0.42 && c < 0.125, isViolet = (colour, least) => colour.c > least && colour.h >= (navy(colour) ? 276 : 268) && colour.h <= 327;
const purple = hex => isViolet(look(hex), 0.07);

// Every start is made from its number, so a failure can be run again by itself.
let state = 0; const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
const anyHex = () => `#${Array.from({ length: 3 }, () => Math.floor(next() * 256).toString(16).padStart(2, '0')).join('')}`;
const AWKWARD = [['#00B2A9'], ['#5C3A21'], ['#F7CAC9', '#92A8D1'], ['#fff'], ['#000'], ['#111', '#fff'], ['#808080'], ['#FFFF00'], ['#0000FF'], ['#E4002B', '#E5002C'], ['#777777', '#767676'], ['#F5F0E6', '#B5532A'], ['#0A0A0A', '#C6FF3D'], ['#7C3AED'], ['#7C3AED', '#fff'], ['#FDFDFD', '#FCFCFA'], ['#FFE4E1'], ['#000080', '#000090', '#0000A0'], ['#00B2A9', '#FF6F59'], ['#4179F6'], ['#4E7BE8'], ['#4B79F0'], ['#3E7CED'], ['#427CEB'], ['#1C2A5A'], ['#1B2A4A'], ['#14213D'], ['#1C2A5A', '#E4572E']];
const SUBJECTS = [['#C65D3B'], ['#23272B', '#A6432D'], ['#C81E3A', '#C06A3A'], ['#F0CDBE'], ['#8D7CC9'], ['#7FA594'], ['#E2A12C', '#4E5D6C'], ['#1C2A5A'], ['#1F2A50'], ['#14213D', '#F2C14E']];
function start(run) {
  state = run * 7919 + 17; next();
  if (run < AWKWARD.length * 10) return { brand: AWKWARD[run % AWKWARD.length], seed: 1 + Math.floor(run / AWKWARD.length) };
  // Ordinary blues, where the words on them sit right at the limit.
  if (run % 12 === 6) return { brand: [`#${[56 + next() * 32, 112 + next() * 24, 215 + next() * 40].map(v => Math.floor(v).toString(16).padStart(2, '0')).join('')}`], seed: Math.floor(next() * 1e9) };
  const kind = run % 6, seed = Math.floor(next() * 1e9);
  if (kind < 4) return { brand: Array.from({ length: [1, 1, 2, 3][kind] }, anyHex), seed };
  if (kind === 4) return { colours: SUBJECTS[run % SUBJECTS.length].map((hex, i) => ({ name: `thing ${i}`, hex })), seed };
  return { seed };
}
const faults = { none: [], missing: [], purple: [], unread: [], untrue: [], unnamed: [], apartFromIt: [], unsaid: [], warned: [], same: [] };
for (let run = 0; run < TOTAL; run++) {
  const input = start(run), { candidates: list, pick } = candidates(input), where = JSON.stringify(input), brand = input.brand || [], begun = [...brand, ...(input.colours || []).map(item => item.hex)];
  if (list.length < 2) faults.none.push(where);
  const strong = brand.filter(hex => look(hex).c > 0.045), mine = strong.length ? strong : brand;
  // At least one choice has every colour they gave, up to the three that fit. A white or a grey can be the words.
  const has = (item, hex) => { const first = item.themes[item.native]; return (look(hex).c > 0.045 ? ['ground', 'panel', 'accent'].map(role => first[role]) : Object.values(first)).includes(hex); };
  if (brand.length > 1 && !list.some(item => brand.filter(hex => has(item, hex)).length === Math.min(3, brand.length))) faults.apartFromIt.push(where);
  for (const item of list) {
    const left = brand.filter(hex => !has(item, hex));
    if (look(item.themes.light.ground).l - look(item.themes.dark.ground).l < 0.12) faults.same.push(`${where} ${item.id} ${item.themes.light.ground} ${item.themes.dark.ground}`);
    if (left.length !== item.unused.length || left.some(hex => !item.unused.includes(hex)) || Boolean(left.length) !== /leaves out your/.test(item.why)) faults.unsaid.push(`${where} ${item.id} leaves out ${left.join(' ') || 'nothing'}: ${item.why}`);
    if (item.ownLooks.includes('purple-indigo') && !brand.some(hex => isViolet(look(hex), 0.045))) faults.warned.push(`${where} ${item.id}`);
    const first = item.themes[item.native], main = ['ground', 'panel', 'accent'].map(role => first[role]), at = `${where} ${item.id}`;
    if (brand.length && !mine.some(hex => main.some(used => used === hex))) faults.missing.push(at);
    const purpleStart = begun.some(hex => { const { c, h } = look(hex); return c > 0.045 && h >= (navy(look(hex)) ? 276 : 268) && h <= 327; }); // a plum brand is a purple brand, a navy one isn't
    for (const theme of Object.values(item.themes)) {
      if (!purpleStart && Object.values(theme).some(purple)) faults.purple.push(at);
      if (!brand.length && purpleStart && purple(theme.accent) && look(theme.ground).c < 0.06) faults.purple.push(at);
      for (const [words, on, needs] of [['ground-ink', 'ground', 4.5], ['ground-quiet', 'ground', 4.5], ['link', 'ground', 4.5], ['panel-ink', 'panel', 4.5], ['panel-quiet', 'panel', 4.5], ['panel-link', 'panel', 4.5], ['accent-ink', 'accent', 4.5], ['edge', 'ground', 3], ['panel-edge', 'panel', 3]]) if (contrast(theme[words], theme[on]) < needs) faults.unread.push(`${at} ${words}`);
    }
    // Anything strongly coloured that isn't close to a colour they gave has to be named as added.
    if (begun.length) for (const hex of main) if (look(hex).c > 0.06 && begun.every(own => { const gap = Math.abs(((look(own).h - look(hex).h + 540) % 360) - 180); return look(own).c < 0.045 || gap > 32; }) && !item.added.includes(hex)) faults.unnamed.push(`${at} ${hex}`);
    if (/neighbour/.test(item.why)) { const from = look(first.panel).c > look(first.ground).c ? first.panel : first.ground, gap = Math.abs(((look(from).h - look(first.accent).h + 540) % 360) - 180); if (gap > 50) faults.untrue.push(`${at} neighbours ${Math.round(gap)} degrees apart: ${from} ${first.accent}`); }
    if (/every colour is your own/i.test(item.why) && main.some(hex => !brand.includes(hex))) faults.untrue.push(`${at} ${item.why}`);
  }
  // Each reason for the pick is measured again here, against every other palette on the page.
  const measure = {
    'black and white': item => { const l = ['ground', 'panel', 'accent'].map(role => look(item.themes[item.native][role]).l).sort((a, b) => a - b); return Math.min(l[1] - l[0], l[2] - l[1]); },
    'strongest colour': item => { const [g, p, a] = ['ground', 'panel', 'accent'].map(role => look(item.themes[item.native][role]).c); return g * 0.6 + p * 0.3 + a * 0.1; },
    'accent stands out': item => apart(item.themes[item.native].accent, item.themes[item.native].ground),
    'easiest to read': item => Math.min(...['ground', 'panel', 'accent'].map(role => contrast(item.themes[item.native][`${role}-ink`], item.themes[item.native][role]))),
    'most room': item => [['ground', 60], ['panel', 30], ['accent', 10]].reduce((sum, [role, share]) => sum + (brand.includes(item.themes[item.native][role]) ? share : 0), 0),
  };
  if (!pick) continue;
  const chosen = list.find(item => item.id === pick.id); let claims = 0;
  for (const [words, value] of Object.entries(measure)) if (pick.why.includes(words)) { claims += 1; if (list.some(item => item !== chosen && value(item) >= value(chosen))) faults.untrue.push(`${where} "${words}"`); }
  if (!claims && !/by eye/.test(pick.why)) faults.untrue.push(`${where} says nothing that can be measured: ${pick.why}`);
}
const report = name => assert.equal(faults[name].length, 0, `${faults[name].length} of ${TOTAL} starts, such as:\n${faults[name].slice(0, 5).join('\n')}`);
test(`${TOTAL} starts: every one gets a real choice`, () => report('none'));
test("the client's own colour is the ground, the panel or the accent of every option they see first", () => report('missing'));
test('no purple or indigo in any role, in light or dark, unless they brought it', () => report('purple'));
test('every word reads', () => report('unread'));
test('a colour nobody gave is named as added', () => report('unnamed'));
test('every reason given is true', () => report('untrue'));
test('one of the choices has all the colours they gave, together', () => report('apartFromIt'));
test('a choice that leaves one of their colours out says so', () => report('unsaid'));
test('nobody is told their navy is a purple that AI sites use', () => report('warned'));
test('the light version is lighter than the dark one', () => report('same'));
