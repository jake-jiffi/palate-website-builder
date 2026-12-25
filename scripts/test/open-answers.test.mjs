// What an answer reaches. It covers the lines the question showed, as they stood when it was asked, and nothing
// else: not a line added since, not one that only reads the same, and never one the owner said no to.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { answer, note, settle } from '../live/open/lines.mjs';
import { setRecord } from '../live/open/record.mjs';
import { remember, undo } from '../live/open/undo.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const about = 'src/pages/about/index.astro', visit = 'src/pages/visit/index.astro', other = 'src/pages/mittagong/index.astro', shops = 'src/data/shops.json', md = 'src/pages/shops.md';
const page = (title, body) => `---\nimport BaseLayout from '../../layouts/BaseLayout.astro';\n---\n<BaseLayout title="${title} | Saltbush Clay" description="Pots."><main>${body}</main></BaseLayout>\n`;
const run = (project, command, input, more = {}) => { const args = { command, project, ...more }; if (input) { args.input = path.join(path.dirname(project), 'in.json'); fs.writeFileSync(args.input, JSON.stringify(input)); } return execute(args); }, fact = (project, input) => run(project, 'fact', input);
async function studio(t, files) { const project = await finished(room(t)); edit(project, 'src/site.ts', "['Mo-Fr 08:00-16:00']", "['Tu-Fr 09:00-17:00']"); write(project, about, page('About', '<h1>About</h1><p>Pots.</p>')); for (const [name, text] of Object.entries(files)) write(project, name, text); return project; }
const move = (project, from, to) => fact(project, { from, to });

test('yes to all is yes to the lines that were shown, and a page added since is asked about', async t => {
  const project = await studio(t, { [visit]: page('Visit', '<h1>Visit</h1><p>We\'re open until 5pm.</p>') }); assert.equal((await move(project, '5pm', '4pm')).ask.length, 1); write(project, other, page('Mittagong', '<h1>Mittagong</h1><p>We\'re open until 5pm.</p>')); await run(project, 'keep', null, { event: 'edit' });
  const done = await fact(project, { lines: 'all', said: 'Yes' }); assert.match(done.say.join(' '), /1 line changed/); assert.match(read(project, visit), /facts\.hours\.closes/); assert.match(read(project, other), /We're open until 5pm\./); assert.equal(done.ask.length, 1); assert.match(done.say.join(' '), /Mittagong/i);
});
test('a no stays with its line when another like it is added above', async t => {
  const twin = (...names) => page('Shops', `<h1>Shops</h1>${names.map(name => `<h2>${name}</h2><p>Come by bus or on foot.</p><p>Open until 5pm.</p>`).join('')}`), project = await studio(t, { [visit]: twin('Mittagong') }), first = await move(project, '5pm', '4pm'); assert.match(first.say.join(' '), /under "Mittagong"/); await fact(project, { leave: [first.ask[0].id], said: 'No, that is the other shop' });
  write(project, visit, twin('Berrima', 'Mittagong')); const next = await move(project, '4pm', '3pm'); assert.ok(next.ask.every(line => line.under)); const berrima = next.ask.find(line => line.under === 'Berrima'); await fact(project, { lines: [berrima.id], said: 'Berrima closes then' }); assert.match(read(project, visit), /Berrima<\/h2><p>Come by bus or on foot\.<\/p><p>Open until \{facts/); assert.match(read(project, visit), /Mittagong<\/h2><p>Come by bus or on foot\.<\/p><p>Open until 5pm\./);
});
test('a yes never spreads to a line added later, in data or in markdown', async t => {
  const list = rows => `${JSON.stringify(rows.map(([name, at]) => ({ name, hours: `We are open Tuesday to Friday, 9am to ${at}.` })), null, 2)}\n`, notes = rows => `# Shops\n\n${rows.map(([name, at]) => `## ${name}\n\nWe are open until ${at}.\n`).join('\n')}`, project = await studio(t, { [shops]: list([['Berrima', '5pm'], ['Mittagong', '5pm']]), [md]: notes([['Berrima', '5pm'], ['Mittagong', '5pm']]) });
  const asked = await move(project, '5pm', '4pm'); assert.equal(asked.ask.length, 4); const no = asked.ask.filter(line => line.under === 'Mittagong').map(line => line.id); assert.equal(no.length, 2, JSON.stringify(asked.ask));
  const done = await fact(project, { lines: 'all', leave: no, said: 'Berrima only' }); assert.match(done.say.join(' '), /2 lines changed\. 2 stay as they are/); assert.doesNotMatch(done.say.join(' '), /waiting|Shall I/); assert.equal(done.ask, undefined);
  write(project, shops, list([['Bowral', '4pm'], ['Berrima', '4pm'], ['Mittagong', '5pm']])); write(project, md, notes([['Mittagong', '4pm'], ['Berrima', '4pm']])); const before = [read(project, shops), read(project, md)]; const next = await move(project, '4pm', '3pm'); assert.deepEqual([read(project, shops), read(project, md)], before, 'nothing follows by itself'); assert.ok(next.ask.some(line => line.under === 'Bowral'));
});
test('the question says which item, in the owner\'s words, and shows no code', async t => {
  const rows = [{ name: 'Berrima', hours: 'We are open Tuesday to Friday, 9am to 5pm.' }, { name: 'Mittagong', hours: 'We are open Tuesday to Friday, 9am to 5pm.' }], project = await studio(t, { [shops]: JSON.stringify(rows), 'src/data/list.yaml': 'shops:\n  - name: Berrima\n    hours: Open until 5pm\n  - name: Mittagong\n    hours: Open until 5pm\n', 'src/data/more.ts': "export const more = [{ shop: 'Bowral', at: { hours: 'Open until 5pm' } }];\n", [visit]: `---\nimport BaseLayout from '../../layouts/BaseLayout.astro';\nimport shops from '../../data/shops.json';\n---\n<BaseLayout title="Visit | Saltbush" description="x"><h1>Visit</h1>{shops.map(one => <p>{one.hours}</p>)}</BaseLayout>\n` });
  const { say, ask } = await move(project, '5pm', '4pm'), text = say.join('\n'); assert.equal(ask.length, 5); assert.match(text, /The visit page, in "shops", under "Berrima": "We are open Tuesday to Friday, 9am to 5pm\." would become/); assert.match(text, /under "Mittagong": "We are open/); assert.match(text, /"list".*under "Berrima": "(?:hours: )?Open until 5pm/); assert.match(text, /under "Bowral": "Open until 5pm"/); assert.doesNotMatch(text, /"hours":|""/);
});
test('the old and the new never look the same, however long the line is', async t => {
  const long = `${'We throw every pot by hand, and glaze it with ash from the kiln, '.repeat(8)}and the door is open until 5pm, ${'and there is tea, '.repeat(20)}and the kiln is lit until 5pm`, project = await studio(t, { [visit]: page('Visit', `<h1>Visit</h1><p>${long}.</p>`) }), { say } = await move(project, '5pm', '4pm'), [, old, now] = /: "([^"]*)" would become "([^"]*)"/.exec(say.join('\n')); assert.notEqual(old, now); assert.equal(old.match(/5pm/g).length, 2); assert.equal(now.match(/4pm/g).length, 2);
});
test('two lines nobody could tell apart are said to be, and a yes to all leaves them', async t => {
  const block = '<h2>Hours</h2><p>Open until 5pm.</p>', filler = `<p>${'Same words all the way down. '.repeat(20)}</p>`, project = await studio(t, { [visit]: page('Visit', `<h1>Visit</h1>${filler}${block}${filler}${block}${filler}${block}${filler}<p>We close at 5pm.</p>`) }), asked = await move(project, '5pm', '4pm'); assert.match(asked.say.join(' '), /I can't tell these apart/); const was = read(project, visit).match(/Open until 5pm/g).length;
  const done = await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(read(project, visit).match(/Open until 5pm/g).length, was); assert.match(read(project, visit), /We close at \{facts/); assert.match(done.say.join(' '), /can't tell these apart/);
});
test('a line edited, moved or doubled since the question is left alone and asked about again', async t => {
  const body = middle => page('Visit', `<h1>Visit</h1><h2>Berrima</h2><p>By the bridge.</p>${middle}<h2>Mittagong</h2><p>By the library.</p>`), line = '<p>Open until 5pm.</p>', changes = { edited: body('<p>Now open until 5pm.</p>'), moved: page('Visit', `<h1>Visit</h1><h2>Berrima</h2><p>By the bridge.</p><h2>Mittagong</h2><p>By the library.</p>${line}`), doubled: body(line + line), 'beside something new': body(`<p>This is the bakery now.</p>${line}`) };
  for (const [name, text] of Object.entries(changes)) { const project = await studio(t, { [visit]: body(line) }); await move(project, '5pm', '4pm'); write(project, visit, text); const done = await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(read(project, visit), text, name); assert.ok(done.ask.length, name); assert.match(done.say.join(' '), /has changed since I asked/, name); }
  // Too far off to be part of what's round the line, so only the count knows.
  const long = body(line).replace('</main>', `<p>${'Clay, water and patience. '.repeat(20)}</p></main>`), far = await studio(t, { [visit]: long }), more = long.replace('</main>', `<h2>Bowral</h2>${line}</main>`); await move(far, '5pm', '4pm'); write(far, visit, more); await fact(far, { lines: 'all', said: 'Yes' }); assert.equal(read(far, visit), more, 'doubled a long way off');
  const project = await studio(t, { [visit]: body(line) }); await move(project, '5pm', '4pm'); await setRecord(project, 'hours', ['Tu-Fr 09:00-15:00']); const done = await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(read(project, visit), body(line), 'they said yes to 4pm, not 3pm'); assert.match(done.ask[0].becomes, /3pm/);
});
test('an old time on a page written later is nobody\'s question, and one that was there still is', async t => {
  const project = await studio(t, { [visit]: page('Visit', '<h1>Visit</h1><p>Open until 5pm.</p>') }); await move(project, '5pm', '4pm'); write(project, other, page('Market', '<h1>Market</h1><p>The Sunday market runs until 5pm.</p>')); let { unanswered } = await run(project, 'status'); assert.match(unanswered, /^1 line/); assert.doesNotMatch(unanswered, /market/); await fact(project, { lines: 'all', said: 'yes' }); assert.equal((await run(project, 'status')).unanswered, undefined);
  const next = await move(project, '4pm', '3pm'); assert.equal(next.ask, undefined, 'the market\'s 5pm was never ours'); write(project, other, page('Market', '<h1>Market</h1><p>We close at 3pm.</p>')); assert.equal((await move(project, '3pm', '2pm')).ask.length, 1, 'a page that says the time that is changing is asked about');
  edit(project, visit, '<h1>', '<p>Open until 5pm.</p><h1>'); assert.match((await run(project, 'status')).unanswered || '', /Open until 5pm/, 'an old time typed back into a page that was there is a slip');
});
test('a no lasts through an edit beside the line, and ends when it could be about something else', async t => {
  const body = (before, after, head = 'Mittagong') => page('Visit', `<h1>Visit</h1><h2>${head}</h2><p>${before}</p><p>Open until 5pm.</p><p>${after}</p>`), refused = async () => { const project = await studio(t, { [visit]: body('Teh second shop.', 'By the library.') }), asked = await move(project, '5pm', '4pm'); await fact(project, { leave: [asked.ask[0].id], said: 'The other shop' }); return project; }, open = async project => (await run(project, 'status')).unanswered;
  let project = await refused(); write(project, visit, body('The second shop.', 'By the library.')); assert.equal(await open(project), undefined, 'a typo put right'); await move(project, '4pm', '3pm'); await fact(project, { lines: 'all', said: 'yes' }).catch(() => {}); assert.match(read(project, visit), /Open until 5pm/);
  write(project, visit, body('Our own shop.', 'By the bridge.')); assert.match(await open(project) || '', /Open until 5pm/, 'nothing round it is what it was'); project = await refused(); write(project, visit, body('Teh second shop.', 'By the library.', 'Berrima')); assert.match(await open(project) || '', /Berrima/, 'another shop\'s name is over it'); project = await refused(); write(project, visit, body('Teh second shop.', 'By the library.').replace('<p>Open until 5pm.</p>', '<p>Open until 5pm.</p>'.repeat(2))); assert.match(await open(project) || '', /^2 lines/, 'and now either could be the one');
});
test('a no given after an edit beside its line is kept, and a bare yes never reaches it', async t => {
  const body = near => page('Visit', `<h1>Visit</h1><h2>Berrima</h2><p>By the bridge.</p><p>Open until 5pm.</p><h2>Mittagong</h2><p>${near}</p><p>Open until 5pm.</p><p>Ring first.</p>`), project = await studio(t, { [visit]: body('Teh second shop.') }), mittagong = () => read(project, visit).split('Mittagong')[1], { ask } = await move(project, '5pm', '4pm'), no = ask.find(line => line.under === 'Mittagong').id;
  write(project, visit, body('The second shop.')); const done = await fact(project, { lines: 'all', leave: [no], said: 'All but Mittagong' }); assert.match(done.say.join(' '), /1 stays as it is/); assert.ok(!(done.ask || []).some(line => line.under === 'Mittagong'), JSON.stringify(done.ask)); await fact(project, { lines: 'all', said: 'Yes' }).catch(() => {}); assert.match(mittagong(), /Open until 5pm\./);
});
test('a no follows its line when the page is renamed, before the answer or after it', async t => {
  const text = page('Mittagong', '<h1>Mittagong</h1><p>Open until 5pm.</p>'), rename = (project, from, to) => { fs.rmSync(path.join(project, path.dirname(from)), { recursive: true }); write(project, to, text); }, second = 'src/pages/second-shop/index.astro', third = 'src/pages/third/index.astro', project = await studio(t, { [other]: text, [visit]: page('Visit', '<h1>Visit</h1><p>Open until 5pm.</p>') }), { ask } = await move(project, '5pm', '4pm');
  rename(project, other, second); const done = await fact(project, { lines: 'all', leave: [ask.find(line => line.file === other).id], said: 'All but Mittagong' }); assert.match(done.say.join(' '), /1 line changed\. 1 stays as it is/); assert.equal(done.ask, undefined); await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(read(project, second), text);
  await move(project, '4pm', '3pm'); rename(project, second, third); assert.equal((await run(project, 'status')).unanswered, undefined); await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(read(project, third), text);
  // A yes isn't carried to a page they weren't shown.
  const next = await studio(t, { [other]: text }); await move(next, '5pm', '4pm'); rename(next, other, second); const yes = await fact(next, { lines: 'all', said: 'Yes' }); assert.equal(read(next, second), text); assert.equal(yes.ask.length, 1);
});
test('two lines alike on one side each keep their own no', async t => {
  const line = '<p>Open until 5pm.</p>', filler = `<p>${'Same words all the way down. '.repeat(20)}</p>`, body = page('Shops', `<h1>Shops</h1><p>The bridge.</p>${line}${filler}<p>The library.</p>${line}${filler}<p>We close at 5pm.</p>`), project = await studio(t, { [visit]: body }), { ask } = await move(project, '5pm', '4pm'), nos = ask.filter(one => /^Open/.test(one.says)).map(one => one.id); assert.equal(nos.length, 2);
  const done = await fact(project, { lines: 'all', leave: nos, said: 'Only the last one' }); assert.match(done.say.join(' '), /1 line changed\. 2 stay as they are/); assert.equal(done.ask, undefined); await fact(project, { lines: 'all', said: 'Yes' }).catch(() => {}); assert.equal(read(project, visit).match(/Open until 5pm/g).length, 2);
  // Changing their mind about one leaves the no on the other.
  await fact(project, { lines: [done.theirs[0].id], said: 'The bridge is ours' }); await fact(project, { lines: 'all', said: 'Yes' }).catch(() => {}); assert.match(read(project, visit), /The bridge\.<\/p><p>Open until \{facts/); assert.match(read(project, visit), /The library\.<\/p><p>Open until 5pm/);
});
test('an owner can change their mind about a line at any time, by naming it', async t => {
  const body = near => page('Visit', `<h1>Visit</h1><h2>Mittagong</h2><p>${near}</p><p>Open until 5pm.</p><p>Ring first.</p>`), project = await studio(t, { [visit]: body('Teh second shop.') }), { ask } = await move(project, '5pm', '4pm'), no = await fact(project, { leave: [ask[0].id], said: 'Not that one' }); assert.equal(no.ask, undefined); assert.equal(no.theirs.length, 1); assert.doesNotMatch(no.say.join(' '), /Shall I/);
  await fact(project, { lines: 'all', said: 'Yes' }); assert.match(read(project, visit), /Open until 5pm/, 'a yes that names nothing changes nothing');
  // Nothing is open, and the line is told by what stands round it now.
  write(project, visit, body('The second shop.')); const id = /([0-9a-f]{6}) "Open until 5pm\."/.exec(await fact(project, { lines: ['nope'], said: 'x' }).catch(error => error.message))[1]; const done = await fact(project, { lines: [id], said: 'Mittagong is ours now' }); assert.match(done.say.join(' '), /1 line changed/); assert.match(read(project, visit), /Open until \{facts/); assert.equal((await run(project, 'status')).unanswered, undefined);
});
test('an undo puts the words back and keeps every no', async t => {
  const body = page('Visit', '<h1>Visit</h1><h2>Berrima</h2><p>Open until 5pm.</p><h2>Mittagong</h2><p>Open until 5pm.</p><h2>Bowral</h2><p>Open until 5pm.</p>'), project = await studio(t, { [visit]: body }), at = name => /<\/h2><p>(.*?)<\/p>/.exec(read(project, visit).slice(read(project, visit).indexOf(`>${name}<`)))[1], { ask } = await move(project, '5pm', '4pm'), no = ask.find(line => line.under === 'Mittagong').id;
  await fact(project, { lines: 'all', leave: [no], said: 'Not Mittagong' }); await run(project, 'undo'); assert.equal(read(project, visit), body, 'the words are back'); assert.match((await run(project, 'status')).unanswered, /^2 lines/); const again = await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(at('Mittagong'), 'Open until 5pm.'); assert.match(at('Berrima'), /facts/); assert.match(again.say.join(' '), /2 lines changed\. 1 stays, because you said it isn't yours/);
  // Back past the change of hours itself, and round again.
  while ((await run(project, 'undo', { look: true })).points.length && !/09:00-17:00/.test(read(project, 'src/site.ts'))) await run(project, 'undo', { to: (await run(project, 'undo', { look: true })).points.at(-1).id }); assert.equal(read(project, visit), body); const round = await move(project, '5pm', '3pm'), said = round.say.join('\n'); assert.deepEqual(round.ask.map(line => line.under), ['Berrima', 'Bowral']); assert.match(said, /You said this isn't yours, so it stays: .*under "Mittagong": "Open until 5pm\."/); await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(at('Mittagong'), 'Open until 5pm.');
  await run(project, 'undo'); const named = await move(project, '3pm', '2pm'); await fact(project, { lines: [named.theirs[0].id], said: 'Mittagong too now' }); assert.match(at('Mittagong'), /facts/, 'naming it changes it'); assert.equal(at('Berrima'), 'Open until 5pm.');
});
test('an old phone number is a slip on any page, whenever it was written', async t => {
  const project = await studio(t, {}); await move(project, '02 5550 0120', '02 5550 0199'); await fact(project, { lines: 'all', said: 'yes' }); write(project, other, page('Mittagong', '<h1>Mittagong</h1><p>Ring 02 5550 0120.</p>')); assert.match((await run(project, 'status')).unanswered, /Ring 02 5550 0120/);
});
test('a page renamed after a no isn\'t asked about, and never changes', async t => {
  const project = await studio(t, { [other]: page('Mittagong', '<h1>Mittagong</h1><p>Open until 5pm.</p>') }), asked = await move(project, '5pm', '4pm'); await fact(project, { leave: [asked.ask[0].id], said: 'The other shop' }); const text = read(project, other); fs.rmSync(path.join(project, 'src/pages/mittagong'), { recursive: true }); write(project, 'src/pages/second-shop/index.astro', text); assert.equal((await run(project, 'status')).unanswered, undefined); await move(project, '4pm', '3pm'); await fact(project, { lines: 'all', said: 'yes' }).catch(() => {}); assert.equal(read(project, 'src/pages/second-shop/index.astro'), text);
});

/** The same numbers every time, so a failure can be looked at. */
const dice = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const NAMES = ['Berrima', 'Mittagong', 'Bowral', 'Moss Vale'], SAYS = ['Open until 5pm.', 'We close at 5pm.', 'The bus runs until 5pm.'], TIMES = ['5pm', '4pm', '3pm'], CLOSE = { '5pm': 17, '4pm': 16, '3pm': 15 };
const KINDS = {
  astro: { file: n => `src/pages/r${n}/index.astro`, draw: rows => page('Shops', `<h1>Shops</h1>${rows.map(row => `\n<section><h2>${row.shop}</h2>\n<p>${row.text}</p></section>`).join('')}`), row: /^<p>(.*)<\/p>/ },
  json: { file: n => `src/data/r${n}.json`, draw: rows => JSON.stringify(rows.map(row => ({ name: row.shop, says: row.text })), null, 1), row: /^\s*"says": "(.*)"$/ },
  md: { file: n => `src/pages/r${n}.md`, draw: rows => `# Shops\n\n${rows.map(row => `## ${row.shop}\n\n${row.text}\n`).join('\n')}`, row: /^((?:Open|We|The) .*)$/ },
};
test('hundreds of random edits between the question and the answer never let an answer reach the wrong line', async t => {
  t.mock.method(fs, 'fsyncSync', () => {}); // waiting for the disk at every save is most of the time this would take
  const project = await studio(t, {}), roll = dice(20261226), below = n => Math.floor(roll() * n), pick = list => list[below(list.length)], began = Date.now(); let ids = 0, changed = 0, refused = 0, held = 0, edits = 0, undone = 0, again = 0, kept = 0;
  const row = (shop = pick(NAMES), text = pick(SAYS)) => ({ shop, text, id: ids++ }), name = one => KINDS[one.kind].file(one.n), draw = one => KINDS[one.kind].draw(one.rows), save = one => write(project, name(one), draw(one));
  // What each row says now, and the row a line of the file holds. A tied row says whatever the record does.
  const lines = one => read(project, name(one)).split('\n'), says = (one, at) => lines(one).flatMap(line => KINDS[one.kind].row.exec(line)?.[1].replace(/\{facts\.hours\.closes\([^)]*\)\}/, at) ?? []), rowAt = (one, line) => one.rows[lines(one).slice(0, line).filter(text => KINDS[one.kind].row.test(text)).length - 1];
  for (let round = 0; round < 200; round++) {
    let n = 0; const fresh = () => ({ kind: pick(Object.keys(KINDS)), n: n++, rows: Array.from({ length: 1 + below(3) }, () => row()) }), pages = Array.from({ length: 1 + below(3) }, fresh), hours = at => [`Tu-Fr 09:00-${CLOSE[at]}:00`];
    fs.rmSync(path.join(project, '.palate/facts.json'), { force: true }); fs.rmSync(path.join(project, '.palate/undo'), { recursive: true, force: true }); setRecord(project, 'hours', hours('5pm')); pages.forEach(save);
    for (const [step, at] of TIMES.slice(1).entries()) {
      const before = pages.map(one => read(project, name(one))); setRecord(project, 'hours', hours(at)); note(project, { hours: hours(TIMES[step]) }); const { ask } = await settle(project); assert.deepEqual(pages.map(one => read(project, name(one))), before, 'asking changes nothing');
      const rowIds = new Map(ask.map(line => [line, rowAt(pages.find(one => name(one) === line.file), line.line).id])), rowOf = line => rowAt(pages.find(one => name(one) === line.file), line.line).id, clear = ask.filter(line => !line.twin), leave = clear.filter(() => roll() < 0.35), yes = new Map(clear.filter(line => !leave.includes(line)).map(line => [rowOf(line), line])), stood = new Map(pages.map(one => [one, { file: name(one), text: read(project, name(one)), order: one.rows.map(each => each.id), rows: one.rows.map(each => `${each.shop} ${each.text}`) }]));
      for (let left = below(4); left > 0; left--) {
        const one = pick(pages), { rows } = one, i = below(rows.length); if (one.tied) continue; edits++;
        const what = { add: () => rows.splice(i, 0, row()), copy: () => rows.length && rows.splice(below(rows.length + 1), 0, row(rows[i].shop, rows[i].text)), move: () => { const [moved] = rows.splice(i, 1); if (moved) rows.splice(below(rows.length + 1), 0, moved); }, delete: () => rows.splice(i, 1), rename: () => { fs.rmSync(path.join(project, name(one))); one.n = n++; }, page: () => { const more = fresh(); if (rows[i]) more.rows = [row(rows[i].shop, rows[i].text)]; pages.push(more); save(more); } };
        pick(Object.values(what))(); save(one);
      }
      const old = pages.map(one => says(one, at)), same = pages.map(one => stood.get(one)?.file === name(one) && stood.get(one).text === read(project, name(one))); const point = remember(project), noOf = new Map(leave.map(line => [line, rowIds.get(line)])), stands = []; 
      // A no holds while its name and the rows to one side of it are as they were, and no other row reads the same. On a renamed page, both sides have to be.
      for (const [i, one] of pages.entries()) { const was = stood.get(one), now = one.rows.map(each => `${each.shop} ${each.text}`), order = same[i] ? was?.order : one.rows.map(each => each.id); if (was) for (const id of noOf.values()) { const from = was.order.indexOf(id), to = order.indexOf(id), like = (...ends) => was.rows.slice(...ends[0]).join('|') === now.slice(...ends[1]).join('|'); if (from >= 0 && to >= 0 && was.rows[from] === now[to] && now.filter(row => row === now[to]).length === 1 && [like([0, from], [0, to]), like([from + 1], [to + 1])].filter(Boolean).length > (was.file === name(one) ? 0 : 1)) stands.push(one.rows[to].id); } }
      const result = await answer(project, { lines: 'all', leave: leave.map(line => line.id), said: 'All but those' }), asks = new Set(result.ask?.map(line => rowAt(pages.find(one => name(one) === line.file), line.line).id)); kept += stands.length; for (const id of stands) assert.ok(!asks.has(id), `round ${round}.${step}: a no was asked about again`);
      for (const [i, one] of pages.entries()) for (const [j, now] of says(one, at).entries()) {
        // Edited and put back word for word, it's the page they answered for, place for place.
        const each = one.rows[j], id = same[i] ? stood.get(one).order[j] : each.id; if (now === old[i][j]) { if (yes.has(id)) held++; continue; }
        const why = `round ${round}.${step}: ${name(one)}, ${each.shop}, "${old[i][j]}" became "${now}"`; changed++; assert.ok(yes.has(id), `never shown, or refused. ${why}`); assert.equal(now, yes.get(id).becomes, why); each.text = now; one.tied ||= one.kind === 'astro';
      }
      refused += leave.length;
      // Then a bare yes. It reaches what was asked about again, and nothing else.
      if (roll() < 0.3) {
        const were = pages.map(one => says(one, at)), nos = new Set(noOf.values()); await answer(project, { lines: 'all', said: 'Yes' }).catch(error => { if (!/line/.test(error.message)) throw error; });
        for (const [i, one] of pages.entries()) for (const [j, now] of says(one, at).entries()) if (now !== were[i][j]) { const each = one.rows[j], id = same[i] ? stood.get(one).order[j] : each.id; assert.ok(asks.has(each.id), `round ${round}.${step}: never shown`); if (nos.has(id)) again++; each.text = now; one.tied ||= one.kind === 'astro'; }
        continue;
      }
      // Half the time it's undone and answered again with a bare yes. A no outlasts both.
      if (roll() < 0.5) {
        const model = pages.map(one => ({ one, texts: says(one, at) })); remember(project); if (!undo(project, { to: point }).ok) continue; undone++; const were = pages.map(one => says(one, at)); await answer(project, { lines: 'all', said: 'Yes' }); const nos = new Set(leave.map(line => noOf.get(line)));
        for (const { one } of model) for (const [j, now] of says(one, at).entries()) { const i = pages.indexOf(one), id = same[i] ? stood.get(one).order[j] : one.rows[j].id; if (now !== were[i][j]) { assert.ok(!nos.has(id), `round ${round}.${step}: undone, and the no went with it: ${name(one)}, "${were[i][j]}" became "${now}"`); assert.ok(yes.has(id), `round ${round}.${step}: never shown`); one.tied ||= one.kind === 'astro'; } one.rows[j].text = now; }
      }
    }
    for (const one of pages) fs.rmSync(path.join(project, name(one)), { force: true });
  }
  assert.ok(changed > 300 && refused > 300 && held > 150 && undone > 50 && kept > 200, `it has to be a real test: ${changed} changed, ${refused} refused, ${held} held back, ${edits} edits, ${undone} undone, ${kept} nos that stand`); assert.ok(Date.now() - began < 60_000, `${Date.now() - began}ms`); t.diagnostic(`${changed} changed, ${refused} refused, ${held} held back after ${edits} edits and ${undone} undos, ${kept} nos that had to stand and ${again} asked about again then changed, in ${Date.now() - began}ms`);
});
