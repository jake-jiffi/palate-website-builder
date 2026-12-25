// Changing the hours, a day or a price on a site that is really built: what the pages, the form, the search
// labels and the answer-engine summary say afterwards. Needs the starter's packages, so it's on the slow list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { finished, edit, read, write, build, copy, link } from './lib/keep-site.mjs';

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
<BaseLayout title="Contact | Wattle Street Upholstery" description="Open Monday to Friday, 8am to 5pm." image="/img/share.png"><main><h1>Contact</h1><p>We're here Monday to Friday, 8am to 5pm, and Saturday 8am to 12pm. Drop off by 5:00 pm. We close at 5:00 pm on weekdays.</p><Hours />
<label>When suits? <select><option>Before 5pm</option><option>Saturday until 5pm by arrangement</option></select></label><p>Our re-webbing is from $45. New arms from $45.</p></main></BaseLayout>
`);
  link(project); build(project); return made = { root, project };
};
let turn = 0; const fresh = async () => { const { root, project } = await siteBefore(); return copy(project, root, `copy-${turn++}`); };
const fact = async (project, input) => { const file = path.join(path.dirname(project), `in-${turn++}.json`); fs.writeFileSync(file, JSON.stringify(input)); process.env.SITE_URL = 'https://wattlestreet.example'; try { return await execute({ command: 'fact', project, input: file }); } finally { delete process.env.SITE_URL; } };
const html = (project, page = 'contact/index.html') => read(project, `dist/${page}`);

test('closing an hour earlier changes what reads the record at once, and what was typed once the owner says so', async () => {
  const project = await fresh(), done = await fact(project, { from: '5pm', to: '4pm' });
  assert.equal(done.ok, true); assert.match(done.say[0], /now Monday to Friday 8am to 4pm, Saturday 8am to 12pm/); assert.match(read(project, 'src/site.ts'), /hours: \['Mo-Fr 08:00-16:00', 'Sa 08:00-12:00'\] as string\[\]/);
  assert.match(html(project), /Monday to Friday<\/dt>[^]*?8am to 4pm/); assert.match(html(project, 'index.html'), /Mo-Fr 08:00-16:00/); assert.match(read(project, 'dist/llms.txt'), /08:00-16:00/); assert.match(html(project), /<option[^>]*>Before 5pm/); assert.match(html(project), /We're here Monday to Friday, 8am to 5pm/);
  const shows = done.shows.join('\n'); assert.match(shows, /What Google is told \(opening hours\)/); assert.match(shows, /answer engines/); assert.doesNotMatch(shows, /Before/);
  const asked = done.ask.map(line => line.says).join('\n'); for (const line of [/We're here Monday to Friday/, /Drop off by 5:00 pm/, /Before 5pm/, /Saturday until 5pm by arrangement/, /rebuild chairs in Newtown/, /^Open Monday to Friday, 8am to 5pm\.$/m]) assert.match(asked, line);
  const stays = done.ask.find(line => /arrangement/.test(line.says)).id, answer = await fact(project, { lines: 'all', leave: [stays], said: 'All but the Saturday one' }), page = html(project); assert.equal(answer.ok, true, JSON.stringify(answer));
  assert.match(page, /Monday to Friday, 8am to 4pm, and Saturday 8am to 12pm\. Drop off by 4:00 pm\./); assert.match(page, /<option[^>]*>Before 4pm/); assert.match(page, /content="Open Monday to Friday, 8am to 4pm\."/); assert.match(html(project, 'index.html'), /open until 4pm on weekdays/); assert.doesNotMatch(page.replace(/Saturday until 5pm by arrangement/, ''), /5(?::00)? ?pm/); assert.match(answer.shows.join('\n'), /"Before 5pm" is now "Before 4pm"/);
});
test('closing early on Fridays asks for new words where one time won\'t do', async () => {
  const project = await fresh(), done = await fact(project, { hours: ['Mo-Th 08:00-17:00', 'Fr 08:00-15:00', 'Sa 08:00-12:00'] }); assert.match(html(project), /Monday to Thursday<\/dt>[^]*?8am to 5pm[^]*?Friday<\/dt>[^]*?8am to 3pm/);
  assert.ok(done.ask.length >= 4); assert.ok(done.ask.every(line => line.becomes === null)); assert.match(done.say.join(' '), /needs new words, because one time won't do any more/);
});
test('one early finish is one day, and clears itself away', async () => {
  const project = await fresh(), year = new Date().getFullYear() + 1, done = await fact(project, { day: `${year}-03-05 08:00-13:00 early finish` });
  assert.match(done.say.join(' '), /5 March is now 8am to 1pm \(early finish\)\. Every other day stays the same/); assert.match(html(project), /5 March, early finish/); assert.match(html(project, 'index.html'), new RegExp(`"validFrom":"${year}-03-05"`)); assert.doesNotMatch(read(project, 'src/site.ts'), /2020-01-01/, 'a day long gone goes too');
  const back = await fact(project, { day: `${year}-03-05 usual` }); assert.match(back.say.join(' '), /back to your usual hours/); assert.doesNotMatch(html(project), /5 March/);
  await assert.rejects(fact(project, { day: '2020-01-01 closed' }), /has already been/);
});
test('a real publish check goes ahead with a question open, and names every line both times', async () => {
  const project = await fresh(); fs.rmSync(path.join(project, 'src/pages/contact'), { recursive: true }); edit(project, 'src/pages/about/index.astro', 'Nell cuts', 'Drop off by 5:00 pm. Nell cuts'); await fact(project, { from: '5pm', to: '4pm' }); const publish = async anyway => { const began = Date.now(), answer = await execute({ command: 'keep', event: 'publish', project, anyway }); return { ...answer, took: Date.now() - began }; };
  // This fixture has faults of its own, so the owner chooses to go ahead with them.
  await publish(); const first = await publish('They want it up today');
  for (const each of [first, await publish()]) { assert.equal(each.ok, true, each.do); assert.match(each.live || '', /2 lines somebody typed still say.*Drop off by 5:00 pm/); assert.ok(each.took < 160_000, String(each.took)); }
});
test('a price changes in the record, and typed amounts wait for the owner', async () => {
  const project = await fresh(), done = await fact(project, { price: 're-webbing', to: '$60' }); assert.match(read(project, 'src/site.ts'), /'Re-webbing from \$60', 'Zips from \$45'/); assert.match(html(project), /Our re-webbing is from \$45/);
  assert.deepEqual(done.ask.map(line => line.becomes), ['Our re-webbing is from $60.', 'New arms from $60.']); await fact(project, { lines: [done.ask[0].id], leave: [done.ask[1].id], said: 'Only the first' }); assert.match(html(project), /Our re-webbing is from \$60\. New arms from \$45\./);
  await assert.rejects(fact(project, { price: 'from', to: '$60' }), /More than one price/); await assert.rejects(fact(project, { price: 'Zips', to: 'sixty' }), /Give the new price/);
});
test('hours nobody can read change nothing', async () => {
  const project = await fresh(), before = read(project, 'src/site.ts');
  await assert.rejects(fact(project, { hours: ['weekdays 9-5'] }), /isn't/); await assert.rejects(fact(project, { hours: 'Mo-Fr 08:00-16:00' }), /whole week/); assert.equal(read(project, 'src/site.ts'), before);
  assert.match((await fact(project, { hours: ['Mo-Fr 08:00-17:00', 'Sa 08:00-12:00'] })).say[0], /already the hours/);
});
