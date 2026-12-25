// One fact, one place: a time typed into a page is found, made to read the record, and then changes with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { otherHours, timesIn, inShape, minutesOf, daysSaid, swapTyped, typed } from '../live/open/wording.mjs';
import { execute } from '../live/cli.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const HOURS = ['Mo-Fr 08:00-17:00', 'Sa 08:00-12:00'], about = 'src/pages/about/index.astro';
const business = { telephone: '02 5550 0120', email: 'hello@wattlestreet.example', address: { street: '4 Tack Lane', suburb: 'Newtown', state: 'NSW', postcode: '2042' }, hours: HOURS, prices: ['Re-webbing from $45', 'Loose covers from $320', 'Zips $45'] };
const site = { name: 'Wattle Street Upholstery', business };

test('a time is only an opening or closing time when it is said as one', () => {
  const said = text => timesIn(text, HOURS).map(item => [item.text, item.sure ? (item.end ? 'closes' : 'opens') : '?', item.sure ? item.days.join('') : '']);
  assert.deepEqual(said('Open until 5pm'), [['5pm', 'closes', 'MoTuWeThFr']]); assert.deepEqual(said('Mon–Fri, 8am to 5pm'), [['8am', 'opens', 'MoTuWeThFr'], ['5pm', 'closes', 'MoTuWeThFr']]);
  assert.deepEqual(said('Saturday 8.00am - 12 pm'), [['8.00am', 'opens', 'Sa'], ['12 pm', 'closes', 'Sa']]); assert.deepEqual(said('Friday until 5pm'), [['5pm', 'closes', 'Fr']]);
  assert.deepEqual(said('Before 5pm'), [['5pm', '?', '']], 'before 5pm for what?'); for (const bare of ['By 5pm', 'After 5pm', 'Free until 5pm', 'It closes at 5pm', '“Open until 5pm”']) assert.deepEqual(said(bare).map(item => item[1]), ['?'], bare); assert.deepEqual(said('The 5pm ferry'), [['5pm', '?', '']]); assert.deepEqual(said('Open until 6pm'), []);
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
        <p title="Ring 02 5550 0120">We're open Monday to Friday, 8am to 5pm. Ring <a href="tel:+61255500120">02 5550 0120</a>. Our re-webbing is from $45, and zips are $45. New arms from $45.</p>
        <select>{["We're open until 5pm", 'Before 5pm', "It's urgent, \`now\`"].map(when => <option>{when}</option>)}<option value="late">After 5:00pm</option></select>
        <p>{Boolean(1) && <b>Come before 5pm</b>} {\`or by 5pm\`} {\`we close at 5pm\`} {/* until 5pm */}</p><p>The 5pm ferry. hello@wattlestreet.example, 4 Tack Lane, Newtown NSW 2042</p>
        <script>console.log('until 5pm');</script><p class="rise">`);
  write(project, 'src/data/notes.json', '{"late":"open until 5pm"}'); write(project, 'src/data/when.ts', "export const when = ['We close at 5pm'], late = ['Drop off before 5pm'];\n");
  const { swapped, left } = swapTyped(project, site), text = read(project, about);
  assert.match(text, /import \{ facts \} from '\.\.\/\.\.\/launch\/facts';/); assert.match(text, /title=\{`Ring \$\{facts\.phone\.text\}`\}/); assert.match(text, /href=\{facts\.phone\.href\}>\{facts\.phone\.text\}</);
  assert.match(text, /Monday to Friday, \{facts\.hours\.opens\('Mo-Fr'\)\} to \{facts\.hours\.closes\('Mo-Fr'\)\}\./); assert.match(text, /\["We're open until 5pm", 'Before 5pm', "It's urgent, `now`"\]/, 'a choice in a list could be about anything');
  assert.match(text, /<b>Come before 5pm<\/b>/); assert.match(text, /`or by 5pm`/); assert.match(text, /`we close at \$\{facts\.hours\.closes\('Mo-Fr'\)\}`/); assert.match(text, /re-webbing is from \{facts\.price\('Re-webbing'\)\}, and zips are \{facts\.price\('Zips'\)\}\. New arms from \$45\./, 'each to its own, and one nobody recorded is left'); assert.match(text, /\{facts\.email\}, \{facts\.address\}/);
  assert.match(text, /<!-- open until 5pm -->/); assert.match(text, /\/\* until 5pm \*\//); assert.match(text, /'until 5pm'/); assert.match(text, /The 5pm ferry/);
  assert.match(read(project, 'src/data/when.ts'), /^import \{ facts \} from '\.\.\/launch\/facts';\nexport const when = \[`We close at \$\{facts[^`]*`\], late = \['Drop off before 5pm'\]/); assert.match(read(project, 'src/data/notes.json'), /until 5pm/);
  assert.ok(swapped.length >= 11, String(swapped.length)); assert.ok(left.some(item => item.text === '5:00pm')); assert.ok(left.filter(item => item.text === '5pm').length >= 6); assert.ok(left.some(item => item.file.endsWith('notes.json')));
  const again = swapTyped(project, site); assert.deepEqual(again.swapped, [], 'and there is nothing to do twice');
});
test('system fix makes a typed fact read the record, and the words stay the same', async t => {
  const project = await finished(room(t)); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'"); edit(project, about, 'Nell cuts', "Ring 02 5550 0120. We're open until 4pm. Nell cuts"); const done = await execute({ command: 'system', action: 'fix', project });
  assert.deepEqual(done.nowReads.filter(item => item.file === about).map(item => item.text), ['02 5550 0120', '4pm']); assert.ok(done.nowReads.some(item => item.read === 'facts.phone.href')); assert.match(read(project, about), /Ring \{facts\.phone\.text\}\. We're open until \{facts\.hours\.closes\('Mo-Fr'\)\}\. Nell/);
});
test('a site made before the shared wording is left as it is', async t => {
  const project = await finished(room(t)); fs.rmSync(`${project}/src/launch/facts.ts`); edit(project, about, 'Nell cuts', "We're open until 5pm. Nell cuts");
  assert.equal(swapTyped(project, site).swapped.length, 0); assert.ok(typed(project, site).some(item => item.text === '5pm')); assert.match(read(project, about), /until 5pm/);
});
test('a page with its own use of the name, or a number that dials somewhere else, is left as it is', async t => {
  const project = await finished(room(t)); edit(project, about, "import Enquire", "const facts = ['Two people'];\nimport Enquire"); edit(project, about, 'Nell cuts', "{facts[0]} We're open until 5pm. Nell cuts");
  const text = read(project, about); swapTyped(project, site); assert.equal(read(project, about), text, 'facts already means something here');
  // A record with no country says nothing about how to dial from abroad, and a London number isn't an Australian one.
  const london = { name: 'x', business: { ...business, telephone: '020 7946 0120', address: { street: '', suburb: '', state: '', postcode: '', country: '' } } }; write(project, 'src/components/Enquire.astro', read(project, 'src/components/Enquire.astro').replace(/href=(?:"tel:[^"]*"|\{[^}]*\})/, 'href="tel:+442079460120"'));
  swapTyped(project, london); assert.match(read(project, 'src/components/Enquire.astro'), /tel:\+442079460120/);
});
