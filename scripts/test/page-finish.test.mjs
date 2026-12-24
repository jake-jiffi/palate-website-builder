// The finish check in a real browser: one page with every fault beside three that have none.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkFinish } from '../live/drift/finish.mjs';
import { findBrowser } from '../live/drift/browser.mjs';
import { room, write } from './lib/keep-site.mjs';

const page = (body, css = '') => `<!doctype html><html><head><title>x</title><style>*{box-sizing:border-box}body{margin:0;font:18px/1.5 Georgia}header{position:sticky;top:0;background:rgb(255,255,255);height:80px;padding:20px 60px;z-index:2}section{padding:60px}h1{font-size:80px;line-height:1;margin:0}label{font-family:Georgia;display:block}.rule{border-top:4px solid;width:600px}.card{background:rgb(230,240,250);padding:20px;width:400px;height:200px}svg{display:block}${css}</style></head><body><header>Menu</header><main>${body}</main></body></html>`;
const lead = gap => `<svg width="600" height="200" viewBox="0 0 600 200"><rect x="380" y="60" width="120" height="120" fill="brown"/><path d="M20 100 C100 20 200 180 ${380 - gap} 120" fill="none" stroke="red" stroke-width="6"/></svg>`;
const good = n => `<section><h1>Page ${n}</h1><p>Words that start at the margin.</p><p>And more of them.</p><p>And a third line.</p><div class="card">A card</div>${lead(-4)}</section><section><div class="rule"></div><h2>Ask</h2><p>Words again.</p><label>Name <input></label></section>`;
test('a browser is here to look with', () => assert.ok(findBrowser(), 'install Chrome or Edge, or set PALATE_BROWSER'));
test('the finish of a page is read as a visitor sees it, and only its own faults are named', async t => {
  const project = room(t); for (const [route, body, css] of [['', good(1)], ['a/', good(2)], ['b/', good(3)], ['same/', good(4).replace('A card', '<b style="display:block;transform:rotate(-3deg)">Tilted</b>')],
    ['new/', `<section style="padding-top:0;margin-top:-40px"><h1>Sliced</h1><p>Words that start at the margin.</p><p>And more of them.</p><p>And a third.</p><div class="card" style="margin-left:930px">Open day</div>${lead(12)}</section><section style="height:1100px"><h2>Nearly nothing</h2></section><section><div class="rule" style="border-top-width:1px"></div><h2>Ask</h2><p>Words.</p><label class="loud">Name <input></label></section>`, '.loud{font-family:Impact}']]) write(project, `dist/${route}index.html`, page(body, css));
  const beside = ['/', '/a/', '/b/'], bad = await checkFinish(project, '/new/', beside);
  assert.deepEqual(bad.faults.map(item => item.rule).sort(), ['empty-stretch', 'label-face', 'nearly-joined', 'over-the-margin', 'own-rule-weight', 'under-the-menu'], JSON.stringify(bad, null, 1));
  assert.deepEqual((await checkFinish(project, '/same/', beside)).faults, []);
  assert.equal(fs.existsSync(project), true);
});
