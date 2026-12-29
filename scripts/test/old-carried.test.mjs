// After the build, the new site is held against what was collected: nothing lost without a reason, nothing made up,
// and nobody's words changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { oldSite, oldSiteGaps } from '../live/open/old-site.mjs';
import { audit } from '../live/audit/index.mjs';
import { readState } from '../live/project.mjs';
import { finished, room, read, write } from './lib/keep-site.mjs';
import { answering, squarespace, webflow, wix, wordpress } from './lib/old-sites.mjs';

const OWN = 'here is my old website, make me a better one', shell = (title, body) => `<!doctype html><html lang="en-AU"><head><title>${title}</title><meta name="description" content="x"></head><body><header><nav><a href="/">Tallow Street Dog Wash</a><a href="/washes/">Washes</a></nav></header><main>${body}</main><footer><p>18 Tallow Street, Marrickville NSW 2204. <a href="tel:0255500142">02 5550 0142</a> <a href="mailto:hello@tallowstreetdogwash.example">Write to us</a></p><p>Open Monday to Friday, 8am to 5pm, and Saturday 9am to 1pm.</p><p>Tallow Street Dog Wash Pty Ltd. ABN 12 345 678 901. PIAA licence 40718.</p><a href="https://www.facebook.com/tallowstreetdogwash/">Facebook</a></footer></body></html>`;
/** A new site that carries all of it, laid out nothing like the old one. */
const GOOD = {
  'index.html': shell('Tallow Street Dog Wash', `<h1>Your dog, clean by lunch</h1><p>Washing the dogs of Marrickville, Dulwich Hill and Petersham since 2009.</p><blockquote>They were so patient with our old girl. She actualy fell asleep on the table, which has never happend before.<cite>Priya N., Dulwich Hill</cite></blockquote><blockquote>“Best $65 I spend all month. Ruby comes home smelling like a person.” <cite>Dom Farrow</cite></blockquote>`),
  'washes/index.html': shell('Washes and prices', '<h1>What we do</h1><ul><li>Wash and dry, from $45</li><li>Full groom <b>$95</b></li><li>Nail trim <b>$20</b></li></ul><h2>Puppy first groom</h2><p>$60 for forty quiet minutes.</p><p>Breeders pay $30 a wash. We do flea baths, and ears and eyes, too.</p><h2>Who you\'ll meet</h2><p>Jo Marsh, owner and head groomer, and Ari Bell, groomer. If it\'s urgent, ring Jo on 0491 570 156.</p>'),
};
async function carried(t, change = {}, before = async () => {}) {
  const project = await finished(room(t)), { get } = answering(wordpress), how = { get, browser: false, pause: 0 }; fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); await oldSite(project, { url: wordpress.origin, owner: OWN }, how); await before(project);
  for (const [name, html] of Object.entries({ ...GOOD, ...change })) write(project, `dist/${name}`, html); const list = JSON.parse(read(project, '.palate/old-site.json')); return { project, how, id: part => list.kept.facts.find(one => `${one.kind} ${one.shown} ${one.thing || ''} ${one.who || ''}`.includes(part))?.id, done: await oldSite(project, {}, how) };
}
const swap = (name, from, to) => { assert.ok(GOOD[name].includes(from), from); return { [name]: GOOD[name].replace(from, to) }; };

test('a new site that carries everything is told so, whatever order it comes in', async t => {
  const { done } = await carried(t); assert.deepEqual([done.lost, done.changed, done.added], [[], [], []], JSON.stringify([done.lost, done.changed, done.added], null, 1)); assert.equal(done.ask.length, 1, JSON.stringify(done.ask)); assert.match(done.say.join(' '), /Of \d+ facts.* are on the new one.*1 thing to check with you\. It doesn't hold up the launch/); assert.match(done.ask.map(one => one.question).join(), /"Quiet Room" under "Puppy first groom"/);
});
test('each thing that was lost is named, with the page it was on', async t => {
  const lost = async (name, from, to = '') => (await carried(t, swap(name, from, to))).done;
  assert.match((await lost('washes/index.html', '<li>Nail trim <b>$20</b></li>')).lost.join('\n'), /Nail trim.*\/services/); assert.match((await lost('washes/index.html', ', and Ari Bell, groomer')).lost.join('\n'), /Ari Bell/);
  const quote = await lost('index.html', GOOD['index.html'].match(/<blockquote>They[^]*?<\/blockquote>/)[0]); assert.match(quote.lost.join('\n'), /Priya/); assert.equal(quote.ok, false); assert.match(quote.next, /"left"/);
  assert.match((await lost('index.html', 'Dulwich Hill and Petersham', 'Dulwich Hill')).lost.join('\n'), /Petersham/);
});
test('a number that isn\'t theirs, a new price and a review nobody wrote are all called out', async t => {
  const added = async (name, from, to) => { const { done } = await carried(t, swap(name, from, to)); return { said: done.added.join('\n'), changed: done.changed.join('\n'), done }; };
  assert.match((await added('washes/index.html', '0491 570 156', '0491 570 999')).said, /0491 570 999/); assert.match((await added('washes/index.html', '<b>$95</b>', '<b>$89</b>')).changed, /Full groom.*\$89.*\$95/); assert.match((await added('washes/index.html', '<li>Nail', '<li>Teeth clean <b>$35</b></li><li>Nail')).said, /\$35/);
  assert.match((await added('index.html', '</blockquote></main>', '</blockquote><blockquote>The best groomers in Sydney, hands down, and so kind.<cite>Mia T.</cite></blockquote></main>')).said, /best groomers in Sydney/); assert.match((await added('index.html', 'since 2009', 'since 2009, with over 500 happy customers')).said, /500 happy customers/); assert.match((await added('index.html', 'since 2009', 'since 1999')).said, /1999/);
  assert.match((await added('washes/index.html', 'and Ari Bell, groomer.', 'and Ari Bell, groomer.</p><h3>Tess Ward</h3><p>Senior groomer</p><p>')).said, /Tess Ward/);
});
test('a review that was tidied up isn\'t word for word any more, and one cut short is fine', async t => {
  const fixed = (await carried(t, swap('index.html', 'She actualy fell asleep on the table, which has never happend before.', 'She actually fell asleep on the table, which has never happened before.'))).done; assert.match(fixed.changed.join('\n'), /Priya.*word for word/); assert.equal(fixed.added.length, 0);
  const short = (await carried(t, swap('index.html', ' She actualy fell asleep on the table, which has never happend before.', ''))).done; assert.deepEqual([short.lost, short.changed, short.added], [[], [], []]);
  const wrong = (await carried(t, swap('index.html', 'Dom Farrow', 'Priya N.'))).done; assert.match(wrong.changed.join('\n'), /Dom Farrow/);
});
test('the half of a disagreement that lost isn\'t missed, and using it by mistake is noticed', async t => {
  const { done } = await carried(t); assert.ok(done.settled.some(line => /5550 0199/.test(line))); const hours = (await carried(t, { 'index.html': GOOD['index.html'].replace('8am to 5pm', '8am to 6pm'), 'washes/index.html': GOOD['washes/index.html'].replace('8am to 5pm', '8am to 6pm') })).done; assert.match(hours.changed.join('\n'), /6pm|18:00/);
});
test('a reason settles one, a whole kind, or the owner\'s own new fact, and it stays settled', async t => {
  const { project, how, id, done } = await carried(t, swap('washes/index.html', '<li>Nail trim <b>$20</b></li>', '<li>Teeth clean <b>$35</b></li>')); assert.equal(done.ok, false); const price = id('Nail trim'), service = JSON.parse(read(project, '.palate/old-site.json')).kept.facts.find(one => one.kind === 'service' && one.value === 'Nail trim').id;
  await assert.rejects(oldSite(project, { left: { [price]: 'no' } }, how), /reason/); await assert.rejects(oldSite(project, { left: { 'price-zzzz': 'they stopped doing it' } }, how), /isn't one of/); await assert.rejects(oldSite(project, { said: { '$35': 'yes' } }, how), /owner/);
  const settled = await oldSite(project, { left: { [price]: 'Jo stopped doing these', [service]: 'Jo stopped doing these' }, said: { $35: 'Jo: teeth cleans are thirty-five dollars' } }, how); assert.deepEqual([settled.lost, settled.added], [[], []]); assert.ok(settled.leftOut.some(line => /Nail trim.*stopped doing/.test(line)));
  // Reading the old site again keeps every answer.
  await oldSite(project, { url: wordpress.origin, owner: OWN }, how); const after = await oldSite(project, {}, how); assert.deepEqual([after.lost, after.added], [[], []]);
});
test('the audit stops on what was lost or made up until it\'s settled, and never on a site that\'s live', async t => {
  const { project } = await carried(t, swap('washes/index.html', '<li>Nail trim <b>$20</b></li>', '<li>Teeth clean <b>$35</b></li>')), codes = async () => (await audit(project, { browse: false })).findings.filter(one => /^old_fact|^fact_not_theirs/.test(one.code)).map(one => one.code);
  assert.deepEqual([...new Set(await codes())].sort(), ['fact_not_theirs', 'old_fact_lost']); const state = readState(project); write(project, 'palate.project.json', JSON.stringify({ ...state, release: { url: 'https://x.example/', production: true } })); assert.deepEqual(await codes(), []); assert.deepEqual(oldSiteGaps(project, readState(project)).lost, []);
});
test('a fact the owner has changed since isn\'t a fact that was lost', async t => {
  const { done } = await carried(t, { 'index.html': GOOD['index.html'].replaceAll('5550 0142', '5550 0188').replace('0255500142', '0255500188'), 'washes/index.html': GOOD['washes/index.html'].replaceAll('5550 0142', '5550 0188').replace('0255500142', '0255500188') }, async project => write(project, '.palate/facts.json', JSON.stringify({ n: 1, was: [{ from: '02 5550 0142', to: '02 5550 0188', n: 1 }], files: {}, asked: [], leave: [] }))); assert.deepEqual([done.lost, done.added], [[], []], JSON.stringify([done.lost, done.added]));
});
test('an old site put up again unchanged has lost nothing and made nothing up, whatever it was built with', async t => {
  for (const [name, site] of Object.entries({ wordpress, wix, squarespace, webflow })) {
    const project = await finished(room(t)), { get } = answering(site), how = { get, browser: false, pause: 0 }; fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); await oldSite(project, { url: site.origin, owner: OWN }, how);
    for (const [at, html] of Object.entries(site.files)) if (typeof html === 'string' && html.startsWith('<!')) write(project, `dist${at.replace(/\/$/, '')}/index.html`, html);
    const { lost, added, changed } = await oldSite(project, {}, how); assert.deepEqual([lost, added], [[], []], `${name}: ${JSON.stringify([lost, added], null, 1)}`); assert.deepEqual(changed.filter(line => !/which only/.test(line)), [], name);
  }
});
test('"500 happy customers" isn\'t theirs because something once cost $500, and a regulator\'s number on the privacy page is fine', async t => {
  const { done } = await carried(t, { ...swap('index.html', 'since 2009', 'since 2009, with 45 happy customers'), 'privacy/index.html': shell('Privacy', '<h1>Privacy</h1><p>You can complain to the regulator on 1300 363 992.</p>') }); assert.match(done.added.join('\n'), /45 happy customers/); assert.doesNotMatch(done.added.join('\n'), /1300/);
});
test('one reason can cover a whole old page, and a page let go takes its own facts with it', async t => {
  const { project, how, done } = await carried(t, swap('washes/index.html', '<p>Breeders pay $30 a wash. We do', '<p>We do')); assert.match(done.lost.join('\n'), /\$30/); assert.deepEqual((await oldSite(project, { left: { '/private-prices': 'Jo no longer sells to breeders' } }, how)).lost, []);
  const again = await carried(t, swap('washes/index.html', '<p>Breeders pay $30 a wash. We do', '<p>We do')); const dropped = await oldSite(again.project, { drop: { '/private-prices/': 'Jo no longer sells to breeders' } }, again.how); assert.deepEqual(dropped.lost, []); assert.ok(dropped.leftOut.some(line => /The page \/private-prices: Jo no longer/.test(line)));
});
test('a line of the business\'s own set as a big quotation is no review', async t => {
  assert.deepEqual((await carried(t, swap('index.html', '<h1>', '<blockquote>A calm dog dries faster than a wet one runs.</blockquote><h1>'))).done.added, []); assert.match((await carried(t, swap('index.html', '<h1>', '<blockquote>“A calm place with lovely people, we will be back.”</blockquote><h1>'))).done.added.join(), /calm place/);
});
