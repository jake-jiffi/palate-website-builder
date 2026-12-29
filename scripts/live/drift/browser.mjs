// Opens built pages in the Chrome or Edge already on this computer, one ordinary screen at a time.
// Nothing is installed and nothing leaves the machine. No browser means no answer, never a pass.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function findBrowser() {
  if (process.env.PALATE_BROWSER) return fs.existsSync(process.env.PALATE_BROWSER) ? process.env.PALATE_BROWSER : null;
  const home = os.homedir(), found = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap(name => process.env[name] ? [path.join(process.env[name], 'Google/Chrome/Application/chrome.exe'), path.join(process.env[name], 'Microsoft/Edge/Application/msedge.exe')] : []),
    ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap(name => ['/usr/bin', '/usr/local/bin', '/snap/bin'].map(at => path.join(at, name))),
  ].find(at => fs.existsSync(at)); if (found) return found;
  for (const cache of [path.join(home, 'Library/Caches/ms-playwright'), path.join(home, '.cache/ms-playwright')]) { let names = []; try { names = fs.readdirSync(cache).filter(name => /^chromium_headless_shell-/.test(name)).sort().reverse(); } catch { continue; } for (const name of names) for (const at of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64', 'chrome-linux']) { const file = path.join(cache, name, at, at === 'chrome-linux' ? 'headless_shell' : 'chrome-headless-shell'); if (fs.existsSync(file)) return file; } }
  return null;
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg' };
function host(root) {
  const server = http.createServer((request, reply) => { let at; try { at = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname)); } catch { reply.writeHead(400); return reply.end(); } if (fs.existsSync(at) && fs.statSync(at).isDirectory()) at = path.join(at, 'index.html'); if (!path.relative(root, at) || path.relative(root, at).startsWith('..') || !fs.existsSync(at)) { reply.writeHead(404); return reply.end(); } reply.writeHead(200, { 'content-type': TYPES[path.extname(at)] || 'application/octet-stream' }); reply.end(fs.readFileSync(at)); });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections?.(); server.close(); } })));
}

/** Runs `read` (a function, as text, called with `argument`) in each page. Resolves with one answer per route. */
export async function lookAt(root, routes, read, argument, { width = 1440, height = 900, timeout = 90000 } = {}) {
  const binary = findBrowser(); if (!binary) throw Object.assign(new Error('No Chrome or Edge was found on this computer, so the page could not be looked at.'), { code: 'NO_BROWSER' });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-look-')), site = await host(root);
  const child = spawn(binary, ['--headless=new', '--disable-features=MacAppCodeSignClone', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--mute-audio', '--force-color-profile=srgb', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, clock; const gone = new Promise(resolve => { child.once('exit', resolve); child.once('error', resolve); });
  const stop = async () => {
    clearTimeout(clock);
    // Asked first, so Chrome clears up the copy of itself it makes on a Mac. Killed only if it won't, or can't hear.
    if (socket?.readyState === WebSocket.OPEN) { try { socket.send(JSON.stringify({ id: 0, method: 'Browser.close' })); } catch { /* gone already */ } await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 3000))]); }
    try { socket?.close(); } catch { /* closed */ } if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); child.stderr.destroy(); /* its crash handler can outlive it, holding this open */ site.close(); await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 3000))]); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the system clears its own temp folder */ }
  };
  const late = new Promise((_, reject) => { clock = setTimeout(() => reject(Object.assign(new Error('The browser took too long to open the page.'), { code: 'NO_BROWSER' })), timeout); });
  try {
    return await Promise.race([late, (async () => {
      const address = await new Promise((resolve, reject) => { let said = ''; child.stderr.on('data', data => { said += data; const found = /ws:\/\/\S+/.exec(said); if (found) resolve(found[0]); }); child.on('exit', () => reject(Object.assign(new Error('The browser closed before it opened the page.'), { code: 'NO_BROWSER' }))); child.on('error', reject); });
      socket = new WebSocket(address); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('The browser did not answer.')); });
      let next = 0; const waiting = new Map(), events = new Set();
      socket.onmessage = ({ data }) => { const message = JSON.parse(data); if (message.id) { const [resolve, reject] = waiting.get(message.id) || []; waiting.delete(message.id); if (message.error) reject?.(new Error(message.error.message)); else resolve?.(message.result); } else for (const heard of events) heard(message); };
      const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { waiting.set(++next, [resolve, reject]); socket.send(JSON.stringify({ id: next, method, params, sessionId })); });
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), tell = (method, params) => send(method, params, sessionId);
      await tell('Page.enable'); await tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 }); await tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const answers = [];
      for (const route of routes) {
        const loaded = new Promise(resolve => { const heard = message => { if (message.sessionId === sessionId && message.method === 'Page.loadEventFired') { events.delete(heard); resolve(); } }; events.add(heard); });
        await tell('Page.navigate', { url: site.url + route }); await loaded;
        const { result, exceptionDetails } = await tell('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => { await document.fonts.ready; for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise(done => setTimeout(done, 40)); } scrollTo(0, 0); await new Promise(done => setTimeout(done, 200)); return (${read})(${JSON.stringify(argument ?? null)}); })()` });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text); answers.push(result.value);
      }
      return answers;
    })()]);
  } finally { await stop(); }
}
