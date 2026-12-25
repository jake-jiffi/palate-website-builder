// Times and prices as people type them, and the record's own wording put in their place.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { otherHours, timesIn, inShape, minutesOf, daysSaid } from '../live/open/wording.mjs';
import { execute } from '../live/cli.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const about = 'src/pages/about/index.astro', fact = (project, input) => { const file = `${project}-in.json`; fs.writeFileSync(file, JSON.stringify(input)); return execute({ command: 'fact', project, input: file }); };
test('a time is found however it is typed, and only a time is', () => {
  const said = text => timesIn(text).map(item => [item.text, item.could.map(at => at / 60).join('/')]);
  assert.deepEqual(said('Mon–Fri, 8am to 5.30pm'), [['8am', '8'], ['5.30pm', '17.5']]); assert.deepEqual(said('17:00, midday and 5 p.m.'), [['17:00', '17'], ['midday', '12'], ['5 p.m.', '17']]);
  assert.deepEqual(said('Tue-Fri 9-5, Sat 9-2'), [['9', '9/21'], ['5', '5/17'], ['9', '9/21'], ['2', '2/14']]); assert.deepEqual(said("We shut at 5, or 6 o'clock"), [['5', '5/17']]); assert.deepEqual(said('9-5 people'), []); assert.deepEqual(said('$5pm, 15pm, v1.5pm'), []);
});
test('a time keeps the shape it was written in', () => {
  for (const [like, want] of [['5pm', '4pm'], ['5 pm', '4 pm'], ['5:00pm', '4:00pm'], ['5.00 p.m.', '4.00 p.m.'], ['17:00', '16:00'], ['5PM', '4PM'], ['5', '4'], ['5.00', '4.00']]) { assert.equal(inShape(960, like), want); if (/\D$|:/.test(like)) assert.equal(minutesOf(like), 1020); }
  assert.equal(inShape(990, '5pm'), '4:30pm'); assert.equal(inShape(990, '5'), '4:30'); assert.deepEqual(daysSaid('Mon to Thu'), ['Mo', 'Tu', 'We', 'Th']); assert.deepEqual(daysSaid('Tuesday and Friday'), ['Tu', 'Fr']);
});
test('a page that gives other hours than the record is noticed, and the record\'s own wording isn\'t', () => {
  const early = ['Mo-Th 08:00-17:00', 'Fr 08:00-15:00']; assert.deepEqual(otherHours('Open Monday to Friday, 8am to 5pm. Friday 8am to 3pm.', early), ['Monday to Friday, 8am to 5pm']);
  assert.deepEqual(otherHours('Monday to Friday, 8am to 5pm (3pm Friday). Monday to Thursday 8am to 5pm', early), []); assert.deepEqual(otherHours('Thursday 24 December, Christmas Eve 8am to 12pm. Classes 6pm to 7pm.', early), []); assert.deepEqual(otherHours('Monday 9am to 5pm', []), []);
});
test('a yes ties a line to the record in words, attributes, strings and lists, and leaves everything round it alone', async t => {
  const project = await finished(room(t)); edit(project, 'src/site.ts', 'prices: []', "prices: ['Re-webbing from $45', 'Zips $30']"); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'");
  edit(project, about, '<p class="rise">', `<!-- open until 4pm -->
        <p title="Open until 4pm">Open Monday to Friday, 8am to 4pm. Re-webbing from $45, zips $30.</p>
        <select>{['Before 4pm', "It's urgent, \`now\`"].map(when => <option>{when}</option>)}<option value="late">After 4:00pm</option></select>
        <p>{Boolean(1) && <b>Come before 4pm</b>} {\`or by 4pm\`} {/* until 4pm */}</p><script>console.log('until 9pm');</script><p class="rise">`);
  write(project, 'src/data/when.ts', "export const when = ['Drop off before 4pm'];\n"); const before = read(project, about);
  await fact(project, { from: '4pm', to: '3pm' }); await fact(project, { price: 'Re-webbing', to: '$50' }); assert.equal(read(project, about), before); assert.equal((await fact(project, { lines: 'all', said: 'Yes, all of those' })).ok, true); const text = read(project, about);
  assert.match(text, /import \{ facts \} from '\.\.\/\.\.\/launch\/facts';/); assert.match(text, /title=\{`Open until \$\{facts\.hours\.closes\('Mo-Fr'\)\}`\}/); assert.match(text, /Monday to Friday, 8am to \{facts\.hours\.closes\('Mo-Fr'\)\}\. Re-webbing from \{facts\.price\('Re-webbing'\)\}, zips \$30\./);
  assert.match(text, /\[`Before \$\{facts\.hours\.closes\('Mo-Fr'\)\}`, "It's urgent, `now`"\]/); assert.match(text, /After 3:00pm/, 'a shape the record can\'t say is retyped'); assert.match(text, /<b>Come before \{facts\.hours\.closes/); assert.match(text, /`or by \$\{facts\.hours\.closes\('Mo-Fr'\)\}`/);
  assert.match(text, /<!-- open until 4pm -->/); assert.match(text, /\/\* until 4pm \*\//); assert.match(text, /'until 9pm'/); assert.match(read(project, 'src/data/when.ts'), /^import \{ facts \} from '\.\.\/launch\/facts';\nexport const when = \[`Drop off before/);
});
test('a site made before the shared wording is retyped, not tied', async t => {
  const project = await finished(room(t)); fs.rmSync(`${project}/src/launch/facts.ts`); edit(project, about, 'Nell cuts', 'Open until 4pm. Nell cuts'); await fact(project, { from: '4pm', to: '3pm' }); await fact(project, { lines: 'all', said: 'yes' }); assert.match(read(project, about), /Open until 3pm\. Nell/); assert.doesNotMatch(read(project, about), /facts/);
});
