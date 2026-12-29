// A stand-in for the host and the inbox, on this computer only. It serves a finished site the way a
// host would, runs the site's own file for /api/enquiry, and keeps every email in `inbox` where the
// email service would have sent it. Nothing leaves this computer.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
/** Answers as Resend does. `inbox.down` is the status to fail with; `inbox.account` is the only address its shared sender reaches. */
export function standInInbox(account = null) {
  const inbox = Object.assign([], { down: 0, account }), seen = new Map(), real = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url) !== 'https://api.resend.com/emails') return real(url, options);
    if (inbox.down) return Response.json({ message: 'down' }, { status: inbox.down });
    const mail = JSON.parse(options.body), key = options.headers['idempotency-key'];
    if (!options.headers.authorization?.startsWith('Bearer re_')) return Response.json({ message: 'API key is invalid' }, { status: 401 });
    if (/@resend\.dev>?$/.test(mail.from) && inbox.account && mail.to[0] !== inbox.account) return Response.json({ message: 'You can only send testing emails to your own email address' }, { status: 403 });
    if (!seen.has(key)) { seen.set(key, `mail-${seen.size + 1}`); inbox.push(mail); }
    return Response.json({ id: seen.get(key) });
  };
  inbox.empty = () => { inbox.length = 0; inbox.down = 0; seen.clear(); };
  inbox.restore = () => { globalThis.fetch = real; };
  return inbox;
}
/** `env` is what somebody would have put in the host's settings. */
export async function standInHost(project, { env = {}, port = 0 } = {}) {
  const root = path.join(project, 'dist'), before = { ...process.env }; Object.assign(process.env, env);
  // Each time it starts is a fresh publish: its own copy of what answers the form, with today's settings.
  const file = path.join(project, 'api/enquiry.js'), copy = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-stand-in-')); let api = null;
  if (fs.existsSync(file)) { for (const name of ['api', 'src/launch', 'enquiries.json', 'package.json']) fs.cpSync(path.join(project, name), path.join(copy, name), { recursive: true }); api = await import(pathToFileURL(path.join(copy, 'api/enquiry.js')).href); }
  const server = http.createServer((request, reply) => {
    const { pathname } = new URL(request.url, 'http://x'), chunks = [];
    request.on('data', chunk => chunks.push(chunk)).on('end', async () => {
      if (pathname === '/api/enquiry' && api) {
        const answer = await (api[request.method] || api.GET)(new Request(`http://${request.headers.host}${request.url}`, { method: request.method, headers: { ...request.headers, 'x-real-ip': '203.0.113.7' }, ...(chunks.length && { body: Buffer.concat(chunks) }) }));
        reply.writeHead(answer.status, Object.fromEntries(answer.headers)); reply.end(Buffer.from(await answer.arrayBuffer())); return;
      }
      const at = [path.join(root, pathname), path.join(root, pathname, 'index.html')].find(one => one.startsWith(root) && fs.existsSync(one) && fs.statSync(one).isFile());
      reply.writeHead(at ? 200 : 404, { 'content-type': TYPES[path.extname(at || '.html')] || 'application/octet-stream' }); reply.end(fs.readFileSync(at || path.join(root, '404.html')));
    });
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => { fs.rmSync(copy, { recursive: true, force: true }); for (const key of Object.keys(env)) if (key in before) process.env[key] = before[key]; else delete process.env[key]; server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); } };
}
