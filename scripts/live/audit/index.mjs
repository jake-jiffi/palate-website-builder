// node scripts/palate.mjs audit: reads the finished site and says, in plain words, what is wrong
// with it, why that matters and what happens next. It changes nothing and needs nothing installed.
import fs from 'node:fs';
import path from 'node:path';
import { readSite, samePage } from './site.mjs';
import { check } from './checks.mjs';
import { WORDS } from './words.mjs';
import { pressForms, tryForms } from './forms.mjs';
import { enquiries, pressedOn, REFUSED } from './enquiries.mjs';
import { privateIn } from './secrets.mjs';
import { couldnt } from '../guard.mjs';
import { openQuestion } from '../open/lines.mjs';

const YEAR = 366 * 86400000;
export const EXCEPTIONS = '.palate/audit-exceptions.json';

/** Recorded exceptions: one finding, on one page (or "site"), with a reason and an end date. */
function excuse(project, found, now) {
  let given = [];
  try { given = JSON.parse(fs.readFileSync(path.join(project, EXCEPTIONS), 'utf8')).exceptions; } catch (error) { if (error.code !== 'ENOENT') return { left: [...found, { code: 'exception_invalid', page: null, detail: 'the list of exceptions could not be read' }], excused: [] }; }
  if (!Array.isArray(given)) return { left: [...found, { code: 'exception_invalid', page: null, detail: 'the list of exceptions could not be read' }], excused: [] };
  const extra = [], good = [];
  for (const item of given) {
    const words = item && WORDS[item.check], page = item?.page === 'site' ? null : item?.page, where = typeof page === 'string' ? page : null;
    const end = /^\d{4}-\d{2}-\d{2}$/.test(item?.expires || '') ? Date.parse(`${item.expires}T23:59:59Z`) : NaN;
    if (!words || (page !== null && !/^\/\S*$/.test(page || '')) || typeof item.reason !== 'string' || item.reason.trim().split(/\s+/).length < 3 || Number.isNaN(end) || end > now + YEAR) extra.push({ code: 'exception_invalid', page: where, detail: words?.wrong || String(item?.check || 'no finding named') });
    else if (words.each && !String(item.about || '').trim()) extra.push({ code: 'exception_invalid', page: where, detail: `it has to say which one it covers, in "about": ${words.wrong}` });
    else if (words.locked) extra.push({ code: 'exception_refused', page: where, detail: words.wrong });
    else if (end < now) extra.push({ code: 'exception_expired', page: where, detail: `${words.wrong} The reason was: ${item.reason.trim()} It ran out on ${item.expires}.` });
    else good.push({ ...item, page });
  }
  const same = (a, b) => a === undefined || (/\d{6}/.test(a.replace(/\D/g, '')) ? a.replace(/\D/g, '').slice(-8) === String(b).replace(/\D/g, '').slice(-8) : a.trim().toLowerCase() === String(b).trim().toLowerCase());
  const covers = finding => good.find(item => item.check === finding.code && same(finding.about, item.about) && (item.page === null ? finding.page === null : finding.page !== null && samePage(item.page) === samePage(finding.page)));
  const excused = found.filter(covers).map(finding => ({ ...finding, reason: covers(finding).reason.trim(), expires: covers(finding).expires }));
  return { left: [...found.filter(finding => !covers(finding)), ...extra], excused };
}

export async function audit(project, { preview = false, now = Date.now(), details = false, browse = true } = {}) {
  let result, tell = [], reach = 'not proven';
  try {
    const site = await readSite(project);
    result = site.missing ? { found: [{ code: site.missing, page: null, detail: '' }], notes: [], pages: 0 } : check(site, { preview });
    if (!site.missing) {
      const forms = await tryForms(site, { browse }); let reached = enquiries(site, forms); if (browse && reached.press?.length) { const { came, silent } = forms.silent ? { came: [], silent: true } : await pressForms(site, reached.press); reached = enquiries(site, { ...forms, silent, pressed: pressedOn(site, came) }); }
      const secrets = privateIn(site.root).filter(item => item.level === 'unsure');
      result.found.push(...forms.dead.map(([page, detail]) => ({ code: 'form_goes_nowhere', page: page.address, detail })));
      result.found.push(...(reached.refused || []).map(page => ({ code: 'form_goes_nowhere', page: page.address, detail: REFUSED })));
      // What the owner should hear and nothing should stop for. Each is a whole sentence they can act on.
      tell = [...(reached.say && !forms.dead.length && !reached.refused ? [reached.say] : []), ...forms.unproven.filter(() => reached.why !== 'pressed').map(([page, why]) => couldnt(`that the form on ${page.address === '/' ? 'the home page' : page.address} reaches you, because ${why}`, 'Send one yourself once the site is live, and see it arrive.')), ...secrets.map(item => item.say), ...(result.tell || []), ...[await openQuestion(project)].filter(Boolean)];
      reach = reached.answer; result.notes = [...result.notes, ...tell.map(line => `Tell the person: ${line}`)];
    }
  } catch (error) {
    // A crash is a check that didn't run. It never reads as a pass.
    result = { found: [{ code: 'check_stopped', page: null, detail: error.message }], notes: [], pages: 0 };
  }
  const { left, excused } = excuse(project, result.found, now);
  const ok = left.length === 0 && result.pages > 0;
  return { ok, scope: 'audit', origin: result.origin, pages: result.pages, findings: left, excused, notes: result.notes, tell, enquiries: reach, output: say({ ...result, left, excused, ok, preview, details }) };
}

export function say({ left, excused, notes, pages, ok, preview, details }) {
  const lines = [], counted = `${pages} page${pages === 1 ? '' : 's'}`, groups = new Map();
  for (const finding of left) groups.set(finding.code, [...(groups.get(finding.code) || []), finding]);
  const order = [...groups].sort(([a], [b]) => Number(Boolean(WORDS[b]?.never)) - Number(Boolean(WORDS[a]?.never)));
  lines.push(ok ? `Site audit passed. ${counted} checked and nothing to fix.${preview ? ' This preview keeps itself out of search.' : ''}` : `Site audit: ${order.length} thing${order.length === 1 ? '' : 's'} to fix before this site goes live.`);
  order.forEach(([code, items], index) => {
    const words = WORDS[code] || { wrong: code, why: '', fix: '' };
    lines.push('', `${index + 1}. ${words.wrong}`, `   Why it matters: ${words.why}`, `   What happens next: ${words.fix}`);
    const shown = items.slice(0, details ? items.length : 6).map(item => [item.page === '/' ? 'the home page' : item.page, item.detail].filter(Boolean).join(': ')).filter(Boolean);
    if (shown.length) lines.push(`   Where: ${shown.join('\n          ')}${items.length > shown.length && !details ? `\n          and ${items.length - shown.length} more` : ''}`);
    if (details) lines.push(`   Name for an exception: ${code}${words.each ? ' (say which one in "about")' : ''}`);
  });
  for (const item of excused) lines.push('', `Left as it is until ${item.expires}: ${WORDS[item.code].wrong}${item.page || item.about ? ` (${[item.about, item.page === '/' ? 'the home page' : item.page].filter(Boolean).join(', ')})` : ''} Reason: ${item.reason}`);
  for (const note of notes) lines.push('', note);
  return lines.join('\n');
}
