#!/usr/bin/env node
// A browser that goes wrong in one way, for live-browser.test.mjs. PALATE_STAND_IN says which:
//   mute      starts and never says where it is        deaf    says where it is, and never picks up
//   silent    picks up, and never answers              dies    picks up, and is gone
//   clings    the same, but something it started keeps hold of its output, as a crash handler can
//   well      answers everything                           stays   the same, but won't close when it's asked to
// With PALATE_STAND_IN_LATER it opens properly first, and goes wrong at the first page it's asked for after that.
// PALATE_STAND_IN_SAID is a file to write down how it was started and how it ended.
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import { spawn } from 'node:child_process';

const note = line => { if (process.env.PALATE_STAND_IN_SAID) fs.appendFileSync(process.env.PALATE_STAND_IN_SAID, `${line}\n`); };
for (const flag of process.argv.slice(2)) note(flag); process.on('SIGTERM', () => { note('was killed'); process.exit(1); });
const how = process.env.PALATE_STAND_IN; let opened = !process.env.PALATE_STAND_IN_LATER, pages = 0;
const leave = () => { if (how === 'clings') spawn('sleep', ['45'], { detached: true, stdio: ['ignore', 'ignore', 'inherit'] }).unref(); process.exit(1); };
const frame = text => { const body = Buffer.from(text), head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]); return Buffer.concat([head, body]); };
const server = net.createServer(socket => {
  let open = false; socket.on('error', () => {});
  socket.on('data', data => {
    if (how === 'deaf') return;
    if (!open) { open = true; const key = /sec-websocket-key: (.*)\r/i.exec(data)[1]; socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`); return; }
    if ((data[0] & 15) !== 1) return;
    // Several commands can arrive together.
    for (let at = 0; at < data.length;) {
      const short = data[at + 1] & 127, from = at + (short === 126 ? 4 : 2), size = short === 126 ? data.readUInt16BE(at + 2) : short, mask = data.subarray(from, from + 4);
      const { id, method, sessionId } = JSON.parse(Buffer.from(data.subarray(from + 4, from + 4 + size)).map((byte, i) => byte ^ mask[i % 4]).toString()); at = from + 4 + size;
      if (method === 'Target.createBrowserContext' && pages++) opened = true;
      if (opened && how === 'silent') continue; if (opened && !['well', 'stays'].includes(how)) return leave();
      if (method === 'Browser.close') { note('was asked to close'); if (how === 'well') { socket.end(); process.exit(0); } }
      socket.write(frame(JSON.stringify({ id, result: { browserContextId: 'a', targetId: 'b', sessionId: 'c', data: '', result: { value: 0 } } })));
      if (method === 'Page.navigate') socket.write(frame(JSON.stringify({ method: 'Page.loadEventFired', params: {}, sessionId })));
    }
  });
});
server.listen(0, '127.0.0.1', () => { if (how !== 'mute') process.stderr.write(`DevTools listening on ws://127.0.0.1:${server.address().port}/devtools\n`); });
