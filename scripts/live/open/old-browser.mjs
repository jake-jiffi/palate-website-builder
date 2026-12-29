// Some sites send an empty page and fill it in with a script. Those are opened in the browser this computer already
// has, in a throwaway profile, and read once they've settled. The page's own scripts run in there, so it's held to what
// a plain reading is: it can look at public addresses only, checked as each one is connected to, and it can't send
// anything, sign in, or press a button. It's never a way past a check that turned the plain reading away.
import dns from 'node:dns';
import http from 'node:http';
import net from 'node:net';
import { counts } from '../audit/stand-in.mjs';
import { findBrowser, openBrowser } from '../motion/browser.mjs';
import { openTo } from './outside.mjs';
import { drawnLook } from './old-look.mjs';

/** The only way out the browser has. It connects to a public address or to nothing, whatever a page asks for. */
export async function gate({ bench = '', find = dns.lookup } = {}) {
  const open = bench ? new URL(bench).host : '', refused = new Set(), check = (host, port) => { const name = host.replace(/^\[|\]$/g, ''), own = open === `${host}:${port}`; if (!own && ![80, 443].includes(Number(port))) return null; const lookup = openTo(find, own); return net.isIP(name) && !lookup.allows(name) ? null : { host: name, port: Number(port), lookup }; };
  const server = http.createServer((request, reply) => {
    let url; try { url = new URL(request.url); } catch { reply.writeHead(400); return reply.end(); } const to = /^(?:GET|HEAD)$/.test(request.method) && url.protocol === 'http:' && check(url.hostname, url.port || 80); if (!to) { refused.add(url.host); reply.writeHead(403); return reply.end(); }
    const { 'proxy-connection': _, ...headers } = request.headers, ask = http.request({ ...to, method: request.method, path: `${url.pathname}${url.search}`, headers, agent: false }, answer => { reply.writeHead(answer.statusCode, answer.headers); answer.pipe(reply); }); ask.on('error', () => { refused.add(url.host); if (!reply.headersSent) reply.writeHead(502); reply.end(); }); reply.on('close', () => ask.destroy()); ask.end();
  });
  const lines = new Set(); server.on('connection', line => { lines.add(line); line.on('close', () => lines.delete(line)); line.on('error', () => {}); });
  server.on('connect', (request, line, head) => {
    const [, host, port] = /^(.*):(\d+)$/.exec(request.url) || [], to = host && check(host, port); line.on('error', () => {}); if (!to) { refused.add(request.url); return line.end('HTTP/1.1 403 Forbidden\r\n\r\n'); }
    const out = net.connect(to, () => { line.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head.length) out.write(head); out.pipe(line); line.pipe(out); }); out.on('error', () => { refused.add(request.url); line.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); }); line.on('close', () => out.destroy());
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { address: `http://127.0.0.1:${server.address().port}`, refused, close: () => { for (const line of lines) line.destroy(); server.close(); } };
}

/** Runs in the page: writes down what only a browser knows, so the page can be read as plain HTML afterwards. */
function settledPage() {
  for (const img of document.images) if (img.currentSrc && !/^data:/.test(img.currentSrc)) img.setAttribute('data-now', img.currentSrc);
  // Some parts keep their words in a room of their own, which plain HTML leaves out.
  for (const el of document.querySelectorAll('*')) if (el.shadowRoot && el.shadowRoot.textContent.trim()) { const copy = document.createElement('div'); copy.innerHTML = el.shadowRoot.innerHTML; for (const one of copy.querySelectorAll('style,script,link')) one.remove(); el.append(copy); }
  let marked = 0; for (const el of document.querySelectorAll('body *')) {
    if (marked > 20000) break; marked++; const css = getComputedStyle(el), back = css.backgroundImage;
    if (/url\("?https?:/.test(back)) { const box = el.getBoundingClientRect(); if (box.width > 150 && box.height > 100) el.setAttribute('data-now-style', `background-image:${back}`); }
    if ((css.display === 'none' || css.visibility === 'hidden' || css.fontSize === '0px') && el.textContent.trim() && el.parentElement && !el.parentElement.closest('[data-now-gone]') && !/^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) el.setAttribute('data-now-gone', '');
  }
  return { html: `<!DOCTYPE html>${document.documentElement.outerHTML}`.slice(0, 6_000_000), url: location.href, guarded: Boolean(document.querySelector('iframe[src*="challenges.cloudflare.com"],iframe[src*="hcaptcha.com/captcha"],#challenge-form,#px-captcha')) };
}
const count = () => (document.body?.innerText || '').trim().length, wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A page whose words are put there by a script: hardly any of them, and something waiting to be filled. */
export const looksEmpty = html => {
  const body = /<body[\s\S]*$/i.exec(html)?.[0] || html, said = body.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&\w+;|\s+/g, ' ').trim(), words = said.split(' ').filter(word => /\p{L}{2}/u.test(word)).length;
  return /<script\b/i.test(html) && (words < 25 || (words < 60 && /<(?:div|main)[^>]+id=["'](?:root|app|__next|__nuxt|gatsby-|SITE_CONTAINER|svelte)[^>]*>\s*<\/(?:div|main)>|enable javascript|javascript is (?:required|disabled)/i.test(html)));
};

/** Reviews and the like that another company's script puts on the page once it's open. */
export const fillsIn = html => /elfsight|trustindex|embedsocial|sociablekit|taggbox|birdeye|nicejob|reviewsonmywebsite|google-reviews-widget|wp-social-reviews|grw-|ti-widget|endorsal|senja\.io|testimonial\.to|judge\.me|trustpilot-widget|yotpo/i.test(html);

/** A browser that's only started if a page needs it: { render(url), look(url), judge(...), why, close }. */
export function oldBrowser({ bench = '', find, tell = () => {}, most = 60, own = () => true } = {}) {
  let going = null, turn = Promise.resolve(), opened = 0; const state = { why: '', ours: false };
  const start = () => (going ||= (async () => {
    if (!findBrowser()) { state.why = 'there\'s no Chrome or Edge on this computer'; return null; } const out = await gate({ bench, find });
    try { const browser = await openBrowser({ stop: ({ url, method, type }) => /^https?:/.test(url) && (!/^(?:GET|HEAD|OPTIONS)$/.test(method) || /^(?:Ping|CSPViolationReport)$/.test(type) || counts(url) || (type === 'Document' && !state.ours && !own(new URL(url)))) });
      // A page is opened only at the site's own address, so no script or forward leads anywhere else.
      // Inside a sandbox it can find no address but this computer's, so every page would look empty.
      if (browser.contained && !bench) { await browser.close(); out.close(); state.why = 'this is running in a sandbox where a browser can\'t reach other sites. Run it once outside the sandbox'; return null; } return { browser, out };
    } catch (error) { out.close(); state.why = `the browser wouldn't start (${String(error.message).slice(0, 120)})`; return null; }
  })());
  // One page at a time: it's somebody's website, and somebody's computer.
  const inTurn = work => { const mine = turn.then(work, work); turn = mine.catch(() => {}); return mine; };
  async function open(url, work) {
    const on = await start(); if (!on) return null; const page = await on.browser.newPage({ width: 1366, height: 900, proxy: on.out.address });
    try {
      page.on('Page.javascriptDialogOpening', () => { page.call('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); }); await page.call('Page.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
      await page.goto(url); let last = -1; for (let i = 0; i < 24; i++) { const now = await page.run(count); if (now > 80 && now === last) break; last = now; await wait(350); }
      // Down the page and back, for what waits to be scrolled to.
      await page.run(async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 30000); y += innerHeight * 0.8) { scrollTo(0, y); await new Promise(done => setTimeout(done, 90)); } scrollTo(0, 0); await new Promise(done => setTimeout(done, 200)); }); return await work(page);
    } finally { await page.close(); }
  }
  return {
    get why() { return state.why; }, get refused() { return going ? going.then(on => (on ? [...on.out.refused] : [])) : Promise.resolve([]); },
    render: url => inTurn(async () => { if (opened >= most) return null; opened++; tell(`Opening ${new URL(url).pathname} in a browser, because its words only show there`); try { return await open(url, page => page.run(settledPage)); } catch (error) { if (error.code === 'BROWSER_LOST') state.why = 'the browser closed partway'; return null; } }),
    look: url => inTurn(async () => { try { return await open(url, page => page.run(drawnLook)); } catch { return null; } }),
    /** Pictures this computer now holds, laid out on one page, and each one's sharpness: { at, soft }. */
    sheet: (folder, pictures) => inTurn(async () => {
      const on = await start(); if (!on) return null; const { layOut } = await import('./old-sheet.mjs'); state.ours = true; try { return await layOut(on.browser, folder, pictures); } catch { return null; } finally { state.ours = false; }
    }),
    close: async () => { const on = await going?.catch(() => null); if (on) { await on.browser.close(); on.out.close(); } },
  };
}
