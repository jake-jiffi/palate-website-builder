// What a picture of a page can't tell you for certain about its type: words run together, headlines
// that take over a phone, and print too small to read. This function runs inside the page.
export function typeOn() {
  const words = text => text.trim().replace(/\s+/g, ' ').slice(0, 60), seen = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest('[aria-hidden="true"],svg');
  // Turned or stretched, the boxes no longer say how far apart the words are.
  const straight = el => !el || (({ rotate, scale, transform }) => rotate === 'none' && scale === 'none' && /^(?:none|matrix\(1, 0, 0, 1,)/.test(transform))(getComputedStyle(el)) && straight(el.parentElement);
  const range = document.createRange(), close = [], tall = [], small = [];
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
    if (size >= 28 && rows.length > 5) tall.push({ says: words(heading.textContent), lines: rows.length });
  }
  const text = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = text.nextNode());) { const holder = node.parentElement; if (/[\p{L}\d]{2}/u.test(node.data) && !/^(?:script|style|noscript|template|option)$/i.test(holder.tagName) && seen(holder) && holder.getClientRects().length && parseFloat(getComputedStyle(holder).fontSize) < 12.95) small.push(words(node.data)); }
  return { close, tall, small };
}

/** The same page at each size, as problems in plain words. `sizes` is [{ width, type: what typeOn gave }]. */
export function typeProblems(page, sizes) {
  const problems = [], worst = new Map(), tiny = new Set();
  for (const { width, type } of sizes) {
    for (const one of type.close) if (!(worst.get(one.says)?.gap <= one.gap)) worst.set(one.says, one);
    for (const says of type.small) tiny.add(says);
    if (width === 390) for (const { says, lines } of type.tall) problems.push({ page, says: `On a phone, "${says}" takes ${lines} lines.`, fix: 'Use fewer words, a smaller size, or a narrower face.' });
  }
  // One problem for each way of setting type, not one for every heading that shares it.
  const close = [...worst.values()].sort((a, b) => a.gap - b.gap);
  if (close.length) problems.push({ page, says: `The words run together in ${close.slice(0, 3).map(one => `"${one.says}"`).join(', ')}${close.length > 3 ? ` and ${close.length - 3} more headings` : ''}. The gap between them is ${close[0].gap.toFixed(2)} of the letters' size.`, fix: `Add word-spacing: ${close[0].add.toFixed(2)}em to those headings, or loosen their letter-spacing.` });
  if (tiny.size) problems.push({ page, says: `${tiny.size === 1 ? 'One piece of text is' : `${tiny.size} pieces of text are`} under 13 pixels: ${[...tiny].slice(0, 3).map(one => `"${one}"`).join(', ')}.`, fix: 'Make it 14 pixels or more, or leave it out.' });
  return problems;
}
