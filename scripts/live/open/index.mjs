// `open`: from a finished site to one a business can run on. With nothing after it, where the site stands
// and the next step. Every answer also brings the owner's guide up to date.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail } from '../project.mjs';
import { arrived, readOpen, reaching, saveOpen, sendTest, setInbox } from './enquiry.mjs';
import { markDone, openReport, writeGuide } from './guide.mjs';
import { remember } from './undo.mjs';
import { connected, openQuestion } from './lines.mjs';

export const ACTIONS = ['inbox', 'test', 'arrived', 'done', 'guide'];
export async function open(action, project, input) {
  if (!action) return openReport(project);
  if (action === 'done') return markDone(project, input, { readOpen, saveOpen });
  if (action === 'guide') { const { changed } = await writeGuide(project); return { ok: true, say: [changed.length ? 'Your guide is up to date.' : 'Your guide was already up to date.'], files: ['GUIDE.md', 'GUIDE.html'] }; }
  const result = action === 'inbox' ? setInbox(project, input) : action === 'test' ? await sendTest(project, input) : action === 'arrived' ? await arrived(project, input) : fail(`Use open, or open ${ACTIONS.join(', open ')}.`);
  // From here on the form has somewhere to go, so a typed line that says it hasn't is put to the owner.
  const typed = result.ok && (action === 'inbox' ? input.at !== undefined : action === 'test' ? result.sent : action === 'arrived') ? await connected(project) : null, asks = typed?.ask.length ? { ask: typed.ask, say: [...result.say, ...typed.say], next: [result.next, typed.next].filter(Boolean).join(' ') } : {};
  const { contents } = await writeGuide(project), next = contents.waiting[0];
  return { ...result, ...asks, ...(action === 'arrived' && result.ok && { open: contents.isOpen, say: [...(asks.say || result.say), ...(contents.isOpen ? [`${contents.headline}. ${contents.lead}`] : next ? [`Next: ${next.title.toLowerCase()}.`] : [])] }) };
}
/** Brings the guide up to date after another command, on a site made with one. Never the reason that command fails. */
export async function refresh(project, more = {}) {
  if (!['GUIDE.md', 'enquiries.json'].some(name => fs.existsSync(path.join(project, name)))) return null;
  // With nobody to press a changed form, the page keeps what it last knew. `open` presses it.
  try { if (more.press === false && (await reaching(project, more)).why === 'unpressed') return null; return (await writeGuide(project, more)).site; } catch { return null; }
}
const keepCopy = (project, why) => { try { remember(project, why); } catch { /* undo has one step fewer */ } };
/** Runs a change with a copy kept from before and after it, and the guide brought up to date. */
export async function remembered(project, changes, work, what = 'a fact changed') {
  if (!changes) return work(project);
  keepCopy(project, `before ${what}`); const done = await work(project); keepCopy(project, `after ${what}`); await refresh(project); return done;
}
/** What `status` says about enquiries, until the owner has seen one arrive. */
export async function reach(project, more = {}) { try { const { answer, say, why } = await reaching(project, more); if (more.press === false && why === 'unpressed') return {}; return { enquiries: say || answer, ...(await openQuestion(project).then(asks => asks && { unanswered: asks })) }; } catch { return {}; } }
/** `keep`, with the parts that belong to the owner: a copy to go back to, questions still open, the guide, and whether enquiries reach them. */
export async function kept(project, event, work) {
  const ran = await work(project), asks = event === 'edit' ? '' : await openQuestion(project), publish = event === 'publish' && ran.ok && asks; if (!ran.active) return ran;
  // It goes live all the same. The owner hears what it still says, every time.
  const answer = asks && (event === 'start' || publish) ? { ...ran, say: [...ran.say.filter(line => line !== asks), asks], ...(publish && { live: [ran.live?.includes(asks) ? '' : asks, ran.live].filter(Boolean).join(' ') }) } : ran;
  keepCopy(project, event); if (event !== 'start') { await refresh(project, { press: false }); return answer; }
  if (answer.finished === false) return answer;
  const { enquiries } = await reach(project, { press: false }); return !enquiries || ['yes', 'no form'].includes(enquiries) ? answer : { ...answer, say: [...answer.say.slice(0, 2), enquiries, ...answer.say.slice(2)], do: `${answer.do} \`${`node "${path.join(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), 'palate.mjs')}"`} open --project "${project}"\` has the steps for getting enquiries to the owner's inbox.` };
}
