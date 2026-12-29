// node scripts/palate.mjs audit: reads the finished site and says, in plain words, what is wrong
// with it, why that matters and what happens next. It changes nothing and needs nothing installed.
import fs from 'node:fs';
import path from 'node:path';
import { readSite, samePage } from './site.mjs';
import { check } from './checks.mjs';
import { WORDS } from './words.mjs';
import { pressForms, tryForms } from './forms.mjs';
import { answeredIn, enquiries, filesLost, NO_FILES, pressedOn, REFUSED, untimed } from './enquiries.mjs';
import { privateIn } from './secrets.mjs';
import { couldnt } from '../guard.mjs';
import { openQuestion } from '../open/lines.mjs';

const YEAR = 366 * 86400000, WRONG = "If that says the message went, it's wrong, because it didn't. ";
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

/** `until` is when whoever asked has to have an answer. Pressing the forms is the slow part, so that's what stops for it. */
export async function audit(project, { preview = false, now = Date.now(), details = false, browse = true, until = Infinity } = {}) {
  let result, tell = [], questions = [], asking = 0, reach = 'not proven';
  try {
    const site = await readSite(project);
    result = site.missing ? { found: [{ code: site.missing, page: null, detail: '' }], notes: [], pages: 0 } : check(site, { preview });
    if (!site.missing) {
      const forms = await tryForms(site, { browse, until }); let reached = enquiries(site, forms), pressed = {}; if (browse && reached.press?.length) { const { came, silent } = forms.silent ? { came: [], silent: true } : await pressForms(site, reached.press, Math.min(60_000, until - Date.now())); pressed = pressedOn(site, came); reached = enquiries(site, { ...forms, silent, pressed }); }
      const secrets = privateIn(site.root).filter(item => item.level === 'unsure');
      result.found.push(...forms.dead.map(([page, detail]) => ({ code: 'form_goes_nowhere', page: page.address, detail })));
      result.found.push(...forms.untrue.map(([page, detail]) => ({ code: 'form_says_sent', page: page.address, detail })));
      result.found.push(...(reached.refused || []).map(page => ({ code: 'form_goes_nowhere', page: page.address, detail: REFUSED })));
      const files = filesLost(site, reached.kinds); result.found.push(...files.filter(item => item.never).map(({ page }) => ({ code: 'form_goes_nowhere', page: page.address, detail: NO_FILES })));
      // What the owner should hear and nothing should stop for. Each is a whole sentence they can act on.
      const place = page => (page.address === '/' ? 'the home page' : page.address);
      // Asked once. The answer lasts until a word people read, the page or the address changes, because a question that keeps coming back teaches people to say yes.
      const answered = answeredIn(project), asks = [...forms.unproven.filter(([, , ask]) => ask).map(([page, , ask, id]) => [id, `On the form on ${place(page)}, ${ask}. ${/people read/.test(ask) ? WRONG : ''}Is that what they should be told?`]), ...forms.opens.map(([page, where, id]) => [id, `The form on ${place(page)} ${where}. Is that how you want to be written to?`]), ...files.filter(item => item.id).map(item => [item.id, item.say]), ...forms.asks.filter(([, , check]) => !check || reached.answer !== 'yes').map(([page, ask, check, id, close]) => [id, `On the form on ${place(page)}, ${ask}. ${check ? 'Send one real message once the site is live, and see it arrive.' : close ? close : `${WRONG}Is that what they should be told?`}`])];
      questions = asks.filter(([id]) => !answered[id]).map(([id, say]) => ({ id, say }));
      // One question, and each form in it has an answer of its own to keep.
      const unseen = forms.unseen.filter(([, , id]) => !answered[id]), some = unseen.slice(0, 3); questions.push(...some.map(([page, name, id]) => ({ id, say: unphoned(some, unseen.length - some.length), about: named([page, name]) })));
      const typed = await openQuestion(project);
      // It has no id, because nobody's word settles it: only a message that somebody saw arrive.
      const late = untimed(site, { ...forms, pressed }).map(page => `I tried the form on ${place(page)}, and its message didn't say how long it took to fill in. What receives it here can turn those away. Send one real message once the site is live, and see it arrive. If it doesn't, tell me and I'll put the form right.`);
      tell = [...(reached.say && !forms.dead.length && !reached.refused ? [reached.say] : []), ...new Set(late), ...forms.unproven.filter(([, , ask]) => !ask && reached.why !== 'pressed').map(([page, why]) => couldnt(`that the form on ${place(page)} reaches you, because ${why}`, 'Send one yourself once the site is live, and see it arrive.')), ...[unpressed(forms.untried)].filter(Boolean), ...files.filter(item => !item.never && !item.id).map(item => item.say), ...new Set(questions.map(item => item.say)), ...secrets.map(item => item.say), ...(result.tell || []), ...[typed].filter(Boolean)];
      asking = tell.length; reach = reached.answer; result.notes = [...result.notes, ...tell.map(line => `Tell the person: ${line}`), ...(questions.length ? [`Only when they've said it's right, keep each answer so it isn't asked again, with \`open done\`: ${questions.map(({ id, say, about }) => `{"answer":"${id}","said":"<their words>"} for "${about || say.slice(0, say.indexOf(',') > 0 ? say.indexOf(',') : 40)}"`).join('; ')}. If it isn't right, change the form.`] : [])];
    }
  } catch (error) {
    // A crash is a check that didn't run. It never reads as a pass.
    result = { found: [{ code: 'check_stopped', page: null, detail: error.message }], notes: [], pages: 0 };
  }
  const { left, excused } = excuse(project, result.found, now);
  const ok = left.length === 0 && result.pages > 0;
  return { ok, scope: 'audit', origin: result.origin, pages: result.pages, findings: left, excused, notes: result.notes, tell, ...(questions.length && { questions }), ...(asking && { asking }), enquiries: reach, output: say({ ...result, left, excused, ok, asking, preview, details }) };
}

const named = ([page, name]) => `the ${name ? `"${name}" ` : ''}form on ${placed(page)}`;
const list = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`), placed = page => (page.address === '/' ? 'the home page' : page.address);
/** One question that names every form nobody pressed. `untried` is [[page, name, why]]. */
export function unpressed(untried) {
  if (!untried.length) return ''; const [[, , why]] = untried, many = untried.length > 1, late = /too long/.test(why);
  return `${late ? 'I ran out of time before I could press' : "I couldn't press"} ${list([...new Set(untried.map(named))])}${late ? '' : `, because ${why}`}, so nobody has seen whether ${many ? 'they send' : 'it sends'}, or what ${many ? 'they tell' : 'it tells'} people. Can you press ${many ? 'each one' : 'it'} once the site is live, and see your message arrive?`;
}
/** Asked about each one that sends and couldn't be tried on a phone, three at a time. `unseen` is [[page, name]], and `more` is how many come after these. */
export function unphoned(unseen, more = 0) {
  const many = unseen.length > 1; return `I couldn't try ${list([...new Set(unseen.map(named))])} the way somebody on a phone would. Once the site is live, could you try ${many ? 'each one' : 'it'} on yours? Open ${many ? 'its' : 'the'} page and press the button with nothing filled in. Then fill it in, turn off Wi-Fi and mobile data, and press it again. Each time, you should see a message saying what's wrong. Tell me if you don't.${more ? ` There ${more === 1 ? 'is 1 more' : `are ${more} more`} to ask you about after ${many ? 'these' : 'this one'}.` : ''}`;
}
/** Said in the first line, because that's where people stop reading. */
export const waiting = asking => (asking ? `${asking} thing${asking === 1 ? '' : 's'} for the owner to settle, below` : '');
export function say({ left, excused, notes, pages, ok, asking = 0, preview, details }) {
  const lines = [], counted = `${pages} page${pages === 1 ? '' : 's'}`, groups = new Map();
  for (const finding of left) groups.set(finding.code, [...(groups.get(finding.code) || []), finding]);
  const order = [...groups].sort(([a], [b]) => Number(Boolean(WORDS[b]?.never)) - Number(Boolean(WORDS[a]?.never)));
  lines.push(ok ? `${asking ? `Site audit: nothing to fix on ${counted}, and ${waiting(asking)}.` : `Site audit passed. ${counted} checked and nothing to fix.`}${preview ? ' This preview keeps itself out of search.' : ''}` : `Site audit: ${order.length} thing${order.length === 1 ? '' : 's'} to fix before this site goes live${asking ? `, and ${waiting(asking)}` : ''}.`);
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
