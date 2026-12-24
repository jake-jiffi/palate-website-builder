// Six good edits a year of ownership brings. All are allowed, and none is answered with nagging.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { built, build, copy, edit, read, write } from './lib/keep-site.mjs';

let root, good;
before(async () => { root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-clean-')); good = await built(root); });
after(() => fs.rmSync(root, { recursive: true, force: true }));
const input = (project, value) => { const file = path.join(root, `in-${path.basename(project)}.json`); fs.writeFileSync(file, JSON.stringify(value)); return file; };

const EDITS = [
  ['1 a few words changed', p => edit(p, 'src/pages/about/index.astro', 'Nell cuts and sews.', 'Nell cuts, sews and answers the phone.')],
  ['2 a whole new page made from what is there', p => {
    write(p, 'src/pages/caravans/index.astro', read(p, 'src/pages/chairs/index.astro').replaceAll('Chairs', 'Caravans').replace('Dining chairs, wing chairs and the odd piano stool.', 'Cushions and bunks for vans and boats.'));
    edit(p, 'src/components/SiteHeader.astro', "['/about/', 'About us']", "['/caravans/', 'Caravans'], ['/about/', 'About us']");
  }],
  ['3 a new part, in the guide first and then on a page', p => {
    write(p, 'src/components/Hours.astro', '---\nconst days = [[\'Monday to Friday\', \'8am to 4pm\'], [\'Saturday\', \'By appointment\']];\n---\n<table class="hours rise"><tbody>{days.map(([day, time]) => <tr><th scope="row">{day}</th><td>{time}</td></tr>)}</tbody></table>\n<style>.hours { border-top: 1px solid var(--color-moss); font-size: var(--text-size-small); } .hours td { padding: 0.5rem 1rem; }</style>');
    edit(p, 'src/style-guide/index.astro', '---\nimport BaseLayout', "---\nimport Hours from '../components/Hours.astro';\nimport BaseLayout"); edit(p, 'src/style-guide/index.astro', '<SiteFooter />', '<Hours />\n    <SiteFooter />');
    edit(p, 'src/pages/about/index.astro', 'import Enquire from', "import Hours from '../../components/Hours.astro';\nimport Enquire from"); edit(p, 'src/pages/about/index.astro', '</section>', '<Hours /></section>');
  }],
  ['4 a new colour the owner asked for, added by name and used on the buttons', async p => {
    const added = await execute({ command: 'system', action: 'add', project: p, input: input(p, { name: 'Pillar red', colour: '#c8102e' }) }); assert.equal(added.ok, true, JSON.stringify(added));
    edit(p, 'src/styles/system.css', 'background: var(--color-brick); font-weight', `background: ${added.use}; font-weight`);
  }],
  ['5 a photo with its size, moved by script, tinted from the system', p => {
    edit(p, 'src/pages/sofas/index.astro', '<JobCard', '<figure class="photo rise" style="aspect-ratio: 5 / 3"><img src="/img/stool.png" width="500" height="300" alt="A footstool in red wool" /></figure><JobCard');
    edit(p, 'src/pages/sofas/index.astro', '</BaseLayout>', `</BaseLayout>
<script>
  const photo = document.querySelector<HTMLElement>('.photo');
  if (photo) { photo.style.transform = 'translateY(12px)'; photo.style.setProperty('--turn', '3deg'); photo.style.color = 'var(--color-moss)'; photo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 }); }
  const label = 1 < 2 ? 'text-[not a class]' : '';
  if (label === 'red') console.log('#fff');
</script>
<style>.photo { margin: 2rem 0; rotate: var(--turn); box-shadow: 0 1rem 3rem color-mix(in srgb, var(--color-ink) 20%, transparent); }</style>`);
  }],
  ['6 a thank-you page only people with the link should see', p => {
    write(p, 'src/pages/thanks/index.astro', read(p, 'src/pages/privacy/index.astro').replaceAll('Privacy', 'Thank you').replace('</BaseLayout>', '  <meta slot="head" name="robots" content="noindex" />\n</BaseLayout>'));
  }],
];
let allowed = 0;
for (const [name, change] of EDITS) test(`allowed: ${name}`, async () => {
  const project = copy(good, root, `edit-${name.split(' ')[0]}`); await change(project); const before = name.startsWith('4') ? null : read(project, 'src/style-guide/index.astro');
  const quick = await execute({ command: 'keep', event: 'edit', project });
  assert.deepEqual([quick.ok, quick.active, quick.say, quick.do, quick.fixed, quick.left], [true, true, [], '', [], []], JSON.stringify(quick, null, 1));
  if (before) assert.equal(read(project, 'src/style-guide/index.astro'), before, 'a good edit is left exactly as it was written');
  build(project); const full = await execute({ command: 'system', action: 'check', project });
  assert.equal(full.ok, true, JSON.stringify({ failures: full.failures, notRun: full.notRun }, null, 1)); assert.deepEqual(full.say, []);
  allowed++; fs.rmSync(project, { recursive: true, force: true });
});
test('all six good edits are allowed', () => { assert.equal(allowed, 6); console.log('clean edits allowed: 6 of 6'); });
