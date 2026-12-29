// The size of a picture file, read from its own header, so a missing width and height can be filled in.
import fs from 'node:fs';
export function imageSize(file) {
  let data; try { data = fs.readFileSync(file); } catch { return null; }
  if (data.length > 24 && data.readUInt32BE(0) === 0x89504e47) return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data.toString('latin1', 0, 3) === 'GIF') return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (data[0] === 0xff && data[1] === 0xd8) {
    let turned = false;
    for (let i = 2; i + 9 < data.length;) {
      if (data[i] !== 0xff) return null;
      const kind = data[i + 1], length = data.readUInt16BE(i + 2);
      // A phone photo is often stored sideways, with a note saying which way up it goes.
      if (kind === 0xe1 && data.toString('latin1', i + 4, i + 8) === 'Exif') { const tiff = i + 10, little = data.toString('latin1', tiff, tiff + 2) === 'II', u16 = at => little ? data.readUInt16LE(at) : data.readUInt16BE(at), first = tiff + (little ? data.readUInt32LE(tiff + 4) : data.readUInt32BE(tiff + 4)); try { for (let n = 0; n < u16(first); n++) if (u16(first + 2 + n * 12) === 0x0112) turned = u16(first + 10 + n * 12) >= 5; } catch { /* a damaged note */ } }
      if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) { const height = data.readUInt16BE(i + 5), width = data.readUInt16BE(i + 7); return turned ? { width: height, height: width } : { width, height }; }
      i += 2 + length;
    }
    return null;
  }
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
    const kind = data.toString('latin1', 12, 16);
    if (kind === 'VP8X') return { width: 1 + data.readUIntLE(24, 3), height: 1 + data.readUIntLE(27, 3) };
    if (kind === 'VP8L') { const bits = data.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }; }
    if (kind === 'VP8 ') return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
  }
  const box = data.subarray(0, 4096).indexOf('ispe'); if (box > 0) return { width: data.readUInt32BE(box + 8), height: data.readUInt32BE(box + 12) };
  const svg = /<svg\b[^>]*>/i.exec(data.toString('utf8', 0, 4096))?.[0];
  if (svg) { const number = name => parseFloat(new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`).exec(svg)?.[1]); const view = /viewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/.exec(svg); const width = number('width') || Number(view?.[1]), height = number('height') || Number(view?.[2]); if (width && height) return { width: Math.round(width), height: Math.round(height) }; }
  return null;
}
