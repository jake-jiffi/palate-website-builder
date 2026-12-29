// Just enough PNG to compare two screenshots from the browser: 8-bit RGB or RGBA, not interlaced.
import zlib from 'node:zlib';

export function decode(png) {
  let at = 8, width = 0, height = 0, channels = 0; const parts = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = body[9] === 6 ? 4 : 3; if (body[8] !== 8 || ![2, 6].includes(body[9]) || body[12]) throw new Error('unexpected screenshot format'); }
    else if (type === 'IDAT') parts.push(body);
    at += size + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), stride = width * channels, data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? data[to + x - channels] : 0, up = y ? data[to + x - stride] : 0, corner = y && x >= channels ? data[to + x - stride - channels] : 0;
      let add = 0;
      if (filter === 1) add = left; else if (filter === 2) add = up; else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); add = a <= b && a <= c ? left : b <= c ? up : corner; }
      data[to + x] = (raw[from + x] + add) & 255;
    }
  }
  return { width, height, channels, data };
}

/** The share of pixels that differ enough to see, with b's rows shifted by `shift`. Every third pixel is plenty, except for thin letters. */
export function difference(a, b, { shift = 0, from = 0, to = a.height, left = 0, right = a.width, fine = false } = {}) {
  const step = fine ? 1 : 3; let changed = 0, seen = 0;
  for (let y = Math.max(from, 0); y < Math.min(to, a.height); y += step) {
    const other = y - shift;
    if (other < Math.max(from, 0) || other >= Math.min(to, b.height)) continue;
    for (let x = Math.max(left, 0); x < Math.min(right, a.width); x += step) {
      const i = (y * a.width + x) * a.channels, j = (other * b.width + x) * b.channels;
      seen += 1;
      if (Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]) > 48) changed += 1;
    }
  }
  return seen ? changed / seen : 0;
}
