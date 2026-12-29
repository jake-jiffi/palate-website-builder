// The old site's pictures on one page, so whoever is building sees all of them in one look, with the ones that won't
// hold up marked. How sharp each is gets measured here too, because only a browser on this computer can open them all.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' }, esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** Runs in the page: the sharpest parts of each photo, at the size it would lead a page. A soft background doesn't count against one. */
async function sharpness(names) {
  const out = {}; for (const name of names) {
    const img = new Image(); img.src = `/${name}`; try { await img.decode(); } catch { continue; } const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(3, Math.round(img.naturalWidth * scale)), h = Math.max(3, Math.round(img.naturalHeight * scale)), canvas = new OffscreenCanvas(w, h), pen = canvas.getContext('2d', { willReadFrequently: true }); pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); pen.drawImage(img, 0, 0, w, h);
    const { data } = pen.getImageData(0, 0, w, h), grey = new Float32Array(w * h); for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
    const size = 48, tiles = []; for (let top = 1; top + size < h; top += size) for (let left = 1; left + size < w; left += size) { let sum = 0, square = 0; for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) { const at = y * w + x, edge = 4 * grey[at] - grey[at - 1] - grey[at + 1] - grey[at - w] - grey[at + w]; sum += edge; square += edge * edge; } const n = size * size; tiles.push(square / n - (sum / n) ** 2); }
    tiles.sort((a, b) => b - a); if (tiles.length > 5) out[name] = Math.round(tiles[Math.floor(tiles.length * 0.05)]);
  } return out;
}
/** Runs in the page: the strongest colours in the logo, with how much of it each fills. */
async function inLogo(name) {
  const img = new Image(); img.src = `/${name}`; try { await img.decode(); } catch { return []; } const w = 160, h = Math.max(1, Math.round(160 * (img.naturalHeight || 1) / (img.naturalWidth || 1))), canvas = new OffscreenCanvas(w, h), pen = canvas.getContext('2d'); pen.drawImage(img, 0, 0, w, h); const { data } = pen.getImageData(0, 0, w, h), tally = {}; let ink = 0;
  for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 200) continue; const rgb = [data[i], data[i + 1], data[i + 2]]; if (Math.min(...rgb) > 244) continue; ink++; const key = rgb.map(v => v >> 4).join(); const one = tally[key] ||= { n: 0, sum: [0, 0, 0] }; one.n++; rgb.forEach((v, at) => { one.sum[at] += v; }); }
  return Object.values(tally).filter(one => one.n > ink * 0.06).sort((a, b) => b.n - a.n).slice(0, 5).map(one => [`rgb(${one.sum.map(v => Math.round(v / one.n)).join(', ')})`, one.n / ink]);
}
/** Marks the soft ones in `pictures` and draws the sheet. Gives back { file, colours }, the colours being the logo's. */
export async function layOut(browser, folder, pictures, { soft = 40, most = 72 } = {}) {
  // A small file can unpack to more than this computer has room for.
  const shown = pictures.filter(one => /logo|photo|drawing/.test(one.kind) && one.width * one.height < 80_000_000).slice(0, most), names = new Set(shown.map(one => one.file)); if (!shown.length) return null; let page = '';
  const server = http.createServer((request, reply) => { let name = ''; try { name = decodeURIComponent(request.url.slice(1)); } catch { /* not one of them */ } if (!name) { reply.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }); return reply.end(page); } if (!names.has(name)) { reply.writeHead(404); return reply.end(); } reply.writeHead(200, { 'content-type': TYPES[path.extname(name).slice(1)] || 'application/octet-stream' }); fs.createReadStream(path.join(folder, name)).pipe(reply); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}/`; let view;
  try {
    page = '<!doctype html><title>Measuring</title>'; view = await browser.newPage({ width: 1500, height: 900 }); await view.goto(origin); const measured = await view.run(sharpness, shown.filter(one => one.kind === 'photo').map(one => one.file)); for (const one of shown) if (measured[one.file] !== undefined && measured[one.file] < soft) one.soft = true;
    const logo = shown.find(one => one.kind === 'logo'), colours = logo ? await view.run(inLogo, logo.file) : [];
    page = `<!doctype html><meta charset="utf-8"><title>Pictures from the old site</title><style>body{margin:0;padding:20px;background:#e9e9e6;color:#111;font:13px/1.35 system-ui;display:grid;grid-template-columns:repeat(6,1fr);gap:14px}figure{margin:0}div{height:170px;background:repeating-conic-gradient(#fff 0 25%,#d8d8d4 0 50%) 0 0/16px 16px;display:grid;place-items:center;overflow:hidden}img{max-width:100%;max-height:170px;display:block}b{color:#a31515}figcaption{padding-top:4px;overflow-wrap:anywhere}</style>${shown.map(one => `<figure><div><img src="/${esc(one.file)}" alt=""></div><figcaption>${esc(path.basename(one.file))}<br>${one.width}x${one.height}${one.kind === 'photo' ? '' : `, ${one.kind}`}${[one.stock && `from ${one.stock}`, one.small && 'small', one.soft && 'soft'].filter(Boolean).map(text => ` <b>${esc(text)}</b>`).join('')}</figcaption></figure>`).join('')}`;
    await view.goto(origin); await view.run(() => Promise.all([...document.images].map(img => img.decode().catch(() => {})))); const height = Math.min(8000, await view.run(() => document.documentElement.scrollHeight)); await view.call('Emulation.setDeviceMetricsOverride', { width: 1500, height, deviceScaleFactor: 1, mobile: false }); await new Promise(resolve => setTimeout(resolve, 300));
    fs.writeFileSync(path.join(folder, 'pictures.png'), await view.shot({ x: 0, y: 0, width: 1500, height, scale: 0.8 })); return { file: 'pictures.png', colours };
  } finally { await view?.close(); server.closeAllConnections?.(); server.close(); }
}
