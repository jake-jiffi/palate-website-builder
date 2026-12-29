// The proper way in for something new: a colour or a size the owner really wants goes into the
// system by name, is checked for legibility, and then shows in the style guide by itself.
import fs from 'node:fs';
import path from 'node:path';
import { fail, confined } from '../project.mjs';
import { SYSTEM, readSystem, nearestColour, nearestSize } from './tokens.mjs';
import { parseColour, contrast, toHex, pixels, spoken, hueWord } from './values.mjs';
import { declarations } from './css.mjs';

export function addToSystem(project, input) {
  const system = readSystem(project), file = path.join(project, SYSTEM);
  if (!fs.existsSync(file)) fail('This site has no style guide yet. Choose and codify a direction first.');
  const slug = String(input.name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) fail('Give the new colour or size a "name", in the owner\'s words.');
  const colour = input.colour === undefined ? null : parseColour(input.colour), px = input.size === undefined ? null : pixels(input.size);
  if (!colour && !px) fail('Say what to add: {"name":"Red","colour":"#c8102e"} or {"name":"Poster","size":"clamp(4rem, 12vw, 9rem)"}. A value used in one place only adds "once":"<why>".');
  if (input.once !== undefined && (typeof input.once !== 'string' || !input.once.trim())) fail('"once" is the reason this value appears in one place only.');
  if (!input.once) {
    const near = colour ? nearestColour(system, colour) : nearestSize(system, px);
    if (near && (colour ? near.distance < 0.03 : near.ratio < 0.04)) { const style = !colour && [...system.classes].find(name => name.startsWith('heading-style-') && new RegExp(`\\.${name}(?![\\w-])[^{]*\\{[^}]*var\\(\\s*${near.token.name}\\s*\\)`).test(system.text)); return { ok: false, say: [`You already have ${near.name}, which is almost the same, so that's the one to use.`], use: `var(${near.token.name})`, ...(style && { class: style, next: `On a heading, use class="${style}". A heading's size never goes in page styles.` }) }; }
  }
  const siblings = system.of(colour ? 'colour' : 'size').filter(token => !token.file.startsWith('src/motion/') && !token.name.startsWith('--once-') && !token.alias);
  const count = {}; for (const token of siblings) { const prefix = /^--(?:colou?r-|clr-|text-size-|font-size-|size-|text-)/.exec(token.name)?.[0] || '--'; count[prefix] = (count[prefix] || 0) + 1; }
  const usual = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0], prefix = input.once ? '--once-' : usual || (colour ? '--color-' : '--text-size-'), name = `${prefix}${slug}`;
  if (system.tokens.has(name)) fail(`${spoken(name)} is already in the style guide with a different value (${system.tokens.get(name).value}). Pick another name, or change that one everywhere by editing it in ${SYSTEM}.`);
  // A long system is split into files: a new colour goes in the one that holds the others.
  const home = siblings.at(-1)?.file || SYSTEM, target = confined(project, home), text = fs.readFileSync(target, 'utf8'), last = declarations(text).filter(item => item.selector === ':root' && (siblings.some(token => token.file === home && token.name === item.property && token.line === item.line))).at(-1);
  const root = /:root\s*\{/.exec(text), line = `${name}: ${String(colour ? input.colour : input.size).trim()};${input.once ? ` /* once: ${input.once.replace(/\*\//g, '').trim()} */` : ''}`;
  let next;
  if (last) { const at = text[last.end] === ';' ? last.end + 1 : last.end; next = `${text.slice(0, at)}${text[last.end] === ';' ? '' : ';'}\n  ${line}${text.slice(at)}`; }
  else if (root) next = `${text.slice(0, root.index + root[0].length)}\n  ${line}${text.slice(root.index + root[0].length)}`;
  else { const imports = [...text.matchAll(/^[^\S\n]*@(?:import|charset|layer)[^;{]*;[^\n]*\n?/gm)].at(-1), at = imports ? imports.index + imports[0].length : 0; next = `${text.slice(0, at)}:root {\n  ${line}\n}\n${text.slice(at)}`; }
  fs.writeFileSync(target, next);
  const result = { ok: true, added: name, use: `var(${name})`, next: `Use var(${name}). To change every button, change it where ${SYSTEM} styles .button. It is already in the style guide.` };
  if (!colour) return { ...result, say: [`${spoken(name)} is now one of your site's sizes.`] };
  const others = system.of('colour').filter(token => token.colour.alpha === 1).map(token => ({ token, ratio: contrast(token.colour, colour) })).sort((a, b) => b.ratio - a.ratio);
  const ground = pageGround(system), onPage = ground && contrast(ground, colour), best = others[0], label = others.filter(item => item.ratio >= 4.5)[0];
  result.legibility = { wordsOnIt: label ? `var(${label.token.name})` : null, wordsOnItRatio: best ? Number(best.ratio.toFixed(2)) : null, asWordsOnThePage: onPage ? Number(onPage.toFixed(2)) : null };
  result.say = [`${spoken(name)} is now one of your colours, and it's in your style guide.`];
  if (!label) result.say.push(`No colour you have is easy to read on top of it. A ${best && best.token.colour.L > colour.L ? 'darker' : 'lighter'} ${hueWord(colour)} would fix that: ${legible(best?.token.colour, colour)} is the closest that works.`);
  if (onPage && onPage < 4.5) result.say.push('Keep it for buttons and larger shapes: small words in it would be hard to read on your background.');
  return result;
}
function pageGround(system) {
  const body = declarations(system.text).filter(item => /(?:^|,)\s*(?:body|html|:root)\s*(?:,|$)/.test(item.selector) && /^background(?:-color)?$/.test(item.property)).at(-1);
  const name = /var\(\s*(--[\w-]+)/.exec(body?.value || '')?.[1];
  return system.tokens.get(name)?.colour || parseColour(body?.value || '') || system.of('colour').find(token => /background|\bbg\b|paper|canvas|surface/.test(token.name))?.colour || null;
}
function legible(against, colour) { if (!against) return toHex(colour); const down = against.L > colour.L; for (let step = 0; step < 60; step++) { const next = { ...colour, L: colour.L + (down ? -1 : 1) * step / 100 }; if (contrast(next, against) >= 4.5) return toHex(next); } return toHex(colour); }
