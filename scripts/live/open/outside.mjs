// Asks an address that somebody else's site gave us. That site can name any address it likes, this computer's
// own network included, so every one is checked before it's asked: the address itself, what its name leads to,
// and each place it forwards to. The check and the connection use the same lookup, so a name can't answer one
// way for the check and another for the request.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

const inside = new net.BlockList(); for (const range of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3']) { const [at, bits] = range.split('/'); inside.addSubnet(at, Number(bits), 'ipv4'); }
const outer = new net.BlockList(); outer.addSubnet('2000::', 3, 'ipv6');
const odd = new net.BlockList(); for (const [at, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) odd.addSubnet(at, bits, 'ipv6');
/** Is this somewhere on the open internet? Anything else, or anything that can't be read, is not. */
export function isPublic(ip) {
  if (net.isIPv4(ip)) return !inside.check(ip, 'ipv4'); if (!net.isIPv6(ip)) return false;
  // 64:ff9b:: carries an ordinary address in its last 32 bits, for networks that only speak the new kind.
  const [, high, low] = /^\[64:ff9b::(?:([\da-f]{1,4}):)?([\da-f]{1,4})\]$/i.exec(new URL(`http://[${ip.split('%')[0]}]`).hostname) || []; if (low) { const [a, b] = [parseInt(high || '0', 16), parseInt(low, 16)]; return isPublic([a >> 8, a & 255, b >> 8, b & 255].join('.')); }
  return outer.check(ip, 'ipv6') && !odd.check(ip, 'ipv6');
}
const refuse = (message, code) => Object.assign(new Error(message), { code }), PRIVATE = () => refuse('that address is on a private network', 'PRIVATE');

/** Looks a name up for a connection. A name with one private address among its public ones is refused whole. */
export function openTo(find = dns.lookup, own = false) {
  const lookup = (name, options, done) => find(name, { ...options, all: true }, (error, list) => { if (error) return done(error); if (!own && (!list.length || list.some(one => !isPublic(one.address)))) return done(PRIVATE()); return options.all ? done(null, list) : done(null, list[0].address, list[0].family); });
  return Object.assign(lookup, { allows: ip => own || isPublic(ip) });
}
function ask(url, { signal, find, bench }) {
  const own = bench && url.origin === bench, host = url.hostname.replace(/^\[|\]$/g, ''); if (!own && net.isIP(host) && !isPublic(host)) throw PRIVATE();
  const lookup = openTo(find, own);
  return new Promise((resolve, reject) => { (url.protocol === 'https:' ? https : http).get(url, { agent: false, signal, lookup, headers: { 'user-agent': 'Mozilla/5.0 (compatible; website-rebuild)', accept: 'text/html,application/xml;q=0.9,*/*;q=0.8', 'accept-encoding': 'gzip, br' } }, resolve).on('error', reject); });
}
/**
 * One page, wherever it forwards to, as { status, ok, url, headers, body }. `stay(host, url)` says where it may
 * go to. `bench` is a stand-in's own address on this computer, for a test, and the only private one let through.
 */
export async function outside(address, { signal, stay = () => true, find = dns.lookup, bench = '' } = {}) {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw refuse(`${url.protocol}// isn't a web address`, 'ADDRESS');
    if (!stay(url.hostname, url)) throw refuse(`it sends people on to ${url.hostname}${url.hostname === new URL(address).hostname ? url.pathname : ''}`, 'ELSEWHERE');
    const reply = await ask(url, { signal, find, bench }), { location } = reply.headers;
    if (!/^30[12378]$/.test(reply.statusCode) || !location) {
      const packed = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, br: zlib.createBrotliDecompress, deflate: zlib.createInflate }[reply.headers['content-encoding']]?.(); let body = reply;
      if (packed) { reply.on('error', error => packed.destroy(error)); body = reply.pipe(packed); body.on('close', () => reply.destroy()); }
      return { status: reply.statusCode, ok: reply.statusCode >= 200 && reply.statusCode < 300, url: url.href, headers: { get: name => reply.headers[name.toLowerCase()] ?? null }, body };
    }
    reply.destroy(); try { url = new URL(location, url); } catch { throw refuse('it forwards to something that isn\'t a web address', 'ADDRESS'); }
  }
  throw refuse('it sends people round in circles', 'ROUND');
}
