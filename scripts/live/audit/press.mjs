// Presses a form's button the way a person does: with the pointer, in the middle of where it is on the screen.
// Asking the button to press itself works on one that's covered, switched off to the pointer or out of reach.
import { openBrowser } from '../motion/browser.mjs';
import { within } from '../guard.mjs';

export const SILENT = 'the browser on this computer didn\'t answer', COVERED = 'something is in the way of its button', POPUP = 'a pop-up is in the way of its button';
/** The browser went wrong, and not the form. */
export const gone = error => error?.code === 'BROWSER_LOST';
/** Runs in the page, after its form has been filled in: where the button waiting to be pressed is, if it can be. */
async function aim() {
  const button = window.__palateButton; window.__palateButton = null; if (!button) return null;
  button.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); await new Promise(resolve => setTimeout(resolve, 200));
  const box = button.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2, top = document.elementFromPoint(x, y); if (top && button.contains(top)) return { x, y };
  // A pop-up that opened with the page. The button is remembered while that's closed.
  const seen = el => { const at = el.getBoundingClientRect(); return at.width > 2 && at.height > 2; }, pop = top?.closest('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [popover]') || [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')].find(seen); if (!pop) return { covered: true };
  window.__palateButton = button; const said = el => (el.getAttribute('aria-label') || el.value || el.textContent || '').trim(), pressable = [...pop.querySelectorAll('button, [role="button"], input, a')].filter(seen);
  // One that asks for a choice is the visitor's to answer, and even its close button can count as a yes.
  if (/cookie|consent|privacy|tracking/i.test(`${pop.id} ${pop.className} ${pop.getAttribute('aria-label')} ${pop.textContent}`) || pressable.some(el => /\b(?:accept|agree|allow|got it|ok(?:ay)?|yes)\b/i.test(`${said(el)} ${el.textContent}`))) return { popup: true, choice: true };
  // Only a button that says it closes, that can't send a form or go anywhere, and that is what the pointer would land on.
  const middle = el => { const at = el.getBoundingClientRect(); return { x: at.left + at.width / 2, y: at.top + at.height / 2 }; }, safe = el => !el.closest('a') && (el.tagName === 'BUTTON' ? el.type === 'button' || !el.form : !el.closest('form')), reached = el => { const { x, y } = middle(el), hit = document.elementFromPoint(x, y); return Boolean(hit) && el.contains(hit); };
  const shut = pressable.filter(el => el.matches('button, [role="button"]')).find(el => /^(?:close|dismiss|×|✕|✖|x)$/i.test(said(el)) && safe(el) && reached(el)); return { popup: true, ...(shut && middle(shut)) };
}
/** Presses it, closing a pop-up or two on the way: Escape first, then its close button. It closes them and nothing else. Says why when it can't be reached. */
export async function press(tab) {
  for (let turn = 0, escaped = false; turn < 5; turn++) {
    const at = await tab.run(aim); if (!at) return ''; if (at.covered) return COVERED; if (at.choice) return POPUP;
    if (at.popup && !escaped) { escaped = true; for (const type of ['rawKeyDown', 'keyUp']) await tab.call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); }
    else {
      if (at.x === undefined) return POPUP; escaped = false;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await tab.call('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }) }).catch(() => {}); // sending can take the page away
      if (!at.popup) return '';
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return POPUP;
}
/** A browser, or an error in words when it starts and then says nothing. One that wakes up later is closed. `sealed` is for anything that isn't meant to reach the real site. */
export function startBrowser(limit = 20_000, how = {}) {
  const quiet = () => Object.assign(new Error(SILENT), { code: 'SILENT' });
  let late = false; const opening = openBrowser(how).catch(error => { throw gone(error) ? quiet() : error; }); opening.then(browser => late && browser.close(), () => {});
  return within(limit, () => opening, () => { late = true; throw quiet(); });
}
