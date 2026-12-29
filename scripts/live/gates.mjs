// The checks a live project runs on its built site before it may be called done and released:
// SEO, facts and taste. Each one reads evidence the build cannot fake by declaration alone.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { fail, confined, json, sha256 } from './project.mjs';
import { decide, reasonGiven, wayPast } from './guard.mjs';
import { keyWords } from './audit/publish.mjs';
import { audit } from './audit/index.mjs';
import { readPage, isLocal } from './audit/site.mjs';
import { allowed, readSitemap } from './audit/rules.mjs';

const runtimeRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Installed package: scripts/gate-*.mjs. Pinned runtime: .palate/runtime/gates/gate-*.mjs.
const gatePath = name => path.join(runtimeRoot, fs.existsSync(path.join(runtimeRoot, 'digest.json')) ? 'gates' : '', name);

function runGate(project, name) {
  const result = spawnSync(process.execPath, [gatePath(name), project], { cwd: project, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 10 * 60 * 1000 });
  return { status: result.status, output: `${result.stdout || ''}${result.stderr || ''}`.trim() || result.error?.message || '' };
}

/** The site audit, plus gate-seo's check of the pages against the source. A partial pass has unknowns, and unknown is not clean. */
export async function seoCheck(project) {
  const { status, output } = runGate(project, 'gate-seo.mjs');
  const result = await audit(project, { details: true });
  return { ok: status === 0 && result.ok, scope: 'seo', findings: result.findings, tell: result.tell, enquiries: result.enquiries, output: `${result.output}\n\n${output}` };
}

const visibleText = html => html
  .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/\s+/g, ' ').trim().toLowerCase();

function builtPage(project, page) {
  const route = page.replace(/[?#].*$/, '').replace(/^\/*/, '');
  const candidates = route.endsWith('.html') ? [route] : [path.join(route, 'index.html'), `${route.replace(/\/$/, '')}.html`];
  for (const candidate of candidates) {
    const file = confined(project, path.join('dist', candidate));
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return fs.readFileSync(file, 'utf8');
  }
  return null;
}

/** Prices, percentages, ratings, counts and founding years a page states. "No claims" can't stand beside them. */
function statedFigures(project) {
  const found = new Set();
  for (const file of fs.existsSync(path.join(project, 'dist')) ? fs.readdirSync(path.join(project, 'dist'), { recursive: true }) : []) {
    if (!String(file).endsWith('.html')) continue;
    for (const [figure] of visibleText(fs.readFileSync(path.join(project, 'dist', file), 'utf8')).matchAll(/[$€£]\s?\d[\d,.]*|\b\d[\d,.]*\s?%|\b(?:since|est\.?|established(?: in)?|founded(?: in)?)\s+(?:19|20)\d\d|\b\d[\d,.]*\+?\s+(?:years?|reviews?|stars?|customers?|clients?|projects?|awards?)\b/g)) found.add(figure);
  }
  return [...found].slice(0, 5);
}

/**
 * Facts: gate-facts finds the site contradicting itself, and .palate/evidence/facts.json lists the
 * factual claims the built pages make, each quoted verbatim from its page and checked against the
 * client's own source. An invented year, spec or testimonial passes every other gate, so the claim
 * list is where it has to be caught.
 */
export function factsCheck(project) {
  const problems = [];
  const gate = runGate(project, 'gate-facts.mjs');
  if (gate.status !== 0) return { ok: false, scope: 'facts', problems: ['gate-facts could not read the built site; run npm run build first.'], output: gate.output };
  let evidence;
  try { evidence = json(confined(project, '.palate/evidence/facts.json')); } catch {
    return { ok: false, scope: 'facts', problems: ['Write .palate/evidence/facts.json: {"claims":[{"page":"/about/","quote":"<verbatim from the page>","source":"<the client page or profile fact it rests on>","verdict":"supported"}]}. See references/live-build.md.'], output: gate.output };
  }
  const claims = Array.isArray(evidence?.claims) ? evidence.claims : null;
  if (!claims) problems.push('facts.json needs a "claims" array.');
  else if (!claims.length && statedFigures(project).length) problems.push(`The list says there is nothing to check, but the pages state figures: ${statedFigures(project).join(', ')}. List each one with the client source it rests on.`);
  else if (!claims.length && !(typeof evidence.noClaims === 'string' && evidence.noClaims.trim())) problems.push('No claims listed. A site that states no facts says so with "noClaims":"<reason>".');
  for (const [index, claim] of (claims || []).entries()) {
    const at = `Claim ${index + 1}`;
    if (!claim || typeof claim.page !== 'string' || typeof claim.quote !== 'string' || claim.quote.trim().length < 3 || typeof claim.source !== 'string' || !claim.source.trim()) { problems.push(`${at} needs page, a verbatim quote and the source it rests on.`); continue; }
    if (claim.verdict !== 'supported') { problems.push(`${at} ("${claim.quote}") is ${claim.verdict || 'unchecked'}: correct it to what the source says, or remove it from ${claim.page}.`); continue; }
    const html = builtPage(project, claim.page);
    if (html === null) problems.push(`${at}: ${claim.page} is not a built page.`);
    else if (!visibleText(html).includes(visibleText(claim.quote))) problems.push(`${at}: "${claim.quote}" does not appear on ${claim.page}; quote the page exactly.`);
  }
  // A headline that leaves out the strongest thing the client told us passes every other check. The
  // builder names that fact, and its words have to be in the headline or straight after it.
  const { opening } = evidence || {}, given = key => typeof opening?.[key] === 'string' && opening[key].trim().length > 2;
  if (!opening) {
    let live = false; try { live = Boolean(json(path.join(project, 'palate.project.json')).release); } catch { /* not a live project yet */ }
    if (!live) problems.push('Say which fact matters most: "opening":{"fact":"...","source":"<where the client says it>","words":"<the words in the home page headline, or the line under it, that say it>"}.');
  } else if (!['fact', 'source', 'words'].every(given)) problems.push('"opening" needs the fact, its source and the words on the home page that say it.');
  else {
    const html = builtPage(project, '/') || '', from = html.search(/<h1[\s>]/i);
    const top = from < 0 ? '' : visibleText(html.slice(from)).split(' ').slice(0, 60).join(' ');
    const joined = text => text.replace(/\s/g, ''); // a headline set letter by letter still says its words
    if (!joined(top).includes(joined(visibleText(opening.words)))) problems.push(`The home page's headline doesn't say "${opening.words}", and neither does the line under it. That is the fact you called the strongest: ${opening.fact}`);
  }
  // gate-facts prints each disagreement as "  [label] N values across ...". Each one is either
  // fixed or explained; a site saying 41 reviews here and 42 there is not left to chance.
  const explained = new Set((Array.isArray(evidence?.disagreements) ? evidence.disagreements : []).filter(d => d && typeof d.reason === 'string' && d.reason.trim()).map(d => d.label));
  for (const [, label] of gate.output.matchAll(/^\s+\[([^\]]+)\] \d+ values across/gm)) {
    if (!explained.has(label)) problems.push(`The site gives two values for "${label}" (see the gate output). Make them agree, or explain in facts.json "disagreements":[{"label":"${label}","reason":"..."}].`);
  }
  // What stops people getting in touch, when the client's material says, and the words that answer it. Only ever a
  // question, and nothing at all when none is named: a build that had to have one would make it up.
  // Half way down a short page is still near the top, so there have to be 1,000 letters before it as well.
  const asks = [], { worry } = evidence || {}, said = key => (typeof worry?.[key] === 'string' ? visibleText(worry[key]) : '');
  if (said('worry') && said('words')) {
    const html = builtPage(project, '/') || '', from = Math.max(0, html.search(/<h1[\s>]/i)), main = html.search(/<\/main>/i), end = main < 0 ? html.toLowerCase().lastIndexOf('<footer') : main, page = visibleText(html.slice(from, end > from ? end : undefined)).replace(/\s/g, ''), at = page.indexOf(said('words').replace(/\s/g, ''));
    if (at < 0) asks.push(`People worry about "${worry.worry}", and "${worry.words}" isn't on the home page. Is the answer there in other words?`);
    else if (at > page.length / 2 && at > 1000) asks.push(`People worry about "${worry.worry}", and the answer comes ${Math.round((at / page.length) * 100)}% of the way through the home page. Would they get that far? The guide asks for it early.`);
  }
  return { ok: !problems.length, scope: 'facts', claims: claims?.length || 0, problems, ...(asks.length && { asks }), output: gate.output };
}

const GRADER = ['grade-local.mjs', 'ladder-local.mjs', 'rubric.mjs', 'design-measure.mjs', 'vitals.mjs', 'taste-local.mjs', 'palate-mcp.mjs'];
/** The sums of the files that grade a site, kept with a project when it's made. Null in a project's own copy, which has none of them. */
export function graderFiles(folder = path.join(runtimeRoot, 'reference-capture')) {
  try { return Object.fromEntries(GRADER.map(name => [name, sha256(fs.readFileSync(path.join(folder, name)))])); } catch { return null; }
}
/** Which of the grade's own files weren't as Palate made them, when they ran. A newer Palate's can't be compared. */
function changedGrader(project, grade) {
  let pinned; try { pinned = json(confined(project, '.palate/runtime/gates/grade.json')); } catch { return []; } // a site from before this was kept
  const runs = [grade.script?.measured, grade.script?.scored]; if (runs.some(run => run?.version && run.version !== pinned.version)) return [];
  return Object.keys(pinned.files).filter(name => runs.some(run => run?.files?.[name] !== pinned.files[name]));
}

/**
 * Taste is the local grade's pairwise ladder against library exemplars: a second judge that is
 * not the builder and not the critic. Passed only when the ladder reads the site comparable or
 * better with no flattery risk. A ladder that could not run is recorded as unjudged, by name.
 */
export function tasteEvidence(project, review) {
  let grade;
  try { grade = JSON.parse(fs.readFileSync(confined(project, review.path), 'utf8')); } catch { fail('Taste evidence must be the local grade (local-grade.json from grade-local.mjs).'); }
  const ladder = grade && typeof grade.ladder === 'object' ? grade.ladder : null;
  if (!ladder) fail('Taste evidence has no ladder; supply local-grade.json from grade-local.mjs.');
  const changed = changedGrader(project, grade); if (changed.length && !(typeof review.unjudged === 'string' && review.unjudged.trim())) fail(`This grade came from a changed copy of Palate's script (${changed.join(', ')}), so it doesn't count. Never edit it. Grade again with the one in the package, or send only {"scope":"taste","unjudged":"<why>"}.`, 'GRADER_CHANGED');
  if (changed.length) return { unjudged: review.unjudged.trim() };
  if (ladder.applicable !== true) {
    if (typeof review.unjudged !== 'string' || !review.unjudged.trim()) fail(`The ladder did not run (${ladder.reason || 'no reason given'}). Run it, or record why with "unjudged":"<reason>".`);
    return { unjudged: review.unjudged.trim() };
  }
  const good = ['comparable', 'better'].includes(ladder.rung) && !grade.flattery?.risk;
  if (review.result === 'passed' && !good) fail(`The local grade reads this site ${String(ladder.rung || 'unknown').replace(/_/g, ' ')} than its exemplar${grade.flattery?.risk ? ', with flattery risk' : ''}. Improve it and grade again; taste cannot be marked passed.`);
  return { rung: ladder.rung };
}

/** Addresses a host hands out before a domain is connected. */
const HOST_ADDRESS = /\.(?:vercel\.app|netlify\.app|pages\.dev|workers\.dev|github\.io|onrender\.com|web\.app|firebaseapp\.com|surge\.sh|azurestaticapps\.net|amplifyapp\.com|cloudfront\.net)$/i;

/**
 * A release receipt: the site answers at its address, and the live copy itself invites search
 * engines and names that address. The host builds its own copy, so the one checked here says
 * nothing about what went live. "production": false records a preview, which must stay hidden.
 */
async function probe(input, project, get) {
  let url;
  try { url = new URL(input.url); } catch { fail('Release needs the deployed "url".'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), production = input.production !== false;
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password) fail('Release url must be the public https URL, without credentials.');
  if (typeof input.host !== 'string' || !input.host.trim()) fail('Release needs the "host" it was deployed to.');
  if (production && isLocal(url.hostname)) fail('That address only opens on this computer, so the site is not live. Release needs its public address. To record a preview, set "production" to false.', 'NOT_LIVE');
  const ready = production ? await audit(project) : null;
  if (production) {
    const keys = ready.findings.filter(item => item.code === 'secret_published'); if (keys.length) fail(keyWords(keys), 'PRIVATE_KEY');
    if (!ready.ok) fail(`The site isn't ready to go live.\n${ready.output}`, 'NOT_READY');
  }
  const receipt = { url: url.href, host: input.host.trim(), production, ...(ready?.tell.length && { tell: ready.tell }) };
  const open = async address => { try { return await get(address, { redirect: 'follow', signal: AbortSignal.timeout(20000) }); } catch (error) { fail(`The deployed site did not answer at ${address}: ${error.message}`, 'NOT_LIVE'); } };
  let response = await open(url.href);
  // A preview behind the host's own sign-in is as hidden as it gets. Vercel does this to new projects.
  if (!production && (response.status === 401 || /(?:^|\.)vercel\.com$/.test(new URL(response.url || url.href).hostname))) return { ...receipt, status: response.status, behindSignIn: true, note: 'This preview sits behind a sign-in on the host, so nobody else can open it and search engines cannot either. To show it to the client, share it from the host.' };
  if (!response.ok) fail(`The deployed site answered ${response.status} at ${url.href}.`, 'NOT_LIVE');
  if (local) return { ...receipt, status: response.status };

  const originOf = value => { try { return new URL(value).origin; } catch { return null; } }, bare = origin => (origin || '').replace('://www.', '://');
  let at = new URL(response.url || url.href).origin, home = readPage(await response.text(), '/'), named = originOf(home.rel('canonical')[0]?.attrs.href), waitingFor;
  // The bare address and www can both answer. The pages say which one is the site's.
  if (production && named && named !== at && bare(named) === bare(at)) {
    response = await open(`${named}/`); if (!response.ok) fail(`The pages say the site is at ${named}, which answered ${response.status}. Connect that address on the host, then record it again.`, 'NOT_LIVE');
    at = new URL(response.url || named).origin; home = readPage(await response.text(), '/'); named = originOf(home.rel('canonical')[0]?.attrs.href); receipt.url = `${at}/`;
  }
  const robotsAnswer = await open(`${at}/robots.txt`);
  if (!robotsAnswer.ok) fail('The live site has no instructions for search engines, so nobody can say whether it can be found. Deploy it again and check.', 'NOT_FINDABLE');
  const robots = await robotsAnswer.text(), closed = ['Googlebot', 'Bingbot'].some(agent => !allowed(robots, agent, '/'));
  const quiet = (answer, page) => /\b(?:noindex|none)\b/i.test((answer.headers?.get('x-robots-tag') || '').replace(/max-image-preview\s*:\s*none/gi, '')) || ['robots', 'googlebot', 'bingbot'].some(name => /\b(?:noindex|none)\b/i.test(page.meta(name).join(',').replace(/max-image-preview\s*:\s*none/gi, '')));
  if (!production) {
    if (!closed && !quiet(response, home)) fail('This preview invites search engines in, so an unfinished copy could turn up in Google. Deploy it as a preview, then record it again.', 'PREVIEW_IS_PUBLIC');
    return { ...receipt, status: response.status };
  }
  if (closed || quiet(response, home)) fail("The live site is telling Google to stay away, so it isn't released. The host built it as a preview. Set SITE_ENV to production on the host, or put the address in src/site.ts, then deploy again.", 'HIDDEN_FROM_SEARCH');
  if (named !== at) {
    // The right pages at the host's own address: the client's domain isn't pointing here yet.
    if (named && named === ready.origin && HOST_ADDRESS.test(new URL(at).hostname)) waitingFor = named;
    else fail(`The live site is at ${at}, but its pages say the site is at ${named || 'no address at all'}. Google would follow the pages. ${named && named === ready.origin ? `If ${named} is right, connect it on the host and record that address instead.` : 'Put the right address in src/site.ts and deploy again.'}`, 'WRONG_ADDRESS');
  }
  // The home page can be fine while a rule on the host hides the rest, so open some others too.
  // Until the domain points here, its pages are read at the host's address.
  const here = address => (waitingFor && address.startsWith(waitingFor) ? at + address.slice(waitingFor.length) : address), unreadable = () => fail("The live site's list of pages for search engines can't be read. Deploy it again and check.", 'NOT_FINDABLE');
  const maps = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map(match => match[1]), pages = [];
  if (!maps.length) fail("The live site doesn't tell search engines where its list of pages is. Deploy it again and check.", 'NOT_FINDABLE');
  for (let turn = 0; maps.length && turn < 4; turn++) {
    const next = maps.shift(); if (!originOf(next)) unreadable();
    const answer = await open(here(next)), map = answer.ok ? readSitemap(await answer.text()) : { broken: true };
    if (map.broken || map.addresses.some(address => !originOf(address))) unreadable();
    if (map.kind === 'index') maps.push(...map.addresses); else pages.push(...map.addresses);
  }
  if (pages.some(address => originOf(address) !== (waitingFor || at))) fail(`The live list of pages names another address than ${waitingFor || at}. Put the right address in src/site.ts and deploy again.`, 'WRONG_ADDRESS');
  for (const address of pages.filter(address => new URL(address).pathname !== '/').slice(0, 3)) {
    const answer = await open(here(address)); if (!answer.ok) fail(`A page on the live site's own list answered ${answer.status}: ${address}`, 'NOT_FINDABLE');
    if (quiet(answer, readPage(await answer.text(), new URL(address).pathname))) fail(`The live page ${new URL(address).pathname} asks not to be listed in search, though the site's own list of pages includes it. Look for a rule on the host that covers that page.`, 'HIDDEN_FROM_SEARCH');
  }
  return { ...receipt, status: response.status, ...(waitingFor ? { waitingFor, note: `The site is up and ready at ${at}, but ${waitingFor} isn't connected to it yet, so it isn't released. Connect that address on the host, then record it with that address.` } : {}) };
}

/** What the owner may choose to go ahead with. A private key isn't here, and nor is a site that isn't there to record. */
const CHOICE = new Set(['NOT_READY', 'HIDDEN_FROM_SEARCH', 'WRONG_ADDRESS', 'PREVIEW_IS_PUBLIC', 'NOT_FINDABLE']);
export async function probeRelease(input, project, get = fetch) {
  try { return await probe(input, project, get); } catch (error) {
    if (!CHOICE.has(error.code)) throw error;
    const settled = decide({ stops: [error.message.split('\n').filter(line => line.trim()).slice(0, 4).join(' ')], reason: reasonGiven(input.anyway) });
    if (!settled.go) { error.message += `\n\n${wayPast('add "anyway":"<their reason>" to the release input.')}`; throw error; }
    return { url: new URL(input.url).href, host: input.host.trim(), production: input.production !== false, anyway: reasonGiven(input.anyway), tell: settled.tell };
  }
}
