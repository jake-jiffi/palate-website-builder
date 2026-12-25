// `palate.mjs look`, in a real browser: pictures of every stop, on a computer and two phones.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { look } from '../live/look.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { decode } from '../live/motion/pixels.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const site = (t, pages) => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-look-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(pages)) { const file = path.join(project, 'dist', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}</style>${body}`); }
  return project;
};
const band = (colour, height) => `<div style="height:${height};background:${colour}"></div>`;
test('every page is photographed all the way down, at three sizes', { skip }, async t => {
  const project = site(t, { 'index.html': band('#f00', '100vh') + band('#0f0', '100vh') + band('#00f', '100vh'), 'about/index.html': band('#ff0', '50vh'), '404.html': 'Gone' });
  const result = await look(project); assert.equal(result.ok, true); assert.deepEqual(result.problems, []);
  assert.deepEqual(result.pictures.map(({ page, sizes }) => `${page} ${sizes}`), ['/ 1440', '/ 390,320', '/about/ 1440', '/about/ 390,320']);
  assert.ok(result.pictures[0].stops[0] >= 3 && result.pictures[1].stops.length === 2); assert.deepEqual(result.pictures[2].stops, [1]);
  // The first stop is red and the last is blue, so the scroll was real and the order is right.
  const picture = decode(fs.readFileSync(path.join(project, result.pictures[0].path))), pixel = (x, y) => { const step = picture.data.length / (picture.width * picture.height), at = (y * picture.width + x) * step; return [...picture.data.slice(at, at + 3)]; };
  assert.deepEqual(pixel(300, 200), [255, 0, 0]); const last = result.pictures[0].stops[0] - 1, row = Math.floor(last / 3), column = last % 3;
  assert.deepEqual(pixel(8 + column * 628 + 300, 8 + row * 396 + 200), [0, 0, 255]);
});
test('it says when a page scrolls sideways, looks at one page, and never leaves this computer', { skip }, async t => {
  const project = site(t, { 'index.html': 'Home', 'wide/index.html': '<div style="width:360px">Wide</div>' });
  const result = await look(project, { page: 'wide' }); assert.equal(result.ok, false); assert.deepEqual(result.pictures.map(item => item.page), ['/wide/', '/wide/']);
  assert.equal(result.problems.length, 1); assert.match(result.problems[0].says, /At 320 wide, the page scrolls sideways by 40 pixels/);
  await assert.rejects(look(project, { page: 'https://example.com/' }), /on this computer/); await assert.rejects(look(project, { page: '/gone/' }), /isn't a built page/);
  fs.rmSync(path.join(project, 'dist'), { recursive: true }); await assert.rejects(look(project), /Build it first/);
});
