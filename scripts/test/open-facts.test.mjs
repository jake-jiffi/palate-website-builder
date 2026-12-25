// One fact, one place: a time typed into a page is found, made to read the record, and then changes with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { otherHours, timesIn, inShape, minutesOf, daysSaid, swapTyped, typed } from '../live/open/wording.mjs';
import { execute } from '../live/cli.mjs';
import { finished, room, edit, read, write, build, copy, link } from './lib/keep-site.mjs';

const HOURS = ['Mo-Fr 08:00-17:00', 'Sa 08:00-12:00'], about = 'src/pages/about/index.astro';
const business = { telephone: '02 5550 0120', email: 'hello@wattlestreet.example', address: { street: '4 Tack Lane', suburb: 'Newtown', state: 'NSW', postcode: '2042' }, hours: HOURS, prices: ['Re-webbing from $45', 'Loose covers from $320'] };
const site = { name: 'Wattle Street Upholstery', business };

test('a time is only an opening or closing time when it is said as one', () => {
  const said = text => timesIn(text, HOURS).map(item => [item.text, item.sure ? (item.end ? 'closes' : 'opens') : '?', item.sure ? item.days.join('') : '']);
  assert.deepEqual(said('Open until 5pm'), [['5pm', 'closes', 'MoTuWeThFr']]); assert.deepEqual(said('Mon–Fri, 8am to 5pm'), [['8am', 'opens', 'MoTuWeThFr'], ['5pm', 'closes', 'MoTuWeThFr']]);
  assert.deepEqual(said('Saturday 8.00am - 12 pm'), [['8.00am', 'opens', 'Sa'], ['12 pm', 'closes', 'Sa']]); assert.deepEqual(said('Friday until 5pm'), [['5pm', 'closes', 'Fr']]);
  assert.deepEqual(said('Before 5pm'), [['5pm', 'closes', 'MoTuWeThFr']]); assert.deepEqual(said('The 5pm ferry'), [['5pm', '?', '']]); assert.deepEqual(said('Open until 6pm'), []);
  assert.deepEqual(said('Saturday until 5pm'), [['5pm', '?', '']], 'Saturday closes at 12, so this is some other 5pm'); assert.deepEqual(said('$5pm, 15pm, v1.5pm'), []);
});
test('a time keeps the shape it was written in', () => {
  for (const [like, want] of [['5pm', '4pm'], ['5 pm', '4 pm'], ['5:00pm', '4:00pm'], ['5.00 p.m.', '4.00 p.m.'], ['17:00', '16:00'], ['5PM', '4PM']]) { assert.equal(inShape(960, like), want); assert.equal(minutesOf(like), 1020); }
  assert.equal(inShape(990, '5pm'), '4:30pm'); assert.deepEqual(daysSaid('Mon to Thu'), ['Mo', 'Tu', 'We', 'Th']); assert.deepEqual(daysSaid('Tuesday and Friday'), ['Tu', 'Fr']);
});
test('a page that gives other hours than the record is noticed, and the record\'s own wording isn\'t', () => {
  const early = ['Mo-Th 08:00-17:00', 'Fr 08:00-15:00']; assert.deepEqual(otherHours('Open Monday to Friday, 8am to 5pm. Friday 8am to 3pm.', early), ['Monday to Friday, 8am to 5pm']);
  assert.deepEqual(otherHours('Monday to Friday, 8am to 5pm (3pm Friday). Monday to Thursday 8am to 5pm', early), []); assert.deepEqual(otherHours('Thursday 24 December, Christmas Eve 8am to 12pm. Classes 6pm to 7pm.', early), []); assert.deepEqual(otherHours('Monday 9am to 5pm', []), []);
});
test('a typed fact is swapped wherever the page would read exactly the same, however it was written', async t => {
  const project = await finished(room(t));
  edit(project, about, '<p class="rise">', `<!-- open until 5pm -->
        <p title="Ring 02 5550 0120">Open Monday to Friday, 8am to 5pm. Ring <a href="tel:+61255500120">02 5550 0120</a>. Re-webbing from $45, zips $45.</p>
        <select>{['Before 5pm', "It's urgent, \`now\`"].map(when => <option>{when}</option>)}<option value="late">After 5:00pm</option></select>
        <p>{Boolean(1) && <b>Come before 5pm</b>} {\`or by 5pm\`} {/* until 5pm */}</p><p>The 5pm ferry. hello@wattlestreet.example, 4 Tack Lane, Newtown NSW 2042</p>
        <script>console.log('until 5pm');</script><p class="rise">`);
  write(project, 'src/data/notes.json', '{"late":"open until 5pm"}'); write(project, 'src/data/when.ts', "export const when = ['Drop off before 5pm'];\n");
  const { swapped, left } = swapTyped(project, site), text = read(project, about);
  assert.match(text, /import \{ facts \} from '\.\.\/\.\.\/launch\/facts';/); assert.match(text, /title=\{`Ring \$\{facts\.phone\.text\}`\}/); assert.match(text, /href=\{facts\.phone\.href\}>\{facts\.phone\.text\}</);
  assert.match(text, /Monday to Friday, \{facts\.hours\.opens\('Mo-Fr'\)\} to \{facts\.hours\.closes\('Mo-Fr'\)\}\./); assert.match(text, /\[`Before \$\{facts\.hours\.closes\('Mo-Fr'\)\}`, "It's urgent, `now`"\]/);
  assert.match(text, /<b>Come before \{facts\.hours\.closes\('Mo-Fr'\)\}<\/b>/); assert.match(text, /`or by \$\{facts\.hours\.closes\('Mo-Fr'\)\}`/); assert.match(text, /Re-webbing from \{facts\.price\('Re-webbing'\)\}, zips \$45\./, 'the zips have a price of their own'); assert.match(text, /\{facts\.email\}, \{facts\.address\}/);
  assert.match(text, /<!-- open until 5pm -->/); assert.match(text, /\/\* until 5pm \*\//); assert.match(text, /'until 5pm'/); assert.match(text, /The 5pm ferry/);
  assert.match(read(project, 'src/data/when.ts'), /^import \{ facts \} from '\.\.\/launch\/facts';\nexport const when = \[`Drop off before/); assert.match(read(project, 'src/data/notes.json'), /until 5pm/);
  assert.ok(swapped.length >= 14, String(swapped.length)); assert.ok(left.some(item => item.text === '5:00pm')); assert.ok(left.some(item => item.file.endsWith('notes.json')));
  const again = swapTyped(project, site); assert.deepEqual(again.swapped, [], 'and there is nothing to do twice');
});
test('system fix makes a typed fact read the record, and the words stay the same', async t => {
  const project = await finished(room(t)); edit(project, about, 'Nell cuts', 'Ring 02 5550 0120. Open until 4pm. Nell cuts'); const done = await execute({ command: 'system', action: 'fix', project });
  assert.deepEqual(done.nowReads.filter(item => item.file === about).map(item => item.text), ['02 5550 0120', '4pm']); assert.ok(done.nowReads.some(item => item.read === 'facts.phone.href')); assert.match(read(project, about), /Ring \{facts\.phone\.text\}\. Open until \{facts\.hours\.closes\('Mo-Fr'\)\}\. Nell/);
});
test('a site made before the shared wording is left as it is', async t => {
  const project = await finished(room(t)); fs.rmSync(`${project}/src/launch/facts.ts`); edit(project, about, 'Nell cuts', 'Open until 5pm. Nell cuts');
  assert.equal(swapTyped(project, site).swapped.length, 0); assert.ok(typed(project, site).some(item => item.text === '5pm')); assert.match(read(project, about), /until 5pm/);
});

// ---- The command, on a site that is really built ------------------------------------------------

const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-facts-')); test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let made; const siteBefore = async () => {
  if (made) return made;
  const project = await finished(root);
  edit(project, 'src/site.ts', "summary: ''", "summary: 'Two people who rebuild chairs in Newtown, open until 5pm on weekdays.'"); edit(project, 'src/site.ts', "['Mo-Fr 08:00-16:00'] as string[],\n    prices: [] as string[]", "['Mo-Fr 08:00-17:00', 'Sa 08:00-12:00'] as string[],\n    otherDays: ['2020-01-01 closed'] as string[],\n    prices: ['Re-webbing from $45', 'Zips from $45'] as string[]"); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'");
  write(project, 'src/pages/contact/index.astro', `---
import BaseLayout from '../../layouts/BaseLayout.astro';
import '../../styles/system.css';
import Hours from '../../launch/Hours.astro';
---
<BaseLayout title="Contact | Wattle Street Upholstery" description="Open Monday to Friday, 8am to 5pm." image="/img/share.png"><main><h1>Contact</h1><p>We're here Monday to Friday, 8am to 5pm, and Saturday 8am to 12pm. Drop off by 5:00 pm.</p><Hours />
<label>When suits? <select><option>Before 5pm</option><option>Saturday until 5pm by arrangement</option></select></label><p>Re-webbing from $45.</p></main></BaseLayout>
`);
  link(project); build(project); return made = { root, project };
};
let turn = 0; const fresh = async () => { const { root, project } = await siteBefore(); return copy(project, root, `copy-${turn++}`); };
const fact = async (project, input) => { const file = path.join(path.dirname(project), `in-${turn++}.json`); fs.writeFileSync(file, JSON.stringify(input)); process.env.SITE_URL = 'https://wattlestreet.example'; try { return await execute({ command: 'fact', project, input: file }); } finally { delete process.env.SITE_URL; } };
const html = (project, page = 'contact/index.html') => read(project, `dist/${page}`);

test('closing an hour earlier changes every page, the form, the search labels and the summary, in one go', async () => {
  const project = await fresh(), done = await fact(project, { from: '5pm', to: '4pm' });
  assert.equal(done.ok, true); assert.match(done.say[0], /now Monday to Friday 8am to 4pm, Saturday 8am to 12pm/); assert.match(read(project, 'src/site.ts'), /hours: \['Mo-Fr 08:00-16:00', 'Sa 08:00-12:00'\] as string\[\]/);
  const page = html(project); assert.match(page, /Monday to Friday, 8am to 4pm, and Saturday 8am to 12pm\. Drop off by 4:00 pm\./); assert.match(page, /<option[^>]*>Before 4pm/); assert.match(page, /content="Open Monday to Friday, 8am to 4pm\."/);
  assert.match(html(project, 'index.html'), /Mo-Fr 08:00-16:00/); assert.match(html(project, 'index.html'), /open until 4pm on weekdays/); assert.match(read(project, 'dist/llms.txt'), /08:00-16:00/); assert.doesNotMatch(page.replace(/Saturday until 5pm by arrangement/, ''), /5(?::00)? ?pm/);
  const shows = done.shows.join('\n'); assert.match(shows, /"Before 5pm" is now "Before 4pm"/); assert.match(shows, /What Google is told \(opening hours\)/); assert.match(shows, /answer engines/); assert.deepEqual(done.ask.map(item => /Saturday until 5pm/.test(item.words)), [true]);
});
test('closing early on Fridays says so wherever Monday to Friday was one line', async () => {
  const project = await fresh(), done = await fact(project, { hours: ['Mo-Th 08:00-17:00', 'Fr 08:00-15:00', 'Sa 08:00-12:00'] });
  assert.match(html(project), /Monday to Friday, 8am to 5pm \(3pm Friday\), and Saturday 8am to 12pm/); assert.match(html(project), /Monday to Thursday<\/dt>[^]*?8am to 5pm[^]*?Friday<\/dt>[^]*?8am to 3pm/);
  // Shapes the record can't word are handed back, and so is the sentence in the record itself.
  assert.ok(done.ask.some(item => /5:00 pm/.test(item.words))); assert.ok(done.ask.some(item => item.file === 'src/site.ts' && /until 5pm on weekdays/.test(item.words)));
});
test('one early finish is one day, and clears itself away', async () => {
  const project = await fresh(), year = new Date().getFullYear() + 1, done = await fact(project, { day: `${year}-03-05 08:00-13:00 early finish` });
  assert.match(done.say.join(' '), /5 March is now 8am to 1pm \(early finish\)\. Every other day stays the same/); assert.match(html(project), /5 March, early finish/); assert.match(html(project, 'index.html'), new RegExp(`"validFrom":"${year}-03-05"`)); assert.doesNotMatch(read(project, 'src/site.ts'), /2020-01-01/, 'a day long gone goes too');
  const back = await fact(project, { day: `${year}-03-05 usual` }); assert.match(back.say.join(' '), /back to your usual hours/); assert.doesNotMatch(html(project), /5 March/);
  await assert.rejects(fact(project, { day: '2020-01-01 closed' }), /has already been/);
});
test('a price changes for its own thing, and the same amount elsewhere is only shown', async () => {
  const project = await fresh(), done = await fact(project, { price: 're-webbing', to: '$60' });
  assert.match(html(project), /Re-webbing from \$60\./); assert.match(read(project, 'src/site.ts'), /'Re-webbing from \$60', 'Zips from \$45'/); assert.ok(done.shows.some(line => /Re-webbing from \$45.*now.*\$60/.test(line)));
  await assert.rejects(fact(project, { price: 'from', to: '$60' }), /More than one price/); await assert.rejects(fact(project, { price: 'Zips', to: 'sixty' }), /Give the new price/);
});
test('hours nobody can read change nothing', async () => {
  const project = await fresh(), before = read(project, 'src/site.ts');
  await assert.rejects(fact(project, { hours: ['weekdays 9-5'] }), /isn't/); await assert.rejects(fact(project, { hours: 'Mo-Fr 08:00-16:00' }), /whole week/); assert.equal(read(project, 'src/site.ts'), before);
  assert.match((await fact(project, { hours: ['Mo-Fr 08:00-17:00', 'Sa 08:00-12:00'] })).say[0], /already the hours/);
});
