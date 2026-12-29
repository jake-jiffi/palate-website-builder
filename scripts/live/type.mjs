// What a picture of a page can't tell you for certain about its type: words run together, headlines
// that take over a phone, words broken in the middle, and print too small to read. This function runs inside the page.
export function typeOn() {
  const words = text => text.trim().replace(/\s+/g, ' ').slice(0, 60), seen = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest('[aria-hidden="true"],svg') && !tucked(el);
  // Kept for screen readers, in a box a pixel wide or cut away to nothing. Nobody looks at how its words fall. A panel
  // that's shut has no height and all its width, and somebody will open it.
  const tucked = el => { for (let up = el; up && up !== document.body; up = up.parentElement) { const { overflow, clip, clipPath } = getComputedStyle(up), { width } = up.getBoundingClientRect(); if ((overflow !== 'visible' && width <= 2) || clipPath === 'inset(50%)' || clipPath === 'inset(100%)' || /^rect\((?:0|1)px,? (?:0|1)px,? (?:0|1)px,? (?:0|1)px\)$/.test(clip)) return true; } return false; };
  // Turned or stretched, the boxes no longer say how far apart the words are.
  const straight = el => !el || (({ rotate, scale, transform }) => rotate === 'none' && scale === 'none' && /^(?:none|matrix\(1, 0, 0, 1,)/.test(transform))(getComputedStyle(el)) && straight(el.parentElement);
  const range = document.createRange(), close = [], tall = [], small = [], split = [];
  for (const heading of document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
    if (!seen(heading) || !heading.textContent.trim()) continue;
    // One box for each letter, in reading order. A letter's box includes the spacing added after it.
    const letters = [], walk = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    for (let node; (node = walk.nextNode());) {
      const style = getComputedStyle(node.parentElement), size = parseFloat(style.fontSize), after = parseFloat(style.letterSpacing) || 0;
      if (!node.parentElement.checkVisibility()) continue;
      for (let i = 0; i < node.length; i++) { range.setStart(node, i); range.setEnd(node, i + 1); const box = range.getBoundingClientRect(), gap = /\s/.test(node.data[i]); if (gap || box.width) letters.push({ gap, box, size, after }); }
    }
    const ink = letters.filter(letter => !letter.gap); if (!ink.length) continue;
    const size = Math.max(...ink.map(letter => letter.size)), usual = ink.reduce((sum, { box, size: own, after }) => sum + (box.width - after) / own, 0) / ink.length;
    let least = Infinity;
    for (let i = 1; straight(heading) && i < letters.length - 1; i++) {
      if (!letters[i].gap) continue;
      const before = letters[i - 1], next = letters.slice(i + 1).find(letter => !letter.gap); if (before.gap || !next) continue;
      if (Math.min(before.box.bottom, next.box.bottom) - Math.max(before.box.top, next.box.top) < before.box.height / 2 || next.box.left < before.box.left) continue; // the next line
      least = Math.min(least, (next.box.left - before.box.right + before.after) / Math.min(before.size, next.size));
    }
    // A narrow face has narrow spaces that read perfectly well, so the letters set the limit too.
    if (least < Math.min(0.18, usual * 0.39)) close.push({ says: words(heading.textContent), gap: least, add: Math.max(0.05, Math.min(0.26, usual * 0.55) - least) });
    const rows = []; for (const { box } of ink) if (!rows.some(row => Math.abs(row - box.top) < box.height * 0.5)) rows.push(box.top);
    // Four lines is the most for the page's own headline (design.md 3). A heading further down gets one more.
    if (size >= 28 && rows.length > (heading.matches('h1') ? 4 : 5)) tall.push({ says: words(heading.textContent), lines: rows.length });
  }
  // Raised letters and code are smaller than the words round them by nature, and nobody chose the size.
  const text = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = text.nextNode());) { const holder = node.parentElement; if (/[\p{L}\d]{2}/u.test(node.data) && !/^(?:script|style|noscript|template|option)$/i.test(holder.tagName) && seen(holder) && holder.getClientRects().length && !holder.closest('sup,sub,code,kbd,samp,pre') && parseFloat(getComputedStyle(holder).fontSize) < 13.95) small.push(words(node.data)); }
  // A word or an email that starts on one line and ends on the next. A browser breaks after a hyphen or a slash, and
  // that's fine. So is a hyphen it adds itself, a break somebody put there, and a language with no spaces.
  const lines = part => { const rows = []; for (const box of part.getClientRects()) if (box.width > 1 && !rows.some(row => Math.abs(row.top - box.top) < Math.max(row.height, box.height) * 0.5)) rows.push(box); return rows.length; };
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = all.nextNode());) {
    const holder = node.parentElement; if (/^(?:script|style|noscript|template|option|textarea)$/i.test(holder.tagName) || holder.closest('code,kbd,samp,pre') || !node.data.trim() || !seen(holder)) continue; range.selectNodeContents(node); // a long name in code breaks on purpose
    if (lines(range) < 2) continue;
    const style = getComputedStyle(holder); if (style.writingMode !== 'horizontal-tb' || !straight(holder)) continue;
    for (const chunk of node.data.matchAll(/\S+/gu)) {
      if (chunk[0].includes('\u00ad')) continue; // somebody said where it may break
      const email = chunk[0].includes('@'); if (!email && (style.hyphens === 'auto' || /[/.:_]\p{L}/u.test(chunk[0]))) continue; // a web address may break where it likes
      for (const one of chunk[0].matchAll(/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}@.+_'’]{4,}/gu)) { if (!/\p{L}{2}/u.test(one[0])) continue; range.setStart(node, chunk.index + one.index); range.setEnd(node, chunk.index + one.index + one[0].length); if (lines(range) > 1) split.push(words(one[0])); }
    }
  }
  return { close, tall, small, split };
}

/** The same page at each size, as problems in plain words. `sizes` is [{ width, type: what typeOn gave }]. */
export function typeProblems(page, sizes) {
  const problems = [], worst = new Map(), tiny = new Set(), broken = new Map();
  for (const { width, type } of sizes) {
    for (const one of type.close) if (!(worst.get(one.says)?.gap <= one.gap)) worst.set(one.says, one);
    for (const says of type.small) tiny.add(says);
    for (const says of type.split) if (!broken.has(says)) broken.set(says, width);
    if (width === 390) for (const { says, lines } of type.tall) problems.push({ page, says: `On a phone, "${says}" takes ${lines} lines.`, fix: 'Use fewer words, a smaller size, or a narrower face.' });
  }
  // One problem for each way of setting type, not one for every heading that shares it.
  const close = [...worst.values()].sort((a, b) => a.gap - b.gap);
  if (close.length) problems.push({ page, says: `The words run together in ${close.slice(0, 3).map(one => `"${one.says}"`).join(', ')}${close.length > 3 ? ` and ${close.length - 3} more headings` : ''}. The gap between them is ${close[0].gap.toFixed(2)} of the letters' size.`, fix: `Add word-spacing: ${close[0].add.toFixed(2)}em to those headings, or loosen their letter-spacing.` });
  if (broken.size) problems.push({ page, says: `${broken.size === 1 ? 'A word is' : `${broken.size} words are`} broken in the middle, from one line to the next: ${[...broken].slice(0, 3).map(([one, width]) => `"${one}", ${width} wide`).join('; ')}.`, fix: 'Give it a line of its own or a smaller size. If an email has to break, put <wbr> before the @.' });
  if (tiny.size) problems.push({ page, says: `${tiny.size === 1 ? 'One piece of text is' : `${tiny.size} pieces of text are`} under 14 pixels: ${[...tiny].slice(0, 3).map(one => `"${one}"`).join(', ')}.`, fix: 'Make it 14 pixels or more, or leave it out.' });
  return problems;
}
