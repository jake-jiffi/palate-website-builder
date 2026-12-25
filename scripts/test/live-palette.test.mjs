import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execute } from '../live/cli.mjs';
import { contrast, lchOf, oklch, hsb, distance, hueGap, parseHex } from '../live/palette/colour.mjs';
import { goldenAngle, fibonacci, shade, tint, atLightness } from '../live/palette/methods.mjs';
import { candidates, checks, roles } from '../live/palette/candidates.mjs';
import { tells } from '../live/palette/tells.mjs';
import { mainColours } from '../live/palette/photo.mjs';
import { lookup } from '../live/palette/words.mjs';

const three = item => ['ground', 'panel', 'accent'].map(role => item.themes[item.native][role]);
const starts = [{}, { brand: ['#00B2A9'] }, { brand: ['#E4002B', '#FFD400', '#1b1b1b', '#fafafa'] }, { brand: ['#111', '#fff'] }, { brand: ['#7C3AED', '#fff'] }, { colours: [{ name: 'brick', hex: '#A6432D' }, { name: 'rain', hex: '#6F8797' }] }, { colours: [{ name: 'grey', hex: '#8A8780' }] }];
async function site(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-palette-'))), project = path.join(root, 'site');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await execute({ command: 'init', project, expect: '0', op: 'init' });
  return { project, run: input => { const file = path.join(root, 'in.json'); fs.writeFileSync(file, JSON.stringify(input)); return execute({ command: 'palette', project, input: file }); } };
}

test('the golden angle gives the worked example to the hex, with the lift as its own step', () => {
  const made = goldenAngle('#00B2A9');
  assert.equal(made.accent, '#F29F00');
  assert.equal(made.dark, '#004541');
  assert.equal(made.rotated, '#B27500', 'the rotation alone keeps the main colour\'s brightness');
  assert.ok(lchOf(made.rotated).l < lchOf(made.accent).l - 0.1, 'and is a dull ochre without the lift');
});
test('the Fibonacci palette is S55 B89, S89 B55, S5 B100 and hue plus 144', () => {
  assert.deepEqual(fibonacci(0), { primary: '#E36666', text: '#8C0F0F', background: '#FFF2F2', accent: '#66E398' });
  assert.equal(fibonacci(200).accent, hsb(344, 55, 89));
});
test('shades lean to red, green or blue and tints to yellow, cyan or magenta', () => {
  const hue = hex => { const [r, g, b] = parseHex(hex), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; return ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360; };
  const orange = hsb(35, 90, 85);
  assert.ok(hue(shade(orange, 0.5)) < 33, 'orange darkens towards red');
  assert.ok(hue(tint(orange, 0.5)) > 37, 'orange lightens towards yellow');
  for (const target of [0.2, 0.5, 0.9]) assert.ok(Math.abs(lchOf(atLightness('#00B2A9', target)).l - target) < 0.01, `lands on lightness ${target}`);
});
test('OKLCH and contrast agree with published values', () => {
  const red = lchOf('#FF0000');
  assert.ok(Math.abs(red.l - 0.62796) < 0.0005 && Math.abs(red.c - 0.25768) < 0.0005 && Math.abs(red.h - 29.234) < 0.05);
  assert.equal(contrast('#000', '#fff'), 21);
  assert.equal(contrast('#777777', '#FFFFFF').toFixed(2), '4.48');
  const squeezed = lchOf(oklch(0.7, 0.4, 150));
  assert.ok(Math.abs(squeezed.l - 0.7) < 0.01 && Math.abs(hueGap(squeezed.h, 150)) < 2, 'an impossible colour gives up strength, not hue or lightness');
});
test('every word on every colour reads, in light and dark, from every kind of start', () => {
  for (const start of starts) for (let seed = 1; seed <= 8; seed++) for (const item of candidates({ ...start, seed }).candidates) for (const mode of ['light', 'dark']) {
    const theme = item.themes[mode];
    for (const [words, on, needs] of [['ground-ink', 'ground', 4.5], ['ground-quiet', 'ground', 4.5], ['link', 'ground', 4.5], ['panel-ink', 'panel', 4.5], ['panel-quiet', 'panel', 4.5], ['panel-link', 'panel', 4.5], ['accent-ink', 'accent', 4.5], ['edge', 'ground', 3], ['panel-edge', 'panel', 3], ['focus', 'ground', 3]]) assert.ok(contrast(theme[words], theme[on]) >= needs, `${words} on ${on}, ${mode}, seed ${seed}: ${theme[words]} on ${theme[on]}`);
  }
  assert.equal(checks({ ...roles({ ground: '#FFFFFF', panel: '#00B2A9', accent: '#F29F00' }), 'ground-ink': '#BBBBBB' }).find(pair => pair.words === 'ground-ink').ok, false, 'a pair that does not read is caught');
});
test("a client's colours are used exactly as written and never improved", () => {
  for (const brand of [['#00B2A9'], ['#e4002b', '#FFD400'], ['#7C3AED', '#fff'], ['#F5F0E6', '#B5532A']]) for (let seed = 1; seed <= 8; seed++) {
    const { candidates: list } = candidates({ brand, seed });
    assert.ok(list.length > 1, `${brand} gives a choice`);
    let used = 0;
    for (const item of list) {
      const all = new Set(Object.values(item.themes).flatMap(theme => Object.values(theme)));
      for (const hex of all) for (const mine of brand) if (hex.toUpperCase() !== mine.toUpperCase()) assert.ok(distance(hex, mine) > 0.0005, `${hex} is a near copy of ${mine}`);
      if (brand.some(mine => all.has(mine))) used += 1;
    }
    assert.ok(used >= 1);
  }
});
test('a colour that is not the client\'s is always named as added', () => {
  for (let seed = 1; seed <= 25; seed++) for (const item of candidates({ brand: ['#00B2A9'], seed }).candidates) {
    const strange = three(item).filter(hex => lchOf(hex).c > 0.045 && Math.abs(hueGap(lchOf(hex).h, lchOf('#00B2A9').h)) > 30);
    for (const hex of strange) assert.ok(item.added.includes(hex), `${hex} was added without saying so`);
  }
});
test('the looks AI falls into are recognised', () => {
  const names = colours => tells(colours).map(look => look.name);
  assert.deepEqual(names({ ground: '#FFFFFF', panel: '#6366F1', accent: '#EC4899' }), ['purple-indigo']);
  assert.deepEqual(names({ ground: '#0B1020', panel: '#8B5CF6', accent: '#3B82F6' }), ['purple-indigo']);
  assert.deepEqual(names({ ground: '#FAF7F2', panel: '#2B2B2B', accent: '#B5532A' }), ['cream-rust']);
  assert.deepEqual(names({ ground: '#F5F0E6', panel: '#1F3D2B', accent: '#C2410C' }), ['cream-rust']);
  assert.deepEqual(names({ ground: '#0A0A0A', panel: '#171717', accent: '#C6FF3D' }), ['black-neon']);
  assert.deepEqual(names({ ground: '#0E5A54', panel: '#F5EFE0', accent: '#F28C28' }), [], 'deep teal with cream and orange is a real choice');
  assert.deepEqual(names({ ground: '#E4002B', panel: '#FFFFFF', accent: '#FFD400' }), []);
});
test('no start but a client\'s own brand ever lands on one of those looks', () => {
  for (const start of starts.filter(item => !item.brand)) for (let seed = 1; seed <= 20; seed++) for (const item of candidates({ ...start, seed }).candidates) for (const mode of ['light', 'dark']) assert.deepEqual(tells(item.themes[mode]), [], `seed ${seed} ${mode}: ${Object.values(item.themes[mode]).slice(0, 7)}`);
  for (let seed = 1; seed <= 12; seed++) for (const item of candidates({ brand: ['#111', '#fff'], seed }).candidates) assert.deepEqual(item.ownLooks, [], 'black and white is not a licence for purple');
  assert.ok(Array.from({ length: 10 }, (_, seed) => candidates({ brand: ['#7C3AED', '#fff'], seed })).some(result => result.candidates.some(item => item.ownLooks.includes('purple-indigo'))), "a purple brand keeps its purple, and it's said out loud");
});
test('the same start gives different good answers, and a seed repeats one', () => {
  assert.deepEqual(candidates({ seed: 7 }), candidates({ seed: 7 }));
  const hues = new Set(), layouts = new Set(), firsts = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const { candidates: list } = candidates({ seed });
    assert.equal(list.length, 4);
    for (const item of list) { layouts.add(item.layout); const lead = three(item).slice(0, 2).map(lchOf).sort((a, b) => b.c - a.c)[0]; hues.add(Math.floor(lead.h / 30)); }
    firsts.add(three(list[0]).join());
    for (const a of list) for (const b of list) if (a !== b) assert.ok(three(a).some((hex, index) => distance(hex, three(b)[index]) > 0.08), `seed ${seed}: two candidates look the same`);
  }
  assert.ok(hues.size >= 9, `${hues.size} of 12 parts of the wheel`);
  assert.ok(layouts.size >= 5 && firsts.size >= 38);
  const brand = new Set(Array.from({ length: 12 }, (_, seed) => candidates({ brand: ['#00B2A9'], seed }).candidates.map(item => three(item).join()).join('|')));
  assert.ok(brand.size >= 10, 'one brand colour still has many good answers');
});
test('a photo gives its real colours, small bright ones included', () => {
  const sky = Array(700).fill([120, 150, 170]), wall = Array(280).fill([200, 190, 175]), poppy = Array(20).fill([215, 45, 30]);
  const found = mainColours([...sky, ...wall, ...poppy]).map(item => item.hex);
  assert.ok(distance(found[0], '#D72D1E') < 0.03, `the poppy leads, not ${found[0]}`);
  assert.ok(found.some(hex => distance(hex, '#7896AA') < 0.03));
  assert.equal(mainColours([[10, 20, 30]]).length, 1);
});
test('words are real things, and an unknown one is said to be unknown', async t => {
  assert.deepEqual(lookup('Wet bricks and Cherries').map(item => item.name), ['brick', 'cherry']);
  assert.deepEqual(lookup('constructor synergy'), []);
  const { run } = await site(t);
  assert.match((await run({ word: 'synergy' })).notes[0], /don't know what colour/);
  assert.deepEqual((await run({ word: 'waratah' })).notes, []);
});
test('the command writes a page to choose from and a stylesheet per palette', async t => {
  const { project, run } = await site(t);
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), ...[['IHDR', Buffer.from('00000004000000040802000000', 'hex')], ['IDAT', zlib.deflateSync(Buffer.concat(Array(4).fill(Buffer.concat([Buffer.from([0]), Buffer.from('d72d1e'.repeat(4), 'hex')]))))], ['IEND', Buffer.alloc(0)]].map(([type, data]) => { const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(data.length); sum.writeUInt32BE(zlib.crc32(body)); return Buffer.concat([size, body, sum]); })]);
  fs.writeFileSync(path.join(project, 'cut.png'), png);
  const result = await run({ name: '<script>alert(1)</script>', brand: ['#00B2A9'], object: 'cut.png', seed: 3 });
  const html = fs.readFileSync(path.join(project, result.page), 'utf8');
  assert.ok(!html.includes('<script'), 'a name is text, never code');
  assert.doesNotMatch(html.replace(/<style[\s\S]*?<\/style>/g, ''), /fibonacci|degrees|saturation|golden|60\/30|hue\b/i, 'the page talks to someone who has never made a website');
  assert.ok(!/#[0-9a-f]{6}/i.test(html.replace(/<style[\s\S]*?<\/style>|style="[^"]*"|<svg[\s\S]*?<\/svg>/g, '')), 'no codes shown to the person');
  for (const item of result.candidates) {
    const css = fs.readFileSync(path.join(project, item.css), 'utf8');
    for (const [, name] of css.matchAll(/var\((--color-[\w-]+)\)/g)) assert.ok(css.includes(`${name}:`), `${name} is defined`);
    assert.ok(css.includes('--ground:') && css.includes('[data-theme='));
  }
  assert.ok(result.candidates.some(item => fs.readFileSync(path.join(project, item.css), 'utf8').includes('#00B2A9')));
  await assert.rejects(run({ brand: ['teal'] }), /can't read: teal/);
  await assert.rejects(run({ photo: '../outside.jpg' }), /Unsafe relative path/);
  await assert.rejects(run({ count: 40 }), /1 to 6/);
});
