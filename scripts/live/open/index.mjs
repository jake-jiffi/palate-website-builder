// `open`: from a finished site to one a business can run on. With nothing after it, where the site stands
// and the next step. Every answer also brings the owner's guide up to date.
import { fail } from '../project.mjs';
import { arrived, readOpen, saveOpen, sendTest, setInbox } from './enquiry.mjs';
import { markDone, openReport, writeGuide } from './guide.mjs';

export const ACTIONS = ['inbox', 'test', 'arrived', 'done', 'guide'];
export async function open(action, project, input) {
  if (!action) return openReport(project);
  if (action === 'done') return markDone(project, input, { readOpen, saveOpen });
  if (action === 'guide') { const { changed } = await writeGuide(project); return { ok: true, say: [changed.length ? 'Your guide is up to date.' : 'Your guide was already up to date.'], files: ['GUIDE.md', 'GUIDE.html'] }; }
  const result = action === 'inbox' ? setInbox(project, input) : action === 'test' ? await sendTest(project, input) : action === 'arrived' ? arrived(project, input) : fail(`Use open, or open ${ACTIONS.join(', open ')}.`);
  const { contents } = await writeGuide(project), next = contents.waiting[0];
  return { ...result, ...(action === 'arrived' && result.ok && { open: contents.isOpen, say: [...result.say, ...(contents.isOpen ? [`${contents.headline}. ${contents.lead}`] : next ? [`Next: ${next.title.toLowerCase()}.`] : [])] }) };
}
/** Brings the guide up to date after another command, on a site that has one. Never the reason that command fails. */
export async function refresh(project) { try { return (await writeGuide(project)).site; } catch { return null; } }
