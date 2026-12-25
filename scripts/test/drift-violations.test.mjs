// Twelve faults a later edit really makes, one at a time on a finished, built site. Every one is
// caught, by name, with words the owner can read.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { built, build, copy, edit, write } from './lib/keep-site.mjs';

let root, good; const check = project => execute({ command: 'system', action: 'check', project });
before(async () => { root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-drift-')); good = await built(root); });
after(() => fs.rmSync(root, { recursive: true, force: true }));

test('the finished site starts with nothing to find', async () => { const result = await check(good); assert.equal(result.ok, true, JSON.stringify({ failures: result.failures, notRun: result.notRun }, null, 1)); assert.equal(result.pages, 6); });

const page = (title, body, { extra = '', image = ' image="/img/share.png"', imports = '' } = {}) => `---
import BaseLayout from '../../layouts/BaseLayout.astro';
import '../../styles/system.css';
import SiteHeader from '../../components/SiteHeader.astro';
import SiteFooter from '../../components/SiteFooter.astro';
${imports}---
<BaseLayout title="${title}" description="A page added later."${image}>
  <SiteHeader /><main><section class="padding-global padding-section-large"><h1>${title || 'Stools'}</h1>${body}</section></main><SiteFooter />
</BaseLayout>${extra}`;
const linkTo = (project, route) => edit(project, 'src/components/SiteHeader.astro', "['/about/', 'About us']", `['/about/', 'About us'], ['${route}', 'Stools']`);

const FAULTS = [
  ['1 a text size typed into a page', 'type-literal', p => edit(p, 'src/pages/about/index.astro', '</BaseLayout>', '</BaseLayout>\n<style>p.rise { font-size: 19px; }</style>')],
  ['2 a colour that is not theirs', 'colour-literal', p => edit(p, 'src/components/JobCard.astro', 'color: var(--color-brick)', 'color: #ff0055')],
  ['3 a colour excused by a comment', 'colour-literal', p => edit(p, 'src/components/JobCard.astro', 'color: var(--color-brick);', 'color: #ff0055; /* system: the client likes pink */')],
  ['4 a heading with a size of its own', 'heading-size-outside-system', p => edit(p, 'src/components/Enquire.astro', '</style>', '  .enquire h2 { font-size: var(--text-size-large); }\n</style>')],
  ['5 Tailwind one-off values, in a list of classes', 'arbitrary-class', p => edit(p, 'src/components/JobCard.astro', "'rise',", "'rise', 'text-[17px]', featured && 'bg-[#e11d48]',")],
  ['6 a style object in script', 'colour-literal', p => { edit(p, 'src/pages/about/index.astro', "import Enquire from", "const note = { fontSize: '19px', color: '#e11d48' };\nimport Enquire from"); edit(p, 'src/pages/about/index.astro', '<p class="rise">', '<p class="rise" style={note}>'); }],
  ['7 a part missing from the style guide', 'part-not-in-guide', p => { write(p, 'src/components/Review.astro', '<blockquote class="review rise"><p>They saved my chair.</p></blockquote>\n<style>.review { border-left: 3px solid var(--color-moss); }</style>'); edit(p, 'src/pages/about/index.astro', "import Enquire from", "import Review from '../../components/Review.astro';\nimport Enquire from"); edit(p, 'src/pages/about/index.astro', '</section>', '<Review /></section>'); }],
  ['8 a part nothing uses', 'unused-part', p => write(p, 'src/components/OldBanner.astro', '<div class="banner"><p>Closed for winter</p></div>')],
  ['9 a page nothing links to', 'unlinked-page', p => write(p, 'src/pages/stools/index.astro', page('Stools', '<p class="rise">Piano stools too.</p>'))],
  ['10 a page that sits still', 'still-page', p => { write(p, 'src/pages/stools/index.astro', page('Stools', '<p>Piano stools too.</p>')); linkTo(p, '/stools/'); }],
  ['11 a page with no title', 'missing-title', p => { write(p, 'src/pages/stools/index.astro', page('', '<p class="rise">Piano stools too.</p>')); linkTo(p, '/stools/'); }],
  ['12 a sharing picture that is not there, and a picture with no size', ['missing-social-image', 'image-no-size'], p => { write(p, 'src/pages/stools/index.astro', page('Stools', '<p class="rise">Piano stools too.</p><img src="/img/stool.png" alt="A stool" />', { image: ' image="/img/gone.png"' })); linkTo(p, '/stools/'); }],
];
// The same fault in the shapes code really takes: a value worked out somewhere else, then painted on.
const CARDS = "{[{ name: 'A', colour: '#00aaff' }, { name: 'B', colour: '#ffcc00' }].map(card => <p class=\"rise\" style={`color: ${card.colour}`}>{card.name}</p>)}";
const THROUGH_CODE = [
  ['a colour held in a constant', 'colour-literal', p => { edit(p, 'src/pages/about/index.astro', 'import Enquire', "const accent = '#00aaff';\nimport Enquire"); edit(p, 'src/pages/about/index.astro', '<p class="rise">', '<p class="rise" style={{ color: accent }}>'); }],
  ['a list of cards, each with a colour', 'colour-literal', p => edit(p, 'src/pages/about/index.astro', '</section>', `${CARDS}</section>`)],
  ['a part given a tint by the page', 'colour-literal', p => { edit(p, 'src/components/JobCard.astro', 'featured?: boolean }', 'featured?: boolean; tint?: string }'); edit(p, 'src/components/JobCard.astro', 'featured = false }', 'featured = false, tint }'); edit(p, 'src/components/JobCard.astro', '<h3>', '<h3 style={tint && `color: ${tint}`}>'); edit(p, 'src/pages/sofas/index.astro', '<JobCard name="Two seater"', '<JobCard tint="#8800ff" name="Two seater"'); }],
  ['a size put together in the page', 'type-literal', p => edit(p, 'src/pages/about/index.astro', '<p class="rise">', '<p class="rise" style={{ fontSize: `${70}px` }}>')],
];
const JARGON = /\btoken|\bvar\(|--[a-z]|\.astro|\.css|\bsrc\/|\bexit\b|\bgate\b|\blint|og:image|noindex|literal|\bCSS\b|component|system check/i;
let caught = 0;
for (const [name, rules, fault] of FAULTS) test(`caught: ${name}`, async () => {
  const project = copy(good, root, `fault-${name.split(' ')[0]}`); fault(project); build(project);
  const result = await check(project), found = result.failures.map(item => item.rule);
  assert.equal(result.ok, false); assert.deepEqual(result.notRun, []);
  for (const rule of [rules].flat()) assert.ok(found.includes(rule), `${rule} not in ${JSON.stringify(result.failures, null, 1)}`);
  const unexpected = found.filter(rule => ![rules].flat().includes(rule) && !(name.startsWith('6') && rule === 'type-literal')); assert.deepEqual(unexpected, [], 'nothing else is reported');
  for (const line of result.say) assert.doesNotMatch(line, JARGON);
  caught++; fs.rmSync(project, { recursive: true, force: true });
});
for (const [name, rule, fault] of THROUGH_CODE) test(`caught through code: ${name}`, async () => {
  const project = copy(good, root, `code-${name.length}`); fault(project); build(project); const result = await check(project); assert.equal(result.ok, false);
  assert.ok(result.failures.length && result.failures.every(item => item.rule === rule), JSON.stringify(result.failures.map(item => [item.rule, item.file, item.value]))); for (const line of result.say) assert.doesNotMatch(line, JARGON); fs.rmSync(project, { recursive: true, force: true });
});
test('all twelve faults are caught', () => { assert.equal(caught, 12); console.log('drift violations caught: 12 of 12'); });
