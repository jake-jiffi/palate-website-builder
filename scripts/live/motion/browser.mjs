// Drives a browser this computer already has, over its own debugging connection, with nothing to
// install: Chrome, Edge, Brave or Chromium, or one a test tool left behind.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fail } from '../project.mjs';
import { PREFIX, remove, sweep } from './leftovers.mjs';

export function findBrowser() {
  const home = os.homedir(), candidates = process.env.PALATE_BROWSER ? [process.env.PALATE_BROWSER] : [];
  const cache = process.platform === 'darwin' ? path.join(home, 'Library/Caches/ms-playwright') : process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || home, 'ms-playwright') : path.join(home, '.cache/ms-playwright');
  if (process.platform === 'darwin') for (const name of ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium']) for (const root of ['/Applications', path.join(home, 'Applications')]) candidates.push(`${root}/${name}.app/Contents/MacOS/${name}`);
  else if (process.platform === 'win32') for (const root of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)) candidates.push(path.join(root, 'Google/Chrome/Application/chrome.exe'), path.join(root, 'Microsoft/Edge/Application/msedge.exe'), path.join(root, 'BraveSoftware/Brave-Browser/Application/brave.exe'));
  else for (const root of ['/usr/bin', '/usr/local/bin', '/snap/bin']) for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) candidates.push(path.join(root, name));
  try {
    for (const name of fs.readdirSync(cache).filter(entry => /^chromium-\d+$/.test(entry)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))) for (const inner of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe']) candidates.push(path.join(cache, name, inner));
  } catch {}
  return candidates.find(file => { try { return fs.statSync(file).isFile(); } catch { return false; } }) || null;
}

/** Why a browser didn't start, from what it said on the way out. */
function trouble(error, said) {
  const last = said.split('\n').map(line => line.replace(/^\[[^\]]*\]\s*/, '').trim()).filter(line => line && !/crashpad|DevTools listening/.test(line)).at(-1), quote = last ? ` It said: "${last.slice(0, 220)}".` : '';
  // A sandbox stops a browser from starting the parts of itself it needs.
  const shut = /permission denied|operation not permitted|not permitted|sandbox|EPERM|EACCES/i.test(`${said} ${error.message} ${error.code || ''}`);
  return `The browser could not be used: ${error.message}.${quote} ${shut || !last ? "That usually means this command is running in a sandbox that won't let a browser start. Trying again the same way won't help. Ask the person if you may run this one command outside the sandbox, or ask them to run it." : ''}`.trim();
}
export async function openBrowser() {
  const binary = findBrowser();
  if (!binary) fail('This check needs Chrome, Edge or Brave on this computer, and none was found. Nothing was measured.', 'NO_BROWSER');
  sweep();
  // Its own throwaway profile and no keychain: it never touches the person's tabs, sign-ins, passwords or history.
  const folder = path.join(os.tmpdir(), `${PREFIX}${crypto.randomBytes(6).toString('hex')}`);
  // The watcher first, before there's a folder or a browser, so there's no moment when either could be left behind.
  const watcher = spawn(process.execPath, [fileURLToPath(new URL('./watcher.mjs', import.meta.url)), folder], { detached: true, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  watcher.on('error', () => {}); watcher.stdin.on('error', () => {}); watcher.unref(); watcher.stdin.unref?.();
  fs.mkdirSync(folder, { mode: 0o700 }); fs.writeFileSync(path.join(folder, 'owner'), String(process.pid));
  const child = spawn(binary, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${path.join(folder, 'profile')}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--mute-audio', '--hide-scrollbars', '--disable-background-networking', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  if (child.pid) watcher.stdin.write(`browser ${child.pid}\n`);
  const gone = new Promise(resolve => { child.once('exit', resolve); child.once('error', resolve); });
  const close = async () => {
    try { child.kill(); } catch {}
    await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 3000))]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    // If it won't go, the watcher isn't told it's done, and keeps trying after this has finished.
    watcher.stdin.end((await remove(folder)) ? 'done\n' : '');
  };
  let socket, text = '';
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('it did not start in time')), 20000);
      child.stderr.on('data', chunk => { text += chunk; const found = /ws:\/\/\S+/.exec(text); if (found) { clearTimeout(timer); resolve(found[0]); } });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', () => { clearTimeout(timer); setTimeout(() => reject(new Error('it closed straight away')), 50); });
    });
    socket = new WebSocket(address);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('it refused the connection')); });
  } catch (error) { await close(); fail(`${trouble(error, text)} Nothing was measured.`, 'NO_BROWSER'); }

  const waiting = new Map(), listeners = new Set(); let counter = 0, camera = Promise.resolve();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const item = waiting.get(message.id); waiting.delete(message.id); if (item) { clearTimeout(item.timer); message.error ? item.reject(new Error(`${item.method}: ${message.error.message}`)) : item.resolve(message.result); } }
    else for (const listener of [...listeners]) listener(message);
  };
  socket.onclose = () => { for (const item of waiting.values()) { clearTimeout(item.timer); item.reject(new Error('the browser closed')); } waiting.clear(); };
  const send = (method, params = {}, sessionId, limit = 60000) => new Promise((resolve, reject) => {
    const id = ++counter;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method} did not answer`)); }, limit);
    waiting.set(id, { resolve, reject, timer, method }); socket.send(JSON.stringify({ id, method, params, sessionId }));
  });

  /** A page of its own, with nothing shared: { width, height, touch, reduced, script: false, block: [url patterns] }. */
  async function newPage({ width = 1280, height = 800, touch = false, reduced = false, script = true, block = [] } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params, limit) => send(method, params, sessionId, limit);
    await Promise.all([call('Page.enable'), call('Runtime.enable'), call('Network.enable')]);
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
    if (touch) { await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await call('Emulation.setEmitTouchEventsForMouse', { enabled: false }); }
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    if (!script) await call('Emulation.setScriptExecutionDisabled', { value: true });
    if (block.length) await call('Network.setBlockedURLs', { urls: block });
    const until = (test, limit) => new Promise(resolve => { const timer = setTimeout(done, limit, false); function done(value) { clearTimeout(timer); listeners.delete(hear); resolve(value); } function hear(message) { if (message.sessionId === sessionId && test(message)) done(true); } listeners.add(hear); });
    return {
      width, height, call,
      async goto(url) {
        const loaded = until(message => message.method === 'Page.loadEventFired', 20000);
        const { errorText } = await call('Page.navigate', { url });
        if (errorText) throw new Error(`${url} did not open: ${errorText}`);
        await loaded; await new Promise(resolve => setTimeout(resolve, 250));
      },
      /** Runs a function in the page and hands back what it returns. Works with the page's own scripts off. */
      async run(fn, ...args) {
        const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        return result.value;
      },
      // One picture at a time: two pages asked at once can each wait for the other to be drawn.
      async shot(clip) { const mine = camera.then(() => call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: clip.scale || 1 } } : {}) })); camera = mine.catch(() => {}); return Buffer.from((await mine).data, 'base64'); },
      slow: rate => call('Emulation.setCPUThrottlingRate', { rate }),
      close: () => send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}),
    };
  }
  // Some sandboxes let it start and then stop it drawing anything, so draw something before saying it works.
  try { const page = await newPage({ width: 80, height: 80 }); await page.goto('data:text/html,<p>Hello'); await page.shot(); await page.close(); }
  catch { await new Promise(resolve => setTimeout(resolve, 100)); await close(); fail(`${trouble(new Error('it opened, and then closed or stopped answering'), text)} Nothing was measured.`, 'NO_BROWSER'); }
  return { newPage, folder, close: async () => { try { socket.close(); } catch {} await close(); } };
}
