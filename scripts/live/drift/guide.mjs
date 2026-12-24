// The style guide's own upkeep. A part that is on a page but not in the guide is added to it from
// where it is really used, and `summary` says what the site is made of to whoever adds to it next.
import fs from 'node:fs';
import path from 'node:path';
import { confined, listFiles } from '../project.mjs';
import { attribute, inside } from './parse.mjs';
import { declarations } from './css.mjs';
import { words, isPage, routeOf } from './source.mjs';
import { readBuilt } from './built.mjs';

export const GUIDE = 'src/style-guide/index.astro';
/** A selector for a part's outermost element, from its own markup. */
export function partSelector(doc, docs, graph, file, depth = 0) {
  const skip = new Set(['script', 'style', 'meta', 'link', 'title', 'template', 'noscript']);
  const seen = element => element && !skip.has(element.name.toLowerCase());
  for (const element of doc?.elements || []) {
    if (!seen(element) || element.name === '' || element.name === 'Fragment' || element.name === 'slot') continue;
    if (/^[A-Z]/.test(element.name)) { // a part made of other parts is found by the first of them
      const target = depth < 6 && doc.elements && [...(graph.edges.get(file) || [])].find(name => name.split('/').at(-1).replace(/\.\w+$/, '') === element.name.split('.')[0]);
      const inner = target && partSelector(docs.get(target), docs, graph, target, depth + 1); if (inner) return inner; continue;
    }
    const classes = String(attribute(element, 'class') || '').split(/\s+/).filter(name => /^[A-Za-z_][\w-]*$/.test(name));
    const list = element.attributes.find(attr => attr.name === 'class:list')?.tokens || [];
    if (!classes.length && list[1]?.type === 'string' && /^[A-Za-z_][\w-]*$/.test(list[1].value)) classes.push(list[1].value);
    const id = attribute(element, 'id'), mark = element.attributes.find(attr => /^data-[a-z-]+$/.test(attr.name))?.name;
    if (classes.length) return `${element.name}.${classes.join('.')}`;
    if (typeof id === 'string' && /^[A-Za-z][\w-]*$/.test(id)) return `#${id}`;
    if (mark) return `${element.name}[${mark}]`;
    return element.name;
  }
  return null;
}
/** A real address for a page made from a pattern, such as /news/[slug]/, from the last build. */
function builtRoute(project, routes) {
  const root = path.join(project, 'dist'), pages = listFiles(root).filter(file => file.endsWith('/index.html')).map(file => `/${file.replace(/index\.html$/, '')}`);
  for (const route of routes.filter(name => name.includes('['))) { const match = new RegExp(`^${route.split('/').map(part => /^\[\.\.\./.test(part) ? '.+' : part.includes('[') ? '[^/]+' : part.replace(/[.*+?^${}()|\\]/g, '\\$&')).join('/')}$`), hit = pages.find(page => match.test(page)); if (hit) return hit; }
  return null;
}
/** Adds the parts named in `findings` to the guide, creating the guide if the site has none. */
export function addToGuide(project, findings, source) {
  if (!findings.length) return [];
  const target = confined(project, GUIDE), added = [];
  let text = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  if (text === null) {
    const layout = source.texts.has('src/layouts/BaseLayout.astro');
    text = `---\n// The site's own style guide, shown only in the local preview. Parts are added here first, then used.\n${layout ? "import BaseLayout from '../layouts/BaseLayout.astro';\n" : ''}import SystemSpecimen from '../../palate-preview/SystemSpecimen.astro';\n---\n${layout ? '<BaseLayout title="Style guide">\n' : ''}<SystemSpecimen>\n</SystemSpecimen>\n${layout ? '</BaseLayout>\n' : ''}`;
  }
  const lines = [];
  for (const item of findings) {
    const on = item.on.find(route => !/\[|^\/(?:404|500)\//.test(route)) || builtRoute(project, item.on), find = partSelector(source.docs.get(item.file), source.docs, source.graph, item.file);
    if (!on || !find) continue;
    lines.push(`    <InUse part="${item.file.replace(/^src\/(?:components\/)?/, '').replace(/\.\w+$/, '')}" on="${on}" find="${find}" />`); added.push(item);
  }
  if (!lines.length) return [];
  const block = `${lines.join('\n')}\n`;
  if (/<\/SystemSpecimen>/.test(text)) text = text.replace(/[^\S\n]*<\/SystemSpecimen>/, close => `${block}${close}`);
  else if (/<SystemSpecimen\s*\/>/.test(text)) text = text.replace(/<SystemSpecimen\s*\/>/, `<SystemSpecimen>\n${block}</SystemSpecimen>`);
  else return [];
  if (!/import InUse\b/.test(text)) text = text.replace(/^---[^\S\n]*\n/, "---\nimport InUse from '../../palate-preview/InUse.astro';\n");
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text);
  return added;
}
/** Brings a site made before this version the guide it needs. The guide is local preview only. */
export function refreshGuideFiles(project, template) {
  const written = [];
  if (fs.existsSync(path.join(project, 'palate-preview/InUse.astro')) || !fs.existsSync(path.join(project, 'palate-preview'))) return written;
  for (const name of ['InUse.astro', 'SystemSpecimen.astro', 'style-guide.astro', 'guide-client.js']) { const from = path.join(template, 'palate-preview', name); if (fs.existsSync(from)) { fs.copyFileSync(from, confined(project, `palate-preview/${name}`)); written.push(name); } }
  return written;
}

/** Entries in the guide whose part has since been renamed, moved to another page or removed. */
export function guideFindings(project, source) {
  const out = [], byPart = new Map(source.inventory.flatMap(item => [[item.name, item], [item.file.replace(/^src\/(?:components\/)?/, '').replace(/\.\w+$/, ''), item]]));
  for (const [file, doc] of source.docs) if (file.startsWith('src/style-guide/')) for (const element of doc.elements) {
    if (element.name !== 'InUse') continue;
    const name = attribute(element, 'part'), item = byPart.get(name), text = source.texts.get(file), edits = [];
    const change = (attr, value) => { const at = element.attributes.find(entry => entry.name === attr); if (at?.valueStart !== undefined && value && at.value !== value) edits.push({ file, start: at.valueStart, end: at.valueStart + at.value.length, text: value }); };
    if (!item) { let end = element.end; if (text[end] === '\n') end++; const start = text.lastIndexOf('\n', element.start) + 1; edits.push({ file, start: /^\s*$/.test(text.slice(start, element.start)) ? start : element.start, end, text: '' }); }
    else {
      const on = attribute(element, 'on'), fits = item.on.some(route => route === on || (route.includes('[') && on.startsWith(route.slice(0, route.indexOf('[')))));
      if (!fits) change('on', item.on.find(route => !/\[|^\/(?:404|500)\//.test(route)) || builtRoute(project, item.on));
      change('find', partSelector(source.docs.get(item.file), source.docs, source.graph, item.file));
    }
    if (edits.length) out.push({ rule: 'guide-behind', file, line: 0, name, quiet: true, say: `The style guide still shows an old version of the "${words(String(name))}" part.`, todo: `Bring ${name} up to date in ${file}: system fix does it.`, edits });
  }
  return out;
}

/** What the pages have in common, measured from the built site and said in a sentence each. These are
 * the habits nobody writes down, and the ones a page added later breaks without noticing. */
export function family(pages, system, plain) {
  const real = pages.filter(page => !page.noindex && !page.error && !page.redirect && !/^\/(?:privacy|terms|legal|cookies?)/.test(page.route)); if (real.length < 3) return [];
  const out = [], most = (count, share = 0.6) => count >= Math.max(2, Math.ceil(real.length * share)), classes = element => String(attribute(element, 'class') || '').split(/\s+/).filter(Boolean);
  const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const sections = page => { let top = page.main.filter(element => element.parent?.name === 'main' && !/^(?:script|style|template)$/.test(element.name)); while (top.length === 1) { const inner = page.main.filter(element => element.parent === top[0] && !/^(?:script|style|template|svg)$/.test(element.name)); if (inner.length < 2 || !inner.some(element => /^(?:section|div|article)$/.test(element.name))) break; top = inner; } return top; };
  const text = page => plain(page.main.filter(element => element.name === 'main').map(element => page.html.slice(element.openEnd, element.end).replace(/<(script|style|svg|blockquote|form|table)\b[\s\S]*?<\/\1>/g, ' ')).join(' '));

  // The section pages open or close with. A page that ends another way looks like somebody else's.
  for (const [where, at] of [['closes', -1], ['opens', 0]]) {
    const seen = new Map(); for (const page of real) { const element = sections(page).at(at); for (const name of new Set(element ? classes(element) : [])) if (!/^(?:padding|container|background-color|text-|heading-style|astro-)/.test(name)) seen.set(name, [...(seen.get(name) || []), page.route]); }
    const [name, on] = [...seen].sort((a, b) => b[1].length - a[1].length)[0] || []; if (on && most(on.length)) out.push(`${on.length} of ${real.length} pages ${where === 'closes' ? 'close' : 'open'} with the same section (.${name}). The new page does too.`);
  }
  // Which colours are used as the ground of a whole section, and which are only ever accents.
  const grounds = new Map(), centred = new Set();
  for (const page of real) {
    const rules = page.styles.flatMap(css => declarations(css)).filter(item => /^background(?:-color)?$|^text-align$/.test(item.property));
    const says = (element, property) => { const own = classes(element); return rules.filter(item => property.test(item.property) && item.selector.split(',').some(part => { const last = part.trim().split(/[\s>+~]+/).at(-1) || '', wanted = [...last.matchAll(/\.([\w-]+)/g)].map(match => match[1]); return wanted.length && !/:/.test(last.replace(/\[[^\]]*\]/g, '')) && wanted.every(name => own.includes(name)); })).at(-1)?.value; };
    for (const section of sections(page)) { const token = /var\(\s*(--[\w-]+)/.exec(says(section, /^background/) || '')?.[1]; let name = token; for (let i = 0; i < 6 && system.tokens.get(name)?.alias; i++) name = system.tokens.get(name).alias; if (name) grounds.set(name, (grounds.get(name) || new Set()).add(page.route)); }
    if (page.main.filter(element => /^h[12]$/.test(element.name)).some(heading => { for (let at = heading; at && at.name !== 'main'; at = at.parent) { const value = says(at, /^text-align$/) || /text-align:\s*([\w-]+)/.exec(String(attribute(at, 'style') || ''))?.[1]; if (value) return /center/.test(value); } return false; })) centred.add(page.route);
  }
  if (grounds.size >= 2) { const used = [...grounds.keys()], accents = system.of('colour').filter(token => !token.alias && !used.includes(token.name) && !token.name.startsWith('--once-') && Math.hypot(token.colour.a, token.colour.b) > 0.06).map(token => token.name); out.push(`Whole sections stand on ${list(used)}.${accents.length ? ` ${list(accents.slice(0, 8))} ${accents.length === 1 ? 'is' : 'are'} for details, not the ground of a section.` : ''}`); }
  if (!centred.size) out.push('Headings are set to the left on every page. None is centred.'); else out.push(most(centred.size, 0.8) ? 'Headings are centred.' : `Headings are set to the left on ${real.length - centred.size} of ${real.length} pages.`);
  // Who is speaking, and how relaxed they are about it.
  const words = real.map(text).join(' '), times = pattern => (words.match(pattern) || []).length, me = times(/\b(?:I|I[’']\w+|my|me)\b/g), we = times(/\b(?:we|we[’']\w+|our|us)\b/gi), short = times(/\b\w+[’'](?:s|re|ve|ll|d|t|m)\b/g), long = times(/\b(?:do not|does not|it is|is not|cannot|you will|you are|they are|we are)\b/gi);
  out.push(`${me > we * 1.5 && me > 4 ? 'The site speaks as one person: "I".' : we > me * 1.5 && we > 4 ? 'The site speaks as "we".' : me + we <= 4 ? 'The site talks about the business by name, not as "I" or "we".' : 'The site mixes "I" and "we"; follow the closest page.'}${short > long * 3 && short > 5 ? ' It uses contractions.' : long > short ? ' It avoids contractions.' : ''} Writing the owner pastes in keeps every fact and every point, and takes on this voice: who is speaking, the contractions, how it refers to people and animals. Tell them, and offer their own wording back, but do not hold the page or post back for it. Quotes, reviews and legal text stay word for word.`);
  // Drawings or photographs.
  let photos = 0, drawings = 0; for (const page of real) for (const element of page.main) { if (element.name === 'img' || element.name === 'picture') { if (/\.svg(?:$|\?)|^data:image\/svg/.test(String(attribute(element, 'src') || ''))) drawings++; else if (element.name === 'img') photos++; } else if (element.name === 'svg' && !inside(element, 'a') && !inside(element, 'button')) drawings++; }
  if (!photos && drawings >= 3) out.push('Everything here is drawn and there are no photographs. A photo of a thing or a place is redrawn from the photo as a new drawing, with the same outlines, shading and colours as the ones beside it, and the owner is told and offered the photo instead. Where the photo itself matters (a person, a finished job), it has to be sharp, and gets a frame or a setting this site already uses. A soft, dark or crooked photo is never pasted in, cut out or not.');
  else if (photos >= 3) out.push('Pictures here are photographs. Match a new one to its neighbours in shape, light and crop.');
  // Where things for sale are listed.
  const priced = real.filter(page => new Set(text(page).match(/[$£€]\s?\d[\d,.]*/g) || []).size >= 2 || /<table[\s\S]*?[$£€]\s?\d/.test(page.html)).map(page => page.route);
  if (priced.length) out.push(`Prices are listed on ${list(priced.slice(0, 3))}${priced.length > 3 ? ' and others' : ''}. Something new to buy or book is added there too, not only on its own page.`);
  return out;
}

const props = (doc, text) => { const block = doc.frontmatter && /(?:interface|type)\s+Props\s*=?\s*\{([^}]*)\}/.exec(text.slice(doc.frontmatter.start, doc.frontmatter.end))?.[1]; return block ? block.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').split(/[;\n]/).map(line => line.trim()).filter(Boolean).join('; ').slice(0, 240) : null; };
export function summary(project, source, built) {
  const { system, texts, docs } = source, of = kind => system.of(kind).filter(token => !token.name.startsWith('--once-')).map(token => `${token.name}: ${token.raw}`);
  const plain = value => value.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&(?:nbsp|#160);/g, ' ').replace(/&(?:#39|rsquo|apos);/g, '’').replace(/\s+/g, ' ').trim();
  const pages = built ? readBuilt(project).pages.filter(page => !page.redirect && !page.error) : [];
  const sample = (page, names) => page.main.filter(element => names.test(element.name)).map(element => plain(page.html.slice(element.openEnd, element.end))).filter(Boolean);
  const moving = {}; for (const [file, doc] of docs) for (const element of doc.elements) { const kind = attribute(element, 'data-motion'); if (typeof kind === 'string' && kind && !file.startsWith('src/motion/')) moving[kind] = (moving[kind] || 0) + 1; }
  // Older sites move by their own keyframes and scripts, not by the motion library's names.
  const site = [...texts].filter(([file]) => !/^src\/(?:motion|launch|style-guide)\//.test(file));
  const drawn = site.flatMap(([file, text]) => [...text.matchAll(/@keyframes\s+([\w-]+)/g)].map(match => `${match[1]} (${file})`)), scripted = site.filter(([file, text]) => !file.endsWith('.css') && /IntersectionObserver|\.animate\(|gsap|requestAnimationFrame/.test(text)).map(([file]) => file);
  // How full each page is, and what only it has. A page added later is usually given away by being
  // thinner than the rest and by having no idea of its own, long before a colour is wrong.
  const shapeOf = route => {
    const page = pages.find(item => item.route === route); if (!page) return {};
    const words = plain(page.main.filter(element => element.name === 'main').map(element => page.html.slice(element.openEnd, element.end).replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, ' ')).join(' ')).split(' ').length;
    return { sections: page.main.filter(element => element.parent?.name === 'main' && !/^(?:script|style|template)$/.test(element.name)).length, words, answersTouch: page.main.some(element => /^(?:button|input|select|textarea|details|dialog)$/.test(element.name)) };
  };
  const everywhere = new Map(source.inventory.map(item => [item.file, item.on]));
  const real = pages.filter(page => !page.noindex && !/^\/(?:privacy|terms|legal|cookies?)/.test(page.route)).map(page => shapeOf(page.route)), middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  let voice = null; try { voice = fs.readFileSync(path.join(project, '.palate/brain/voice.md'), 'utf8').slice(0, 1500); } catch { /* the pages speak for themselves */ }
  return {
    ok: true,
    use: 'Build from these. Keep to everyPage, whatever the request: a site somebody else likes changes what is said first and how much air there is, not these. Match the page closest to the one you are adding: its parts, its motion and the way it talks. Add anything new to the system and the style guide first.',
    aNewPage: `${real.length ? `Make it as full as the others: about ${middle(real.map(item => item.sections))} sections and ${middle(real.map(item => item.words))} words here. ` : ''}Each page below has something only it has ("own"): a scene, a tool, a picture that tells its story. Give the new one its own too, drawn or built to the same finish, and not a row of parts borrowed from elsewhere. State each fact once. Fill it with what this business really does, from the site and the owner, never with invented facts or the same point again. It has always been here as far as a visitor knows, so nothing on it says "now" or "new" unless the owner did.`,
    beforeYouFinish: ['Look at it one screen at a time in an ordinary window, on a computer and a phone, beside two of the others. A picture of the whole page at once can lie.', 'Look closely at every drawing and picture: no edge lost against a ground of the same colour, nothing cut off by the menu, nothing cutting across a face, nothing floating that should be standing on something. A thing repeated in a row varies the way it does elsewhere here. A character or thing from another page is drawn exactly as it is there. A section shared with other pages is used whole, with every line it has there.', 'Then get a second opinion, because the person who made a page is the last to see what is wrong with it. Give a fresh agent the pictures of this page and of three others, unnamed and in no order, and ask only: one of these was added later, which one, and what gives it away? If it names this page, fix what gives it away and ask a new agent, twice at most. Leave the other pages as they are. Skip this for a change of words or one colour.'],
    everyPage: family(pages, system, plain),
    colours: of('colour'), sizes: of('size'), otherType: ['line', 'tracking', 'weight', 'family'].flatMap(of), motion: { tokens: [...system.tokens.keys()].filter(name => name.startsWith('--motion-')), inUse: moving, animations: drawn.slice(0, 24), scripts: scripted.slice(0, 12) },
    classes: [...system.classes].filter(name => /^(?:padding|container|heading-style|text-|background-color|button)/.test(name)),
    parts: source.inventory.map(item => ({ part: words(item.name), file: item.file, props: props(docs.get(item.file) || {}, texts.get(item.file) || ''), on: item.on })),
    pages: [...texts.keys()].filter(isPage).map(file => ({ file, route: routeOf(file), ...shapeOf(routeOf(file)), own: [...(source.graph.reach([file]))].filter(name => (everywhere.get(name) || []).length === 1).map(name => name.split('/').at(-1).replace(/\.\w+$/, '')), parts: [...(source.graph.edges.get(file) || [])].filter(name => /\.astro$/.test(name)).map(name => name.split('/').at(-1).replace('.astro', '')) })),
    voice: { notes: voice, headings: pages.flatMap(page => sample(page, /^h[12]$/)).slice(0, 14), opening: pages.map(page => sample(page, /^p$/)[0]).filter(Boolean).slice(0, 4), actions: [...new Set(pages.flatMap(page => page.elements.filter(element => /button/.test(String(attribute(element, 'class') || '')) || element.name === 'button').map(element => plain(page.html.slice(element.openEnd, element.end)))))].filter(text => text && text.length < 40).slice(0, 10) },
  };
}
