// `palate.mjs look`: photographs the site the way people meet it, stopping all the way down each page
// on a computer, a phone and a small phone, and lays the stops out as two pictures a page. It judges
// nothing but sideways scrolling. Whoever is building or reviewing does the looking.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fail, confined, listFiles } from './project.mjs';
import { openBrowser } from './motion/browser.mjs';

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
    response.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(file).pipe(response);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections?.(); server.close(); } })));
}
const pagesOf = dist => listFiles(dist).filter(name => name.endsWith('.html') && !/^(?:404|500)(?:\.html|\/)/.test(name)).map(name => `/${name.replace(/(?:^|\/)index\.html$/, '').replace(/\.html$/, '')}`.replace(/([^/])$/, '$1/')).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

/** Every stop on one page at one size. The scroll is real, so a scene that holds still is seen at each stage. */
async function stops(browser, url, size) {
  const page = await browser.newPage(size);
  try {
    await page.goto(url); await wait(900);
    const { height, across } = await page.run(() => ({ height: document.documentElement.scrollHeight, across: document.documentElement.scrollWidth }));
    const wide = across - size.width; // not innerWidth: a phone widens that to fit whatever sticks out
    const end = Math.max(0, height - size.height), step = Math.max(size.height * 0.8, end / (MOST - 1)), shots = [];
    for (let y = 0; ; y = Math.min(end, y + step)) {
      await page.run(to => scrollTo({ top: to, behavior: 'instant' }), Math.round(y)); await wait(450);
      shots.push((await page.shot()).toString('base64'));
      if (y >= end) break;
    }
    return { shots, wide, size };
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

export async function look(project, { page: only, tell = () => {} } = {}) {
  const address = /^https?:/i.test(only || '') ? new URL(only) : null;
  if (address && !['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname)) fail('This looks at pages on this computer: a page of the built site such as /about/, or the address of a preview running here.');
  const built = confined(project, 'dist');
  if (!address && !fs.existsSync(path.join(built, 'index.html'))) fail('There is no finished site to look at yet. Build it first (npm run build), or give the address of a preview with --page.', 'NO_BUILD');
  const all = address ? [] : pagesOf(built), wanted = only && !address ? `/${only.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/') : null;
  if (wanted && !all.includes(wanted)) fail(`${wanted} isn't a built page. These are: ${all.join(', ')}`);
  const pages = address ? [address.href] : wanted ? [wanted] : all.slice(0, PAGES), folder = confined(project, FOLDER);
  const browser = await openBrowser(); let site = null;
  try {
    // A copy, so a build while this runs can't change the site underneath it.
    if (!address) { const copy = path.join(fs.realpathSync(browser.folder), 'look'); fs.cpSync(built, copy, { recursive: true }); site = await serve(copy); }
    fs.mkdirSync(folder, { recursive: true }); const pictures = [], problems = [];
    const see = async page => {
      tell(`Looking at ${page}`);
      const name = (address ? address.pathname : page).replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '-') || 'home';
      const found = await Promise.all(SHEETS.map(async ([title, sizes, across]) => {
        const rows = await Promise.all(sizes.map(size => stops(browser, address ? page : site.origin + page, size)));
        fs.writeFileSync(path.join(folder, `${name}-${title}.png`), await sheet(browser, rows, across));
        return { rows, picture: { page, sizes: sizes.map(size => size.width), stops: rows.map(({ shots }) => shots.length), path: `${FOLDER}/${name}-${title}.png` } };
      }));
      for (const { rows, picture } of found) {
        pictures.push(picture);
        for (const { wide, size } of rows) if (wide > 1) problems.push({ page, says: `At ${size.width} wide, the page scrolls sideways by ${wide} pixels.`, fix: 'Find what is wider than the screen and let it shrink or wrap.' });
      }
    };
    // Four at a time: more than that and the pages wait for each other to be drawn.
    const left = [...pages]; await Promise.all([1, 2, 3, 4].map(async () => { while (left.length) await see(left.shift()); }));
    pictures.sort((a, b) => pages.indexOf(a.page) - pages.indexOf(b.page));
    return { ok: !problems.length, scope: 'look', pictures, problems, ...(all.length > pages.length && !wanted && { notLookedAt: all.slice(PAGES) }), next: 'Open each picture. The stops run left to right, down the page; on the phones picture, 390 wide first and then 320.' };
  } finally { site?.close(); await browser.close(); }
}
