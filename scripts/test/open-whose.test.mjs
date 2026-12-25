// Whose words, and whose hours? A page is full of times and prices that aren't the owner's: a customer's, a
// neighbour's, a courier's. Those are never changed. Anything that could be either is asked about.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { swapTyped, otherHours } from '../live/open/wording.mjs';
import { execute } from '../live/cli.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const about = 'src/pages/about/index.astro', HOURS = ['Mo-Fr 08:00-17:00', 'Sa 08:00-12:00'];
const site = { name: 'Harbour Clay', business: { telephone: '02 5550 0120', email: 'hello@harbourclay.example', address: { street: '4 Tack Lane', suburb: 'Newtown', state: 'NSW', postcode: '2042' }, hours: HOURS, prices: ['Firing from $45', 'Glaze kit $45', 'Raku firing $80'] } };
const page = body => `---\nimport BaseLayout from '../../layouts/BaseLayout.astro';\n---\n<BaseLayout title="About us | Harbour Clay" description="Pots."><main>${body}</main></BaseLayout>\n`;
let shared; const project = async () => shared ||= await finished(fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-whose-'))); test.after(async () => { if (shared) fs.rmSync(path.dirname(shared), { recursive: true, force: true }); });
/** What was made to read the record on a page with this in it. */
const swapped = async (body, file = about, whole = false) => { const at = await project(); write(at, file, whole ? body : page(body)); const done = swapTyped(at, site).swapped.filter(item => item.file === file).map(item => item.text); if (file !== about) fs.rmSync(`${at}/${file}`); return done; };

const THEIRS = {
  'a customer\'s words in quote marks': '<h1>Contact</h1><p>"We’re open until 5pm" is what they told me, and my bowl was fired by 5pm the same day.</p>',
  'a curly quote': '<h2>Opening hours</h2><p>“Open until 5pm”</p>', 'a quote in entities': '<h2>Opening hours</h2><p>&ldquo;Open until 5pm&rdquo;</p>', 'a quote in single marks': "<h2>Opening hours</h2><p>'Open until 5pm'</p>",
  'a quote left open': '<h2>Opening hours</h2><p>“We’re open until 5pm.</p>', 'a block quote': '<h2>Hours</h2><blockquote><p>We’re open until 5pm.</p></blockquote>', 'an inline quote': '<h2>Hours</h2><p><q>We’re open until 5pm</q></p>',
  'a review by its class': '<h2>Hours</h2><div class="review-card"><p>We’re open until 5pm.</p></div>', 'a testimonial by its component': '<h2>Hours</h2><Testimonial>We’re open until 5pm.</Testimonial>', 'a quote handed to a component': '<h2>Hours</h2><Card quote="We’re open until 5pm" />',
  'reviews in a list': '{[{ words: "We’re open until 5pm", by: "Ana" }].map(r => <p>{r.words}</p>)}', 'a list called reviews': '{(() => { const reviews = ["We’re open until 5pm"]; return reviews; })()}',
  'the council car park': '<h1>Contact</h1><p>The council car park behind us is free until 5pm.</p>', 'the bakery next door': '<h1>Contact</h1><p>The bakery next door closes at 5pm too.</p>', 'a courier\'s cut-off': '<h1>Contact</h1><p>Order clay by 5pm and the courier brings it the next day.</p>',
  'a neighbour in the same breath': '<h1>Contact</h1><p>We’re open until 5pm and the bakery next door closes at 5pm too.</p>', 'a neighbour just before': '<h1>Contact</h1><p>The car park is behind us. Open until 5pm.</p>', 'a neighbour in the paragraph before': '<h1>Contact</h1><p>The car park is behind us.</p><p>Open until 5pm.</p>',
  'a neighbour\'s own heading': '<h1>Contact</h1><h2>Rye Bakery</h2><p>Open Monday to Friday, 8am to 5pm.</p>', 'hours under a neighbour\'s heading': '<h1>Contact</h1><h2>Council car park</h2><h3>Opening hours</h3><p>Monday to Friday, 8am to 5pm</p>', 'a stallholder speaking': '<h1>The market</h1><h3>Rye Bakery</h3><p>We’re open until 5pm.</p>',
  'a row for the car park': '<h1>Opening hours</h1><table><tr><th>Car park</th><td>Monday to Friday 8am to 5pm</td></tr></table>', 'a column for the bakery': '<h1>Opening hours</h1><table><tr><th>Day</th><th>Us</th><th>Rye Bakery</th></tr><tr><td>Monday to Friday</td><td>8am to 5pm</td><td>8am to 5pm</td></tr></table>',
  'when the phone is answered': '<h1>Contact</h1><h2>Opening hours</h2><dl><dt>Phone</dt><dd>Monday to Friday, 8am to 5pm</dd></dl>', 'a card about somewhere else': '<h1>Contact</h1><Card title="Rye Bakery"><p>We’re open until 5pm.</p></Card>', 'a card\'s own words': '<h1>Contact</h1><Card title="Rye Bakery" text="We’re open until 5pm" />',
  'somebody introduced': '<h1>Hi</h1><p>The library says:</p><p>We close at 5pm.</p>', 'somebody signed for': '<h1>Hi</h1><p>We close at 5pm.</p><p>— Ana, Rye Bakery</p>', 'signed in the same breath': '<h1>Hi</h1><p>We close at 5pm. — Ana</p>', 'a picture\'s description': '<h1>Contact</h1><img src="/a.jpg" alt="The bakery\'s sign: open until 5pm" />',
  'a card with any other label': '<h1>Contact</h1><Feature subtitle="Rye Bakery"><p>We’re open until 5pm.</p></Feature>', 'a card told who it is by code': '<h1>Contact</h1><Feature who={place.name}><p>We’re open until 5pm.</p></Feature>', 'a card named beside its words': '<h1>Contact</h1><Feature business="Rye Bakery" words="We’re open until 5pm" />',
  'a list of places': '{[{ name: "Rye Bakery", when: "We’re open until 5pm" }].map(one => <p>{one.when}</p>)}', 'a name only the page knows': '<h1>Contact</h1>{places.map(one => <li><h3>{one.name}</h3><p>Open until 5pm</p></li>)}', 'another part just before it': '<h1>Contact</h1><CarPark /><p>Open until 5pm.</p>',
  'a bare "before"': '<h1>Contact</h1><p>Before 5pm</p>', 'a bare "by"': '<h1>Contact</h1><p>By 5pm</p>', 'a choice in a form': '<h1>Contact</h1><select><option>Before 5pm</option><option>Until 5pm</option></select>', 'the past': '<h1>Contact</h1><p>We closed at 5pm yesterday.</p>', 'a season': '<h1>Contact</h1><p>In winter we’re open until 5pm.</p>', 'an exception': '<h1>Contact</h1><p>We’re open until 5pm except in January.</p>', 'a condition after a comma': '<h1>Contact</h1><p>We’re open until 5pm, weather permitting.</p>', 'a condition before one': '<h1>Contact</h1><p>In winter, we’re open until 5pm.</p>', 'not open': '<h1>Contact</h1><p>We’re not open until 5pm.</p>',
  'a day that closes at another time': '<h1>Contact</h1><p>We’re open until 5pm on Saturday.</p>', 'a day it isn\'t open': '<h1>Contact</h1><p>We’re open until 5pm every day.</p>', 'hours said twice over': '<h1>Contact</h1><p>Open Monday to Friday 8am to 5pm, 8am to 12pm Saturday.</p>',
  'one price for two things': '<h1>Prices</h1><p>Drop in for firing, or take home a glaze kit for $45.</p>', 'a price down the road': '<h1>Prices</h1><p>At the pottery down the road, firing is $45.</p>', 'a price with conditions': '<h1>Prices</h1><p>Firing from $45 until June.</p>', 'somebody else\'s price list': '<h1>Prices</h1><h2>What others charge</h2><p>Firing from $45.</p>', 'a different kind of the same thing': '<h1>Prices</h1><p>Bisque firing from $45.</p>', 'a price in a quote': '<h1>Prices</h1><p>“Firing from $45, a bargain”</p>',
  'a price after somebody else\'s': '<h1>Prices</h1><p>The shop down the road is dearer. Firing from $45.</p>', 'a price somebody signed for': '<h1>Prices</h1><p>Our firing is $45. — Ana</p>',
  'a number in a quote': '<h1>Contact</h1><blockquote>I rang 02 5550 0120 and they picked up.</blockquote>',
};
for (const [name, body] of Object.entries(THEIRS)) test(`left alone: ${name}`, async () => assert.deepEqual(await swapped(body), []));

const OURS = {
  'the business speaking': ['<h1>Pots by the water</h1><p>We’re open until 5pm.</p>', ['5pm']], 'with a straight apostrophe': ["<h1>Pots by the water</h1><p>We're open until 5pm. Come and see us.</p>", ['5pm']], 'by name': ['<h1>Pots</h1><p>Harbour Clay is open until 5pm.</p>', ['5pm']],
  'under Contact': ['<h1>Contact</h1><p>Open Monday to Friday, 8am to 5pm.</p>', ['8am', '5pm']], 'after the phone number': ['<h1>Contact us</h1><p>Ring 02 5550 0120. Open until 5pm.</p>', ['02 5550 0120', '5pm']], 'two runs of days': ['<h1>Contact</h1><p>We’re here Monday to Friday, 8am to 5pm, and Saturday 8am to 12pm.</p>', ['8am', '5pm', '8am', '12pm']],
  'days said after': ['<h1>Contact</h1><p>We’re open 8am to 5pm Monday to Friday and 8am to 12pm on Saturday.</p>', ['8am', '5pm', '8am', '12pm']], 'a list of days': ['<h1>Contact</h1><h2>Opening hours</h2><dl><dt>Monday to Friday</dt><dd>8am to 5pm</dd><dt>Saturday</dt><dd>8am to 12pm</dd><dt>Sunday</dt><dd>closed</dd></dl>', ['8am', '5pm', '8am', '12pm']],
  'inside a plain wrapper': ['<h1>Contact</h1><Section class="wide dark" id="when" tone="brick"><p>We’re open until 5pm.</p></Section>', ['5pm']], 'a day each, with entities': ['<h1>Contact</h1><h2>Opening hours</h2><dl><dt>Friday</dt><dd>8am&nbsp;&ndash;&nbsp;5pm</dd></dl>', ['8am', '5pm']], 'a question': ['<h1>Questions</h1><details><summary>When are you open?</summary><p>We’re open until 5pm.</p></details>', ['5pm']],
  'a table of days': ['<h1>Contact</h1><table><tr><th>Day</th><th>Open</th></tr><tr><td>Monday to Friday</td><td>8am - 5pm</td></tr></table>', ['8am', '5pm']], 'the foot of the page': ['</main><footer><p>Open Monday to Friday, 8am to 5pm</p></footer><main>', ['8am', '5pm']], 'by appointment and closed days': ['<h1>Contact</h1><p>Open Monday to Friday, 8am to 5pm. Closed Sunday and public holidays.</p>', ['8am', '5pm']],
  'one price, plainly': ['<h1>Prices</h1><p>Firing from $45. A glaze kit is $45.</p>', ['$45', '$45']], 'a price in a table': ['<h1>Prices</h1><table><tr><td>Raku firing</td><td>$80</td></tr></table>', ['$80']],
};
for (const [name, [body, want]] of Object.entries(OURS)) test(`the owner's own: ${name}`, async () => assert.deepEqual(await swapped(body), want));

test('a review kept in a file of its own is somebody else\'s words, and so is a quoted line of markdown', async t => {
  const at = await ready(t, ['Tu-Fr 09:00-17:00']); write(at, 'src/pages/notes.md', '# Notes\n\n> We\'re open until 5pm\n\nWe\'re open until 5pm.\n\nThe council car park is free until 5pm.\n'); write(at, 'src/data/reviews.json', '{"text":"We\'re open until 5pm"}');
  const done = await fact(at, { from: '5pm', to: '4pm' }); assert.equal(read(at, 'src/pages/notes.md'), '# Notes\n\n> We\'re open until 5pm\n\nWe\'re open until 4pm.\n\nThe council car park is free until 5pm.\n'); assert.match(read(at, 'src/data/reviews.json'), /5pm/); assert.ok(done.ask.some(item => item.file.endsWith('reviews.json') && item.quote));
  assert.deepEqual(await swapped("export const list = [\"We're open until 5pm\"];\n", 'src/data/reviews.ts', true), []); assert.deepEqual(await swapped("export const line = \"We're open until 5pm\";\n", 'src/data/words.ts', true), ['5pm']);
});

test('in a list of days, each time belongs to the day beside it', async () => {
  const at = await project(); write(at, about, page('<h1>Contact</h1><h2>Opening hours</h2><dl><dt>Monday</dt><dd>8am to 5pm</dd><dt>Friday</dt><dd>8am to 5pm</dd><dt>Saturday</dt><dd>8am to 5pm</dd></dl>')); swapTyped(at, site);
  const text = read(at, about); assert.match(text, /<dt>Friday<\/dt><dd>\{facts\.hours\.opens\('Fr'\)\} to \{facts\.hours\.closes\('Fr'\)\}/); assert.match(text, /<dt>Monday<\/dt><dd>\{facts\.hours\.opens\('Mo'\)\}/); assert.match(text, /<dt>Saturday<\/dt><dd>\{facts\.hours\.opens\('Sa'\)\} to 5pm/, 'Saturday closes at 12, so that 5pm is asked about');
});

const give = (at, value) => { const file = `${path.dirname(at)}/in.json`; fs.writeFileSync(file, JSON.stringify(value)); return file; }, fact = (at, value) => execute({ command: 'fact', project: at, input: give(at, value) });
const HERE = `<h1>Contact</h1>
<p>We're open until 5pm.</p>
<blockquote>My bowl was fired by 5pm the same day.</blockquote>
<p>The council car park behind us is free until 5pm.</p>
<p>The bakery next door closes at 5pm too.</p>
<p>Order clay by 5pm and the courier brings it the next day.</p>
<p>Tue-Fri 9-5, Sat 9-2</p>`;
async function ready(t, hours, prices = []) { const at = await finished(room(t)); edit(at, 'src/site.ts', "['Mo-Fr 08:00-16:00']", JSON.stringify(hours)); if (prices.length) edit(at, 'src/site.ts', 'prices: []', `prices: ${JSON.stringify(prices)}`); write(at, about, page(HERE)); return at; }
test('an earlier close changes the owner\'s own line and asks about every other', async t => {
  const at = await ready(t, ['Tu-Fr 09:00-17:00', 'Sa 09:00-14:00']); await execute({ command: 'system', action: 'fix', project: at }); const done = await fact(at, { from: '5pm', to: '4pm' }), text = read(at, about);
  assert.match(read(at, 'src/site.ts'), /'Tu-Fr 09:00-16:00', 'Sa 09:00-14:00'/); assert.match(text, /We're open until \{facts\.hours\.closes\('Tu-Fr'\)\}\./);
  for (const line of HERE.split('\n').slice(2)) assert.ok(text.includes(line), line);
  const asked = done.ask.map(item => item.words).join('\n'); for (const said of ['My bowl was fired by 5pm', 'car park', 'bakery next door', 'Order clay by 5pm', 'Tue-Fri 9-5']) assert.ok(asked.includes(said), said);
  assert.ok(done.ask.find(item => /bowl/.test(item.words)).quote, 'a quote is marked as one'); assert.match(done.say.join(' '), /5 other lines say one of the old times.*left them as they are/); assert.match(done.say.join(' '), /Should any of them change\?/);
});
test('an edit on a finished site never rewrites what somebody said', async t => {
  const at = await ready(t, ['Tu-Fr 09:00-17:00']); write(at, 'dist/index.html', '<!doctype html><title>x</title>'); await execute({ command: 'keep', event: 'edit', project: at }); const text = read(at, about); for (const line of HERE.split('\n').slice(2)) assert.ok(text.includes(line), line);
});
test('a time that both opens and closes the business is asked about, and nothing moves', async t => {
  const at = await ready(t, ['Mo-We 09:00-17:00', 'Th 17:00-21:00']), before = [read(at, 'src/site.ts'), read(at, about)], done = await fact(at, { from: '5pm', to: '4pm' });
  assert.equal(done.ok, false); assert.match(done.say.join(' '), /5pm is when you close Monday to Wednesday, and when you open Thursday\. Which one is changing\?/); assert.deepEqual([read(at, 'src/site.ts'), read(at, about)], before);
});
test('a time or an amount on its own is never swapped blind', async t => {
  const at = await ready(t, ['Tu-Fr 09:00-17:00'], ['Firing from $45', 'Glaze kit $45', 'Raku $80']); edit(at, about, '<h1>Contact</h1>', '<h1>Contact</h1><p>The 10am ferry, or the 10am bus.</p><p>Drop in for firing, or take home a glaze kit for $45.</p><p>Tickets are $30 or $30.</p>'); const before = [read(at, 'src/site.ts'), read(at, about)];
  const ferry = await fact(at, { from: '10am', to: '11am' }); assert.equal(ferry.ok, false); assert.match(ferry.say.join(' '), /10am isn't one of your opening or closing times/); assert.equal(ferry.ask.length, 1);
  const two = await fact(at, { from: '$45', to: '$50' }); assert.equal(two.ok, false); assert.match(two.say.join(' '), /\$45 is the price of 2 things: Firing and Glaze kit\. Which one is changing\?/);
  assert.equal((await fact(at, { from: '$30', to: '$35' })).ok, false); assert.deepEqual([read(at, 'src/site.ts'), read(at, about)], before);
  const one = await fact(at, { from: '$80', to: '$90' }); assert.equal(one.ok, true); assert.match(read(at, 'src/site.ts'), /'Raku \$90'/);
  const glaze = await fact(at, { price: 'Firing', to: '$50' }); assert.match(read(at, about), /a glaze kit for \$45/); assert.ok(glaze.ask.some(item => /glaze kit for \$45/.test(item.words)));
});
test('a phone number or a name in a quote stays, and is shown', async t => {
  const at = await ready(t, ['Tu-Fr 09:00-17:00']); edit(at, about, '<blockquote>', '<blockquote>I rang 02 5550 0120 and Nell answered. '); edit(at, about, '<h1>Contact</h1>', '<h1>Contact</h1><p>Ring 02 5550 0120.</p>');
  const done = await fact(at, { from: '02 5550 0120', to: '02 5550 0199' }); assert.match(read(at, about), /<p>Ring 02 5550 0199\./); assert.match(read(at, about), /I rang 02 5550 0120/); assert.ok(done.ask.some(item => /I rang/.test(item.words) && item.quote)); assert.doesNotMatch(done.say.join(' '), /is gone/);
});
test('a page that can\'t be read, and labels typed by hand, are asked about and never changed', async t => {
  const at = await ready(t, ['Tu-Fr 09:00-17:00']); write(at, 'src/pages/odd.astro', '<h1>Contact</h1><p>We\'re open until 5pm.</p><p class="x>'); edit(at, about, '<h1>Contact</h1>', '<script type="application/ld+json" is:inline>{"openingHours":"Tu-Fr 09:00-17:00"}</script><h1>Contact</h1>'); const odd = read(at, 'src/pages/odd.astro');
  const done = await fact(at, { from: '5pm', to: '4pm' }); assert.equal(read(at, 'src/pages/odd.astro'), odd); assert.match(read(at, about), /"Tu-Fr 09:00-17:00"/); for (const said of [/We're open until 5pm/, /openingHours/]) assert.ok(done.ask.some(item => said.test(item.words)), String(said));
});
test('hours with no am or pm are noticed when they no longer match', () => {
  assert.deepEqual(otherHours('Tue-Fri 9-5, Sat 9-2', ['Tu-Fr 09:00-17:00', 'Sa 09:00-14:00']), []); assert.deepEqual(otherHours('Tue-Fri 9-5, Sat 9-2', ['Tu-Fr 09:00-16:00', 'Sa 09:00-14:00']), ['Tue-Fri 9-5']);
  assert.deepEqual(otherHours('Monday 9.30 to 5.30pm. Saturday 2-3 people, Friday 9–5', ['Mo 09:30-17:30', 'Fr 09:00-16:00', 'Sa 09:00-14:00']), ['Friday 9–5']);
});
