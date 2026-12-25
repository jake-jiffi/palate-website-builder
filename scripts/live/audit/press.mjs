// Presses a form's button the way a person does: with the pointer, in the middle of where it is on the screen.
// Asking the button to press itself works on one that's covered, switched off to the pointer or out of reach.
import { openBrowser } from '../motion/browser.mjs';
import { within } from '../guard.mjs';

export const SILENT = 'the browser on this computer didn\'t answer', COVERED = 'something is in the way of its button', POPUP = 'a pop-up is in the way of its button';
/** Runs in the page, after its form has been filled in: where the button waiting to be pressed is, if it can be. */
async function aim() {
  const button = window.__palateButton; window.__palateButton = null; if (!button) return null;
  button.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); await new Promise(resolve => setTimeout(resolve, 200));
  const box = button.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2, top = document.elementFromPoint(x, y); if (top && button.contains(top)) return { x, y };
  // A pop-up that opened with the page. A visitor would close it, with whatever on it says so.
  const seen = el => { const at = el.getBoundingClientRect(); return at.width > 2 && at.height > 2; }, pop = top?.closest('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [popover]') || [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')].find(seen); if (!pop) return { covered: true };
  const shut = [...pop.querySelectorAll('button, [role="button"], a')].filter(seen).find(el => /^\s*(?:close|dismiss|no,? thanks|not now|maybe later|skip|×|✕|✖|x)\s*$/i.test(el.getAttribute('aria-label') || el.textContent)); if (!shut) return { popup: true };
  window.__palateButton = button; const at = shut.getBoundingClientRect(); return { popup: true, x: at.left + at.width / 2, y: at.top + at.height / 2 };
}
/** Presses it, closing a pop-up or two on the way. Says why when it can't be reached. */
export async function press(tab) {
  for (let turn = 0; turn < 3; turn++) {
    const at = await tab.run(aim); if (!at) return ''; if (at.covered) return COVERED; if (at.x === undefined) return POPUP;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await tab.call('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }) }).catch(() => {}); // sending can take the page away
    if (!at.popup) return ''; await new Promise(resolve => setTimeout(resolve, 500));
  }
  return POPUP;
}
/** A browser, or an error in words when it starts and then says nothing. One that wakes up later is closed. */
export function startBrowser(limit = 20_000) {
  let late = false; const opening = openBrowser(); opening.then(browser => late && browser.close(), () => {});
  return within(limit, () => opening, () => { late = true; throw Object.assign(new Error(SILENT), { code: 'SILENT' }); });
}
