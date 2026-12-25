// The starter's own way of reading and saying opening hours, so a command and a page can't disagree.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const live = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** The starter: beside the plugin's scripts, or packed into a site's own copy. */
export const starter = [path.join(live, '../template'), path.join(live, '../../templates/live-astro-project')].find(at => fs.existsSync(at));
export const { DAYS, week, daysIn, sayDays, clock, list, sentence, opens, closes, special, dialled, today } = starter ? await import(pathToFileURL(path.join(starter, 'src/launch/hours.mjs')).href) : {};
