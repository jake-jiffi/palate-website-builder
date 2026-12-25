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
  if (button) button.click(); else form.requestSubmit(); return {};
}
