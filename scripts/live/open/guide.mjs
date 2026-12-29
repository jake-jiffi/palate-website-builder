// The owner's guide: GUIDE.md for a person or a fresh Claude session, and GUIDE.html, the same page to
// open in a browser, in the site's own colours and type. Both are written from the project's records, so
// they're true of this site, and written again by every command that changes one.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { starter } from './hours.mjs';
import { NEEDED, day, standing } from './state.mjs';
import { parseColour, contrast, distance, toHex, over } from '../drift/values.mjs';
import { NOBODY } from '../audit/enquiries.mjs';

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
/** Everything the page says, once, whichever shape it is written in. */
export function contents(site, folder) {
  const left = site.steps.filter(step => !step.done), needed = left.filter(step => NEEDED.includes(step.key)), later = left.filter(step => !needed.includes(step)), waiting = [...needed, ...later], b = site.business;
  const priced = (b.prices || [])[0]?.replace(/\s*(?:from|is|at|for)?\s*[$£€].*$/i, '').trim(), quote = text => `"${text}"`;
  const headline = site.isOpen ? "You're open" : 'Not open yet';
  const lead = site.isOpen ? `${site.name} is at ${site.address}.${site.enquiries.answer === 'no form' ? '' : ` A test enquiry reached you on ${day(site.enquiries.seenAt)}.`}` : `${needed.length === 1 ? 'One thing is' : `${NUMBERS[needed.length] || needed.length} things are`} left before ${site.name} is open for business.`;
  return {
    name: site.name, folder, headline, lead, isOpen: site.isOpen, alarm: site.enquiries.say, first: needed, later,
    works: site.works, proven: site.proven, asked: site.asked, waiting, needed: needed.length,
    ask: [
      site.hours && ['Change your hours', quote('We now close at 3pm on Fridays.'), 'Claude changes it once, for your pages and for Google. You\'re shown each line that changed, and asked about any that was typed by hand.'],
      site.hours && ['Close early for one day', quote('This Friday we\'re closing at 1pm.'), 'It shows for that day and comes down by itself.'],
      priced ? ['Change a price', quote(`${priced} has gone up. The new price is ...`), 'You\'re shown each line that changed, and asked about any that was typed by hand.'] : b.telephone && ['Change your phone number', quote('Our new number is ...'), 'You\'re shown each line that changed, and asked about any that was typed by hand.'],
      ['Add a page', quote('Add a page about ... Here\'s what to say.'), 'It\'s built from the parts your site already has, so it matches.'],
      ['Undo a mistake', quote('Undo that.'), 'Your site goes back to how it was before the last change. Ask what else you can go back to for anything older.'],
      ['Put changes online', quote('Publish my changes.'), 'Nothing you change is public until you ask for this.'],
    ].filter(Boolean),
    how: `Open the Claude app, press Code, and choose the folder called “${folder}”. Then say what you want in your own words.`,
    lives: [
      ['Your site', site.online ? `${site.address || site.host.name}, on ${site.host.name}.${site.domain ? '' : ' Your own web address isn\'t connected yet.'}` : 'Only in the folder on this computer so far. Keep a copy of that folder somewhere safe.'],
      ['Your web address', site.url ? `${new URL(site.url).hostname.replace(/^www\./, '')}. Keep renewing it with the company you bought it from. If it lapses, your site and your email stop.` : 'None chosen yet.'],
      site.enquiries.answer !== 'no form' && ['Enquiries', site.enquiries.answer === 'yes' ? `The last test reached ${site.enquiries.to || 'you'} on ${day(site.enquiries.seenAt)}. Nobody watches the form between tests, so send yourself one now and then.` : `${site.enquiries.say}${site.enquiries.to ? ` They're set to go to ${site.enquiries.to}.` : site.enquiries.goes ? ` The form posts to ${site.enquiries.goes.at}. Where that was said: ${site.enquiries.goes.said}.` : ''}`],
      site.old && ['Your old site', `${site.old.count} old ${site.old.count === 1 ? 'address leads' : 'addresses lead'} to the new pages.${site.old.nowhere ? ` ${site.old.nowhere} ${site.old.nowhere === 1 ? 'leads' : 'lead'} nowhere yet.` : ''}${site.old.numbered ? ` ${site.old.numbered} more ${site.old.numbered === 1 ? 'ends' : 'end'} in a number, like ?page_id=12, and ${site.old.numbered === 1 ? 'isn\'t' : 'aren\'t'} kept: people who use ${site.old.numbered === 1 ? 'it' : 'them'} ${site.old.front ? 'land on your home page' : 'don\'t reach the right page'}.` : ''} ${site.old.host && site.url && site.old.host.replace(/^www\./, '') !== new URL(site.url).hostname.replace(/^www\./, '') ? `Keep paying for ${site.old.host.replace(/^www\./, '')} too, or they stop.` : 'They work for as long as your web address does.'}`],
      ['Pages', `${site.pages.map(page => page.name).join(', ')}.`],
      site.hours && ['Hours', `${site.hours}.${site.days.length ? ` Different on ${site.days.map(one => `${one.day} (${one.time})`).join(', ')}.` : ''}`],
    ].filter(Boolean),
    tell: [
      ['You move premises, or change your phone, email or hours', 'Claude first, then your Google Business Profile. Google keeps its own copy.'],
      site.enquiries.answer !== 'no form' && ['You change the inbox enquiries go to', 'Claude. It needs setting and testing again.'],
      ['You change the company that looks after your web address or your email', 'Claude, before you do it. The settings that point at your site have to move too.'],
      ['Somebody else takes over the site', 'Give them this folder, and the sign-ins for the host, the web address and the email service. The site is yours, and it needs nothing from Palate to stay online.'],
    ].filter(Boolean),
  };
}

const list = (items, mark = '-') => items.map((item, index) => `${mark === '1' ? `${index + 1}.` : mark} ${item}`).join('\n');
export function markdown(c, site) {
  return `# ${c.name}: your website

**${c.headline}.** ${c.lead}${c.alarm ? ` ${c.alarm}` : ''}

${c.waiting.length ? [[c.first, 'Before you open'], [c.later, c.isOpen ? 'Worth doing next' : 'Once you\'re open']].filter(([steps]) => steps.length).map(([steps, title]) => `## ${title}\n\n${steps === c.first ? `Do these with Claude, in the folder called "${c.folder}".\n\n` : ''}${steps.map((step, index) => `${index + 1}. **${step.title}.** ${step.why}\n${step.clicks.map(click => `   - ${click}`).join('\n')}`).join('\n')}\n`).join('\n') : '## Waiting on you\n\nNothing. It\'s all done.\n'}${c.asked.length ? `\n## Still needed from you\n\n${list(c.asked)}\n` : ''}
## What works

${list(c.works)}
${c.proven.length ? `\nProven:\n\n${list(c.proven)}\n` : ''}
## How to change something

${c.how}

${c.ask.map(([what, say, then]) => `- **${what}:** say ${say} ${then}`).join('\n')}

## Where everything lives

${c.lives.map(([what, where]) => `- **${what}:** ${where}`).join('\n')}

## Who to tell when something moves

${c.tell.map(([when, who]) => `- **${when}:** ${who}`).join('\n')}

## For Claude

This is a Palate site (Astro). The commands below are \`node scripts/palate.mjs <command>\`, and the Palate plugin's own copy is newer when it's installed. Speak to the owner in plain words.

- Hours, a price, a phone number or an address: \`fact\`, never by hand. Lines somebody typed come back in \`ask\`: put them all to the owner, and change none until they've said. The record is \`src/site.ts\`, and pages word it with \`src/launch/facts.ts\` and \`<Hours />\`.
- Before adding or changing anything else: \`system guide\`. When you finish: \`keep --event edit\`. Before it goes live: \`keep --event publish\`.
- A mistake: \`undo\`. What's still to do before opening, with your part of each step: \`open\`.
- Never send a message to the business, except the one test the owner has said yes to: \`open test\`.
- This file and GUIDE.html are written by those commands. Don't edit them: change the record, then run \`open guide\`.
`;
}

/** Words for a page: safe to put in one, with proper apostrophes. */
const esc = text => String(text).replace(/'/g, '\u2019').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The site's own colours, held to a contrast anybody can read: { ground, ink, band, onBand }. */
export function colours(design) {
  const white = parseColour('#fff'), black = parseColour('#000'), solid = (value, on) => { const colour = value && parseColour(value); return colour && over(colour, on); };
  const ground = solid(design?.background, white) || white, reads = (on, least, ...choices) => choices.filter(Boolean).find(colour => contrast(colour, on) >= least) || (contrast(white, on) > contrast(black, on) ? white : black);
  const ink = reads(ground, 7, solid(design?.text, ground)), accent = solid(design?.accent, ground), band = accent && distance(accent, ground) >= 0.12 ? accent : ink, onBand = reads(band, 4.5, solid(design?.onAccent, band), ground, ink);
  return { ground: toHex(ground), ink: toHex(ink), band: toHex(band), onBand: toHex(onBand) };
}
async function brand(project) {
  const root = ['dist', 'dist/client'].map(name => path.join(project, name)).find(at => fs.existsSync(path.join(at, 'index.html'))); let design = null;
  if (root) try { const { pageCss, readDesign } = await import(pathToFileURL(path.join(starter, 'src/launch/design.mjs')).href), file = path.join(root, 'index.html'); design = readDesign(pageCss(fs.readFileSync(file, 'utf8'), file, root), root); } catch { /* the plain page still says everything */ }
  const wanted = new Map(); for (const [role, face] of [['heading', design?.heading], ['body', design?.body]]) wanted.set(role, face?.family || []);
  const faces = []; for (const { family, file } of design?.faces || []) if ([...wanted.values()].flat().includes(family) && !faces.some(face => face.family === family)) { try { const data = file.startsWith('data:') ? file : `data:font/woff2;base64,${fs.readFileSync(file).toString('base64')}`; if (data.length < 400_000) faces.push({ family, data }); } catch { /* the fallback is used */ } }
  const stack = role => [...wanted.get(role).map(name => (/^(?:serif|sans-serif|monospace|system-ui|ui-[\w-]+|cursive)$/.test(name) ? name : `"${name.replace(/"/g, '')}"`)), 'system-ui', 'sans-serif'].join(', ');
  return { ...colours(design), heading: stack('heading'), body: stack('body'), weight: /^\d+$/.test(design?.heading.weight || '') ? design.heading.weight : '700', upper: Boolean(design?.heading.upper), faces };
}

export function page(c, look) {
  const steps = (list, open) => list.map((step, index) => `<li><h3>${esc(step.title)}</h3><p>${esc(step.why)}</p><details${index || !open ? '' : ' open'}><summary>Show me how<span class="about"> to ${esc(step.title[0].toLowerCase() + step.title.slice(1))}</span></summary><ol>${step.clicks.map(click => `<li>${esc(click)}</li>`).join('')}</ol></details></li>`).join('');
  const rows = items => `<dl>${items.map(([a, z]) => `<div><dt>${esc(a)}</dt><dd>${esc(z)}</dd></div>`).join('')}</dl>`, lines = items => `<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(c.headline)}: ${esc(c.name)}</title>
<style>
${look.faces.map(({ family, data }) => `@font-face { font-family: "${family.replace(/"/g, '')}"; src: url(${data}); font-display: swap; }`).join('\n')}
:root { --ground: ${look.ground}; --ink: ${look.ink}; --band: ${look.band}; --on-band: ${look.onBand}; --rule: color-mix(in srgb, var(--ink) 22%, var(--ground)); }
* { box-sizing: border-box; }
body { margin: 0; color: var(--ink); background: var(--ground); font: 400 1.125rem/1.55 ${look.body}; }
::selection { color: var(--on-band); background: var(--band); }
:focus-visible { outline: 3px solid currentColor; outline-offset: 4px; }
h1, h2, h3 { margin: 0; font-family: ${look.heading}; font-weight: ${look.weight}; line-height: 1.08; text-wrap: balance; }
header { padding: clamp(2rem, 7vw, 5rem) var(--side) clamp(2rem, 5vw, 3.5rem); color: var(--on-band); background: var(--band); }
body { --side: clamp(1.25rem, 6vw, 5rem); }
header > div { max-width: 62rem; margin-inline: auto; }
header h1 { font-size: clamp(3rem, 13vw, 8.5rem); line-height: 0.95; letter-spacing: -0.02em;${look.upper ? ' text-transform: uppercase;' : ''} }
header p { margin-top: 1.25rem; font-size: clamp(1.125rem, 2.4vw, 1.5rem); line-height: 1.4; }
header .alarm { font-weight: 700; margin-top: 0.5rem; }
main { padding: 0 var(--side) 5rem; }
section { max-width: 62rem; margin: clamp(3rem, 7vw, 5rem) auto 0; }
h2 { margin-bottom: 1.25rem; font-size: clamp(1.75rem, 4vw, 2.5rem); }
h3 { font-size: 1.3125rem; }
p { max-width: 40rem; margin: 0.375rem 0 0; }
.with { margin: -0.5rem 0 1.5rem; }
ul, ol { margin: 0; padding: 0; list-style: none; }
.steps { counter-reset: step; }
.steps > li { counter-increment: step; position: relative; padding: 1.5rem 0 1.5rem 3.5rem; border-top: 1px solid var(--rule); }
.steps > li::before { content: counter(step); position: absolute; left: 0; top: 1.125rem; font: ${look.weight} 2rem/1 ${look.heading}; }
details { margin-top: 0.75rem; }
summary { display: inline-flex; align-items: center; min-height: 2.75rem; font-weight: 700; text-decoration: underline; text-underline-offset: 0.2em; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
.about { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
summary:hover { text-decoration-thickness: 0.15em; }
details ol { max-width: 40rem; padding-left: 1.5rem; list-style: lower-alpha; }
details ol li { padding: 0.375rem 0 0.375rem 0.25rem; }
.done li { max-width: 40rem; padding: 0.5rem 0 0.5rem 2rem; position: relative; }
.done li::before { content: ""; position: absolute; left: 0.125rem; top: 0.95rem; width: 0.95rem; height: 0.5rem; border: solid currentColor; border-width: 0 0 3px 3px; transform: rotate(-45deg); }
.done h3, .open-questions { margin-top: 2rem; }
.plain li { max-width: 40rem; padding: 0.375rem 0; }
.say > li { display: grid; gap: 0.25rem 2.5rem; padding: 1.25rem 0; border-top: 1px solid var(--rule); }
.say q { quotes: none; font-size: 1.1875rem; font-weight: 700; }
.say p { margin: 0; }
dl { margin: 0; }
dl div { display: grid; gap: 0.25rem 2.5rem; padding: 1rem 0; border-top: 1px solid var(--rule); }
dt { font-weight: 700; } dd { margin: 0; max-width: 40rem; overflow-wrap: anywhere; }
@media (min-width: 48rem) { .say > li, dl div { grid-template-columns: 15rem 1fr; } .say q, .say p { grid-column: 2; } .say h3 { grid-row: 1 / 3; } }
@media print { header { color: #000; background: none; border-bottom: 3px solid; } header h1 { font-size: 3rem; } details > *:not(summary) { display: block; } section { break-inside: avoid; margin-top: 2rem; } }
</style>
</head>
<body>
<header><div><h1>${esc(c.headline)}</h1><p>${esc(c.lead)}</p>${c.alarm ? `<p class="alarm">${esc(c.alarm)}</p>` : ''}</div></header>
<main>
${c.first.length ? `<section><h2>Before you open</h2><p class="with">Do these with Claude: open the Claude app, press Code, and choose the folder called “${esc(c.folder)}”.</p><ol class="steps">${steps(c.first, true)}</ol></section>` : ''}
<section class="done"><h2>What works</h2>${lines(c.works)}${c.proven.length ? `<h3>Proven</h3>${lines(c.proven)}` : ''}</section>
${c.asked.length ? `<section class="plain"><h2>Still needed from you</h2>${lines(c.asked)}</section>` : ''}
${c.later.length ? `<section><h2>${c.isOpen ? 'Worth doing next' : 'Once you\u2019re open'}</h2><ol class="steps">${steps(c.later, c.isOpen)}</ol></section>` : ''}
<section><h2>How to change something</h2><p>${esc(c.how)}</p><ul class="say" style="margin-top:1.5rem">${c.ask.map(([what, say, then]) => `<li><h3>${esc(what)}</h3><q>${esc(say.replace(/^"|"$/g, '\u0000')).replace('\u0000', '\u201c').replace('\u0000', '\u201d')}</q><p>${esc(then)}</p></li>`).join('')}</ul></section>
<section><h2>Where everything lives</h2>${rows(c.lives)}</section>
<section><h2>Who to tell when something moves</h2>${rows(c.tell)}</section>
</main>
</body>
</html>
`;
}

const LOADS = '@GUIDE.md\n';
/** Writes both, when anything in them has changed. */
export async function writeGuide(project, more = {}) {
  const site = await standing(project, more), c = contents(site, path.basename(project)), changed = [];
  const put = (name, text) => { const at = path.join(project, name); if (fs.existsSync(at) && fs.readFileSync(at, 'utf8') === text) return; fs.writeFileSync(at, text); changed.push(name); };
  put('GUIDE.md', markdown(c, site)); put('GUIDE.html', page(c, await brand(project)));
  // A new Claude session reads CLAUDE.md by itself. One somebody wrote is theirs.
  if (!fs.existsSync(path.join(project, 'CLAUDE.md'))) put('CLAUDE.md', LOADS);
  return { site, contents: c, changed };
}

/** `open`: where it stands and the one thing to do next. */
export async function openReport(project) {
  const { site, contents: c } = await writeGuide(project), next = c.waiting[0];
  return {
    ok: true, open: site.isOpen, enquiries: site.enquiries.answer === 'yes' ? 'yes' : site.enquiries.answer === 'no form' ? 'no form' : site.enquiries.say || NOBODY,
    say: [`${c.headline}. ${c.lead}`, ...(c.alarm ? [c.alarm] : []), ...(c.isOpen ? [...c.proven, ...c.works] : []), ...(next ? [`${c.isOpen ? 'Worth doing next' : 'Next'}: ${next.title.toLowerCase()}.`, ...next.clicks] : [])],
    steps: site.steps.map(step => `${step.done ? 'done' : 'to do'}: ${step.title}`), ...(site.questions.length && { questions: site.questions }), ...(c.asked.length && { asked: c.asked }),
    do: `${site.questions.length ? `Ask everything in "questions" in one message, and nothing else first.${site.questions.some(line => /old site\?/.test(line)) ? ' Give the old address to `old-site`.' : ''}${site.questions.some(line => /inbox|enquiries go/.test(line)) ? ' Give the inbox to `open inbox`.' : ''} ` : ''}${next ? `Take the owner through this one step, in the words in "say", and wait for them at each one. Your part: ${next.claude} ` : ''}Give them the page to open: ${path.join(project, 'GUIDE.html')}. It has every step and how to run the site.`,
  };
}
/** Something only the owner can tell us they did. */
export async function markDone(project, input, { readOpen, saveOpen }) {
  const { fail } = await import('../project.mjs');
  // What they said about a form's own words, for the question the audit gave this id.
  if (input.answer !== undefined) {
    if (!/^[\da-f]{12}$/.test(input.answer)) fail('Use the id the audit gave with the question: {"answer":"<id>","said":"<the owner\'s words>"}.'); if (typeof input.said !== 'string' || !input.said.trim()) fail('Record it in the owner\'s own words, in "said". Never answer for them.');
    const open = readOpen(project); saveOpen(project, { ...open, answered: { ...open.answered, [input.answer]: { at: new Date().toISOString(), said: input.said.trim() } } }); return { ok: true, say: ['That\'s kept. It won\'t be asked again unless the form\'s words or its address change.'] };
  }
  if (!['google', 'phone'].includes(input.step)) fail('Use {"step":"google"} or {"step":"phone"}, with "said": the owner\'s own words. The other steps are proven by the site itself.');
  if (typeof input.said !== 'string' || !input.said.trim()) fail('Record it in the owner\'s words: {"step":"phone","said":"..."}. Never answer for them.');
  const open = readOpen(project); saveOpen(project, { ...open, steps: { ...open.steps, [input.step]: { at: new Date().toISOString(), said: input.said.trim() } } });
  return openReport(project);
}
