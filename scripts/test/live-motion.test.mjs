// The motion check against three small sites that are right and copies of them that are each wrong in
// one way. The sites use the real motion files from the live template, so those are under test too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { motionCheck } from '../live/motion/check.mjs';
import { decode, difference } from '../live/motion/pixels.mjs';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';

const source = fileURLToPath(new URL('../../templates/live-astro-project/src/motion/', import.meta.url));
const css = fs.readFileSync(path.join(source, 'motion.css'), 'utf8'), js = stripTypeScriptTypes(fs.readFileSync(path.join(source, 'motion.ts'), 'utf8'));
const page = (title, body, { head = '', script = '' } = {}) => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/motion.css"><style>body{margin:0;font:18px/1.5 sans-serif}h1,h2{font-size:3rem;line-height:1.05;margin:0 0 1rem}p{font-size:1.7rem;margin:0;max-width:24ch}section{padding:3rem 1.5rem;box-sizing:border-box}</style>${head}</head><body><main>${body}</main>${script ? `<script type="module" src="${script}"></script>` : ''}</body></html>`;
const plain = (name, words) => `<section><h2 data-motion="arrive">${name}</h2><p>${words}</p></section>`, more = plain('Good to know', 'Ring before nine if the weather looks doubtful, and we will tell you plainly whether it is worth coming.') + plain('Who you will meet', 'There are three of us. Whoever answers the phone is the person who turns up, and we write everything down.') + plain('If something goes wrong', 'Tell us the same day. We come back, look at it with you, and fix it before we send a bill.');

const SITES = {
  // Scrolling is the tide coming in.
  ferry: {
    'index.html': page('Pell Island Ferry', `<section class="tide" data-motion="pin" data-signature="the tide coming in"><div data-stage><div class="water"></div><h1>Pell Island Ferry</h1><p>We leave when there is water under us.</p></div></section>${plain('Fares', 'Adults nine dollars, children four, dogs ride free on a lead.')}${plain('Where we leave from', 'The timber jetty at the end of Shell Road, past the boat ramp.')}${more}`, { script: '/tide.js', head: '<style>.tide [data-stage]{overflow:hidden;background:#f3c969;padding:2rem;box-sizing:border-box;display:grid;align-content:space-evenly}.water{position:absolute;inset:0;background:#0b5c6b;transform-origin:bottom;transform:scaleY(calc(.12 + var(--p,1)*.7))}h1,.tide p{position:relative}</style>' }),
    'fares/index.html': page('Fares', plain('Every fare', 'Adults nine dollars one way and sixteen return.') + plain('Bringing a bike', 'Two dollars, and there is room for six of them.') + more),
    'tide.js': "import { pin } from '/motion.js'; pin(document.querySelector('.tide'), undefined, { steps: 2, phone: { steps: 1, length: 0.6 } });",
  },
  // The visitor opens the blind and the room gets light.
  blinds: {
    'index.html': page('Lockwood Blinds', `<section class="room" data-signature="opening the blind"><h1>Lockwood Blinds</h1><div class="blind"></div><p>Pull it across. That is how much light you can have at noon.</p></section>${plain('Measured by us', 'One visit, one tape measure, and a price before we leave.')}${plain('Made in a week', 'Cut and strung in the shed behind the showroom.')}${more}`, { script: '/blind.js', head: '<style>.room{background:#1d3a2f;color:#fff}.blind{height:50vh;background:repeating-linear-gradient(#e9b44c 0 calc(28px - var(--v,1)*24px),#dff3ff calc(28px - var(--v,1)*24px) 28px)}</style>' }),
    'fitting/index.html': page('Fitting', plain('How fitting works', 'Two brackets, four screws, and about ten minutes a window.') + plain('What we need from you', 'Clear the sill and move the cat.') + more),
    'blind.js': "import { handle } from '/motion.js'; handle(document.querySelector('.blind'), { label: 'Blind', value: 0.1 });",
  },
  // A boundary drawn as the page goes past. No script at all.
  survey: {
    'index.html': page('Okoro Land Survey', `<section><h1>Okoro Land Survey</h1><p>We find the old pegs first and argue about them second.</p></section><section class="plan" data-signature="walking the boundary" data-motion="draw"><svg viewBox="0 0 400 700" width="100%" height="700"><path pathLength="1" d="M40 40L360 90L330 380L210 420L240 660L60 620Z" fill="none" stroke="#c8102e" stroke-width="34"/><path d="M40 40L360 90L330 380L210 420L240 660L60 620Z" fill="none" stroke="#c8102e" stroke-width="4"/></svg><p>Every boundary is walked, not drawn from the office.</p></section>${plain('What it costs', 'A house block is about nineteen hundred dollars.')}${plain('How long it takes', 'A morning on the ground and a fortnight for the plan.')}${more}`),
    'pegs/index.html': page('Old pegs', plain('Finding old pegs', 'Most are under a fence, a tree or a neighbour.') + plain('When there are none', 'We work from the nearest ones that survived.') + more),
  },
};
const change = (site, file, from, to) => { assert.ok(site[file].includes(from), `the fault has something to change: ${from}`); return { ...site, [file]: site[file].replace(from, to) }; };
const inHead = (site, file, html) => change(site, file, '</head>', `${html}</head>`);
const FAULTS = [
  ['no-signature', 'nothing is marked as the moment', ['moment'], () => change(SITES.ferry, 'index.html', 'data-signature="the tide coming in"', '')],
  ['dead-signature', 'the moment is marked but nothing happens', ['moment'], () => change(SITES.ferry, 'index.html', 'calc(.12 + var(--p,1)*.7)', '.5')],
  ['mouse-only', 'the moment needs a mouse', ['moment'], () => ({ ...SITES.blinds, 'blind.js': "const el=document.querySelector('.blind');el.style.setProperty('--v','.1');el.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')el.style.setProperty('--v',String(e.offsetX/el.clientWidth))});" })],
  ['ignores-reduced-motion', 'something keeps moving for a person who asked it not to', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>@keyframes sway{to{transform:translateX(30px)}}.blind{animation:sway .8s infinite alternate}</style>')],
  ['reduced-motion-loses-content', 'less movement means less page', ['words'], () => inHead(SITES.survey, 'index.html', '<style>@media(prefers-reduced-motion:reduce){.plan p,.plan svg{display:none}}</style>')],
  ['hidden-without-script', 'the words wait for a script that never comes', ['words'], () => ({ ...inHead(SITES.ferry, 'index.html', '<script>document.documentElement.className="js"</script><style>.js section:not(.tide) > *{opacity:0}.js section.in > *{opacity:1}</style>'), 'tide.js': `${SITES.ferry['tide.js']}document.querySelectorAll('section').forEach(s=>new IntersectionObserver(([e])=>{if(e.isIntersecting)s.classList.add('in')}).observe(s));` })],
  ['stuck-hidden', 'a reveal that never fires', ['words'], () => change(SITES.survey, 'index.html', '<p>A morning on the ground', '<p style="opacity:0">A morning on the ground')],
  ['stutters', 'every scroll does a lot of work', ['speed'], () => ({ ...SITES.ferry, 'tide.js': `${SITES.ferry['tide.js']}addEventListener('scroll',()=>{const end=performance.now()+90;while(performance.now()<end);});` })],
  ['jumps', 'something arrives late and pushes the page down', ['speed'], () => ({ ...SITES.blinds, 'fitting/index.html': SITES.blinds['fitting/index.html'].replace('</main>', '</main><script>setTimeout(()=>{const d=document.createElement("div");d.style.height="420px";document.querySelector("main").prepend(d)},500)</script>') })],
  ['no-system', 'every element has its own speed', [], () => inHead(SITES.survey, 'index.html', `<style>${[1, 2, 3, 4].map(n => `section:nth-of-type(${n}) h2{transition:color .${n}1s cubic-bezier(.${n},0,1,1)}section:nth-of-type(${n}) p{transition:opacity .${n}7s cubic-bezier(0,.${n},.5,1)}`).join('')}h1{transition:color 1.3s ease-in}svg{transition:opacity 2.2s ease-out}main{transition:opacity .9s ease}</style>`)],
  ['still-page', 'one page never moves', [], () => ({ ...SITES.ferry, 'fares/index.html': SITES.ferry['fares/index.html'].replaceAll(' data-motion="arrive"', '') })],
  ['lost-in-build', 'the build folded a scroll animation into a shorthand', [], () => inHead(SITES.survey, 'index.html', '<style>h2{animation:linear both auto view()}</style>')],
  ['cut-words', 'a headline too wide for a phone', ['rest'], () => inHead(SITES.survey, 'index.html', '<style>h2{white-space:nowrap;font-size:5rem;overflow:hidden}</style>')],
  ['covered-words', 'a picture sits on the words on a phone', ['rest'], () => change(SITES.blinds, 'index.html', '<p>Pull it across.', '<div class="patch"></div><style>.room{position:relative}.patch{position:absolute;right:0;bottom:2rem;width:60%;height:8rem;background:#e9b44c;pointer-events:none}@media(min-width:48rem){.patch{display:none}}</style><p>Pull it across.')],
  ['crossed-words', 'a line runs through a headline', ['rest'], () => change(SITES.survey, 'pegs/index.html', '<h2 data-motion="arrive">Finding old pegs</h2>', '<div style="position:relative"><h2>Finding old pegs</h2><svg viewBox="0 0 300 60" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"><path d="M0 40L300 24" stroke="#c8102e" stroke-width="5" fill="none"/></svg></div>')],
  ['half-shown', 'the main button wipes on with the scroll', ['rest'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<style>@keyframes wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}.wipe{display:inline-block;padding:1rem 2rem;background:#c8102e;color:#fff;animation-name:wipe;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:entry 0% cover 100%}</style><a class="wipe" href="/pegs/">Ask for a price</a><p>A house block is')],
  ['half-picture', 'a block slides off a picture as you scroll', ['rest'], () => change(SITES.ferry, 'fares/index.html', '<p>Two dollars', '<style>@keyframes off{to{transform:translateX(100%)}}.pic{position:relative;overflow:clip;width:340px;height:300px}.pic div{position:absolute;inset:0;background:#111;animation-name:off;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:entry 0% cover 100%}</style><div class="pic"><img alt="Six bikes" width="340" height="300" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27340%27 height=%27300%27%3E%3Crect width=%27340%27 height=%27300%27 fill=%27teal%27/%3E%3C/svg%3E"><div></div></div><p>Two dollars')],
  ['empty-screen', 'the scene is over and its space is still there', ['rest'], () => inHead(SITES.ferry, 'index.html', '<style>@media(max-width:48rem){.tide{margin-bottom:120vh}}</style>')],
  ['blank-first-frame', 'the opening waits for its script', ['rest'], () => ({ ...inHead(SITES.ferry, 'index.html', '<style>.tide [data-stage] > *{visibility:hidden}.tide.go [data-stage] > *{visibility:visible}</style>'), 'tide.js': `${SITES.ferry['tide.js']}setTimeout(()=>document.querySelector('.tide').classList.add('go'),900);` })],
  ['scroll-trap', 'a finger on the moment cannot scroll the page', ['moment'], () => inHead(SITES.blinds, 'index.html', '<style>.blind{touch-action:none !important}</style>')],
];

function build(t, site) {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-motion-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ ...site, 'motion.css': css, 'motion.js': js })) { const file = path.join(project, 'dist', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  return project;
}
for (const [name, site] of Object.entries(SITES)) test(`good: ${name}`, async t => {
  const result = await motionCheck(build(t, site));
  t.diagnostic(JSON.stringify(result.measured));
  assert.deepEqual(result.problems, []);
  assert.equal(result.ok, true);
  assert.match(result.judge, /could a different business use it/i, 'it says what it cannot judge');
});
for (const [code, what, parts, make] of FAULTS) test(`fault, ${code}: ${what}`, async t => {
  const result = await motionCheck(build(t, make()), { parts });
  assert.equal(result.ok, false);
  assert.ok(result.problems.some(item => item.code === code), `found ${result.problems.map(item => item.code).join(', ') || 'nothing'} instead`);
  for (const item of result.problems) assert.ok(item.says && item.fix);
});
test('no browser, or no built site, is never a pass', async t => {
  const project = build(t, SITES.survey), saved = process.env.PALATE_BROWSER;
  await assert.rejects(motionCheck(fs.mkdtempSync(path.join(project, 'empty-'))), { code: 'NO_BUILD' });
  process.env.PALATE_BROWSER = '/usr/bin/false'; t.after(() => { if (saved === undefined) delete process.env.PALATE_BROWSER; else process.env.PALATE_BROWSER = saved; });
  assert.equal(findBrowser(), '/usr/bin/false');
  await assert.rejects(motionCheck(project), { code: 'NO_BROWSER' });
});
test('screenshots are read exactly', async () => {
  const browser = await openBrowser();
  try {
    const view = await browser.newPage({ width: 60, height: 40 });
    await view.goto('data:text/html,<style>body{margin:0;background:linear-gradient(90deg,red 50%25,blue 50%25)}</style>');
    const shot = decode(await view.shot()), at = (x, y) => [...shot.data.subarray((y * shot.width + x) * shot.channels, (y * shot.width + x) * shot.channels + 3)];
    assert.deepEqual([shot.width, shot.height, at(3, 3), at(55, 35)], [60, 40, [255, 0, 0], [0, 0, 255]]);
    assert.equal(difference(shot, shot), 0);
  } finally { await browser.close(); }
});
