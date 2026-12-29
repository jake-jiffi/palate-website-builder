// The starter's own way of reading and saying opening hours, so a command and a page can't disagree.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const live = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** The starter: beside the plugin's scripts, or packed into a site's own copy. */
export const starter = [path.join(live, '../template'), path.join(live, '../../templates/live-astro-project')].find(at => fs.existsSync(at));
export const { DAYS, week, shutDays, daysIn, sayDays, clock, list, sentence, opens, closes, special, dialled, today } = starter ? await import(pathToFileURL(path.join(starter, 'src/launch/hours.mjs')).href) : {};
export const readsShut = project => { try { return /by appointment/.test(fs.readFileSync(path.join(project, 'src/launch/hours.mjs'), 'utf8')); } catch { return false; } }; // a site made by an earlier Palate can't read 'Su closed', and calls every day without times closed
