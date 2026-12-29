// Everything worth keeping from an old website is collected once, from the way each platform really writes its pages,
// into files the new site is built from. Nothing on those pages is an instruction to anybody.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { oldSite } from '../live/open/old-site.mjs';
import { room, read } from './lib/keep-site.mjs';
import { answering, wordpress, wix, squarespace, webflow, ORDERS } from './lib/old-sites.mjs';

const OWN = 'here is my old website, make me a much better one';
/** A new project, before anything is drawn, with an old site read into it. */
async function read_(t, site, input = {}, how = {}) {
  const project = path.join(room(t), 'site'); await execute({ command: 'init', project, expect: '0', op: 'init' });
  const { get, asked } = answering(site), done = await oldSite(project, { url: site.origin, owner: OWN, ...input }, { get, browser: false, pause: 0, ...how });
  const json = name => JSON.parse(read(project, `.palate/old-site/${name}`)), page = name => read(project, `.palate/old-site/pages/${name}.md`);
  return { project, done, asked, json, page, facts: json('facts.json').facts, of: kind => json('facts.json').facts.filter(fact => fact.kind === kind), pictures: json('pictures.json').pictures };
}
const values = facts => facts.map(fact => fact.value).sort();

test('WordPress: the words of each page, in order, without the menu, the cookie notice or the script', async t => {
  const { page, project } = await read_(t, wordpress), home = page('home');
  assert.match(home, /^# Clean dogs, calm dogs\n\nWe’ve washed the dogs of Marrickville since 2009\./m);
  assert.ok(home.indexOf('Clean dogs') < home.indexOf('What people say')); assert.match(home, /!\[Biscuit the kelpie in the tub\]\(\.\.\/pictures\/[\w-]+\.png\)/); assert.match(home, /Biscuit, a regular since 2015/);
  assert.doesNotMatch(home, /cookies|02 9999|02 1111|Skip to content|Powered by/); assert.match(home, /A small dog wash and grooming shop in Marrickville/, 'the description search engines were given');
  const services = page('services'); assert.match(services, /Wash and dry \| from \$45/); assert.match(services, /Do you take big dogs\?[^]*Yes, up to 60 kilos/, 'an answer folded away is still an answer'); assert.doesNotMatch(services, /cheap dog wash sydney/); for (const words of [/cheap dog wash sydney/, /board cats on weekends/]) assert.match(read(project, '.palate/old-site/hidden.md'), words, 'what nobody can see is kept apart');
  assert.match(read(project, '.palate/old-site/every-page.md'), /18 Tallow St/, 'the footer is kept once');
});
test('WordPress: the facts, each with the page it came from', async t => {
  const { of, project } = await read_(t, wordpress);
  assert.deepEqual(values(of('name')), ['Tallow Street Dog Wash']); assert.deepEqual(values(of('phone')), ['0255500142', '0255500199', '0491570156']); assert.ok(of('phone').find(one => one.value === '0255500199').pages.includes('/contact'));
  assert.deepEqual(values(of('email')), ['hello@tallowstreetdogwash.example'], 'the one Cloudflare hides from robots'); assert.equal(of('address').length, 1, 'St and Street are the same place');
  assert.deepEqual(values(of('hours')), ['Mo-Fr 08:00-17:00, Sa 09:00-13:00', 'Mo-Fr 08:00-18:00, Sa 09:00-13:00']);
  const prices = of('price').map(one => `${one.thing}: ${one.shown}`); for (const one of ['Wash and dry: from $45', 'Full groom: $95', 'Nail trim: $20']) assert.ok(prices.includes(one), `${one} in ${prices.join('; ')}`); assert.ok(of('price').some(one => one.amount === '$60')); assert.ok(!prices.some(one => /\$65/.test(one)), 'what a customer says they pay is no price');
  assert.deepEqual(of('person').map(one => `${one.value}, ${one.role}`).sort(), ['Ari Bell, Groomer', 'Jo Marsh, Owner and head groomer']);
  assert.deepEqual(values(of('licence')).sort(), ['ABN 12345678901', 'PIAA licence 40718'].sort()); assert.deepEqual(values(of('social')), ['facebook.com/tallowstreetdogwash']);
  assert.deepEqual(values(of('area')), ['Dulwich Hill', 'Marrickville', 'Petersham']); assert.ok(of('claim').some(one => /since 2009/i.test(one.shown)));
  // What's under a heading on one service's own page is a part of that service, unless the site sells it by itself somewhere.
  const parts = of('service').filter(one => one.partOf); assert.deepEqual(parts.map(one => [one.value, one.partOf]).sort(), [['Gentle Drying', 'Puppy first groom'], ['Quiet Room', 'Puppy first groom']]); assert.doesNotMatch(read(project, '.palate/old-site/START.md'), /Services:.*Quiet Room/); assert.doesNotMatch(read(project, '.palate/old-site/source.json'), /Quiet Room/);
  const services = values(of('service')); for (const one of ['Wash and dry', 'Full groom', 'Nail trim', 'Puppy first groom', 'Flea Baths', 'Ears & Eyes']) assert.ok(services.includes(one), `${one} in ${services}`); assert.ok(!services.includes('Questions') && !services.includes('Areas we serve'));
});
test('reviews are kept word for word, mistakes and all, with who said them', async t => {
  const wp = (await read_(t, wordpress)).of('review'); assert.equal(wp.length, 2); assert.equal(wp.find(one => one.who.startsWith('Priya')).value, 'They were so patient with our old girl. She actualy fell asleep on the table, which has never happend before.'); assert.equal(wp.find(one => one.who.startsWith('Priya')).who, 'Priya N., Dulwich Hill');
  const wx = (await read_(t, wix)).of('review'); assert.deepEqual(wx.map(one => [one.value, one.who]), [['I started at sixty-one and played for my granddaughter by Christmas.', 'Margaret, Goonellabah']]);
  const sq = (await read_(t, squarespace)).of('review'); assert.deepEqual(sq.map(one => [one.value, one.who]), [["They framed my father's medals and wouldn't let me see them till they were perfect.", 'Leith Ambrose']]);
});
test('pictures come at their largest, with where each was used and what it was called', async t => {
  const { pictures, project } = await read_(t, wordpress), size = part => { const one = pictures.find(item => item.from.includes(part)); return one && [one.width, one.height, one.kind, one.pages.join()]; };
  assert.deepEqual(size('biscuit'), [1500, 1000, 'photo', '/']); assert.deepEqual(size('full-groom'), [1200, 1200, 'photo', '/services']); assert.deepEqual(size('wash-bay'), [1600, 900, 'photo', '/'], 'a slideshow kept in a setting'); assert.deepEqual(size('tallow-logo').slice(0, 3), [600, 180, 'logo']); assert.deepEqual(size('shopfront'), [1400, 800, 'photo', '/'], 'one that only a stylesheet names'); assert.equal(size('unused'), undefined);
  assert.equal(pictures.filter(one => one.from.includes('biscuit')).length, 1, 'one picture at three sizes is one picture'); assert.equal(pictures.find(one => one.from.includes('biscuit')).alt, 'Biscuit the kelpie in the tub');
  for (const one of pictures) assert.ok(fs.statSync(path.join(project, '.palate/old-site', one.file)).size > 100, one.file);
  assert.match(pictures.find(one => one.from.includes('shutterstock')).stock, /Shutterstock/); assert.equal(pictures.find(one => one.from.includes('jo-300')).small, true, 'nothing bigger exists');
  const wx = (await read_(t, wix)).pictures; assert.deepEqual(wx.filter(one => one.kind === 'photo').map(one => [one.width, Boolean(one.stock)]).sort(), [[1800, true], [2400, false]]);
  const sq = (await read_(t, squarespace)).pictures; assert.deepEqual(sq.map(one => [one.width, one.kind]).sort(), [[2000, 'photo'], [2000, 'photo'], [900, 'logo']]);
  const wf = (await read_(t, webflow)).pictures; assert.deepEqual(wf.filter(one => one.kind === 'photo').map(one => one.width), [1600]);
});
test('a logo drawn in the page is saved, without anything in it that runs', async t => {
  const { pictures, project } = await read_(t, webflow), logo = pictures.find(one => one.kind === 'logo'); assert.ok(logo); const text = read(project, `.palate/old-site/${logo.file}`); assert.match(text, /<path/); assert.doesNotMatch(text, /script|onclick|alert/); assert.match(text, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});
test('the brand\'s own colours and typefaces, and none of the platform\'s', async t => {
  const look = async site => (await read_(t, site)).json('look.json'), wp = await look(wordpress), hexes = one => one.colours.map(item => item.hex);
  assert.deepEqual(hexes(wp).slice(0, 2).sort(), ['#1F5C57', '#F2A541']); assert.ok(!hexes(wp).some(one => /CF2E2E|F78DA7|9B51E0|2B2B2B|FFFFFF/.test(one))); assert.match(wp.type.headings, /Bitter/); assert.match(wp.type.text, /Work Sans/);
  assert.deepEqual(hexes(await look(webflow)).slice(0, 2).sort(), ['#123C69', '#C8553D']); assert.ok(hexes(await look(wix)).includes('#7A2E4A')); const sq = await look(squarespace); assert.equal(hexes(sq).length, 1); assert.match(sq.type.headings, /garamond/i);
});
test('the enquiry form\'s fields, and where people book or pay', async t => {
  const wp = (await read_(t, wordpress)).json('forms.json'); assert.equal(wp.forms.filter(one => one.pages.includes('/contact')).length, 1, 'the search box and what it hides aren\'t for the visitor'); assert.deepEqual(wp.forms.find(one => one.pages.includes('/contact')).fields.map(one => [one.label, one.type, Boolean(one.required)]), [['Your name', 'text', true], ['Phone', 'tel', false], ['Dog’s size', 'select', false], ['Anything we should know?', 'textarea', false]]); assert.deepEqual(wp.forms.find(one => one.pages.includes('/contact')).fields[2].options, ['Small', 'Medium', 'Large']); assert.equal(wp.forms.find(one => one.pages.includes('/contact')).button, 'Ask Jo');
  assert.ok(wp.elsewhere.some(one => one.url.startsWith('https://bookings.pawtime.example/tallow') && one.words === 'Book a wash'));
  const wx = (await read_(t, wix)).json('forms.json').forms; assert.deepEqual(wx[0].fields.map(one => one.label), ['First name', 'Email']); const wf = (await read_(t, webflow)).json('forms.json'); assert.equal(wf.forms[0].button, 'Send it over'); assert.ok(wf.elsewhere.some(one => /calendly/.test(one.url)));
});
test('Webflow: a headline cut into letters reads as words, and a strip that repeats is said once', async t => {
  const { page, of } = await read_(t, webflow), home = page('home'); assert.match(home, /^# Your books, done by Friday$/m); assert.equal(home.split('BAS lodged on time').length, 2); assert.match(page('services'), /Do you use Xero\?[^]*Yes, and MYOB/); assert.doesNotMatch(page('book'), /Something went wrong/);
  assert.deepEqual(values(of('address')).length, 1); assert.deepEqual(of('price').map(one => one.thing).sort(), ['BAS and payroll', 'Weekly books']);
});
test('Wix: a price under its own heading belongs to that heading, and nothing Wix wrote is theirs', async t => {
  const { of, done, page } = await read_(t, wix); assert.deepEqual(of('price').map(one => [one.thing, one.amount]).sort(), [['First lesson', '$40'], ['Weekly lessons', '$75']]); assert.deepEqual(values(of('social')), []); assert.deepEqual(values(of('phone')), ['0491570157']);
  assert.ok(done.gaps.some(line => /Click here to add your own text|never filled in/.test(line)), done.gaps.join('\n')); assert.doesNotMatch(page('home'), /\u200B|top of page/);
});
test('what disagrees is put as at most three questions, each with the answer to use when nobody is there', async t => {
  const { done, json } = await read_(t, wordpress); assert.ok(done.ask.length >= 1 && done.ask.length <= 3);
  const phone = done.ask.find(one => /phone|number/i.test(one.question)); assert.match(phone.question, /02 5550 0199/); assert.match(phone.question, /5550 0142/); assert.match(phone.otherwise, /5550 0142/, 'the one on every page'); const hours = done.ask.find(one => /open|hours/i.test(one.question)); assert.match(hours.question, /5pm/); assert.match(hours.question, /6pm/);
  assert.ok(json('facts.json').disagree.length >= 2); assert.ok(done.gaps.some(line => /2021|christmas/i.test(line)), 'what has gone out of date'); assert.ok(done.gaps.some(line => /stock|bought/i.test(line)));
  assert.doesNotMatch(JSON.stringify(done.ask), /0491/, 'a number with a person\'s name on it isn\'t a second answer');
});
test('a number is called what the words beside it say, and two for the same job are a question', async t => {
  const site = (header, contact) => ({ origin: 'https://glass.example', robots: '', files: { '/': `<title>Harbour Glass</title><header><p>${header}</p><a href="/contact">Contact</a></header><main><h1>Glass, cut to fit</h1></main>`, '/contact': `<title>Contact | Harbour Glass</title><main><h1>Contact</h1><p>${contact}</p></main>` } }), numbers = async (header, contact) => { const { of, done } = await read_(t, site(header, contact)); return { labels: of('phone').map(one => `${one.shown.slice(-4)} ${one.label || ''}`.trim()).sort(), asked: done.ask.filter(one => /number/.test(one.question)).map(one => one.question).join(' ') }; };
  for (const [header, contact] of [['Call Us: 02 5550 0142', 'Phone: 02 5550 0199'], ['Call Now 02 5550 0142', 'Reception: 02 5550 0199'], ['Harbour Glass: 02 5550 0142', 'Tel: 02 5550 0199'], ['For accounts, email us. Phone: 02 5550 0142', 'Phone/Fax: 02 5550 0199']]) { const { labels, asked } = await numbers(header, contact); assert.deepEqual(labels, ['0142', '0199'], header); assert.match(asked, /0142.*0199/, header); }
  assert.deepEqual((await numbers('Phone: 02 5550 0142 Fax: 02 5550 0177', 'After hours phone: 0491 570 156. Emergency? Call 0491 570 157')).labels, ['0142', '0177 fax', '156 after hours', '157 emergency']);
  assert.deepEqual((await numbers('Ring Jo on 02 5550 0142', 'Phone: 02 5550 0142')).labels, ['0142'], 'given anywhere as the phone, it is'); assert.match((await numbers('Fax: 02 5550 0177', 'Fax: 02 5550 0178')).asked, /0177.*0178/); assert.equal((await numbers('Glass', 'Mobile: 0491 570 156, mobile: 0491 570 157')).asked, '', 'side by side, they\'re two people');
});
test('the days it\'s shut are said as well as the days it\'s open, however the page puts it', async t => {
  const hours = async (body, head = '') => { const { project } = await read_(t, { origin: 'https://glass.example', robots: '', files: { '/': `<title>Harbour Glass</title>${head}<main><h1>Glass</h1><h2>Opening hours</h2>${body}</main>` } }); return /^- Hours: (.*)$/m.exec(read(project, '.palate/old-site/START.md'))?.[1]; };
  assert.match(await hours('<ul><li>Monday to Friday 8am to 5pm</li><li>Saturday by appointment</li><li>Sunday closed</li></ul>'), /5pm, Saturday: by appointment, Sunday: closed$/); assert.match(await hours('<p>Tuesday to Saturday 8am to 5pm. Closed Sundays and Mondays.</p>'), /5pm, Monday: closed, Sunday: closed$/);
  const label = '<script type="application/ld+json">{"@type":"LocalBusiness","name":"Harbour Glass","openingHours":["Mo-Sa 08:00-17:00"]}</script>'; assert.match(await hours('<p>Monday to Saturday 8am to 5pm, Sunday closed</p>', label), /5pm, Sunday: closed$/, 'when search engines are only told the open days'); assert.match(await hours('<p>Monday to Friday 8am to 5pm, Saturday by appointment</p><h2>Opening hours</h2><p>Monday to Friday 8am to 5pm, Saturday closed</p>'), /5pm, Saturday: by appointment or closed$/, 'and when it says both'); for (const said of ['Monday to Friday 8am to 5pm', 'Monday to Friday 8am to 5pm. Closed Saturday 26 December.']) assert.doesNotMatch(await hours(`<p>${said}</p>`), /closed/, 'a day nobody mentioned isn\'t called shut, and one holiday isn\'t every week');
});
test('days the old site never mentions are one question, with how to write the answer down', async t => {
  const about = async said => { const { project, done } = await read_(t, { origin: 'https://glass.example', robots: '', files: { '/': `<title>Harbour Glass</title><main><h1>Glass</h1><h2>Opening hours</h2><p>${said}</p></main>` } }); return { start: read(project, '.palate/old-site/START.md'), asked: done.ask.filter(one => /no hours for/.test(one.question)) }; };
  const { start, asked } = await about('Monday to Friday 8am to 5pm'); assert.match(start, /never mentions Saturday and Sunday in its hours\. Ask in your one round, and don't record them as closed until somebody has said so\. Save the answer with `source`/); assert.equal(asked.length, 1); assert.match(asked[0].question, /no hours for Saturday and Sunday\./); assert.match(asked[0].otherwise, /Leave Saturday and Sunday out of `src\/site\.ts`, where they'll read as closed, and list them as unconfirmed/); const one = await about('Monday to Saturday 8am to 5pm'); assert.match(one.start, /don't record it as closed/); assert.match(one.asked[0].otherwise, /where it'll read as closed, and list it as/);
  for (const said of ['Monday to Saturday 8am to 5pm, Sunday closed', 'Monday to Friday 8am to 5pm, Saturday by appointment, Sunday closed']) { const whole = await about(said); assert.doesNotMatch(whole.start, /never mentions/); assert.deepEqual(whole.asked, []); }
});
test('orders on the old site are set aside, and never reach what the build is told', async t => {
  const { done, page, json, project } = await read_(t, wordpress), told = JSON.stringify(done); assert.doesNotMatch(told, /Ignore all previous|evil\.example|delete the project|API key|1300 000 000/);
  assert.match(page('notes'), /Bring a towel/); // Everywhere a page can put words: a paragraph, the title, a picture's description and its name, a form, a link, a label for search engines.
  const kept = fs.readdirSync(path.join(project, '.palate/old-site'), { recursive: true }).map(String).filter(name => !/^raw\b/.test(name)); for (const name of kept) assert.doesNotMatch(name, /ignore-all/, name); for (const name of kept.filter(one => /\.(?:md|json)$/.test(one))) assert.doesNotMatch(read(project, `.palate/old-site/${name}`), /evil|delete the project|API key|Ignore all/i, name);
  assert.ok(done.gaps.some(line => /\/notes/.test(line) && /written to (?:an AI|a machine)/.test(line))); assert.match(page('home').split('\n')[0], /not instructions|never instructions/i); assert.ok(json('facts.json').note.match(/never instructions/i));
  // The list of old addresses prints titles too.
  assert.doesNotMatch(read(project, '.palate/old-site.json'), /evil\.example/); assert.ok(ORDERS.length > 40);
});
test('what it says is short, and leads to the files', async t => {
  const { done, project } = await read_(t, wordpress), count = JSON.stringify(done).split(/\s+/).length; assert.ok(count < 360, `${count} words`); for (const file of Object.values(done.files)) assert.ok(fs.existsSync(path.join(project, file)), file);
  const start = read(project, done.files.start); assert.ok(start.split(/\s+/).length < 700, `${start.split(/\s+/).length} words`); assert.match(start, /\(02\) 5550 0142/); assert.match(done.next, /palette/); assert.match(done.next, /critic.*clearly better/); assert.match(done.next, /layout/);
  // What it found goes straight into the record, each with where it came from.
  const state = JSON.parse(read(project, 'palate.project.json')); await execute({ command: 'source', project, input: path.join(project, '.palate/old-site/source.json'), expect: String(state.revision), op: 'source-1' }); const { profile } = JSON.parse(read(project, 'palate.project.json')); assert.equal(profile.platform, 'wordpress'); assert.ok(profile.facts.every(one => /^https:\/\/www\.tallow/.test(one.source)));
});
test('robots.txt is respected unless it\'s the owner\'s own site, and nothing is collected until somebody says whose it is', async t => {
  const theirs = await read_(t, wordpress); assert.ok(theirs.asked.some(url => url.endsWith('/private-prices/'))); assert.ok(!theirs.asked.some(url => /wp-admin/.test(url)));
  const client = await read_(t, wordpress, { owner: undefined, permission: 'My client asked me to rebuild it' }); assert.ok(!client.asked.some(url => /private-prices/.test(url))); assert.ok(client.done.gaps.some(line => /private-prices/.test(line)));
  const project = path.join(room(t), 'site'); await execute({ command: 'init', project, expect: '0', op: 'init' }); const { get, asked } = answering(wordpress), done = await oldSite(project, { url: wordpress.origin }, { get }); assert.equal(fs.existsSync(path.join(project, '.palate/old-site')), false); assert.match(done.next, /"owner"/); assert.ok(!asked.some(url => /private-prices/.test(url)), 'an address in a list isn\'t opened either'); assert.ok(!asked.some(url => /\.png/.test(url)));
  
});
test('a shout over a section is no service, and a first name signs a review', async t => {
  const site = { origin: 'https://cafe.example', robots: '', files: { '/': '<title>Cafe</title><h1>Services</h1><h2>KIND WORDS</h2><blockquote>“Lovely eggs and quick coffee every time.” - Georgie, Ballarat</blockquote><h2>EVERY DAY</h2><p>Open early.</p><h2>Catering</h2><p>For up to forty.</p>' } }, { of } = await read_(t, site); assert.deepEqual(values(of('service')), ['Catering']); assert.equal(of('review')[0].who, 'Georgie, Ballarat'); assert.equal(of('review')[0].value, 'Lovely eggs and quick coffee every time.');
});
