// Everything a form is pressed against. It serves the finished site, and it's the only thing the browser can reach:
// the page's own proxy, for every address there is. A page that moves away, a frame, a worker, a picture, a
// websocket, over https or not, by name or by number, all end here. Nothing is ever passed on. It answers in the
// other place's stead, and keeps what it was given, so what a form does can be judged by what arrived.
//
// It can take a message or turn it away. A form that says the same to a visitor both times isn't telling them.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import tls from 'node:tls';
import { quiet } from './services.mjs';

export const MARK = 'palatecheck'; // typed into every box, and looked for in what leaves
const COUNTING = /google-analytics|googletagmanager|\/(?:g\/)?collect\b|analytics|plausible|facebook\.com\/tr|clarity\.ms|hotjar|segment\.(?:io|com)|posthog|_vercel\/(?:insights|speed)|tiktok|linkedin|doubleclick/i;
/** A visitor count, which is nobody's message. */
export const counts = url => COUNTING.test(url);
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' };
/** What was typed, plain or packed the usual way. */
const opened = text => [text, ...(text.match(/[\w+/-]{16,}={0,2}/g) || []).map(part => Buffer.from(part, 'base64').toString('latin1'))].join(' ').toLowerCase();
export const carries = text => opened(text).includes(MARK);
/** Goes in the box for the message, so the request that carries it can be told from one that only passes on a name or an email address. */
export const LETTER = `${MARK} is trying this form, and this is its message`;
/** An address with nothing that was typed left in it. What it was given by the site, such as an account's id, stays. */
export function untyped(address) {
  const url = URL.parse(address, 'http://own.invalid'); if (!url) return address;
  for (const [name, value] of [...url.searchParams]) if (carries(value) || /^(?:0255500142|\d{4}-\d{2}(?:-\d{2})?(?:T10:00)?)$/.test(value)) url.searchParams.set(name, '');
  return url.href.replace('http://own.invalid', '');
}
/** How much of what was typed is in this: the message above anything else. */
export const weighs = text => { const all = opened(text).replace(/\+|%20|\s+/g, ' '); return all.split(MARK).length - 1 + (all.includes('this is its message') ? 100 : 0); };

const der = (tag, ...parts) => { const body = Buffer.concat(parts.map(part => Buffer.from(part))), size = body.length; return Buffer.concat([Buffer.from(size < 128 ? [tag, size] : size < 256 ? [tag, 0x81, size] : [tag, 0x82, size >> 8, size & 255]), body]); };
/** So that https ends here too. Made for this one run, kept in memory, and trusted by nothing but the throwaway browser. */
function certificate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), kind = der(0x30, der(0x06, [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])), name = der(0x30, der(0x31, der(0x30, der(0x06, [0x55, 0x04, 0x03]), der(0x0c, 'stand-in'))));
  const at = time => der(0x17, new Date(time).toISOString().replace(/^20|[-:T]|\.\d+/g, '')), body = der(0x30, der(0x02, [1, ...crypto.randomBytes(8)]), kind, name, der(0x30, at(Date.now() - 864e5), at(Date.now() + 864e5)), name, publicKey.export({ type: 'spki', format: 'der' }));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${der(0x30, body, kind, der(0x03, [0], crypto.sign('sha256', body, privateKey))).toString('base64')}\n-----END CERTIFICATE-----\n` };
}
let made; const keys = () => (made ||= certificate());

const YES = { ok: true, success: true, sent: true, status: 'success', result: 'success', id: '1', message: 'Thanks. Your message has been sent.', say: 'Thanks. Your message has been sent.' };
const NO = { ok: false, success: false, sent: false, status: 'error', result: 'error', error: "Your message wasn't sent.", errors: [{ message: "Your message wasn't sent." }], message: "Your message wasn't sent.", say: "Your message wasn't sent." };
const DOT = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** The page the starter's receiver answers with when it isn't told how long a form took: everything it was given, the time, and one more button. */
async function onceMore(body, type) {
  const sent = new Response(body, { headers: { 'content-type': type } }), safe = text => String(text).replace(/[&<>"]/g, mark => `&#${mark.charCodeAt(0)};`); let given = []; try { given = /json/.test(type) ? Object.entries(await sent.json()) : [...await sent.formData()]; } catch { /* it couldn't be read, and neither could the receiver */ }
  return `<!doctype html><html lang="en"><title>One more press to send your message</title><h1>One more press to send your message</h1><form method="post">${[...given.filter(([name]) => !name.startsWith('_')), ['_took', '2000']].map(([name, text]) => `<input type="hidden" name="${safe(name)}" value="${safe(text)}">`).join('')}<p><button>Send my message</button></p></form></html>`;
}

/**
 * { got, origin, proxy, close }. `got` is what reached it: { url, full, method, own, page, dest, mode, said }, where `full` keeps what follows a question mark, and `dest` and `mode` are the browser's own words for how it was asked. `own` is the site's own
 * address and `page` a finished page of it. With `refuse`, every message is turned away, and with 'quietly' that's said in
 * the body alone, as some services do (services.mjs). With 'untimed' it answers as the starter's receiver does when it isn't told how
 * long a form took. `takes(address, method)` says whether the host answers a message at one
 * of the site's own addresses. Where it does, a finished page there doesn't get in its way.
 */
export function standIn(root, { refuse = false, takes = () => false } = {}) {
  const got = []; let origin;
  const server = http.createServer((request, reply) => {
    const url = URL.parse(request.url, request.socket.base || origin), chunks = []; if (!url) { reply.writeHead(400).end(); return; }
    request.on('error', () => {}).on('data', chunk => chunks.push(chunk)).on('end', () => {
      const { method, headers } = request, dest = headers['sec-fetch-dest'] || '', own = url.origin === origin, asked = method === 'GET' || method === 'HEAD', framed = /^(?:document|i?frame|object|embed)$/.test(dest);
      // A page asks whether it may, before it asks another address for anything unusual.
      const cors = headers.origin ? { 'access-control-allow-origin': headers.origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': headers['access-control-request-headers'] || '*', 'access-control-allow-methods': headers['access-control-request-method'] || '*', 'access-control-allow-private-network': 'true' } : {}, send = (status, type, body) => { reply.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...cors }); reply.end(method === 'HEAD' ? undefined : body); };
      if (method === 'OPTIONS') return send(204, 'text/plain');
      let name; try { name = decodeURIComponent(url.pathname); } catch { name = url.pathname; }
      const page = own && [path.join(root, name), path.join(root, name, 'index.html'), path.join(root, `${name.replace(/\/$/, '')}.html`)].find(at => at.startsWith(root) && fs.existsSync(at) && fs.statSync(at).isFile()), body = Buffer.concat(chunks).toString('latin1');
      let query; try { query = decodeURIComponent(`${url.pathname}${url.search}`); } catch { query = url.pathname + url.search; }
      const said = `${query} ${body}`, message = !asked || carries(said), file = page && !(message && takes(name, method)) && page, itself = headers['sec-fetch-site'] === 'none' && dest === 'empty'; // asked for by the browser and no page: Chrome wants a few things of Google in every tab
      if (!itself && (message || !own || !file)) got.push({ url: own ? url.pathname : url.href, full: own ? url.pathname + url.search : url.href, method, own, page: Boolean(file), dest, mode: headers['sec-fetch-mode'] || '', said });
      // A finished page answers a post with itself, as most hosts do.
      if (file && (asked || /\.html$/.test(file))) return send(200, TYPES[path.extname(file).slice(1)] || 'application/octet-stream', fs.readFileSync(file));
      const no = refuse && message && !counts(url.href), service = quiet(url.href), answer = { ...(no ? NO : YES), ...(no ? service?.no : service?.yes) }, refusal = refuse === 'quietly' ? 200 : 503;
      if (!message && !(framed && !own) && !(dest === 'empty' && (!own || /^\/api\//.test(name)))) return send(404, 'text/plain', '');
      if (framed) return send(no ? refusal : 200, TYPES.html, `<!doctype html><html data-stand-in><title>Stand-in</title><p>${message ? answer.say : ''}`);
      if (refuse === 'untimed' && no) { if (/json/.test(headers.accept || '')) return send(400, TYPES.json, JSON.stringify({ ok: false, say: "This form has a fault, so your message wasn't sent." })); onceMore(Buffer.concat(chunks), headers['content-type'] || '').then(html => send(428, TYPES.html, html)); return; }
      if (dest === 'image' && !no) return send(200, 'image/gif', DOT);
      const back = /[?&](?:callback|jsonp|cb|c)=([\w.$]+)/.exec(url.search)?.[1]; if (dest === 'script') return send(no ? refusal : 200, TYPES.js, back ? `${back}(${JSON.stringify(answer)})` : '');
      send(no ? refusal : 200, TYPES.json, JSON.stringify(answer));
    });
  });
  // https, and every websocket, arrive as a line to somewhere else. The line is answered here, whoever it was for.
  const open = new Set(); server.on('connection', socket => { open.add(socket); socket.on('error', () => {}).on('close', () => open.delete(socket)); });
  server.on('connect', (request, socket, head) => {
    socket.on('error', () => {}); socket.write('HTTP/1.1 200 OK\r\n\r\n'); const begin = first => {
      socket.pause(); socket.unshift(first); const safe = first[0] === 0x16, end = safe ? new tls.TLSSocket(socket, { isServer: true, ...keys(), ALPNProtocols: ['http/1.1'] }) : socket;
      end.base = `${safe ? 'https' : 'http'}://${request.url.replace(safe ? /:443$/ : /:80$/, '')}`; server.emit('connection', end); if (!safe) socket.resume();
    };
    if (head.length) begin(head); else socket.once('data', begin);
  });
  server.on('upgrade', (request, socket, head) => {
    const url = URL.parse(request.url, socket.base || origin), item = { url: url?.href.replace(/^http/, 'ws') || request.url, method: 'SOCKET', own: false, page: false, dest: 'websocket', said: request.url }; got.push(item); let left = head;
    socket.on('error', () => {}); socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n${request.headers['sec-websocket-protocol'] ? `Sec-WebSocket-Protocol: ${request.headers['sec-websocket-protocol'].split(',')[0].trim()}\r\n` : ''}\r\n`);
    const read = chunk => {
      left = Buffer.concat([left, chunk]);
      while (left.length >= 6) {
        let size = left[1] & 127, at = 2; if (size === 126) { size = left.readUInt16BE(2); at = 4; } else if (size === 127) { if (left.length < 14) return; size = Number(left.readBigUInt64BE(2)); at = 10; } if (left.length < at + 4 + size) return;
        const mask = left.subarray(at, at + 4), words = Buffer.from(left.subarray(at + 4, at + 4 + size)).map((byte, i) => byte ^ mask[i % 4]).toString('latin1'), kind = left[0] & 15; left = left.subarray(at + 4 + size); if (kind === 8) { socket.end(); return; } if (kind > 2) continue;
        item.said += ` ${words}`; const say = Buffer.from(JSON.stringify(refuse && carries(words) ? NO : YES)); socket.write(Buffer.concat([Buffer.from([0x81, 126, say.length >> 8, say.length & 255]), say]));
      }
    }; socket.on('data', read); read(Buffer.alloc(0));
  });
  server.on('clientError', (_, socket) => socket.destroy());
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => { const { port } = server.address(); origin = `http://127.0.0.1:${port}`; resolve({ got, origin, proxy: `http://127.0.0.1:${port}`, close: () => { for (const socket of open) socket.destroy(); server.close(); } }); }));
}
