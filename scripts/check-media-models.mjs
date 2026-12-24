#!/usr/bin/env node
// Is the media model table still true? Every model in it has to be in Higgsfield's live catalogue
// today and give a free price for a real job, and a person has to have reviewed it in the last 90
// days. It spends nothing. Without the Higgsfield CLI signed in it fails: not checked is not passed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { findBinary } from './live/media.mjs';

const problems = [], MAX_DAYS = 90;
const table = JSON.parse(fs.readFileSync(process.argv[2] || new URL('./live/media-models.json', import.meta.url), 'utf8'));
const days = Math.floor((Date.now() - Date.parse(table.reviewed)) / 86400000);
if (!(days >= -1 && days <= MAX_DAYS)) problems.push(`The table was last reviewed on ${table.reviewed}, and ${MAX_DAYS} days is the limit. Render the needs again and look.`);

const bin = findBinary(['higgsfield', 'higgs']);
// The command waits for a prompt to be piped in when a job has none, so its input is closed straight away.
const once = args => new Promise(resolve => {
  const child = execFile(bin, [...args, '--json'], { timeout: 60000, maxBuffer: 1 << 24 }, (error, stdout, stderr) => {
    if (error) return resolve({ failed: (stderr || error.message).trim().split('\n')[0] });
    try { resolve(JSON.parse(stdout)); } catch { resolve({ failed: 'an answer that could not be read' }); }
  });
  child.stdin?.end();
});
const call = async args => { const answer = await once(args); return answer.failed ? once(args) : answer; }; // one retry for a dropped connection
const catalogue = bin ? await call(['model', 'list']) : { failed: 'the Higgsfield CLI is not installed' };
if (!Array.isArray(catalogue)) problems.push(`The live catalogue could not be read: ${catalogue.failed || 'unexpected answer'}. Nothing was checked.`);
else {
  const live = new Set(catalogue.map(item => item.job_type)), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-models-')), frame = path.join(folder, 'frame.png');
  // An orange square on grey, to price the jobs that start from a picture.
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(1280); head.writeUInt32BE(720, 4); head.set([8, 2], 8);
  fs.writeFileSync(frame, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: 720 }, (_, y) => { const row = Buffer.alloc(1 + 1280 * 3, 128); row[0] = 0; if (y > 160 && y < 560) row.fill(Buffer.from([239, 113, 36]), 1 + 440 * 3, 1 + 840 * 3); return row; })))), chunk('IEND', Buffer.alloc(0))]));
  const flags = { prompt: ['--prompt', 'A stone on a table'], start_image: ['--start-image', frame], end_image: ['--end-image', frame], image_references: ['--image-references', frame] };
  try {
    const jobs = Object.entries(table.needs).flatMap(([need, spec]) => spec.candidates.map(candidate => ({ need, spec, ...candidate })));
    const work = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { need, spec, model, args } = job;
        if (!live.has(model)) { problems.push(`${need}: ${model} is not in the live catalogue.`); continue; }
        const answer = await call(['generate', 'cost', model, ...args, ...spec.requires.flatMap(name => flags[name] || []), ...(spec.kind === 'video' ? ['--duration', '5'] : [])]);
        const credits = answer.credits_exact ?? answer.credits;
        if (Number.isFinite(credits)) console.log(`${need}: ${model}, ${credits} credits`); else problems.push(`${need}: ${model} gave no price (${answer.failed || 'no number'}).`);
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`media-models: every listed model is live and priced. Reviewed ${table.reviewed}, ${Math.max(0, days)} days ago.`);
