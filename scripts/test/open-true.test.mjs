// What the owner's page and the hours say has to be true of this site, today, where the business is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const about = 'src/pages/about/index.astro', html = (title, image = '/img/share.png', body = '') => `<!doctype html><html lang="en"><head><title>${title}</title>${image ? `<meta property="og:image" content="${image}">` : ''}</head><body><main><h1>x</h1>${body}</main></body></html>`;
const run = (project, command, input, action) => { const args = { command, action, project }; if (input) { args.input = path.join(path.dirname(project), 'in.json'); fs.writeFileSync(args.input, JSON.stringify(input)); } return execute(args); };
const state = (project, change) => { const file = path.join(project, 'palate.project.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...change })); };
async function live(t, pages = { '/': html('Wattle'), '/about/': html('About') }) { const project = await finished(room(t)); for (const [route, text] of Object.entries(pages)) write(project, `dist${route}index.html`, text); state(project, { release: { url: 'https://wattlestreet.example/', host: 'vercel', production: true, at: new Date().toISOString() } }); return project; }
const old = (project, pages) => write(project, '.palate/old-site.json', JSON.stringify({ url: 'https://wattlestreet.example', at: '2026-12-20', pages }));

test('the page never says "You\'re open" above something still to do before opening', async t => {
  const project = await live(t); old(project, [{ from: '/our-story', title: '', to: '/about/', how: 'near' }, { from: '/raffle', title: '', to: null, how: 'nowhere' }, { from: '/map', title: '', to: null, how: 'nowhere' }]);
  const told = await run(project, 'open'); assert.equal(told.open, false); const text = read(project, 'GUIDE.md'); assert.match(text, /Not open yet.*One thing is left/); assert.match(text, /1 old address leads to the new pages\. 2 lead nowhere yet\./); assert.match(text, /1 address from your old site leads to the right page here\. 2 still need a page\./);
  for (const one of [{ from: '/raffle' }, { from: '/map' }]) await run(project, 'old-site', { drop: [one.from] }); const open = await run(project, 'open'); assert.equal(open.open, true); assert.doesNotMatch(read(project, 'GUIDE.md'), /Before you open|nowhere/);
  // Old pages listed for a site that never said it replaced one count too.
  const blank = await live(t); state(blank, { profile: { ...JSON.parse(read(blank, 'palate.project.json')).profile, platform: 'unknown' } }); assert.equal((await run(blank, 'open')).open, true); old(blank, [{ from: '/raffle', title: '', to: null, how: 'nowhere' }]); const said = await run(blank, 'open'); assert.equal(said.open, false); assert.match(said.steps.join(), /to do: Keep your old links working/);
});
test('the page says when a test arrived, and promises nothing about today', async t => {
  const { formsOf, stamp } = await import('../live/audit/enquiries.mjs'), { readSite } = await import('../live/audit/site.mjs'), { saveOpen } = await import('../live/open/enquiry.mjs');
  const project = await live(t, { '/': html('Wattle', '/img/share.png', '<form action="/api/enquiry" method="post" data-enquiry><input name="email"><button>Send</button></form>') }); state(project, { profile: { ...JSON.parse(read(project, 'palate.project.json')).profile, platform: 'none' } }); write(project, 'enquiries.json', '{"to":"nell@wattlestreet.example","from":""}');
  const site = await readSite(project); saveOpen(project, { enquiries: [{ ...stamp(site, formsOf(site)[0]), at: '2026-12-26T02:00:00Z', to: 'nell@wattlestreet.example', address: 'https://wattlestreet.example', host: 'vercel', production: true, accepted: true, seen: true }] });
  const told = await run(project, 'open'); assert.equal(told.open, true); const all = `${told.say.join(' ')} ${read(project, 'GUIDE.md')} ${read(project, 'GUIDE.html')}`; assert.match(told.say[0], /^You're open\. .*A test enquiry reached you on 26 December 2026\.$/); assert.doesNotMatch(all, /enquir(?:y|ies) reach you\b|Go to nell@|go to nell@/i); assert.match(read(project, 'GUIDE.md'), /The last test reached nell@wattlestreet\.example on 26 December 2026\. Nobody watches the form between tests, so send yourself one now and then\./);
});
test('the page claims only what this site has', async t => {
  const project = await live(t, { '/': html('Wattle'), '/about/': html('Wattle') }); let text = (await run(project, 'open'), read(project, 'GUIDE.md')); assert.match(text, /2 pages, each with a picture for when somebody shares it\./); assert.match(text, /Your hours and phone number are kept in one place/); assert.doesNotMatch(text, /prices are kept|own title/);
  write(project, 'dist/about/index.html', html('About', '')); await run(project, 'open'); assert.match(read(project, 'GUIDE.md'), /2 pages, each with its own title\./);
  edit(project, 'src/site.ts', "'02 5550 0120'", "''"); edit(project, 'src/site.ts', "['Mo-Fr 08:00-16:00']", '[]'); await run(project, 'open'); text = read(project, 'GUIDE.md'); assert.doesNotMatch(text, /kept in one place|Change your hours|Change your phone number/);
});
test('the page reads well, and each "show me how" says what for', async t => {
  const project = await live(t); await run(project, 'open'); const page = read(project, 'GUIDE.html'); assert.doesNotMatch(page.replace(/<style>[^]*?<\/style>/, ''), /\w'\w/); const names = [...page.matchAll(/<summary>([^]*?)<\/summary>/g)].map(([, name]) => name.replace(/<[^>]*>/g, '')); assert.ok(names.length > 1); assert.equal(new Set(names).size, names.length); assert.ok(names.every(name => /^Show me how to \w/.test(name)), names.join());
});

const at = (iso, work) => { const Real = Date; globalThis.Date = class extends Real { constructor(...given) { super(...(given.length ? given : [iso])); } static now() { return Real.parse(iso); } }; return Promise.resolve(work()).finally(() => { globalThis.Date = Real; }); };
test('tonight is tonight where the business is', async t => {
  const project = await live(t); edit(project, 'src/site.ts', 'prices: []', "timeZone: 'America/Vancouver', otherDays: [] as string[], prices: []");
  // 5.30pm on 30 December in Vancouver is already the 31st in London.
  await at('2026-12-31T01:30:00Z', async () => {
    assert.match((await run(project, 'fact', { day: '2026-12-30 08:00-18:00 early finish' })).say[0], /Wednesday 30 December is now 8am to 6pm/); await run(project, 'fact', { day: '2027-01-01 closed New Year\'s Day' }); assert.match(read(project, 'src/site.ts'), /2026-12-30 08:00-18:00 early finish', '2027-01-01 closed/, 'tonight is still there'); await assert.rejects(run(project, 'fact', { day: '2026-12-29 closed' }), /has already been/); await run(project, 'open'); assert.match(read(project, 'GUIDE.md'), /Different on Wednesday 30 December/);
  });
  await at('2027-01-01T09:00:00Z', async () => { await run(project, 'fact', { day: '2027-02-01 closed' }); assert.doesNotMatch(read(project, 'src/site.ts'), /2026-12-30/); });
});
test('a day named wrongly is caught, and the day is read back', async t => {
  const project = await live(t); edit(project, 'src/site.ts', 'prices: []', 'otherDays: [] as string[], prices: []'); await assert.rejects(run(project, 'fact', { day: 'Friday 2032-12-30 08:00-13:00' }), /2032-12-30 is a Thursday, not a Friday\. No change was made/); assert.doesNotMatch(read(project, 'src/site.ts'), /2032/);
  const done = await run(project, 'fact', { day: 'Fri 2032-12-31 08:00-13:00 a funeral' }); assert.match(done.say[0], /^Friday 31 December is now 8am to 1pm/); assert.match(done.next, /Read the day back to the owner before you publish: Friday 31 December/); assert.match(read(project, 'src/site.ts'), /'2032-12-31 08:00-13:00 a funeral'/);
  assert.doesNotMatch(done.say[0], /by itself/, 'no page here takes it down'); write(project, about, read(project, about).replace("import Enquire", "import Hours from '../../launch/Hours.astro';\nimport Enquire").replace('Nell cuts', '<Hours only="now" /> Nell cuts')); assert.doesNotMatch((await run(project, 'fact', { day: '2032-12-30 closed' })).say[0], /by itself/, 'one line about now lists no days');
  edit(project, about, '<Hours only="now" />', '<Hours only="list" />'); assert.match((await run(project, 'fact', { day: '2032-12-29 closed' })).say[0], /comes down by itself/); edit(project, about, 'Nell cuts', '{facts.hours.otherDays.map(day => day.day)} Nell cuts'); assert.match((await run(project, 'fact', { day: '2032-12-28 closed' })).say.join(' '), /has to be taken down afterwards/);
});
