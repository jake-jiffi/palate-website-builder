// The same photograph, or the same list, shown twice on one page. It's never certain that's wrong, so it's only a
// question, and only when the two are the same all through. Everything people repeat for a good reason is left out: a
// menu, a footer, the choices in a form, tabs and what they open, a list of links down the page, a slider or a band that
// loops, a picture laid over itself, and a small one beside the same one large.

/** Runs inside the page: { pictures: [{ key, name, y }], lists: [{ items, y }] }, each one that somebody can see. */
export function shownOn() {
  const clean = text => text.replace(/\s+/g, ' ').trim(), box = el => el.getBoundingClientRect(), AWAY = 'header,footer,nav,aside,form,dialog,[role="dialog"],[role="tablist"],[role="tabpanel"],[popover],[aria-hidden="true"],template';
  // A slider or a looping band: something round it holds more than it shows, and copies what's in it to go round.
  const strip = el => { for (let up = el.parentElement; up && !up.matches('main,body'); up = up.parentElement) { const { overflowX, overflowY } = getComputedStyle(up); if ((overflowX !== 'visible' && up.scrollWidth > up.clientWidth + 8) || (overflowY !== 'visible' && up.scrollHeight > up.clientHeight + 8)) return true; } return false; };
  const seen = el => !el.closest(`${AWAY},[aria-roledescription="carousel"],[aria-roledescription="slide"]`) && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && box(el).width > 0 && !strip(el);
  // One picture is served at many sizes, so it goes by its name without the part that says which. Astro adds a code of its
  // own after a line. Anywhere else, van_2 and van_3 are two pictures.
  const nameOf = src => { try { const url = new URL(src, location.href), inner = url.searchParams.get('href') || url.searchParams.get('url'); const at = decodeURIComponent((inner ? new URL(inner, location.href) : url).pathname); return (at.includes('/_astro/') ? at.replace(/_[A-Za-z0-9-]+(?=\.\w+$)/, '') : at).replace(/[-@_](?:\d+x\d+|\d+w|\dx)(?=\.\w+$)/, '').replace(/\.\w+$/, ''); } catch { return ''; } };
  const pictures = [...document.querySelectorAll('img')].filter(el => seen(el) && box(el).width >= 160 && box(el).height >= 120 && !/^data:|\.svg(?:$|\?)/i.test(el.currentSrc || el.src)).map(el => ({ el, key: nameOf(el.currentSrc || el.src), name: clean(el.alt).slice(0, 60) })).filter(one => one.key);
  const over = (a, b) => { const one = box(a), two = box(b), wide = Math.min(one.right, two.right) - Math.max(one.left, two.left), high = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top); return wide > 0 && high > 0 && wide * high > one.width * one.height * 0.3; };
  const like = (a, b) => Math.max(box(a).width, box(b).width) < Math.min(box(a).width, box(b).width) * 1.6, same = one => pictures.filter(other => other !== one && other.key === one.key);
  const kept = pictures.filter(one => same(one).some(other => like(one.el, other.el)) && !same(one).some(other => over(one.el, other.el)));
  const lists = [...document.querySelectorAll('ul,ol,dl')].filter(el => seen(el) && !el.parentElement.closest('ul,ol,dl')).map(el => {
    // In a dl, what's said about a thing is part of its entry: the same days with other hours are another list.
    const rows = []; for (const item of el.children) if (item.matches('dd') && rows.length) rows.at(-1).push(item); else if (item.matches('li,dt,dd,div')) rows.push([item]);
    const links = rows.filter(row => row.some(item => item.querySelector('a[href^="#"],button,summary,label')));
    return links.length > rows.length / 2 ? null : { el, items: rows.map(row => clean(row.map(item => item.textContent).join(' ')).toLowerCase()).filter(Boolean) };
  }).filter(one => one && one.items.length >= 3);
  const down = el => Math.round(box(el).top + scrollY); return { pictures: kept.map(({ el, key, name }) => ({ key, name, y: down(el) })), lists: lists.map(({ el, items }) => ({ items, y: down(el) })) };
}

/** What to ask about one page, at most once for its pictures and once for its lists. */
export function repeats(page, { pictures, lists }) {
  const asks = [], twice = [...new Set(pictures.map(one => one.key))].map(key => pictures.filter(one => one.key === key)).filter(all => all.length > 1), called = all => all.find(one => one.name)?.name || all[0].key.split('/').pop();
  if (twice.length) asks.push({ code: 'picture-twice', page, says: `The same photograph is shown ${twice[0].length === 2 ? 'twice' : `${twice[0].length} times`} on this page: "${called(twice[0])}", ${twice[0].map(one => one.y).join(' and ')} pixels down${twice.length > 1 ? `, and ${twice.length - 1} more like it` : ''}.`, fix: 'Show a different one, or let one go. If seeing it again is the point, say so.' });
  for (const [at, one] of lists.entries()) {
    const again = lists.slice(at + 1).find(other => [...other.items].sort().join('\n') === [...one.items].sort().join('\n')); // every entry, all of it, in any order
    if (again) { asks.push({ code: 'list-twice', page, says: `The same list is on this page twice, ${one.y} and ${again.y} pixels down: "${one.items.slice(0, 3).map(item => item.slice(0, 60)).join('", "')}".`, fix: 'Let one go, or have the second say something the first doesn\'t.' }); break; }
  }
  return asks;
}
