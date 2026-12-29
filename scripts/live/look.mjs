// `palate.mjs look`: photographs the site the way people meet it, stopping all the way down each page
// on a computer, a phone and a small phone, and lays the stops out as two pictures a page. It judges
// only what can be measured: sideways scrolling, type nobody can read easily, and the accessibility rules
// a tool can test, which it tries on every page. Whoever is building or reviewing does the looking.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { buildFingerprint, fail, confined, listFiles } from './project.mjs';
import { LEFT_OUT, openBrowser } from './motion/browser.mjs';
import { NO_LINES, pressing, quietly } from './motion/quiet.mjs';
import { settled } from './motion/rest.mjs';
import { decode } from './motion/pixels.mjs';
import { blank, covered, crosses, emptiness, gapAt, pictured, thinPart, tooBare, tooThin } from './empty.mjs';
import { typeOn, typeProblems } from './type.mjs';
import { repeats, shownOn } from './repeats.mjs';
import { accessProblems, pageFaults } from './access/check.mjs';
import { calledFine, idOf, keepRecord } from './handover.mjs';

const FOLDER = '.palate/look', MOST = 12, PAGES = 8; // stops on one page, and pages in one go
const SHEETS = [
  ['computer', [{ width: 1440, height: 900, shown: 620 }], 3],
  ['phones', [{ width: 390, height: 844, touch: true, shown: 300 }, { width: 320, height: 568, touch: true, shown: 300 }], 6],
];
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2', woff: 'font/woff', glb: 'model/gltf-binary', wasm: 'application/wasm' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function serve(root) {
  const server = http.createServer((request, response) => {
    let name; try { name = decodeURIComponent(new URL(request.url, 'http://x').pathname); } catch { name = '/'; }
    const inside = path.join(root, path.normalize(name)), file = [inside, path.join(inside, 'index.html'), `${inside.replace(/\/$/, '')}.html`].find(item => item.startsWith(root + path.sep) && fs.existsSync(item) && fs.statSync(item).isFile());
    if (!file) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', ...(file.endsWith('.html') && NO_LINES) }); fs.createReadStream(file).pipe(response);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections?.(); server.close(); } })));
}
const pagesOf = dist => listFiles(dist).filter(name => name.endsWith('.html') && !/^(?:404|500)(?:\.html|\/)/.test(name)).map(name => `/${name.replace(/(?:^|\/)index\.html$/, '').replace(/\.html$/, '')}`.replace(/([^/])$/, '$1/')).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

/**
 * Runs in the page: each part of it where something stays put while somebody scrolls on, and for how far. It goes by
 * what stays put and not by how big that is: a picture on one half with the words going past is the usual kind. A bar, a
 * menu and a heading that sticks aren't scenes. Several things that stay put in one section are the steps of one part.
 */
function heldParts() {
  const H = innerHeight, held = new Map(), parts = [...document.querySelectorAll('main > *, main > div > section, body > section, body > div')], nth = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
  for (const el of document.querySelectorAll('body *')) {
    if (getComputedStyle(el).position !== 'sticky' && !el.parentElement?.classList.contains('pin-spacer')) continue;
    const own = el.getBoundingClientRect(), home = el.parentElement.getBoundingClientRect(); if (own.height < H * 0.25 || own.width < 60 || el.matches('nav,header,footer,aside') || el.closest('header,nav,[role="navigation"],[role="banner"]') || home.height - own.height < H * 0.25) continue;
    const part = el.closest('section,article') || parts.filter(one => one.contains(el)).at(-1) || el.parentElement, one = held.get(part) || { from: Infinity, to: 0, last: 0 }; if (home.bottom + scrollY > one.to) one.last = own.height; one.from = Math.min(one.from, home.top + scrollY); one.to = Math.max(one.to, home.bottom + scrollY); held.set(part, one);
  }
  return [...held].filter(([, { from, to, last }]) => to - from - last >= H * 0.5).map(([part, { from, to, last }]) => {
    const named = part.closest('[data-signature]') || part.querySelector('[data-signature]'), head = part.querySelector('h1,h2') || part.querySelector('h3'), near = parts.findIndex(one => one.contains(part) || part.contains(one));
    return { name: (named?.dataset.signature || head?.textContent || `the ${nth[near] || 'long'} part of the page`).trim().replace(/\s+/g, ' ').slice(0, 60), top: from, run: to - from - Math.min(last, H), screens: Math.round(((to - from) / H) * 10) / 10 };
  });
}
/** Every stop on one page at one size. The scroll is real, so a scene that holds still is seen at each stage. */
async function stops(browser, url, size, { quick = false, opened, press, drawn } = {}) {
  const page = await browser.newPage(size);
  try {
    await page.goto(url); await wait(900);
    const { height, across } = await page.run(() => ({ height: document.documentElement.scrollHeight, across: document.documentElement.scrollWidth }));
    const wide = across - size.width; // not innerWidth: a phone widens that to fit whatever sticks out
    const end = Math.max(0, height - size.height), step = Math.max(size.height * 0.8, end / (MOST - 1)), shots = [], bare = [];
    for (let y = 0; ; y = Math.min(end, y + step)) {
      await page.run(to => scrollTo({ top: to, behavior: 'instant' }), Math.round(y)); await wait(quick ? 120 : 450);
      if (!quick) {
        const shot = await page.shot(); shots.push(shot.toString('base64'));
        // Looked at again once it's still: something on its way in isn't a gap.
        if (tooBare(blank(decode(shot)), size.width)) { const calm = await settled(page, 2500), now = calm && blank(calm), gap = now && tooBare(now, size.width) && !crosses(await page.run(pictured), now.from, now.to) && await page.run(gapAt, now.from, now.to); if (gap) bare.push({ name: gap.after, size, y }); }
      }
      if (y >= end) break;
    }
    // What holds still is seen at every half screen of it: between the ordinary stops is where a long one goes thin.
    const scenes = []; if (!quick && size.width !== 320) for (const one of (await page.run(heldParts)).slice(0, 3)) {
      const each = Math.max(size.height / 2, one.run / (MOST - 1)), held = [], seen = []; for (let y = 0; ; y = Math.min(one.run, y + each)) { await page.run(to => scrollTo({ top: to, behavior: 'instant' }), Math.round(one.top + y)); await wait(300); const calm = await settled(page, 2500); held.push((await page.shot()).toString('base64')); seen.push({ y, thin: Boolean(calm) && tooThin(blank(calm), size.width) && !covered(await page.run(pictured)) }); if (y >= one.run) break; }
      scenes.push({ ...one, shots: held, thin: thinPart(seen, size) });
    }
    if (scenes.length) { await page.run(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await wait(450); }
    const type = await page.run(typeOn); if (quick) await wait(500); // whatever arrives as it's scrolled to has arrived
    const shown = quick || size.width < 1000 ? null : await page.run(shownOn);
    return { shots, wide, size, type, shown, scenes, bare: bare.filter(({ y }) => !scenes.some(one => one.thin && y > one.top - size.height && y < one.top + one.run + size.height)), // that part has a question of its own, and it comes in and goes out bare too
      access: await pageFaults(page, { width: size.width, opened, press, drawn }) };
  } finally { await page.close(); }
}
/** One picture of them all, in reading order, each size starting a new row. */
async function sheet(browser, rows, across) {
  const page = await browser.newPage({ width: across * (rows[0].size.shown + 8) + 8, height: 600 });
  try {
    const height = await page.run(async (groups, columns) => {
      document.body.style.cssText = 'margin:0;padding:8px;background:#777;display:grid;gap:8px';
      const pictures = groups.flatMap(({ shots, shown }) => {
        const row = document.body.appendChild(document.createElement('div')); row.style.cssText = `display:grid;gap:8px;align-items:start;grid-template-columns:repeat(${columns},${shown}px)`;
        return shots.map(data => { const image = row.appendChild(new Image()); image.style.width = '100%'; image.src = `data:image/png;base64,${data}`; return image.decode(); });
      });
      await Promise.all(pictures); return document.documentElement.scrollHeight;
    }, rows.map(({ shots, size }) => ({ shots, shown: size.shown })), across);
    await page.call('Emulation.setDeviceMetricsOverride', { width: page.width, height, deviceScaleFactor: 1, mobile: false });
    return await page.shot();
  } finally { await page.close(); }
}

export async function look(project, { page: only, tell = () => {}, over = () => false } = {}) {
  const address = /^https?:/i.test(only || '') ? new URL(only) : null;
  if (address && !['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname)) fail('This looks at pages on this computer: a page of the built site such as /about/, or the address of a preview running here.');
  const built = confined(project, 'dist');
  if (!address && !fs.existsSync(path.join(built, 'index.html'))) fail('There is no finished site to look at yet. Build it first (npm run build), or give the address of a preview with --page.', 'NO_BUILD');
  const build = address ? null : buildFingerprint(project), all = address ? [] : pagesOf(built), wanted = only && !address ? `/${only.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/') : null;
  if (wanted && !all.includes(wanted)) fail(`${wanted} isn't a built page. These are: ${all.join(', ')}`);
  const pages = address ? [address.href] : wanted ? [wanted] : all.slice(0, PAGES), folder = confined(project, FOLDER);
  const quiet = quietly(), browser = await openBrowser({ stop: request => quiet.stop(request) }); let site = null, sealed = null;
  try {
    // A copy, so a build while this runs can't change the site underneath it. One just before it would have, so it has to be the build that was asked about.
    if (!address) { const home = fs.realpathSync(browser.folder), copy = path.join(home, 'dist'); fs.cpSync(built, copy, { recursive: true }); if (buildFingerprint(home) !== build) fail('The site was built again while this was starting, so nothing was looked at. Run it again.', 'CHECK_FAILED'); site = await serve(copy); sealed = pressing(copy); }
    quiet.origin = address ? address.origin : site.origin;
    // A preview has a server of its own behind it, so nothing on it is pressed. The finished site is.
    const press = (page, size) => sealed && (() => sealed.open(size, page));
    fs.mkdirSync(folder, { recursive: true }); const pictures = [], problems = [], unsure = [], access = [], menus = [], scenes = [], drawn = new Map();
    const see = async page => {
      tell(`Looking at ${page}`);
      const name = (address ? address.pathname : page).replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '-') || 'home';
      const found = await Promise.all(SHEETS.map(async ([title, sizes, across]) => {
        const rows = await Promise.all(sizes.map(size => stops(browser, address ? page : site.origin + page, size, { drawn, press: press(page, size), opened: size.touch && (async (open, { moving }) => { if (!menus.some(one => one.page === page && one.size === size)) menus.push({ page, size, moving, shot: (await open.shot()).toString('base64') }); }) })));
        fs.writeFileSync(path.join(folder, `${name}-${title}.png`), await sheet(browser, rows, across));
        return { rows, picture: { page, sizes: sizes.map(size => size.width), stops: rows.map(({ shots }) => shots.length), path: `${FOLDER}/${name}-${title}.png` } };
      }));
      access.push(...found.flatMap(({ rows }) => rows.map(one => ({ page, ...one.access }))));
      // The same part at both sizes goes on one picture: the computer's stops, and then the phone's. Both are 270 wide,
      // which draws a phone's words at 69% of their real size. Any wider, and a long part makes a picture that costs more to open. A computer's by themselves have room for more.
      const held = new Map(); for (const { size, scenes: some } of found.flatMap(({ rows }) => rows)) for (const [n, one] of some.entries()) { const key = held.has(one.name) || !held.size ? one.name : [...held.keys()][n] || one.name; if (!held.has(key)) held.set(key, []); held.get(key).push({ ...one, size }); }
      for (const [title, sizes] of held) { const file = `${name}-scene-${scenes.filter(one => one.page === page).length + 1}.png`, where = one => (one.size.touch ? 'phone' : 'computer'); fs.writeFileSync(path.join(folder, file), await sheet(browser, sizes.map(one => ({ shots: one.shots, size: { shown: one.size.touch || sizes.length > 1 ? 270 : 330 } })), 6)); scenes.push({ page, name: title, screens: Object.fromEntries(sizes.map(one => [where(one), one.screens])), stops: Object.fromEntries(sizes.map(one => [where(one), one.shots.length])), path: `${FOLDER}/${file}`, thin: sizes.filter(one => one.thin).map(one => one.size) }); }
      const mine = scenes.filter(one => one.page === page), rows = found.flatMap(one => one.rows), gaps = rows.flatMap(one => one.bare);
      for (const { name: part, ...item } of emptiness(page, { bands: gaps, parts: mine.flatMap(({ name: part, thin }) => thin.map(size => ({ name: part, size }))) })) unsure.push({ ...item, look: part ? [mine.find(one => one.name === part).path] : found.filter(one => one.rows.some(row => row.bare.length)).map(one => one.picture.path) });
      for (const one of mine) delete one.thin;
      problems.push(...typeProblems(page, found.flatMap(({ rows }) => rows.map(({ size, type }) => ({ width: size.width, type })))));
      for (const { rows, picture } of found) for (const { shown } of rows) if (shown) unsure.push(...repeats(page, shown).map(item => ({ ...item, look: [picture.path] })));
      for (const { rows, picture } of found) {
        pictures.push(picture);
        for (const { wide, size } of rows) if (wide > 1) problems.push({ page, says: `At ${size.width} wide, the page scrolls sideways by ${wide} pixels.`, fix: 'Find what is wider than the screen and let it shrink or wrap.' });
      }
    };
    // Four at a time: more than that and the pages wait for each other to be drawn.
    const left = [...pages]; await Promise.all([1, 2, 3, 4].map(async () => { while (left.length) await see(left.shift()); }));
    // The pages past those get no pictures, and are still checked for everything a tool can tell.
    const rest = !address && !wanted ? all.slice(PAGES) : [], sizes = SHEETS.flatMap(([, list]) => list); if (rest.length) tell(`Checking ${rest.length} more ${rest.length === 1 ? 'page' : 'pages'} for anything that shuts people out.`);
    const queue = rest.flatMap(page => sizes.map(size => [page, size])); await Promise.all([1, 2, 3, 4, 5, 6].map(async () => { while (queue.length) { const [page, size] = queue.shift(); access.push({ page, ...(await stops(browser, site.origin + page, size, { quick: true, drawn, press: press(page, size) })).access }); } }));
    const order = [...pages, ...rest], checked = accessProblems(access.sort((a, b) => order.indexOf(a.page) - order.indexOf(b.page)), sizes.map(size => size.width)); const seen = problems.map(item => ({ code: 'look', sure: true, pages: [item.page], says: item.says })); problems.forEach((item, index) => { item.id = idOf(seen[index]); }); for (const { code, page, says, look } of unsure) seen.push({ code, sure: false, pages: [page], says, look }); unsure.forEach((item, index) => { item.id = idOf(seen[problems.length + index]); }); problems.push(...checked.problems);
    // One that's been answered is no reason to look again, and it stays on the record.
    const answered = !address && unsure.length ? calledFine(project) : new Set(), asking = unsure.filter(item => !answered.has(item.id));
    pictures.sort((a, b) => pages.indexOf(a.page) - pages.indexOf(b.page));
    // The phone menu is the same on every page, so it's shown once, from the first page that has one.
    const from = pages.find(page => menus.some(one => one.page === page)), open = menus.filter(one => one.page === from).sort((a, b) => b.size.width - a.size.width), dud = access.find(one => one.dud)?.dud; fs.rmSync(path.join(folder, 'menu.png'), { force: true });
    if (open.length) fs.writeFileSync(path.join(folder, 'menu.png'), await sheet(browser, [{ shots: open.map(one => one.shot), size: { shown: 300 } }], open.length));
    const menu = open.length ? { page: from, sizes: open.map(one => one.size.width), path: `${FOLDER}/menu.png`, ...(open.some(one => one.moving) && { moving: 'It was still moving after four seconds, so the picture may have caught it partway. Open it yourself.' }) } : dud || (sealed ? 'There is no phone menu to see: nothing at the top of a phone screen opened one.' : "This is a preview, so its menu and forms weren't pressed. They are when you look at the finished site."), held = quiet.said();
    // What `verify` goes by. A look at one page, or at a preview, isn't a look at the site, and one that ran out of time has already been given up on.
    if (!address && !wanted && !over()) keepRecord(project, 'look', build, { found: [...seen, ...checked.places], menu, scenes, tell: checked.tell, alone: !browser.contained && quiet.alone() });
    return { ok: problems.length ? false : asking.length ? null : true, scope: 'look', pictures, menu, ...(scenes.length && { scenes }), problems, ...(asking.length && { unsure: asking }), accessibility: checked.accessibility, ...(checked.tell.length && { tell: checked.tell }), ...(held && { held }), ...(browser.contained && { leftOut: LEFT_OUT }), ...(all.length > pages.length && !wanted && { notLookedAt: all.slice(PAGES) }), next: 'Open each picture. The stops run left to right, down the page; on the phones picture, 390 wide first and then 320.' + (open.length ? ' Then open the menu\'s picture, and say in your own words how it looks.' : '') + (scenes.length ? ` Then the picture${scenes.length > 1 ? 's' : ''} under "scenes": every half screen of a part that stays put, the computer first and then the phone, and how many screens it takes. Say what each stop adds, and whether it's worth the scrolling.` : '') };
  } catch (error) {
    if (error.code) throw error;
    fail(`A page stopped partway, so this couldn't be checked, and it doesn't count as a pass: ${error.message}. Run it again.`, 'CHECK_FAILED');
  } finally { site?.close(); await sealed?.close(); await browser.close(); }
}
