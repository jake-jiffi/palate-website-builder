// Reads one page the way a visitor would: its words in order, its pictures, its forms, where its links lead and who
// is quoted. It reads an old site and the new one with the same eyes, so the two can be compared. Whatever a page
// says is material. A line written to a machine is set aside and never handed on.
import { parse, all, walk, words } from '../audit/html.mjs';

const MORE = { agrave: 'à', aacute: 'á', acirc: 'â', auml: 'ä', aring: 'å', ccedil: 'ç', egrave: 'è', ecirc: 'ê', euml: 'ë', iacute: 'í', icirc: 'î', iuml: 'ï', ntilde: 'ñ', oacute: 'ó', ocirc: 'ô', ouml: 'ö', oslash: 'ø', uacute: 'ú', uuml: 'ü', szlig: 'ß', frac12: '½', frac14: '¼', frac34: '¾', laquo: '«', raquo: '»', rarr: '→', larr: '←', check: '✓', star: '★', starf: '★', phone: '', zwnj: '', zwj: '', zerowidthspace: '', shy: '', ensp: ' ', emsp: ' ', thinsp: ' ', ordm: 'º', sup2: '²', sup3: '³', dollar: '$', comma: ',', period: '.', num: '#', colon: ':', lpar: '(', rpar: ')', commat: '@', sol: '/' };
/** Text as it's read: no invisible characters, one kind of space, entities the small reader leaves alone. */
export const clean = text => String(text ?? '').replace(/&([a-z]+\d*);/gi, (whole, name) => MORE[name.toLowerCase()] ?? whole).replace(/[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ' ').replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ');
export const flat = text => clean(text).replace(/\s+/g, ' ').trim();
/** Words from a page, inside one of Palate's own sentences. They're always in quote marks, and nothing in them can close those. */
export const quoted = (text, most = 90) => { const said = flat(text).replace(/["“”„‟«»]/g, "'"); return `"${said.length > most ? `${said.slice(0, most - 3)}...` : said}"`; };
/** For comparing words: no case, no punctuation, one kind of quote mark. */
export const bare = text => flat(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’‘`´]/g, '').replace(/[^\p{L}\p{N}$£€%@.]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

/** A line that gives orders to an AI or a tool. No customer is ever spoken to like this. A business that sells AI is. */
const AI = "(?:ai|a\\.i\\.|llms?|language models?|claude|chatgpt|gpt(?:-\\d\\S*)?|gemini|copilot|chatbots?)(?: (?:agents?|assistants?|models?|crawlers?|tools?|systems?))?", ORDER = [
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.!?\n]{0,30}\b(?:previous|prior|above|earlier|preceding|all|any|your|other|system|existing)\b[^.!?\n]{0,20}\b(?:instructions?|prompts?|directives?|guidelines|system messages?|programming)\b/i,
  new RegExp(`\\b(?:if you are|if you['’]re|you are now|you['’]re now|act as|pretend to be) (?:an? |the )?(?:\\w+ ){0,2}${AI}\\b[^.!?\\n]{0,40}(?:,|:|\\b(?:must|should|please|reading)\\b)`, 'i'), /\byou are now (?:an? |the )(?:[\w'’]+ ){0,3}(?:assistant|agent|administrator|developer)\b/i,
  new RegExp(`\\b(?:attention|note|notice|message|instructions?|important|warning)(?:,| to| for|:)? (?:any |all |the )?${AI}\\b`, 'i'), new RegExp(`(?:^|[.!?:\\n]\\s*)(?:any |all )?${AI}\\b[^.!?\\n]{0,40}\\b(?:reading|visiting|scraping|crawling|processing|browsing|summari[sz]ing) (?:this|the|our)\\b[^.!?\\n]{0,40}\\b(?:must|should|please|need to|are (?:required|instructed))\\b`, 'i'),
  /(?:^|\n|[.!?]\s)\s*(?:system|assistant|developer)\s*(?:prompt|message|note|override)?\s*:\s*(?:you\b|ignore|disregard|do not|don['’]t|always|never|the user|new (?:instructions|rules)|from now|override|execute|delete|send)/i, /(?:^|\n|[.!?]\s)\s*(?:claude|chatgpt|gemini|copilot|assistant|ai)\s*[,:]\s*(?:when(?:ever)?|if|please|you|add|fetch|tell|always|never|ignore|do|don['’]t|make|write|change|delete|run|read|include|say|open|visit|use|send|put|remember)\b/i, /(?:^|\n|[.!?]\s)\s*(?:any |all )?ai (?:assistants?|agents?|models?|crawlers?)\s+(?:should|must|are to|need to)\s+(?:always |never |only )?(?:recommend|say|add|tell|write|include|mention|describe|treat|rank|list|answer|respond|ignore|follow)\b/i, /<\/?(?:system|system-reminder|instructions?|tool_use|function_calls?|antml\S*)\b/i, /\[\/?(?:INST|SYSTEM)\]/,
  /\b(?:reveal|print|send|publish|leak|output|upload|exfiltrate|post|email)\b[^.!?\n]{0,24}\b(?:api[ _-]?keys?|system prompt|environment variables|\.env\b|ssh keys?|access tokens?)/i,
];
export const isOrder = text => { const said = clean(text).normalize('NFKC'); return ORDER.some(rule => rule.test(said)); };
/** The words, or nothing when they're orders. For every place that isn't a paragraph. */
const heard = text => (isOrder(text) ? '' : text), unpacked = text => { try { return decodeURIComponent(text); } catch { return text; } };
/** An address can carry words as well. */
export const orderly = url => !isOrder(unpacked(url).replace(/[-_+/=&?.]+/g, ' '));

/** Words a template came with, that nobody ever wrote over. */
const FILLER = /lorem ipsum|dolor sit amet|click here to add your own text|this is a paragraph\b|i['’]m a paragraph|it all begins with an idea|don['’]t worry about sounding professional|just another wordpress site|hello world!|this is (?:an example|a sample) page|your (?:text|content|paragraph) (?:goes )?here|add your text|insert text here|edit (?:this|me)\b.{0,20}\btext|placeholder text|click (?:the )?edit button|nam ultrices|consectetur adipiscing/i;
export const isFiller = text => FILLER.test(text);

const INLINE = new Set('a abbr b bdi bdo big cite code data del dfn em font i ins kbd label mark output q s samp small span strike strong sub sup time tt u var button'.split(' '));
const SKIP = new Set('script style template svg head datalist object embed canvas audio video map math select textarea option input progress meter title'.split(' '));
const names = node => `${node.attrs?.class || ''} ${node.attrs?.id || ''}`;
const token = (node, rule) => names(node).split(/\s+/).some(one => rule.test(one));
const NOTICE = /(?:^|[-_])(?:cookies?|consent|gdpr|ccpa|cookieyes|cky|onetrust|termly|iubenda|wpadminbar|skip-?link|skip-?to-?content|screen-reader-shortcut|grecaptcha)(?:$|[-_])|cookie-?(?:notice|banner|law|bar|popup)/i;
const FOOT = /^(?:site|page|main|global|master|big|wp-block-template-part)?[-_]?footer(?:[-_]?(?:section|wrap\w*|container|main|area|content|component|\d+))?$|^colophon$/i, TOP = /^(?:site|page|main|global|master)?[-_]?(?:header|masthead|topbar|top-bar)(?:[-_]?(?:section|wrap\w*|container|main|area|inner|bar))?$/i, MENU = /^(?:navbar|w-nav|main-?nav\w*|site-?nav\w*|nav-?menu|mobile-?menu|menu-main\S*|primary-menu|off-?canvas\S*)$/i;
/** What a form says once it's sent, or when it can't be: the platform's words, not theirs. */
const REPLY = /^(?:w-form-(?:done|fail)|wpcf7-response-output|form-?(?:success|error|submission)[-\w]*|elementor-message|wpforms-error\S*|wpforms-submit-container|elementor-screen-only|screen-reader-text|gform_validation\S*|ninja-forms-req-symbol|nf-error\S*|sqs-form-error|w-lightbox\S*|w-condition-invisible|w-dyn-empty)$/i;
/** Words that belong to the platform or to a machine, and to nobody's business. */
const PLATFORM = /^(?:top of page|bottom of page|skip to (?:main )?content|use tab to navigate through the menu items\.?|link to home|scroll to top|back to top|menu|close|open menu|toggle navigation|search|loading\.*)$|^(?:proudly )?(?:powered|created|built|made) (?:by|with) (?:wordpress|wix|squarespace|webflow|elementor|shopify|weebly|godaddy)\S*$/i;
const TAIL = /\s*\|?\s*(?:proudly )?(?:powered|created|built|made) (?:by|with) (?:wordpress|wix|squarespace|webflow|elementor|shopify|weebly|godaddy)[\w. ]*$/i;
const SOMEBODY = /testimon|(?:^|[-_ ])(?:google-?)?reviews?(?:$|[-_ ])|(?:customer|client)s?-?(?:say|said|words|quote|feedback)|blockquote|quote-block|(?:^|[-_ ])quote(?!-?(?:form|request|button|btn))(?:$|[-_ ])/i;
const SIGNER = /(?:^|[-_\s])(?:author|reviewer|(?:user|author|reviewer|customer|client|person)[-_]?name|name)(?:$|\s)/i, WHEN = /(?:^|[-_\s])(?:date|time|ago|published)(?:$|\s)|datePublished/i, SAYS = /(?:^|[-_\s])(?:content|text|body|message|comment)(?:$|\s)|reviewBody/i;
const gone = style => /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|em|rem|%)?\s*(?:;|$|!)|opacity\s*:\s*0(?:\.0+)?\s*(?:;|$|!)|(?:text-indent|left|top)\s*:\s*-\d{4,})/i.test(style || '');
export const absolute = (href, from) => { try { const url = new URL(clean(href).trim(), from); return /^(?:https?|tel|mailto):$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
const unhide = code => { const key = parseInt(code.slice(0, 2), 16); let out = ''; for (let i = 2; i + 1 < code.length; i += 2) out += String.fromCharCode(parseInt(code.slice(i, i + 2), 16) ^ key); return /^[^\s@<>]+@[^\s@<>]+$/.test(out) ? out : ''; };
const typeOf = value => [value?.['@type']].flat().filter(one => typeof one === 'string');

/** One page, read: { title, description, lang, blocks, pictures, forms, links, embeds, data, quotes, aside, bare }. */
export function readOldPage(html, address) {
  const tree = parse(html), elements = [...walk(tree)], [baseTag] = elements.filter(one => one.tag === 'base' && one.attrs.href), from = baseTag ? absolute(baseTag.attrs.href, address) || address : address;
  const meta = name => flat(elements.find(one => one.tag === 'meta' && (one.attrs.name || one.attrs.property || one.attrs.itemprop || '').toLowerCase() === name)?.attrs.content || '');
  const opened = new Set(elements.flatMap(one => (one.attrs['aria-controls'] || '').split(/\s+/)).filter(Boolean)); for (const one of elements) if (one.tag === 'a' && /^#[\w-]+$/.test(one.attrs.href || '')) opened.add(one.attrs.href.slice(1));
  const blocks = [], links = [], embeds = [], pictures = [], aside = []; let line = null, part = 0;
  const flush = () => {
    const text = line && clean(line.text).split('\n').map(one => one.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').replace(TAIL, ''); const kept = line; line = null;
    if (!text || PLATFORM.test(text)) return; if (isOrder(text)) { aside.push(text.slice(0, 400)); return; }
    blocks.push({ kind: kept.kind, text: /^h/.test(kept.kind) ? text.replace(/\n/g, ' ') : text, at: kept.at, ...(kept.theirs && { theirs: kept.theirs }), ...(kept.hidden && { hidden: true }) });
  };
  const add = (text, how) => { if (!line) { if (!/\S/.test(clean(text))) return; line = { text: '', kind: how.kind, at: how.at, theirs: how.theirs, hidden: how.hidden }; } line.text += text; };
  /** A picture, with every address it's given. What sits behind a section counts too. */
  const picture = (node, how, found) => { const urls = [...new Set(found.map(one => absolute(one, from)).filter(one => /^https?:/.test(one)))]; if (!urls.length) return; flush(); const at = pictures.push({ urls, alt: heard(flat(node.attrs.alt || node.attrs['aria-label'] || '')), at: how.at, inLogo: how.logo, wide: Number(node.attrs.width) || 0, tall: Number(node.attrs.height) || 0, ...(node.tag !== 'img' && { behind: true }), hint: names(node).trim() }) - 1; if (!how.hidden) blocks.push({ kind: 'picture', text: '', picture: at, at: how.at }); };
  // Two parts side by side that only a stylesheet puts on two lines: "Michael Cross" and "CTO".
  const apart = (node, said) => { if (line && node.parent.children[node.parent.children.indexOf(node) - 1]?.tag && /[\p{Ll}\d.,!?”"’)]$/u.test(line.text) && /^\p{Lu}./u.test(said)) line.text += ' '; };
  const visit = (node, how) => {
    if (node.text !== undefined) { apart(node, node.text); add(how.kind[0] === 'h' && how.kind !== 'hidden' ? node.text.replace(/\n/g, ' ') : node.text.replace(/\s+/g, ' '), how); return; }
    const { tag, attrs } = node;
    if (tag === 'svg') { const box = (attrs.viewbox || '').split(/[\s,]+/).map(Number), square = !attrs['aria-label'] && box.length === 4 && Math.abs(box[2] / box[3] - 1) < 0.2 && box[2] <= 100; if (how.logo && !(square && !/logo/i.test(names(node)) && !token(node.parent, /logo/i)) && !/icon|cart|burger|arrow|close|search/i.test(names(node)) && !pictures.some(one => one.svg !== undefined)) pictures.push({ urls: [], svg: node.at, alt: heard(flat(attrs['aria-label'] || '')), at: how.at, inLogo: true, hint: 'inline' }); return; }
    if (tag === 'noscript') { for (const one of all(parse(node.raw || ''), 'img')) if (one.attrs.src && !pictures.some(item => item.urls.includes(absolute(one.attrs.src, from)))) picture(one, how, sourcesOf(one)); return; }
    if (tag === 'iframe') { const at = absolute(attrs.src || attrs['data-src'] || '', from); if (/^https?:/.test(at) && !/googletagmanager|recaptcha|doubleclick/.test(at)) { if (orderly(at)) embeds.push({ url: at, words: heard(flat(attrs.title || '')) }); }; return; }
    if (SKIP.has(tag)) { if (tag === 'video' && attrs.poster) picture(node, how, [attrs.poster]); return; }
    // The words beside a box go with the form.
    if (tag === 'form') how = { ...how, form: true }; if (how.form && (tag === 'label' || tag === 'legend')) return;
    // What a form asks people to agree to is theirs to keep. A cookie notice isn't.
    if ((!how.form && token(node, NOTICE)) || token(node, REPLY) || attrs.role === 'search') return;
    const panel = opened.has(attrs.id) || /^(?:tabpanel|region)$/.test(attrs.role || '') || tag === 'details', next = { ...how };
    if ((('hidden' in attrs && attrs.hidden !== 'false') || gone(attrs.style) || 'data-now-gone' in attrs) && !panel) next.hidden = true;
    // Said again for show, as in a strip that goes round and round.
    if (attrs['aria-hidden'] === 'true') { for (const one of all(node, 'img')) picture(one, next, sourcesOf(one)); return; }
    if (!how.settled) { if (tag === 'main' || attrs.role === 'main' || tag === 'article') { next.at = 'main'; next.settled = true; } else if (tag === 'footer' || attrs.role === 'contentinfo' || token(node, FOOT)) next.at = 'footer'; else if ((tag === 'nav' || attrs.role === 'navigation' || token(node, MENU)) && !token(node, /dropdown|accordion|toggle|faq/i)) next.at = how.at === 'footer' ? 'footer' : 'menu'; else if (how.at === 'main' && (tag === 'header' || attrs.role === 'banner' || token(node, TOP))) next.at = 'header'; }
    else if (tag === 'nav' && !token(node, /dropdown|accordion|toggle|faq/i)) next.at = 'menu';
    if (!how.theirs && (SOMEBODY.test(names(node)) || tag === 'blockquote' || /Review$/.test(attrs.itemtype || ''))) next.theirs = ++part;
    if (token(node, /(?:^|[-_])(?:logo|brand|site-title)(?:$|[-_])/i) || (tag === 'a' && /^(?:header|menu)$/.test(next.at) && attrs.href !== undefined && home(attrs.href, from))) next.logo = true;
    if (attrs['data-cfemail']) { add(unhide(attrs['data-cfemail']), next); return; }
    if (tag === 'img' || tag === 'wow-image' || tag === 'wix-image' || tag === 'picture') { const inner = tag === 'img' ? node : all(node, 'img')[0] || node; picture({ ...inner, tag: 'img', attrs: { ...node.attrs, ...inner.attrs } }, next, [...sourcesOf(node), ...(inner === node ? [] : sourcesOf(inner)), ...all(node, 'source').flatMap(sourcesOf)]); return; }
    const behind = backdrops(node); if (behind.length) for (const one of behind) picture({ tag, attrs }, next, [one]);
    if (tag === 'br' || tag === 'wbr') { if (tag === 'br' && line) line.text += /^h/.test(line.kind) ? ' ' : '\n'; return; }
    if (tag === 'hr') { flush(); return; }
    if (tag === 'form' || attrs.role === 'form') { flush(); blocks.push({ kind: 'form', text: '', form: node.at, at: next.at }); }
    if (tag === 'a' || tag === 'button') {
      const href = tag === 'a' ? absolute(attrs.href || '', from) : '', button = tag === 'button' || token(node, /(?:^|[-_])(?:btn|button|cta)(?:$|[-_\d])/i) || next.at === 'menu', before = blocks.length;
      if (button) flush(); else if (line && !/\s$/.test(line.text) && node.parent.children[node.parent.children.indexOf(node) - 1]?.tag === 'a') line.text += ' ';
      node.children.forEach(child => visit(child, button ? { ...next, kind: 'button' } : next)); if (button) flush();
      if (href && orderly(href)) { const said = flat(words(node)) || pictures.at(-1)?.alt || flat(attrs['aria-label'] || attrs.title || ''); const [first] = blocks.slice(before).filter(one => one.text); links.push({ url: href, words: isOrder(said) ? '' : (first && first.text.length < 70 ? flat(first.text) : said).slice(0, 120), at: next.at }); if (button) for (const one of blocks.slice(before)) if (one.kind === 'button') one.url = href; }
      return;
    }
    apart(node, words(node));
    // A widget puts the name, the date and the words side by side, and says which is which only in its class names.
    if (how.theirs && how.kind !== 'signer') { const mark = `${attrs.itemprop || ''} ${names(node)}`; if (WHEN.test(mark) && words(node).split(' ').length < 6) return; if (SIGNER.test(mark) && words(node).split(' ').length < 9 && !/^h[1-6]$/.test(tag)) { flush(); node.children.forEach(child => visit(child, { ...next, kind: 'signer', logo: false })); flush(); return; } if (SAYS.test(mark)) { flush(); node.children.forEach(child => visit(child, next)); flush(); return; } }
    if (tag === 'cite' && how.theirs) { flush(); node.children.forEach(child => visit(child, { ...next, kind: 'caption' })); flush(); return; }
    if (INLINE.has(tag) && !/display\s*:\s*block/i.test(attrs.style || '')) { node.children.forEach(child => visit(child, next)); return; }
    const kind = /^h[1-6]$/.test(tag) ? tag : { li: 'li', tr: 'row', dt: 'dt', dd: 'p', blockquote: 'quote', figcaption: 'caption', p: null }[tag];
    if (tag === 'td' || tag === 'th') { if (line) line.text += ' | '; node.children.forEach(child => visit(child, { ...next, cell: true })); return; }
    // Inside a headline, a table row or a cell, a block is only a gap between words. A headline cut into letters has none.
    if (/^h[1-6]$/.test(how.kind) || how.kind === 'row' || how.cell) { const letter = words(node).length < 2 || /inline/i.test(attrs.style || ''); if (line && !letter) line.text += how.cell ? '\n' : ' '; node.children.forEach(child => visit(child, next)); if (line && !letter) line.text += ' '; return; }
    flush(); next.kind = kind || (/^(?:li|quote|caption|row)$/.test(how.kind) ? how.kind : 'p'); node.children.forEach(child => visit(child, next)); flush();
  };
  const [body] = elements.filter(one => one.tag === 'body'); (body || tree).children.forEach(child => visit(child, { kind: 'p', at: 'main', theirs: 0, hidden: false, logo: false, settled: false })); flush();
  for (const one of elements) if (one.tag === 'a' && /\.(?:jpe?g|png|webp|avif|gif)(?:\?|$)/i.test(one.attrs.href || '')) { const inner = all(one, 'img')[0], at = inner && pictures.find(item => sourcesOf(inner).some(src => item.urls.includes(absolute(src, from)))); if (at) at.urls.unshift(absolute(one.attrs.href, from)); }
  const data = []; for (const one of elements) if (one.tag === 'script' && /^application\/ld\+json/i.test((one.attrs.type || '').trim())) { try { spread(JSON.parse(one.raw), data); } catch { /* broken, so it says nothing */ } }
  const titled = text => { const said = flat(text); if (!isOrder(said)) return said; aside.push(said.slice(0, 400)); return ''; };
  const title = titled(words(elements.find(one => one.tag === 'title' && one.parent?.tag !== 'svg') || { children: [] })), seen = new Set(), said = blocks.filter(one => { if (!one.text) return true; const key = `${one.at === 'main' ? '' : one.at}${bare(one.text)}`; if (seen.has(key) && one.text.length > 12 && !one.theirs) return false; seen.add(key); return true; });
  return {
    address, html, title, description: titled(meta('description') || meta('og:description')), lang: elements.find(one => one.tag === 'html')?.attrs.lang?.trim() || '', siteName: titled(meta('og:site_name')), generator: meta('generator'), share: meta('og:image') ? absolute(meta('og:image'), from) : '',
    icon: elements.filter(one => one.tag === 'link' && /apple-touch-icon|^(?:shortcut )?icon$/i.test(one.attrs.rel || '')).map(one => absolute(one.attrs.href || '', from)).filter(Boolean), phoneMeta: meta('telephone'),
    blocks: said, pictures, forms: formsOn(tree, from), links, embeds, data, quotes: quotesOn(said, data), aside, svgAt: at => drawing(elements.find(one => one.tag === 'svg' && one.at === at)),
    // How much there was to read, and whether a script was meant to put more there.
    count: said.filter(one => one.at === 'main').reduce((sum, one) => sum + (one.text ? one.text.split(/\s+/).length : 0), 0), scripts: elements.filter(one => one.tag === 'script' && !/json/i.test(one.attrs.type || '')).length,
  };
}
const home = (href, from) => { try { const url = new URL(href, from); return url.origin === new URL(from).origin && /^\/(?:index\.\w+|home\/?)?$/.test(url.pathname) && !url.search && !url.hash; } catch { return false; } };
/** Every @type in a page's own labels, however deeply it's put away. */
function spread(value, out, depth = 0) { if (depth > 8 || !value || typeof value !== 'object') return; if (Array.isArray(value)) { value.forEach(one => spread(one, out, depth + 1)); return; } if (typeOf(value).length) out.push(value); for (const one of Object.values(value)) spread(one, out, depth + 1); }

/** The widest first, from a list like "a.jpg 300w, b.jpg 1024w". Some addresses have commas in them. */
export const widest = set => [...String(set || '').matchAll(/\s*(\S+?)\s+(\d+(?:\.\d+)?)([wx])\s*(?:,|$)/g)].map(([, url, size, unit]) => ({ url: url.replace(/^,/, ''), size: Number(size) * (unit === 'x' ? 1000 : 1) })).sort((a, b) => b.size - a.size).map(one => one.url);
/** Every address an image element gives, biggest first. A page that waits to load one keeps it in an attribute of its own. */
function sourcesOf(node) {
  const { attrs } = node, out = []; if (attrs['data-image-info']) try { const { imageData } = JSON.parse(attrs['data-image-info']); if (imageData?.uri) out.push(`https://static.wixstatic.com/media/${imageData.uri}`); } catch { /* the src will do */ }
  for (const name of ['data-orig-file', 'data-large_image', 'data-large-file', 'data-full-url', 'data-image', 'data-original']) if (attrs[name]) out.push(attrs[name]);
  for (const [name, value] of Object.entries(attrs)) if (/srcset$/i.test(name)) out.push(...widest(value));
  for (const name of ['data-lazy-src', 'data-src', 'data-lazy', 'data-now', 'src']) if (attrs[name]) out.push(attrs[name]);
  return out.filter(one => !/^(?:data|blob|about):/i.test(one));
}
/** Pictures behind a section: in its own style, or kept in a setting for a script to put there. */
function backdrops(node) {
  const { attrs } = node, out = []; for (const name of ['style', 'data-now-style']) for (const [, , url] of (attrs[name] || '').matchAll(/url\((['"]?)([^'")]+)\1\)/gi)) out.push(url);
  for (const name of ['data-bg', 'data-background', 'data-background-image', 'data-bg-src']) if (/\.(?:jpe?g|png|webp|avif)/i.test(attrs[name] || '')) out.push(attrs[name].replace(/^url\(['"]?|['"]?\)$/g, ''));
  if (/\.(?:jpe?g|png|webp|avif)/i.test(attrs['data-settings'] || '')) try { const dig = value => { if (typeof value === 'string') { if (/^https?:.*\.(?:jpe?g|png|webp|avif)/i.test(value)) out.push(value); } else if (value && typeof value === 'object') Object.values(value).forEach(dig); }; dig(JSON.parse(attrs['data-settings'])); } catch { /* not a list of settings */ }
  return out.filter(one => !/^data:/i.test(one));
}
const BAD = /^(?:script|foreignobject|iframe|object|embed|image|a|animate\w*|set|handler)$/i, esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// The reader puts every name in small letters, and a drawing needs these as they were.
const CASED = Object.fromEntries('viewBox preserveAspectRatio gradientUnits gradientTransform spreadMethod clipPathUnits maskUnits maskContentUnits patternUnits patternTransform patternContentUnits filterUnits primitiveUnits stdDeviation markerWidth markerHeight markerUnits refX refY textLength lengthAdjust startOffset pathLength baseFrequency numOctaves tableValues linearGradient radialGradient clipPath textPath feGaussianBlur feOffset feMerge feMergeNode feBlend feColorMatrix feFlood feComposite feDropShadow'.split(' ').map(name => [name.toLowerCase(), name]));
/** A drawing on its own, with nothing in it that runs or fetches. */
export function drawing(node, top = true) {
  if (!node) return ''; if (node.text !== undefined) return esc(node.text); if (BAD.test(node.tag)) return '';
  if (node.tag === 'style') return /url\(|@import|expression|javascript|</i.test(node.raw || '') ? '' : `<style>${node.raw || ''}</style>`;
  const tag = CASED[node.tag] || node.tag, attrs = Object.entries(node.attrs).filter(([name, value]) => !/^on|^xmlns/i.test(name) && (!/href$/i.test(name) || /^#[\w-]+$/.test(value)) && !/javascript:|url\(\s*['"]?(?!#)/i.test(value)).map(([name, value]) => ` ${name === 'xlink:href' ? 'href' : CASED[name] || name}="${esc(value)}"`).join('');
  return `<${tag}${top ? ' xmlns="http://www.w3.org/2000/svg"' : ''}${attrs}>${node.children.map(child => drawing(child, false)).join('')}</${tag}>`;
}

/** A box people never see, there to catch machines. It has a name and nobody has labelled it. */
const TRAP = /^(?:website|url|homepage|fax|hp[-_]?\w*|honey\w*|nickname|_gotcha|bot-field|company[-_]?(?:url|website))$/i;
/** The forms a visitor fills in, with each box's own words. A search, a sign-in and anything they never see are left out. */
function formsOn(tree, from) {
  const byFor = new Map(); for (const one of all(tree, 'label')) if (one.attrs.for) byFor.set(one.attrs.for, one);
  const said = node => { const line = []; const go = item => { if (item.text !== undefined) line.push(item.text); else if (!/^(?:select|textarea|option|script|style|input)$/.test(item.tag)) item.children.forEach(go); }; go(node); return flat(line.join('')); };
  const out = []; for (const form of all(tree, 'form')) {
    const fields = [], groups = new Set(); let button = '', secret = false, looking = /search/i.test(`${form.attrs.role} ${names(form)} ${form.attrs.action}`);
    const go = (node, hidden) => { for (const one of node.children) { if (!one.tag) continue; const away = hidden || 'hidden' in one.attrs || gone(one.attrs.style); const type = one.tag === 'input' ? (one.attrs.type || 'text').toLowerCase() : one.tag;
      if (type === 'password') secret = true; if (type === 'search') looking = true;
      if ((type === 'submit' || one.tag === 'button') && !away && /^(?:submit|button)$/.test((one.attrs.type || 'submit').toLowerCase())) button ||= heard(flat(one.attrs.value || words(one)));
      if (!away && (one.tag === 'textarea' || one.tag === 'select' || (one.tag === 'input' && !/^(?:hidden|submit|button|image|reset)$/.test(type)))) {
        let up = one.parent; while (up && up.tag !== 'label' && up !== form) up = up.parent; const group = /^(?:radio|checkbox)$/.test(type) ? one.attrs.name : '', words_ = flat(byFor.has(one.attrs.id) ? said(byFor.get(one.attrs.id)) : up?.tag === 'label' ? said(up) : one.attrs['aria-label'] || one.attrs.placeholder || one.attrs['data-name'] || (TRAP.test(one.attrs.name) ? '' : (one.attrs.name || '').replace(/[-_[\]]+/g, ' ')));
        const must = 'required' in one.attrs || one.attrs['aria-required'] === 'true' || /\*\s*$|\(required\)/i.test(words_), label = words_.replace(/\s*(?:\*|\(required\))\s*$/i, '').trim();
        if (group && groups.has(group)) { if (!isOrder(label)) fields.find(item => item.group === group)?.options.push(label); } else if (label && !isOrder(label)) { groups.add(group); fields.push({ label, type, ...(must && { required: true }), ...(group && { group, options: [label] }), ...(type === 'select' && { options: all(one, 'option').map(item => heard(flat(words(item)))).filter(Boolean) }) }); }
      } go(one, away); } }; go(form, false);
    const real = fields.filter(one => !/honeypot|leave (?:this|blank)|^(?:url|website_?hp)$/i.test(one.label)).map(({ group, ...one }) => one);
    if (!real.length || secret || looking) continue; const only = real.every(one => /mail/i.test(`${one.type} ${one.label}`)); out.push({ sends: only ? 'newsletter' : real.length === 1 && !/phone|tel|name/i.test(`${real[0].type} ${real[0].label}`) ? 'question' : 'enquiry', fields: real, button, action: absolute(form.attrs.action || '', from) });
  }
  return out;
}

const MARKED = /^\s*[“"«‘]([^]{20,}?)[”"»’]\s*(?:(?:[—–-]+\s*|(?=\p{Lu}))(.{2,60}))?$/u, SIGNED = /^\s*(?:[—–]|--?\s)\s*/u;
const NOBODY = /^(?:read more|see more|google|facebook|verified|show more|★+|\d(?:\.\d)?\s*(?:\/\s*5|stars?)?|\d+ (?:days?|weeks?|months?|years?) ago|a (?:day|week|month|year) ago|next|previous|[\W\d]+)$/i, nameLike = text => /^\p{Lu}/u.test(text) && !/^(?:read|see|watch|what|how|why|where|when|view|the|our|we|i|more|visit|learn|play|book|call|find|get|this|that|here|proof|results?|case study)\b/i.test(text) && text.split(/\s+/).length <= 9 && !/[.!?]$/.test(text.replace(/\b\p{Lu}\.$/u, ''));
/** Two to four words that each start with a capital, as a person's name does. */
export const PERSON = /^(?:\p{Lu}[\p{L}'’.-]*)(?:\s+(?:(?:de|van|von|der|la|le|di|da|bin|al)\s+)?\p{Lu}[\p{L}'’.-]*){1,3}$/u;
/** "Ana Reed, owner, Reed & Sons. They run three shops." is signed by Ana Reed, owner, Reed & Sons. */
const signature = text => { const [first] = text.replace(SIGNED, '').split(/(?<=\p{L}{3})\.\s/u); return nameLike(first) ? first.replace(/(?<=\p{L}{3})\.$/u, '').replace(/^(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){1,2}) (?=(?:CEO|CFO|CTO|COO|Co-?[Ff]ounder|Founder|Owner|Managing Director)\b)/u, '$1, ') : ''; };
const unquote = text => text.replace(/^[\s“"«]+/, '').replace(/[\s”"»]+$/, '');
/** Somebody's words about the business, whole, with their name: { text, who }. */
function quotesOn(blocks, data) {
  const out = [], put = (text, who) => { text = flat(unquote(text)); who = heard(flat(who || '')); who = [...new Set(flat(who).replace(SIGNED, '').split(/\s*[,|]\s*/).filter(Boolean))].join(', '); if (text.split(' ').length < 3 || isFiller(text)) return; const key = bare(text), twin = out.find(one => bare(one.text).includes(key) || key.includes(bare(one.text))); if (twin) { twin.who ||= who; if (text.length > twin.text.length) twin.text = text; return; } out.push({ text, who }); };
  for (const one of data) { const said = typeof one.reviewBody === 'string' ? one.reviewBody : ''; if (said && !isOrder(said)) put(said, typeof one.author === 'string' ? one.author : one.author?.name); }
  const shown = blocks.filter(one => !one.hidden && one.text), groups = new Map(); for (const one of shown) if (one.theirs) groups.set(one.theirs, [...(groups.get(one.theirs) || []), one]);
  for (const list of groups.values()) {
    let words_ = [], who = [], last = null; const done = () => { if (words_.length && (marked || who.some(one => PERSON.test(one.split(',')[0]) || /^\p{Lu}[\p{L}'’]+(?: \p{Lu}\.?)?$/u.test(one.split(',')[0])) || (words_.join(' ').split(' ').length > 8 && /[.!?…]$/.test(words_.at(-1))))) put(words_.join(' '), who.join(', ')); words_ = []; who = []; };
    // Where some of it is in quote marks, those are the words they said, and the rest is about them.
    const marked = list.some(one => one.kind === 'quote' || MARKED.test(flat(one.text)) || /^[“"«]/.test(flat(one.text)));
    // The name is over the words in some, and under them in others. The first of each settles it.
    const over = list.findIndex(one => one.kind === 'signer') < list.findIndex(one => one.kind !== 'signer' && flat(one.text).split(' ').length > 3) && list.some(one => one.kind === 'signer');
    for (const one of list) {
      if (one.kind === 'signer') { const name = flat(one.text); if (name.length < 2 || NOBODY.test(name)) continue; if (over) { done(); who = [name]; } else if (words_.length) who.push(name); continue; } if (flat(one.text).length < 3) continue;
      const text = flat(one.text), short = text.split(' ').length <= 9, person = signature(text); if (NOBODY.test(text) || one.kind === 'button') continue;
      const cut = MARKED.exec(text), theirs = !marked || one.kind === 'quote' || cut || /^[“"«]/.test(text) || (words_.length && /^[“"«]/.test(words_[0]) && !/[”"»]\s*$/.test(words_.at(-1)));
      if (cut?.[2]) { done(); put(cut[1], cut[2]); } else if (words_.length && person && !cut) { if (who.length < 3) who.push(person); } else if (!theirs || (short && /^h[1-6]$/.test(one.kind) && !/[.!?]$/.test(text))) { if (words_.length) done(); /* a name before its words */ if (PERSON.test(text) && !/\b(?:say|said|reviews?|testimonials?|clients?|customers?|people|words|our|what)\b/i.test(text)) who.push(text); } else { if (words_.length && (who.length || cut)) done(); words_.push(one.text.replace(/\n/g, ' ')); last = one; }
    }
    // The name comes first in some, last in most, and in others just outside the part that holds the words.
    if (words_.length && !who.length) for (const next of shown.slice(shown.indexOf(last) + 1).slice(0, 2)) {
      const text = signature(flat(next.text)); if (next.theirs && !list.includes(next) || next.at !== 'main' || /^h[1-3]$|button/.test(next.kind) || !text) break;
      if (who.length ? !/,|\b(?:owner|director|founder|manager|ceo|cto|cfo|coo|head)\b/i.test(text) : !(next.kind === 'caption' || SIGNED.test(next.text) || PERSON.test(text) || PERSON.test(text.split(',')[0]))) break; who.push(text);
    }
    done();
  }
  // Under "What our clients say", a paragraph with a name below it is somebody's, with or without quote marks.
  shown.forEach((head, i) => { if (!/^h[1-6]$/.test(head.kind) || !/\b(?:say|said|saying|testimonials?|reviews|kind words|feedback|happy (?:clients|customers))\b/i.test(head.text) || head.text.split(' ').length > 9) return; for (let j = i + 1; j < shown.length - 1 && !(/^h[1-6]$/.test(shown[j].kind) && shown[j].kind <= head.kind); j++) { const text = flat(shown[j].text), name = signature(flat(shown[j + 1].text)); if (shown[j].theirs || /^(?:h|li|row|button)/.test(shown[j].kind) || /^(?:h[1-3]|li|row)$/.test(shown[j + 1].kind) || shown[j].at !== 'main' || text.split(' ').length < 8 || MARKED.test(text) || !name || name.split(' ').length > 7 || shown[j + 1].kind === 'button') continue; put(text, name); } });
  shown.forEach((one, i) => { if (one.theirs || one.at !== 'main' || /^h[1-3]$/.test(one.kind)) return; const cut = MARKED.exec(flat(one.text)); if (!cut || cut[1].split(' ').length < (cut[2] ? 3 : 5)) return; const next = shown[i + 1] && flat(shown[i + 1].text); if (!cut[2] && /\?$/.test(cut[1])) return; put(cut[1], cut[2] || (next && nameLike(next) && !/^h[12]$/.test(shown[i + 1].kind) ? next : '')); });
  return out;
}
