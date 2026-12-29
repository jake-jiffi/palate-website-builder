// What the old site's brand looks like: the colours it really uses and the typefaces it's set in. Only what's the
// business's own. The colours every WordPress or Wix site arrives with, and other companies' blue, aren't theirs.
import { declarations } from '../drift/css.mjs';
import { distance, isGrey, parseColour, toHex } from '../drift/values.mjs';
import { all, parse, walk } from '../audit/html.mjs';

const NOT_THEIRS = /^--(?:wp--preset|wp-admin|wp--custom|swiper|bs-|bootstrap|fa-|plyr|e-a-|woocommerce|wc-|toastify|tw-)/i, OTHERS = ['#1877f2', '#3b5998', '#1da1f2', '#e1306c', '#c32aa3', '#0a66c2', '#0077b5', '#ff0000', '#bd081c', '#e60023', '#25d366', '#007cba', '#cf2e2e', '#0693e3', '#00d084', '#ff6900', '#fcb900', '#9b51e0', '#abb8c3', '#32373c', '#f78da7', '#7bdcb5', '#8ed1fc', '#0000ee', '#3898ec', '#c36', '#007bff'].map(parseColour);
const plain = value => parseColour(value.replace(/\s*!important$/i, '').trim()) || (/^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(value.trim()) ? parseColour(`rgb(${value})`) : /^\d{1,3}(?:\.\d+)?\s*,\s*[\d.]+%\s*,\s*[\d.]+%$/.test(value.trim()) ? parseColour(`hsl(${value})`) : null);
/** What part of a page a rule is about, and how much that says about the brand. */
function role(selector, property) {
  const last = selector.split(',')[0], back = /^background/.test(property);
  if (/\b(?:social|facebook|twitter|cookie|consent|recaptcha|error|success|alert|warning|notice|spinner|datepicker|flatpickr)/i.test(selector)) return null;
  if (/btn|button|\bcta\b|submit/i.test(selector)) return back ? ['buttons', 6] : ['words on buttons', 2]; if (/(?:^|[\s.#_-])(?:header|nav\w*|footer|masthead|topbar|hero|banner)(?:$|[\s.:_-])/i.test(last)) return back ? ['the header and footer', 5] : ['the menu', 1.5];
  if (/(?:^|[\s,>])h[1-4]\b|heading|title|headline|\.font_[0-6]\b/i.test(selector) && property === 'color') return ['headlines', 4.5]; if (/(?:^|[\s,>])a(?:$|[:.\s,])|link/i.test(selector) && property === 'color') return ['links', 3];
  if (/^(?:body|html)\b/.test(last.trim())) return back ? ['the page', 3] : ['words', 1]; return back ? ['sections', 1.5] : ['details', 0.6];
}
const FALLBACK = /^(?:inherit|initial|unset|serif|sans-serif|monospace|system-ui|ui-\S+|-apple-system|blinkmacsystemfont|segoe ui|roboto flex|helvetica(?: neue)?|arial|times(?: new roman)?|georgia|apple color emoji|noto color emoji|segoe ui (?:emoji|symbol)|var\(.*|fontawesome|font awesome.*|eicons|dashicons|webflow-icons|squarespace-ui-font|icomoon|.*icons?)$/i;
/** The typeface somebody chose, or '' where it's only what the computer has. What follows the first is never seen. */
export const familyOf = value => { const [first = ''] = value.split(',').map(one => one.replace(/["']|!important/g, '').trim()); return FALLBACK.test(first) ? '' : first; };
const proper = name => (/^[a-z][a-z -]+$/.test(name) ? name.replace(/\b[a-z]/g, letter => letter.toUpperCase()).replace(/-/g, ' ') : name);

/** The brand's own first. A colour that's nearly grey, neither dark nor pale, is for small print and not for a brand. */
function strongest(tally, least, share) {
  const worth = one => one.weight * (0.4 + Math.min(1, Math.hypot(one.colour.a, one.colour.b) / 0.1)), list = tally.filter(one => !(Math.hypot(one.colour.a, one.colour.b) < 0.05 && one.colour.L > 0.3 && one.colour.L < 0.85)).sort((a, b) => worth(b) - worth(a)), top = Math.max(0, ...list.map(one => one.weight));
  return list.filter(one => one.weight >= Math.max(least, top * share)).slice(0, 6).map(one => ({ hex: toHex(one.colour).toUpperCase(), where: [...one.where].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([where]) => where) }));
}
/** Reads the look from stylesheets alone: { colours: [{ hex, where }], type: { headings, text, all } }. */
export function readLook(pages, sheets) {
  const names = new Set(), inline = []; for (const page of pages) { const tree = parse(page.html); for (const one of walk(tree)) { names.add(one.tag); for (const token of (one.attrs.class || '').split(/\s+/)) if (token) names.add(`.${token}`); if (one.attrs.id) names.add(`#${one.attrs.id}`); if (one.attrs.style) inline.push(`${/^(?:button|a)$/.test(one.tag) && /btn|button/i.test(one.attrs.class || '') ? 'button' : /^h[1-4]$/.test(one.tag) ? one.tag : 'span'}{${one.attrs.style}}`); } sheets = [...all(tree, 'style').map(one => one.raw || ''), ...sheets]; }
  const rules = [...sheets, inline.slice(0, 3000).join('\n')].flatMap(css => { try { return declarations(css); } catch { return []; } }), props = new Map(); for (const rule of rules) if (rule.property.startsWith('--') && !NOT_THEIRS.test(rule.property)) props.set(rule.property, rule.value);
  const solve = (value, depth = 0) => (depth > 5 ? value : value.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g, (_, name, other) => (props.has(name) ? solve(props.get(name), depth + 1) : other ?? '')));
  // A rule for a class no page has is the platform's stock, and says nothing about this business.
  const used = selector => { const parts = [...selector.split(',')[0].replace(/:[\w-]+(?:\([^)]*\))?/g, '').matchAll(/[.#][\w-]+/g)].map(match => match[0]); return !parts.length || parts.every(part => names.has(part)); };
  const tally = [], add = (value, where, weight) => { const colour = plain(value); if (!colour || colour.alpha < 0.5 || isGrey(colour) || colour.L > 0.985) return; if (OTHERS.some(one => one && distance(one, colour) < 0.012)) return; const near = tally.find(one => distance(one.colour, colour) < 0.03); if (near) { near.weight += weight; near.where.set(where, (near.where.get(where) || 0) + weight); } else tally.push({ colour, weight, where: new Map([[where, weight]]) }); };
  const fonts = { headings: new Map(), text: new Map() }, font = (kind, name, weight) => { if (name) fonts[kind].set(proper(name), (fonts[kind].get(proper(name)) || 0) + weight); };
  for (const { selector, property, value } of rules) {
    if (NOT_THEIRS.test(property) || /^\.?has-[\w-]+-(?:color|background)/.test(selector)) continue; const said = solve(value);
    if (property.startsWith('--')) { if (/primary|accent|brand|secondary|main|--color_1[1-9]|--color_[2-9]\d?$/i.test(property) && !/font|typography/i.test(property)) add(said, 'the site\'s own settings', /accent|primary|brand/i.test(property) ? 2.5 : 1); if (/head\w*.*font.*family|font.*head/i.test(property)) font('headings', familyOf(said), 2); if (/body.*font.*family/i.test(property)) font('text', familyOf(said), 2); continue; }
    if (!used(selector)) continue;
    if (/^(?:color|background(?:-color)?|border-color|fill)$/.test(property)) { const part = role(selector, property); if (part) for (const [one] of said.matchAll(/#[\da-f]{3,8}\b|(?:rgb|hsl)a?\([^()]*\)|^[a-z]+$/gi)) add(one, ...part); }
    if (/^font(?:-family)?$/.test(property)) { const name = property === 'font' ? familyOf(said.replace(/^.*?\d[\w.%]*(?:\/[\w.%]+)?\s+/, '')) : familyOf(said); if (/(?:^|[\s,>])h[1-4]\b|heading|headline|title|\.font_[0-6]\b/i.test(selector)) font('headings', name, 3); else if (/^(?:body|html|p|main)\b|paragraph|\.font_[7-9]\b|text/i.test(selector.trim())) font('text', name, 3); else font('text', name, 0.2); }
  }
  const best = map => [...map].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return { colours: strongest(tally, 1.5, 0.12), type: { headings: best(fonts.headings) || best(fonts.text), text: best(fonts.text) }, from: 'its stylesheets' };
}
/** Photos that only a stylesheet names, behind a section some page really has: [{ page, url }]. */
export function backdropsIn(pages, sheets) {
  const has = pages.map(page => { const names = new Set(); for (const one of walk(parse(page.html))) { for (const token of (one.attrs.class || '').split(/\s+/)) if (token) names.add(`.${token}`); if (one.attrs.id) names.add(`#${one.attrs.id}`); } return [page, names]; }), out = [];
  for (const { url, css, only } of sheets) { let rules = []; try { rules = declarations(css); } catch { continue; } for (const { selector, property, value } of rules) { if (!/^background(?:-image)?$/.test(property)) continue; for (const [, , link] of value.matchAll(/url\((['"]?)([^'")]+\.(?:jpe?g|png|webp|avif)[^'")]*)\1\)/gi)) { let whole; try { whole = new URL(link, url).href; } catch { continue; } if (/sprite|icon|arrow|pattern|loader|\/plugins\//i.test(whole)) continue; for (const part of selector.split(',')) { const names = [...part.replace(/:[\w-]+(?:\([^)]*\))?/g, '').matchAll(/[.#][\w-]+/g)].map(match => match[0]); if (!names.length) continue; const on = has.find(([page, own]) => (!only || only === page.key) && names.every(name => own.has(name))); if (on && !out.some(one => one.url === whole)) out.push({ page: on[0], url: whole }); } } } }
  return out.slice(0, 40);
}
/** The stylesheets a page asks for, its own first and never a platform's shared one. */
export const sheetsOf = (page, tree = parse(page.html)) => all(tree, 'link').filter(one => /stylesheet/i.test(one.attrs.rel || '') && one.attrs.href && !/fonts\.googleapis|use\.typekit|font-?awesome|dashicons|wp-includes|cookie|swiper|jquery/i.test(one.attrs.href)).map(one => { try { return new URL(one.attrs.href, page.address).href; } catch { return ''; } }).filter(Boolean);
/** Typefaces somebody can use again for nothing are named by the address they came from. */
export const freeFonts = pages => [...new Set(pages.flatMap(page => [...page.html.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'>\s]+)/g)].flatMap(([, query]) => [...query.replace(/&amp;/g, '&').matchAll(/family=([^&]+)/g)].flatMap(([, one]) => { try { return decodeURIComponent(one).split('|').map(name => name.split(':')[0].replace(/\+/g, ' ')); } catch { return []; } }))))];

/** Runs in the page: the colours and typefaces as they're really drawn, each with how much of the screen it covers. */
export function drawnLook() {
  const seen = [], put = (value, where, weight) => { if (value && !/rgba\([^)]*,\s*0(?:\.[0-4]\d*)?\)|transparent/.test(value)) seen.push([value, where, weight]); }, fonts = {}, shown = el => { const box = el.getBoundingClientRect(), css = getComputedStyle(el); return box.width > 4 && box.height > 4 && css.visibility !== 'hidden' && css.opacity !== '0' ? box : null; }, size = innerWidth * innerHeight;
  const font = (kind, el) => { const name = getComputedStyle(el).fontFamily; const n = (el.textContent || '').trim().length; if (n) { fonts[kind] ||= {}; fonts[kind][name] = (fonts[kind][name] || 0) + Math.min(n, 400); } };
  for (const el of document.querySelectorAll('body, body *')) {
    if (el.closest('svg,[class*="cookie" i],[id*="cookie" i],[class*="consent" i],iframe')) continue; const box = shown(el); if (!box) continue; const css = getComputedStyle(el), own = [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()), share = Math.min(1.5, (box.width * box.height) / size), pressed = el.matches('button,[role="button"],input[type="submit"],a[class*="btn" i],a[class*="button" i],[class*="button" i]>a') || (el.tagName === 'A' && css.backgroundColor !== 'rgba(0, 0, 0, 0)' && box.height < 90 && box.height > 24);
    if (css.backgroundColor !== 'rgba(0, 0, 0, 0)') put(css.backgroundColor, pressed ? 'buttons' : el.closest('header,nav,footer') ? 'the header and footer' : el.tagName === 'BODY' ? 'the page' : 'sections', pressed ? 1.6 : share * 5);
    if (own) { const head = /^H[1-4]$/.test(el.tagName) || el.closest('h1,h2,h3,h4'); put(css.color, pressed ? 'words on buttons' : head ? 'headlines' : el.closest('a') ? 'links' : 'words', head ? 1.5 : pressed ? 0.3 : 0.12); if (head || el.closest('p,li,dd,td')) font(head ? 'headings' : 'text', el); }
  }
  const best = kind => Object.entries(fonts[kind] || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; return { seen: seen.slice(0, 6000), headings: best('headings'), text: best('text') };
}
export function fromDrawn({ seen, headings, text }, logo = []) {
  const tally = [], add = (value, where, weight) => { const colour = parseColour(value); if (!colour || isGrey(colour) || colour.L > 0.985 || (where !== 'the logo' && OTHERS.some(one => one && distance(one, colour) < 0.012))) return; const near = tally.find(one => distance(one.colour, colour) < 0.03), one = near || { colour, weight: 0, where: new Map() }; if (!near) tally.push(one); one.weight += weight; one.where.set(where, (one.where.get(where) || 0) + weight); };
  for (const [value, where, weight] of seen) add(value, where, weight); const most = Math.max(1, ...tally.map(one => one.weight)); for (const [value, share] of logo) add(value, 'the logo', most * Math.min(1, 0.4 + share));
  return { colours: strongest(tally, 0.8, 0.06), type: { headings: proper(familyOf(headings)), text: proper(familyOf(text)) }, from: 'the page as it\'s drawn' };
}
