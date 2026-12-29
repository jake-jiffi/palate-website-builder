// Looking at a page isn't visiting it. In an ordinary browser a page may fetch whatever it shows, from anywhere:
// fonts, pictures, maps, films. It may not send, and it may not count a visit. What's pressed goes further, into a
// sealed browser, where nothing reaches anybody (../audit/stand-in.mjs).
import { counts, standIn } from '../audit/stand-in.mjs';
import { openBrowser } from './browser.mjs';

// The one thing seen to need a POST only to draw itself is a Google map, of eight sorts of map, film and player
// tried on 26 December 2026. These two addresses fetch the map and the card on it.
const DRAWS = /^https:\/\/(?:maps|places)\.googleapis\.com\/\$rpc\/google\.(?:internal\.)?maps\./;
/** Sent with each page. A websocket isn't a request, so `stop` never hears of one. This is how a page, and any worker of its, is told it can't open one elsewhere. */
export const NO_LINES = { 'content-security-policy': "connect-src 'self' http: https: data: blob:" };
const hostOf = url => { try { return new URL(url).host; } catch { return url.slice(0, 60); } };
const listed = hosts => (hosts.length < 2 ? hosts.join('') : `${hosts.slice(0, -1).join(', ')} and ${hosts.at(-1)}`);
const CHROME = /^https:\/\/www\.google\.com\/async\//; // Chrome asks for this by itself, once a tab, whatever the page is
/** What every answer from a sealed page may be missing: the hosts it asked for and didn't get. */
export const outsideOf = stand => [...new Set(stand.got.filter(item => !item.own && !counts(item.url) && !CHROME.test(item.url) && !/^(?:font|style|image)$/.test(item.dest)).map(item => hostOf(item.url)))];

/** { stop, origin, said, alone }: set `origin` to the site's own address, and give `stop` to openBrowser. */
export function quietly() {
  const held = new Set(); let outside = false;
  return {
    origin: '',
    stop({ url, method, type }) {
      if (!/^(?:https?|wss?):/.test(url) || url.startsWith(`${this.origin}/`) || url === this.origin) return false;
      if (counts(url)) return true;
      if ((/^(?:GET|HEAD)$/.test(method) && !/^(?:Ping|WebSocket)$/.test(type)) || DRAWS.test(url)) { if (!CHROME.test(url)) outside = true; return false; }
      held.add(hostOf(url)); return true;
    },
    /** True when the pages fetched nothing from anywhere else: then what was seen is the build, whatever the network was doing. */
    alone: () => !outside,
    /** Said beside the pictures, so a gap that's Palate's doing isn't taken for the site's. */
    said: () => (held.size ? `Palate stopped this site sending anything to ${listed([...held].slice(0, 5))} while it looked. If a picture has a gap where something of theirs goes, that's Palate's doing and not the site's.` : undefined),
  };
}
/** Opens pages to be pressed, in a browser of their own that's only started if something has to be: { open, close }. */
export function pressing(root) {
  let browser = null;
  return {
    async open(options, url) {
      browser ||= openBrowser({ sealed: true }); const stand = await standIn(root); let page;
      const close = async () => { await page?.close(); stand.close(); };
      try { page = await (await browser).newPage({ ...options, proxy: stand.proxy }); await page.goto(stand.origin + url); } catch (error) { await close(); throw error; }
      return { page, outside: () => outsideOf(stand), reopen: () => page.goto(stand.origin + url), close };
    },
    close: async () => { await (await browser?.catch(() => null))?.close(); },
  };
}
/** Gives a page `__palateChoice(el)`: whether this answers a question about privacy, cookies or counting. That's the visitor's to answer. */
export const knowChoices = page => page.call('Runtime.evaluate', { expression: `window.__palateChoice = ${CHOICE};0` });
const CHOICE = `el => { const box = el.closest('[data-privacy],[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[class*="privacy" i],[id*="privacy" i],[aria-label*="cookie" i],[aria-label*="privacy" i],[aria-label*="consent" i]'), said = (el.getAttribute('aria-label') || el.textContent || '').trim(); return /^(?:accept|allow|agree|i agree|reject|decline|deny|got it)\\b|\\b(?:all|necessary|essential) cookies\\b/i.test(said) || (Boolean(box) && !/\\b(?:choices|settings|preferences|manage|options)\\b/i.test(said)); }`;
