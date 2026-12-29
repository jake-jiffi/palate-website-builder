// A fact changes in the record, and a line somebody typed never changes until the owner has said so. Every such
// line is put to them, with what it would become. A yes is kept, a no is kept, and no answer stays a question.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { audit } from '../live/audit/index.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const about = 'src/pages/about/index.astro', shop = 'src/pages/mittagong/index.astro', arlo = 'src/pages/arlo/index.astro';
const page = (title, body) => `---\nimport BaseLayout from '../../layouts/BaseLayout.astro';\n---\n<BaseLayout title="${title} | Saltbush Clay" description="Pots."><main>${body}</main></BaseLayout>\n`;
const run = (project, command, input, more = {}) => { const args = { command, project, ...more }; if (input) { args.input = path.join(path.dirname(project), 'in.json'); fs.writeFileSync(args.input, JSON.stringify(input)); } return execute(args); }, fact = (project, input) => run(project, 'fact', input);
async function studio(t, files = {}, { hours = ['Tu-Fr 09:00-17:00'], prices = ['Firing from $45', 'Glaze kit $45'] } = {}) {
  const project = await finished(room(t)); edit(project, 'src/site.ts', "['Mo-Fr 08:00-16:00']", JSON.stringify(hours)); edit(project, 'src/site.ts', 'prices: []', `prices: ${JSON.stringify(prices)}`);
  for (const [name, text] of Object.entries({ [about]: page('About', '<h1>Contact</h1><p>We\'re open until 5pm.</p>'), ...files })) write(project, name, text); return project;
}
const SECOND = page('Mittagong', '<h1>Mittagong</h1><p>Our second studio is above the library.</p><p>We\'re open Tuesday to Friday, 9am to 5pm. Our firing is $45.</p>');
const ARLO = page('Meet Arlo from the bakery', '<h1>Meet Arlo from the bakery</h1><p>We\'re open Tuesday to Friday, 9am to 5pm.</p><h2>Advice line</h2><p>Tuesday to Friday, 9am to 5pm</p>');
const every = done => done.ask.map(line => line.says);

test('no command changes a typed line, whoever it is about', async t => {
  const files = { [shop]: SECOND, [arlo]: ARLO, 'src/pages/notes.md': '# Meet Arlo\n\nWe\'re open until 5pm.\n' }, project = await studio(t, files), all = [about, ...Object.keys(files)], before = all.map(name => read(project, name)); write(project, 'dist/index.html', '<!doctype html><title>x</title>');
  await run(project, 'system', null, { action: 'fix' }); await run(project, 'keep', null, { event: 'edit' }); assert.deepEqual(all.map(name => read(project, name)), before);
  const done = await fact(project, { from: '5pm', to: '4pm' }); assert.match(read(project, 'src/site.ts'), /'Tu-Fr 09:00-16:00'/); assert.deepEqual(all.map(name => read(project, name)), before);
  assert.equal(done.ask.length, 5); assert.ok(done.ask.some(line => line.file === shop && line.becomes === "We're open Tuesday to Friday, 9am to 4pm.")); assert.equal(done.ask.filter(line => line.file === arlo).length, 2);
  await fact(project, { price: 'Firing', to: '$50' }); await fact(project, { from: '02 5550 0120', to: '02 5550 0199' }); assert.deepEqual(all.map(name => read(project, name)), before);
});
test('the owner is asked once, about every line, with where it is and what it would become', async t => {
  const body = Array.from({ length: 9 }, (_, n) => `<p>Line ${n + 1} is until 5pm.</p>`).join(''), project = await studio(t, { [about]: page('About', `<h1>Hours</h1>${body}<blockquote>My bowl was fired by 5pm the same day.</blockquote>`) }), done = await fact(project, { from: '5pm', to: '4pm' }), said = done.say.join('\n');
  assert.match(said, /9 lines were typed by hand and still say the old one\. I haven't changed them.*Shall I change them all, or should some stay\?/); for (let n = 1; n < 10; n++) assert.match(said, new RegExp(`${n}\\. The about page: "Line ${n} is until 5pm\\." would become "Line ${n} is until 4pm\\."`)); assert.doesNotMatch(said, /more\b/);
  assert.match(said, /Left alone, because it's somebody else's words: The about page: "My bowl was fired by 5pm the same day\."/); assert.equal(done.quotes.length, 1); assert.ok(!every(done).some(line => /bowl/.test(line)));
});
test('yes to all, less the ones they name: each yes reads the record from then on, and each no is never asked again', async t => {
  const project = await studio(t, { [shop]: SECOND }), done = await fact(project, { from: '5pm', to: '4pm' }), other = done.ask.find(line => line.file === shop), was = read(project, shop);
  await assert.rejects(fact(project, { lines: 'all' }), /owner's own words/); await assert.rejects(fact(project, { lines: ['zzzzzz'], said: 'yes' }), /The last question had no line with the id "zzzzzz"/);
  const answer = await fact(project, { lines: 'all', leave: [other.id], said: 'Yes, but not Mittagong, that is the other shop' }); assert.equal(answer.ok, true); assert.match(answer.say.join(' '), /1 line changed\. 1 stays as it is, and I won't ask about it again\./);
  assert.match(read(project, about), /We're open until \{facts\.hours\.closes\('Tu-Fr'\)\}\./); assert.equal(read(project, shop), was);
  write(project, 'dist/index.html', '<!doctype html><html lang="en"><head><title>x</title></head><body><main><h1>x</h1><p>We\'re open Tuesday to Friday, 9am to 5pm.</p></main></body></html>'); assert.doesNotMatch((await audit(project, { browse: false })).output, /recorded opening hours don't/, 'the audit knows they said no'); fs.rmSync(path.join(project, 'dist'), { recursive: true });
  const next = await fact(project, { from: '4pm', to: '3pm' }); assert.equal(next.ask, undefined); assert.doesNotMatch(next.say.join(' '), /Shall I/); assert.equal(read(project, shop), was);
  // Rewrite the line they said no to, and it's a new line.
  edit(project, shop, 'We\'re open Tuesday to Friday, 9am to 5pm.', 'Now open until 5pm.'); assert.equal((await fact(project, { from: '3pm', to: '2pm' })).ask.length, 1);
});
test('a question nobody answers stays open, in status, the audit, the publish check and the next change', async t => {
  const project = await studio(t, { 'src/pages/notes.md': 'We\'re open until 5pm.\n' }); write(project, 'dist/index.html', '<!doctype html><html lang="en"><head><title>x</title></head><body><main><h1>x</h1></main></body></html>'); assert.equal((await run(project, 'status')).unanswered, undefined);
  await fact(project, { from: '5pm', to: '4pm' }); const says = /2 lines somebody typed still say what your site said before a change: The about page: "We're open until 5pm\."; The notes page: "We're open until 5pm\."\. Shall I change them/;
  assert.match((await run(project, 'status')).unanswered, says); assert.match((await audit(project, { browse: false })).tell.join(' '), says); await run(project, 'open'); assert.match(read(project, 'GUIDE.md'), /2 lines somebody typed still say/); assert.match((await run(project, 'keep', null, { event: 'start' })).say.join(' '), says);
  const again = await fact(project, { from: '4pm', to: '3pm' }); assert.deepEqual(again.ask.map(line => line.becomes), ["We're open until 3pm.", "We're open until 3pm."], 'the old lines are asked about again, with the newest time');
  await fact(project, { lines: 'all', said: 'yes' }); assert.equal((await run(project, 'status')).unanswered, undefined); assert.doesNotMatch((await audit(project, { browse: false })).tell.join(' '), /somebody typed/);
});
test('publishing goes ahead, and says it every time', async () => {
  const { kept } = await import('../live/open/index.mjs'), t = { after: work => test.after(work) }, project = await studio(t); await fact(project, { from: '5pm', to: '4pm' });
  for (let n = 0; n < 2; n++) { const answer = await kept(project, 'publish', async () => ({ ok: true, active: true, say: [], do: '' })); assert.equal(answer.ok, true); assert.match(answer.live, /1 line somebody typed still says.*"We're open until 5pm\."/); assert.match(answer.say.join(), /Shall I change it/); }
  const heard = await kept(project, 'publish', async () => ({ ok: true, active: true, say: ['x'], do: '', live: `Also this. ${(await run(project, 'status')).unanswered}` })); assert.equal(heard.live.match(/somebody typed/g).length, 1, 'once is enough');
});
test('a line that can\'t read the record is retyped after a yes, and is asked about at the next change', async t => {
  const project = await studio(t, { 'src/pages/notes.md': 'We\'re open until 5:00 pm.\n', 'src/data/words.json': '{"foot":"Open until 5pm"}\n' }); edit(project, 'src/site.ts', "summary: ''", "summary: 'Pots by the water, open until 5pm.'");
  assert.equal((await fact(project, { from: '5pm', to: '4pm' })).ask.length, 4); assert.match(read(project, 'src/site.ts'), /open until 5pm\./); await fact(project, { lines: 'all', said: 'All of them' });
  assert.match(read(project, 'src/pages/notes.md'), /until 4:00 pm\./); assert.match(read(project, 'src/data/words.json'), /until 4pm"/); assert.match(read(project, 'src/site.ts'), /open until 4pm\./);
const next = await fact(project, { from: '4pm', to: '3:30pm' }); assert.deepEqual(next.ask.map(line => line.becomes).sort(), ['Open until 3:30pm', 'Pots by the water, open until 3:30pm.', "We're open until 3:30 pm."], 'nothing typed ever follows by itself'); await fact(project, { lines: 'all', said: 'yes' }); assert.match(read(project, 'src/pages/notes.md'), /until 3:30 pm\./);
});
test('a line one time can\'t answer is asked about in words, and stays open until it is written', async t => {
  const project = await studio(t, { [about]: page('About', '<h1>Hours</h1><p>We\'re open until 5pm on weekdays.</p><dl><dt>Friday</dt><dd>9am to 5pm</dd><dt>Tuesday</dt><dd>9am to 5pm</dd></dl><p>Tue-Fri 9-5</p>') }), done = await fact(project, { hours: ['Tu-Th 09:00-17:00', 'Fr 09:00-15:00'] });
  assert.deepEqual(done.ask.map(line => [line.says, line.becomes]), [["We're open until 5pm on weekdays.", null], ['9am to 5pm', '9am to 3pm'], ['Tue-Fri 9-5', null]], 'Tuesday hasn\'t moved'); assert.match(done.say.join(' '), /needs new words/);
  const answer = await fact(project, { lines: 'all', said: 'Yes' }); assert.equal(answer.ok, false); assert.match(answer.say.join(' '), /1 line changed.*2 need new words from you/); assert.match(read(project, about), /<dt>Friday<\/dt><dd>9am to \{facts\.hours\.closes\('Fr'\)\}/); assert.match((await run(project, 'status')).unanswered, /2 lines/);
  edit(project, about, "We're open until 5pm on weekdays.", "We're open until {facts.hours.closes('Tu-Th')}, and {facts.hours.closes('Fr')} on Fridays."); edit(project, about, '<p>Tue-Fri 9-5</p>', ''); assert.equal((await run(project, 'status')).unanswered, undefined);
});
test('a price beside another thing on the list is never offered as this one\'s', async t => {
  const lines = '<p>Drop in for firing, or take home a glaze kit for $45.</p><p>Our firing is $45 here.</p><p>$45 for firing, $45 for a glaze kit.</p><p>Tickets are $45.</p><p>Or bring a glaze kit.</p><p>$45 well spent.</p>', project = await studio(t, { [about]: page('About', `<h1>Prices</h1>${lines}`), 'src/data/list.ts': "export const list = [{ name: 'Glaze kit', price: '$45' }, { name: 'Firing', price: 'from $45' }];\n" });
  const two = await fact(project, { from: '$45', to: '$50' }); assert.equal(two.ok, false); assert.match(two.say.join(' '), /\$45 is the price of 2 things: Firing and Glaze kit\. Which one is changing\?/);
  const done = await fact(project, { price: 'Firing', to: '$50' }); assert.equal(done.ask.find(line => /Drop in/.test(line.says)).becomes, null, 'it names both, so it needs the owner\'s words'); assert.deepEqual(done.ask.map(line => line.becomes).filter(Boolean).sort(), ['$50 for firing, $45 for a glaze kit.', 'Our firing is $50 here.', '$50 well spent.', 'Tickets are $50.', 'from $50'].sort());
  await fact(project, { lines: 'all', leave: [done.ask.find(line => /Tickets/.test(line.says)).id], said: 'Not the tickets' }); const text = read(project, about); assert.match(text, /a glaze kit for \$45\./); assert.match(text, /Our firing is \{facts\.price\('Firing'\)\} here/); assert.match(text, /<p>\{facts\.price\('Firing'\)\} for firing, \$45 for a glaze kit/); assert.match(text, /Tickets are \$45/); assert.match(read(project, 'src/data/list.ts'), /name: 'Glaze kit', price: '\$45' \}, \{ name: 'Firing', price: `from \$\{facts\.price\('Firing'\)\}`/);
});
test('a phone number is asked about too, in each shape it is written in', async t => {
  const project = await studio(t, { [about]: page('About', '<h1>Contact</h1><p>Ring <a href="tel:+61255500120">02 5550 0120</a> or (02) 5550 0120.</p><blockquote>I rang 02 5550 0120 and Nell answered.</blockquote>') }); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'"); write(project, 'public/card.vcf', 'TEL:+61 2 5550 0120\n');
  const done = await fact(project, { from: '02 5550 0120', to: '02 5550 0199' }); assert.match(read(project, 'src/site.ts'), /telephone: '02 5550 0199'/); assert.match(done.say.join(' '), /the link that dials \+61255500120.*would become "the link that dials \+61255500199"/); assert.equal(done.quotes.length, 1);
  await fact(project, { lines: 'all', said: 'yes' }); assert.match(read(project, about), /href=\{facts\.phone\.href\}>\{facts\.phone\.text\}<\/a> or \{facts\.phone\.text\}\./); assert.match(read(project, about), /I rang 02 5550 0120/); assert.match(read(project, 'public/card.vcf'), /TEL:\+61 2 5550 0199/);
  // A second new number while an old copy is still waiting: it goes to the newest.
  write(project, 'public/old.vcf', 'TEL:0255500120\n'); const next = await fact(project, { from: '02 5550 0199', to: '02 5550 0150' }); assert.ok(next.ask.some(line => line.becomes === 'TEL:0255500150')); assert.ok(next.ask.some(line => /card/.test(line.file))); await fact(project, { lines: 'all', said: 'yes' }); assert.match(read(project, 'public/card.vcf'), /5550 0150/); assert.match(read(project, 'public/old.vcf'), /0255500150/);
});
test('a change taken back leaves nothing to ask, and undoing a change takes its question with it', async t => {
  const project = await studio(t); await fact(project, { from: '5pm', to: '4pm' }); assert.ok((await run(project, 'status')).unanswered); await fact(project, { from: '4pm', to: '5pm' }); assert.equal((await run(project, 'status')).unanswered, undefined);
  await fact(project, { from: '5pm', to: '4pm' }); await run(project, 'undo'); assert.match(read(project, 'src/site.ts'), /09:00-17:00/); assert.equal((await run(project, 'status')).unanswered, undefined);
});
test('quotes are known by their marks, their markup, their names and who signed them', async t => {
  const quotes = ['<p>“Open until 5pm”</p>', '<p>&ldquo;Open until 5pm&rdquo;</p>', "<p>'Open until 5pm'</p>", '<p>“Open until 5pm</p>', '<blockquote><p>Open until 5pm</p></blockquote>', '<p><q>Open until 5pm</q></p>', '<div class="review-card"><p>Open until 5pm</p></div>', '<Testimonial>Open until 5pm</Testimonial>', '<Card quote="Open until 5pm" />', '<p>Open until 5pm</p><p>— Ana, Rye Bakery</p>', '{(() => { const reviews = ["Open until 5pm"]; return reviews; })()}'];
  const project = await studio(t, { ...Object.fromEntries(quotes.map((body, n) => [`src/pages/q${n}/index.astro`, page('Q', `<h1>Hours</h1>${body}`)])), 'src/data/reviews.json': '["Open until 5pm"]\n', 'src/pages/said.md': '> Open until 5pm\n' }), done = await fact(project, { from: '5pm', to: '4pm' });
  assert.deepEqual(done.ask.map(line => line.file), [about]); assert.equal(done.quotes.length, quotes.length + 2); assert.match((await run(project, 'status')).unanswered, /^1 line/, 'a quote needs no answer'); assert.equal((await fact(project, { from: '4pm', to: '3pm' })).quotes, undefined, 'and is only brought up once');
});
test('a page that can\'t be read, labels typed for search engines and a page with its own `facts` are retyped, not tied', async t => {
  const project = await studio(t, { 'src/pages/odd.astro': '<h1>Hours</h1><p>Open until 5pm.</p><p class="x>', [shop]: page('M', '<script type="application/ld+json" is:inline>{"openingHours":"Tu-Fr 09:00-17:00"}</script>'), [arlo]: '---\nconst facts = [1];\n---\n<p title="Open until 5pm">{facts[0]}</p>' }), done = await fact(project, { from: '5pm', to: '4pm' }); assert.equal(done.ask.length, 4);
  await fact(project, { lines: 'all', said: 'yes' }); assert.match(read(project, 'src/pages/odd.astro'), /Open until 4pm\./); assert.match(read(project, shop), /09:00-16:00/); assert.match(read(project, arlo), /title="Open until 4pm">\{facts\[0\]\}/); assert.match(read(project, about), /facts\.hours\.closes/);
});
test('only what a person or a search engine reads is ever offered: never a drawing, a style or a name in the code', async t => {
  const icon = '<svg viewBox="0 0 24 24"><path d="M12 6v6l4 2M3 12a9 9 0 1 1 18 0 6-5 1 1-18 0" /></svg>', project = await studio(t, { [about]: page('About', `<h1>Hours</h1><style>.x { margin: 9-5px }</style>${icon}<Icon path="open 9-5" d="1 1-18 0 9-5" /><div data-range="9-5" class="until-5pm" id="open-9-5"></div><img src="/a.jpg" alt="The sign: open until 5pm"><p>Open until 5pm.</p>`), 'public/logo.svg': `${icon.replace('/>', '/><text>9-5</text>')}\n`, 'public/x.css': 'a { content: "open 9-5" }\n' }), before = [read(project, 'public/logo.svg'), read(project, 'public/x.css')];
  const done = await fact(project, { from: '5pm', to: '4pm' }); assert.deepEqual(every(done).sort(), ['Open until 5pm.', 'The sign: open until 5pm']); await fact(project, { lines: 'all', said: 'yes' }); assert.ok(read(project, about).includes(icon)); assert.deepEqual([read(project, 'public/logo.svg'), read(project, 'public/x.css')], before);
});
test('asking for a quote isn\'t being quoted, and an apostrophe or an inch isn\'t a quote mark', async t => {
  const files = { 'src/pages/get-a-quote/index.astro': page('Get a quote', '<h1>Get a quote</h1><p>We\'re open until 5pm.</p>'), [shop]: page('M', '<h1>M</h1><form class="quote-form"><p>We\'re open until 5pm.</p></form><QuoteForm><p>Ring until 5pm.</p></QuoteForm>'), [arlo]: page('A', '<h1>A</h1><p>Open \'til 5pm. Kids\' classes on Saturday.</p><p>A 6" bowl is ready by 5pm.</p>'), 'src/pages/reviews/index.astro': page('Reviews', '<h1>Reviews</h1><p>We\'re open until 5pm.</p>') }, project = await studio(t, files), done = await fact(project, { from: '5pm', to: '4pm' }); assert.equal(done.quotes, undefined, JSON.stringify(done.quotes)); assert.equal(done.ask.length, 7);
});
test('a line taken for a quote can still be changed when the owner says it is theirs', async t => {
  const project = await studio(t, { [about]: page('About', '<h1>Hours</h1><p>“Open until 5pm”</p>') }), done = await fact(project, { from: '5pm', to: '4pm' }); assert.equal(done.ask, undefined); assert.match(done.next, /"quotes"/); await fact(project, { lines: [done.quotes[0].id], said: 'That one is our own sign' }); assert.match(read(project, about), /“Open until \{facts\.hours\.closes\('Tu-Fr'\)\}”/);
});
test('two lines that read the same are told apart, and answered apart', async t => {
  const project = await studio(t, { [about]: page('About', '<h1>Hours</h1><dl><dt>Berrima</dt><dd>9am to 5pm</dd><dt>Mittagong</dt><dd>9am to 5pm</dd></dl><p>Open until 5pm.</p><p>Open until 5pm.</p>') }), done = await fact(project, { from: '5pm', to: '4pm' }); assert.equal(new Set(done.ask.map(line => line.id)).size, 4);
  assert.match(done.say.join('\n'), /beside "Berrima": "9am to 5pm"[^]*beside "Mittagong": "9am to 5pm"/); await fact(project, { lines: [done.ask[0].id], leave: [done.ask[1].id], said: 'Berrima only' }); const text = read(project, about);
  assert.match(text, /Berrima<\/dt><dd>9am to \{facts/); assert.match(text, /Mittagong<\/dt><dd>9am to 5pm/); const next = await fact(project, { from: '4pm', to: '3pm' }); assert.equal(next.ask.length, 2, 'the two nobody answered'); assert.match(next.say.join(' '), /You said this isn't yours, so it stays: The about page, beside "Mittagong"/);
});
test('what is left out is said: another thing at that price, and a day that hasn\'t moved', async t => {
  const project = await studio(t, { [about]: page('About', '<h1>Prices</h1><p>A glaze kit is $45.</p><p>Firing, with a glaze kit thrown in, is $45.</p><p>We\'re open until 5pm, except Tuesday.</p><dl><dt>Tuesday</dt><dd>9am to 5pm</dd></dl>') }), done = await fact(project, { price: 'Firing', to: '$50' });
  assert.match(done.say.join(' '), /Left alone, because it's the price of Glaze kit: .*"A glaze kit is \$45\."/); assert.deepEqual(done.ask.map(line => [line.says, line.becomes]), [['Firing, with a glaze kit thrown in, is $45.', null]]); assert.match(done.say.join(' '), /names more than one thing at that price/);
  const hours = await fact(project, { hours: ['Tu 09:00-17:00', 'We-Fr 09:00-16:00'] }); assert.ok(hours.ask.some(line => /except Tuesday/.test(line.says) && line.becomes === null)); assert.ok(!hours.ask.some(line => line.says === '9am to 5pm'), 'Tuesday\'s own row is still right');
});
test('comments and code are nobody\'s words', async t => { const project = await studio(t, { [about]: page('About', '<!-- open until 5pm --><h1>Hours</h1>{/* until 5pm */}<style>/* 5pm */</style><p>Hello.</p>') }); assert.equal((await fact(project, { from: '5pm', to: '4pm' })).ask, undefined); });
