// The colours in a photograph, with whatever this machine already has to open one: the image tool the
// site installs with Astro, then ffmpeg, then the one built into a Mac.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fail } from '../project.mjs';
import { toHex, labOf, lchOf } from './colour.mjs';

const EDGE = 96;
async function viaSharp(project, file) {
  try {
    const sharp = createRequire(path.join(project, 'package.json'))('sharp');
    const { data, info } = await sharp(file).rotate().resize(EDGE, EDGE, { fit: 'inside' }).toColourspace('srgb').flatten({ background: '#fff' }).raw().toBuffer({ resolveWithObject: true });
    return { data, channels: info.channels };
  } catch { return null; }
}
function viaFfmpeg(file) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${EDGE}:-2`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24, timeout: 30000 });
  return result.status === 0 && result.stdout.length ? { data: result.stdout, channels: 3 } : null;
}
function viaMac(file) {
  if (process.platform !== 'darwin') return null;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-photo-')), out = path.join(folder, 'small.bmp');
  try {
    if (spawnSync('sips', ['-Z', String(EDGE), '-s', 'format', 'bmp', file, '--out', out], { timeout: 30000 }).status !== 0) return null;
    const bmp = fs.readFileSync(out), start = bmp.readUInt32LE(10), width = bmp.readInt32LE(18), height = Math.abs(bmp.readInt32LE(22)), bytes = bmp.readUInt16LE(28) / 8, stride = Math.ceil((width * bytes) / 4) * 4;
    if (bytes < 3) return null;
    const data = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = bmp[start + y * stride + x * bytes + 2 - c];
    return { data, channels: 3 };
  } catch { return null; } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}
export async function pixels(project, file) {
  const image = await viaSharp(project, file) || viaFfmpeg(file) || viaMac(file);
  if (!image) fail(`That photo could not be opened (${path.basename(file)}). Install the site's packages first, or save it as a JPG or PNG.`, 'PHOTO_UNREADABLE');
  const list = [];
  for (let at = 0; at + 2 < image.data.length; at += image.channels) list.push([image.data[at], image.data[at + 1], image.data[at + 2]]);
  return list;
}
/** Groups the pixels by how they look, then ranks by area and strength: a small poppy beats a big grey sky. */
export function mainColours(list, wanted = 5) {
  const points = list.map(rgb => labOf(toHex(rgb))), far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 * 2.5 + (a[2] - b[2]) ** 2 * 2.5;
  const centres = [points[0]], near = points.map(point => far(point, centres[0]));
  while (centres.length < 10) {
    let furthest = 0;
    near.forEach((value, index) => { if (value > near[furthest]) furthest = index; });
    if (near[furthest] < 0.0008) break;
    const centre = points[furthest];
    centres.push(centre); points.forEach((point, index) => { near[index] = Math.min(near[index], far(point, centre)); });
  }
  let groups = [];
  for (let round = 0; round < 12; round++) {
    groups = centres.map(() => []);
    points.forEach((point, index) => { let best = 0; centres.forEach((centre, at) => { if (far(point, centre) < far(point, centres[best])) best = at; }); groups[best].push(index); });
    groups.forEach((group, at) => { if (group.length) centres[at] = [0, 1, 2].map(axis => group.reduce((sum, index) => sum + points[index][axis], 0) / group.length); });
  }
  return groups.filter(group => group.length > list.length * 0.004).map(group => {
    // The stronger half of each group: an average of all of it turns every photo to mud.
    const strength = index => Math.hypot(points[index][1], points[index][2]);
    const strong = [...group].sort((a, b) => strength(b) - strength(a)).slice(0, Math.ceil(group.length / 2)), share = group.length / list.length;
    const hex = toHex([0, 1, 2].map(channel => strong.reduce((sum, index) => sum + list[index][channel], 0) / strong.length));
    return { hex, share: Math.round(share * 1000) / 10, weight: share ** 0.35 * (0.02 + lchOf(hex).c) };
  }).sort((a, b) => b.weight - a.weight).slice(0, wanted);
}
