// Runs in the live page: fills the nth form in as a person would and presses its button. `said` holds the
// email address to give and the words for every box that takes some.
export async function fillAndSend(index, said) {
  const form = document.querySelectorAll('form')[index]; if (!form) return { problem: 'it isn\'t on the live page. Publish the finished site again, then try.' };
  for (let up = form; up; up = up.parentElement) { if (up.tagName === 'DIALOG' && !up.open) up.showModal(); if (up.tagName === 'DETAILS') up.open = true; }
  form.scrollIntoView({ block: 'center', behavior: 'instant' });
  const seen = el => { const box = el.getBoundingClientRect(); return box.width > 2 && box.height > 2 && !el.closest('[aria-hidden="true"]') && (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true })); };
  const set = (el, value) => { const kind = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(kind.prototype, 'value').set.call(el, el.maxLength > 0 ? value.slice(0, el.maxLength) : value); for (const type of ['input', 'change', 'blur']) el.dispatchEvent(new Event(type, { bubbles: true })); };
  const later = new Date(Date.now() + 14 * 864e5).toISOString(), groups = new Set(); let typed = 0;
  for (const el of form.elements) {
    const type = (el.type || '').toLowerCase(), about = `${el.name} ${el.id} ${el.autocomplete} ${el.placeholder}`; if (el.disabled || el.readOnly || !(seen(el) || [...(el.labels || [])].some(seen)) || /^(?:submit|button|reset|image|hidden|fieldset|output|range|color|file)$/.test(type) || (el.tabIndex < 0 && !el.required)) continue;
    if (type === 'checkbox') { if (el.required && !el.checked) el.click(); continue; }
    if (type === 'radio') { if (!groups.has(el.name)) { groups.add(el.name); if (![...form.elements].some(one => one.name === el.name && one.checked)) el.click(); } continue; }
    if (el.tagName === 'SELECT') { if (!el.value) { const one = [...el.options].find(option => option.value && !option.disabled); if (one) set(el, one.value); } continue; }
    set(el, type === 'email' || /e-?mail/i.test(about) ? said.email : type === 'tel' || /phone|mobile/i.test(about) ? '0255500142' : type === 'number' ? String(Math.max(Number(el.min) || 1, 1)) : type === 'date' ? later.slice(0, 10) : type === 'time' ? '10:00' : type === 'datetime-local' ? `${later.slice(0, 10)}T10:00` : type === 'month' ? later.slice(0, 7) : type === 'url' ? location.origin : /post-?code|zip/i.test(about) ? '2000' : el.tagName === 'TEXTAREA' || !/name/i.test(about) ? said.words : 'Website test'); typed++;
  }
  if (!typed) return { problem: 'none of its boxes can be seen' };
  const button = [...form.querySelectorAll('button:not([type="button"]):not([type="reset"]), input[type="submit"]')].filter(el => !el.disabled && seen(el)).at(-1);
  if (!form.checkValidity()) return { problem: 'it wouldn\'t take the answers the test gave. Try it by hand.' };
  // Pressed from outside the page, with the pointer (audit/press.mjs).
  if (button) window.__palateButton = button; else form.requestSubmit(); return {};
}
/** Runs in the live page before its form is sent: keeps every answer that comes back from `address`, whoever asked for it. */
export function listen(address) {
  const kept = window.__palateHeard = [], here = url => { try { return new URL(url, location.href).pathname.replace(/\/$/, '') === address; } catch { return false; } }, real = window.fetch;
  window.fetch = async (...given) => { const reply = await real(...given); try { if (here(reply.url || String(given[0]?.url || given[0]))) kept.push({ status: reply.status, text: await reply.clone().text() }); } catch { /* the page still gets its answer */ } return reply; };
  const open = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (method, url, ...rest) { if (here(url)) this.addEventListener('loadend', () => { if (this.status) kept.push({ status: this.status, text: /^(?:text)?$/.test(this.responseType) ? this.responseText : JSON.stringify(this.response) }); }); return open.call(this, method, url, ...rest); };
}
/** Afterwards: what the nth form says about itself, and what the receiver at `address` answered. A form sent without a script leaves the answer as the page. */
export function outcome(index, address) {
  const one = document.querySelectorAll('form')[index], said = one?.dataset.result ? { sent: one.dataset.result === 'sent', text: one.querySelector('[data-enquiry-said]')?.textContent || '' } : null;
  if (window.__palateHeard) return { said, heard: window.__palateHeard.at(-1) || null };
  if (location.pathname.replace(/\/$/, '') !== address || document.readyState !== 'complete') return { said: null, heard: null };
  // One more press, as a person would give it, and only once.
  const { responseStatus: status } = performance.getEntriesByType('navigation')[0] || {}, text = document.querySelector('h1')?.textContent || document.body.innerText, form = document.querySelector('form'); if (status === 428 && form) { form.submit(); return { said: null, heard: null }; }
  return { said: null, heard: status ? { status, text } : null };
}
