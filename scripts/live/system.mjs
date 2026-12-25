// `system`: the site's own style guide, and the check that holds every page to it.
//   check  type and colour come from the system however they are written, every part is in the guide
//          and in use, and every built page has a title, a sharing picture, a way in, sized pictures
//          and the site's motion. Read-only; exits 1 on a finding, or when something could not be read.
//   fix    applies every fix that has one right answer, in CSS and the style guide only, then checks.
//          A phone number, price or time typed by hand reads the record from then on, word for word the same.
//   guide  what the site is made of, for whoever adds to it next.
//   compare  the finished pages written down, before a new one; with --page, that page held against them.
//   add    a new colour or size, by name.
import { fail } from './project.mjs';
import { checkSite, fixSite } from './drift/check.mjs';
import { scanSource } from './drift/source.mjs';
import { staleBuild } from './drift/built.mjs';
import { summary } from './drift/guide.mjs';
import { addToSystem } from './drift/add.mjs';
import { holdUp, siblingsOf } from './drift/compare.mjs';
import { checkFinish, readPages } from './drift/finish.mjs';
import { readSystem } from './drift/tokens.mjs';
import { swapFacts } from './open/wording.mjs';
export { declarations } from './drift/css.mjs';

const shape = result => {
  const count = rule => result.findings.filter(item => item.rule === rule).length, spacing = Object.entries(result.source?.spacing || {}).sort((a, b) => b[1] - a[1]);
  return {
    ok: result.ok, chosen: result.chosen, scanned: result.source?.scanned || 0, pages: result.pages.filter(page => !page.error).length,
    summary: { typeLiterals: count('type-literal'), headingSizesOutsideSystem: count('heading-size-outside-system'), colourLiterals: count('colour-literal'), systemProblems: count('system-missing') + count('system-incomplete'), spacingLiterals: spacing.reduce((sum, [, value]) => sum + value, 0), fromBefore: result.already.length },
    say: [...new Set(result.findings.map(item => item.say))],
    failures: result.findings.map(({ edits, quiet, inline, ...item }) => ({ ...item, fixable: Boolean(edits?.some(Boolean)) || item.rule === 'part-not-in-guide' })),
    // Put to whoever is editing, and left as they are for now. They don't fail the site.
    asked: (result.asked || []).map(({ edits, quiet, ...item }) => item),
    notRun: result.notRun,
    spacingWarnings: spacing.map(([file, literals]) => ({ file, literals })),
    fix: result.findings.length ? 'Run system fix: it corrects what has one right answer in the site\'s CSS and lists what is left. Something the site really needs is added with system add, so the style guide shows it.' : undefined,
  };
};
export const checkSystem = project => shape(checkSite(project));
export function system(action, project, input, page) {
  if (action === 'check') return checkSystem(project);
  if (action === 'fix') { const { fixed, result } = fixSite(project); return swapFacts(project).then(nowReads => ({ ...shape(result), ...(nowReads.length && { nowReads }), fixed: fixed.map(({ edits, ...item }) => item), say: [...new Set([...fixed.filter(item => !item.quiet), ...result.findings].map(item => item.say))] })); }
  if (action === 'add') return addToSystem(project, input);
  if (action === 'guide') { const { chosen } = checkSite(project, { pages: false }); if (!chosen) fail('No direction is chosen yet, so there is no style guide.'); return summary(project, scanSource(project, { chosen }), !/not been built|no home page/.test(staleBuild(project, chosen) || '')); }
  if (action === 'compare') { if (!page) return siblingsOf(project, readSystem(project), readPages); return holdUp(project, readSystem(project), `/${page.replace(/^\/|\/$/g, '')}/`.replace('//', '/'), checkFinish); }
  fail('Use system check, fix, guide, compare or add.');
}
