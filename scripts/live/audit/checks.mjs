// Every check the audit makes on a finished site. Each reports a code from words.mjs, the page it is
// on (or none for the whole site) and what it saw. Nothing here changes a file.
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { all, walk, words, inside } from './html.mjs';
import { samePage, isLocal, sha } from './site.mjs';
import { drawnAsButton } from './drawn.mjs';
import { privateIn } from './secrets.mjs';
import { isPlain } from '../drift/built.mjs';
import { weigh, size as spoken } from './weight.mjs';
import { grouped, oldAddress, oldSiteGaps, readList, replaces, stillRight } from '../open/old-site.mjs';
import { otherHours } from '../open/wording.mjs';
import { readLedger } from '../open/lines.mjs';
import { allowed, readSitemap, everyPageHeaders, policyAllows, forwards } from './rules.mjs';

const TAGS = [/googletagmanager\.com\/gt(?:ag|m)/i, /\bgtag\s*\(/, /google-analytics\.com/i, /connect\.facebook\.net|\bfbq\s*\(/i, /clarity\.ms\/tag/i, /snap\.licdn\.com/i, /bat\.bing\.com/i, /analytics\.tiktok\.com/i, /static\.hotjar\.com/i, /plausible\.io\/js/i, /cdn\.segment\.com/i];
const PLACEHOLDER = /[Ll]orem ipsum|\{\{|\}\}|\bWebsite project\b|The project is ready for design|\[(?:[Ii]nsert|[Yy]our|[Aa]dd)\b[^\]]*\]|\[object Object\]|\b[Yy]our text here\b/;
/** Fine inside a sentence ("date TBC"), unfinished as a heading or on its own. */
const UNFINISHED = /\b(?:TBC|TBD|TODO)\b|^(?:coming soon|untitled|your text here)$/i;
const CALLED = /(?:\+\d{1,3}[\s-]?)?(?:\(0\d\)|\b0\d)[\s-]?\d{4}[\s-]?\d{4}\b|(?:\+61[\s-]?4|\b04)\d\d[\s-]?\d{3}[\s-]?\d{3}\b|\+61[\s-]?[2378][\s-]?\d{4}[\s-]?\d{4}\b|\b1[38]00[\s-]?\d{3}[\s-]?\d{3}\b/g;
const ARTICLE = ['Article', 'BlogPosting', 'NewsArticle', 'TechArticle'], PRODUCT = ['Product', 'ProductGroup'], APP = ['SoftwareApplication', 'WebApplication', 'MobileApplication', 'VideoGame'];
const NOT_BUSINESS = new Set(['WebSite', 'WebPage', 'BreadcrumbList', 'FAQPage', 'Service', 'ItemList', 'ImageObject', 'VideoObject', 'Person', 'Event', 'Offer', 'Review', 'AboutPage', 'ContactPage', 'CollectionPage', 'HowTo', 'Recipe', 'Question', 'JobPosting', 'Course', 'CreativeWork', 'Place', 'Brand', 'OfferCatalog', 'ItemPage', 'Blog', ...ARTICLE, ...PRODUCT, ...APP]);
const plain = text => String(text ?? '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
/** The words alone, for comparing what a control says with what it is called. */
const bare = text => plain(text).normalize('NFKD').replace(/\p{M}/gu, '').replace(/&(?:\s|amp;)/g, ' and ').replace(/&\w+;/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const withoutHidden = node => ({ ...node, children: node.children?.filter(item => item.attrs?.['aria-hidden'] !== 'true').map(withoutHidden) });
const digits = text => String(text ?? '').replace(/\D/g, '');
/** The last eight digits, so +61 2 5550 1234 and (02) 5550 1234 match. */
const phone = text => digits(text).slice(-8);
const amounts = text => [...String(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(match => Number(match[0].replace(/,/g, '')));
const count = text => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,$%-]*/gu) || []).length;
const list = value => [value ?? []].flat();
const typesOf = node => list(node?.['@type']).filter(type => typeof type === 'string').map(type => type.replace(/^https?:\/\/schema\.org\//, ''));

function* nodes(value) {
  if (Array.isArray(value)) { for (const item of value) yield* nodes(item); return; }
  if (!value || typeof value !== 'object') return;
  if (value['@graph']) yield* nodes(value['@graph']);
  if (value['@type'] || !value['@graph']) yield value;
}
function* deep(value) { if (Array.isArray(value)) for (const item of value) yield* deep(item); else if (value && typeof value === 'object') { yield value; for (const item of Object.values(value)) yield* deep(item); } }
const noindex = text => { const words = text.toLowerCase().replace(/max-image-preview\s*:\s*none/g, ' ').split(/[\s,;:]+/); return words.includes('noindex') || words.includes('none'); };

export function check(site, { preview = false } = {}) {
  const found = [], notes = [];
  const add = (code, page = null, detail = '', about, form) => found.push({ code, page: page?.address ?? page, detail: String(detail), ...(about ? { about } : {}), ...(form ? { form } : {}) });
  const { facts, pages, keys, has } = site, heaviest = [], tell = [];
  const business = facts.business || {}, home = keys.get('/');
  const live = pages.filter(page => !page.lost);
  const redirects = new Map(site.redirects.map(item => [item.from, item.to]));

  // The site's one address: what the facts say, or what the home page says when they are blank.
  const originOf = value => { try { const url = new URL(value); return url.origin === 'null' ? null : url.origin; } catch { return null; } };
  const recorded = originOf(facts.url);
  const origin = recorded || originOf(home?.rel('canonical')[0]?.attrs.href) || 'https://unknown.invalid';
  /** A path on this site, or null for somewhere else. */
  const local = (href, page) => { try { const url = new URL(href.trim(), new URL(page ? page.base || page.address : '/', `${origin}/`)); return url.origin === origin ? url : null; } catch { return null; } };
  const served = address => site.server.find(route => route.test.test(address));
  const reachable = url => keys.has(samePage(url.pathname)) || redirects.has(samePage(url.pathname)) || has.has(safeDecode(url.pathname)) || Boolean(served(url.pathname));

  // ---------------------------------------------------------------- did the audit see the site?
  if (site.stale) add('stale_build', null, site.stale);
  for (const address of site.unread) add('page_unread', address);
  if (site.factsProblem) add('facts_unread', null, site.factsProblem);
  if (!home) add('home_missing');
  const onDemand = site.server.filter(route => route.page);
  if (onDemand.length) add('server_pages_unread', null, onDemand.map(route => route.pattern || '/').join(', '));

  // ---------------------------------------------------------------- can search engines see it?
  const robots = (site.text('/robots.txt') || '').replace(/^\uFEFF/, '');
  if (!robots.trim()) add('robots_missing_or_unread');
  else if (/<html/i.test(robots) || !/^(?:user-agent|sitemap)\s*:/im.test(robots)) add('robots_format_review');
  const blocked = address => ['Googlebot', 'Bingbot'].filter(agent => !allowed(robots, agent, address));
  const closed = blocked('/').length > 0;
  const hides = page => ['robots', 'googlebot', 'bingbot'].some(name => noindex(page.meta(name).join(',')));
  if (preview) { for (const page of pages) if (!noindex(page.meta('robots').join(','))) add('preview_index_review', page); return { found, notes, pages: live.length, origin }; }
  // A site made before its facts held an address is judged by the one its pages name.
  if (!recorded && !site.factsProblem && ('url' in facts || !originOf(home?.rel('canonical')[0]?.attrs.href))) add('address_unknown');
  else if (recorded && (!facts.url.startsWith('https://') || isLocal(new URL(facts.url).hostname))) add('local_address', null, facts.url);
  if (/^(?:www\.)?example\.(?:com|org|net)$/.test(originOf(facts.url) ? new URL(facts.url).hostname : '')) add('address_unknown', null, `${facts.url} is only a stand-in`);
  if (closed) add('hidden_from_search', null, 'the instructions to search engines say to stay out');
  if (home && hides(home)) add('hidden_from_search', home, 'the home page asks not to be listed');
  const secret = live.filter(hides);
  if (home && live.length > 2 && secret.length * 2 > live.length && !hides(home)) add('hidden_from_search', null, `${secret.length} of ${live.length} pages ask not to be listed`);
  // A host rule for one page hides that page. One for a preview address ("has": host) hides nothing real.
  const sets = everyPageHeaders({ headersFile: site.text('/_headers'), vercel: site.vercel });
  if (sets.some(set => noindex(set['x-robots-tag'] || ''))) add('hidden_from_search', null, "a hosting setting adds a \"don't list this\" instruction to every page");
  for (const rule of list(site.vercel?.headers)) if (rule && !rule.has && !rule.missing && list(rule.headers).some(header => /^x-robots-tag$/i.test(header?.key) && noindex(String(header.value)))) { const page = keys.get(samePage(String(rule.source))); if (page) add(page === home ? 'hidden_from_search' : 'index_exclusion_review', page, 'a hosting setting'); }

  // Any address only this computer can open.
  const hostIn = text => { for (const [, host] of text.matchAll(/https?:\/\/(\[[\da-f:]+\]|[\w.-]+)/gi)) if (isLocal(host)) return host; return null; };
  for (const page of pages) {
    const spots = page.elements.flatMap(item => ['href', 'src', 'action', 'content', 'poster', 'srcset'].map(name => item.attrs[name]).filter(Boolean)).concat(page.jsonLd.map(item => JSON.stringify(item.value ?? '')));
    const host = spots.map(hostIn).find(Boolean); if (host) add('local_address', page, host);
  }
  for (const name of site.names.filter(one => /^(?:robots\.txt|llms\.txt|sitemap[^/]*\.xml|[^/]+\.webmanifest)$/i.test(one))) { const host = hostIn(site.text(`/${name}`) || ''); if (host) add('local_address', null, host); }
  // A library can mention this computer without ever using it, so a script counts only where it asks it for something.
  const CALLS = /(?:\b(?:fetch|import|sendBeacon|WebSocket|EventSource|Worker|open)\s*\(|\.(?:get|post|put|ajax)\s*\(|\.(?:src|action|href)\s*=)\s*(?:["'][A-Z]+["']\s*,\s*)?["'`](?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|\[::1\])/;
  for (const name of site.names.filter(one => /\.m?js$/.test(one))) if (CALLS.test(site.text(`/${name}`) || '')) add('script_calls_here', null, name);
  for (const page of pages) if (page.of('script').some(item => !item.attrs.src && !/json/.test(item.attrs.type || '') && CALLS.test(item.raw || ''))) add('script_calls_here', page);

  // ---------------------------------------------------------------- the sitemap
  const mapped = new Set(), maps = site.names.filter(name => /^sitemap[^/]*\.xml$/i.test(name)).map(name => `/${name}`);
  const declared = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map(match => match[1]);
  let roots = [];
  for (const entry of declared) { const url = local(entry); if (url && has.has(url.pathname) && originOf(entry) === origin) roots.push(url.pathname); else add('sitemap_declaration_review', null, entry); }
  if (!declared.length) { roots = maps.filter(name => ['/sitemap.xml', '/sitemap-index.xml', '/sitemap_index.xml'].includes(name)); if (!roots.length && maps.length) { roots = maps; add('sitemap_entrypoint_review'); } else if (roots.length && !closed && robots.trim()) add('sitemap_declaration_review', null, 'not mentioned'); }
  if (!roots.length) add('sitemap_missing');
  const visited = new Set(), pending = [...roots];
  while (pending.length) {
    const name = pending.pop(); if (visited.has(name)) continue; visited.add(name);
    const raw = site.text(name), map = raw ? readSitemap(raw) : { broken: true };
    if (map.broken) { add('sitemap_parse_review', null, name); continue; }
    if (map.kind === 'index' && !roots.includes(name)) { add('sitemap_child_unchecked', null, name); continue; }
    if (!map.namespace || map.addresses.length > 50000) add('sitemap_format_review', null, name);
    if (map.badEntry) add('sitemap_entry_review', null, name);
    for (const address of map.addresses) {
      const url = originOf(address) === origin ? local(address) : null;
      if (!url) add('sitemap_origin_review', null, address);
      else if (url.search) add('sitemap_variant_unchecked', null, address);
      else if (address.length >= 2048 || /[\s#]|%(?![\da-f]{2})/i.test(address)) add('sitemap_location_review', null, address);
      else if (map.kind === 'urls') { if (redirects.has(samePage(url.pathname))) add('sitemap_redirect', null, url.pathname); else mapped.add(samePage(url.pathname)); }
      else if (!has.has(url.pathname)) add('sitemap_child_unchecked', null, url.pathname);
      else pending.push(url.pathname);
    }
  }
  if (roots.length && !mapped.size) add('sitemap_no_usable_urls');
  for (const name of maps) if (!visited.has(name)) add('sitemap_unreferenced_review', null, name);
  for (const key of mapped) if (!keys.has(key) && !has.has(key) && !served(key)) add('sitemap_not_in_export', null, key);

  // ---------------------------------------------------------------- each page
  const groups = { title: new Map(), description: new Map(), canonical: new Map() }, incoming = new Set(), languages = new Map(), shareImages = new Map();
  const numbers_ = [business.telephone, ...list(business.otherPhones)].filter(Boolean).map(phone);
  const businesses = new Map(), siteTypes = new Set(), everyWord = live.map(page => page.text).join(' ');
  const exists = (href, page) => { if (/^(?:file:|[a-z]:[\\/]|\\\\)/i.test(href.trim())) return href.trim(); if (/^(?:data|blob|mailto|tel|sms|javascript|about):/i.test(href.trim())) return null; const url = local(href, page); return url ? (reachable(url) ? null : safeDecode(url.pathname)) : null; };
  for (const page of pages) {
    const { meta } = page, own = page.rel('canonical').map(item => item.attrs.href || '');
    for (const [name, values] of [['title', page.title], ['description', meta('description')]]) {
      if (!values.some(value => value.trim())) add(`${name}_missing`, page);
      if (values.length > 1) add(`${name}_multiple`, page);
    }
    if (!page.lang) add('language_missing', page);
    if (!meta('viewport').some(Boolean)) add('viewport_missing', page);
    else if (/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*(?:0|1(?:\.0*)?)(?:\D|$)/i.test(meta('viewport').join(','))) add('zoom_blocked', page);
    if (!page.main) add('main_missing', page); else if (!page.mainText) add('main_empty_review', page);
    const h1 = page.of('h1');
    if (h1.length !== 1) add('h1_review', page, `${h1.length} main headings`);
    if (h1.some(item => !page.name(item))) add('h1_empty_review', page);
    const images = page.of('img').filter(item => !('hidden' in item.attrs));
    const silent = images.filter(item => !('alt' in item.attrs) || /^(?:image|photo|picture|img|untitled)?[\s_-]*\d*$/i.test(item.attrs.alt) && item.attrs.alt || /\.(?:jpe?g|png|webp|avif|gif|svg)$/i.test(item.attrs.alt)); if (silent.length) add('alt_missing', page, `${silent.length} of ${images.length} pictures`);
    const sizeless = images.filter(item => !(item.attrs.width && item.attrs.height)); if (sizeless.length) add('dimensions_review', page, `${sizeless.length} of ${images.length} pictures`);
    page.images = images;

    // Duplicate ids, unnamed links and buttons, unlabelled fields.
    const seen = new Set(), twice = new Set(); for (const item of page.elements) if (item.attrs.id && !inside(item, one => one.tag === 'svg') && item.tag !== 'svg') { if (seen.has(item.attrs.id)) twice.add(item.attrs.id); seen.add(item.attrs.id); }
    if (twice.size) add('duplicate_id', page, [...twice].slice(0, 5).join(', '));
    const quiet = page.of('a', 'button').filter(item => (item.tag === 'button' || 'href' in item.attrs) && item.attrs['aria-hidden'] !== 'true' && !('hidden' in item.attrs) && !inside(item, one => one.attrs['aria-hidden'] === 'true' || 'hidden' in one.attrs) && !page.name(item));
    if (quiet.length) add('link_unnamed', page, `${quiet.length} of them`);
    const unlabelled = page.of('input', 'select', 'textarea').filter(item => !['hidden', 'submit', 'button', 'reset', 'image'].includes((item.attrs.type || '').toLowerCase()) && !item.attrs['aria-label']?.trim() && !item.attrs['aria-labelledby'] && !item.attrs.title && item.attrs['aria-hidden'] !== 'true' && item.attrs.tabindex !== '-1' && !inside(item, one => one.tag === 'label') && !page.of('label').some(one => one.attrs.for && one.attrs.for === item.attrs.id));
    if (unlabelled.length) add('input_unlabelled', page, unlabelled.map(item => item.attrs.name || item.attrs.type || item.tag).slice(0, 5).join(', '));
    // A control that shows words has to be called by them, or someone who says what they see gets nothing.
    const misnamed = page.of('a', 'button').filter(item => item.attrs['aria-label'] || item.attrs['aria-labelledby']).map(item => {
      const name = bare(page.name(item)), seen = bare(words(withoutHidden(item))) || bare(words(item));
      if (!seen || name.includes(seen) || (name && !seen.split(name).join('').trim())) return null;
      const joined = name.replaceAll(' ', '').includes(seen.replaceAll(' ', ''));
      return `it shows "${words(item).slice(0, 60)}" and is called "${page.name(item).slice(0, 60)}"${joined ? ' (two words have run together: they need a space between them)' : ''}`;
    }).filter(Boolean);
    if (misnamed.length) add('name_differs', page, [...new Set(misnamed)].slice(0, 5).join('; '));
    if (page.of('iframe').some(item => !item.attrs.title?.trim() && !item.attrs['aria-label'])) add('frame_unnamed', page);


    // Links and files.
    const links = page.of('a').filter(item => 'href' in item.attrs), missing = new Set(), anchors = new Set();
    const empty = links.filter(item => /^(?:#|javascript:.*)?$/i.test(item.attrs.href.trim())); if (empty.length) add('link_empty', page, empty.map(item => page.name(item) || 'unnamed').slice(0, 5).join(', '));
    for (const { attrs: { href } } of links) {
      if (/^tel:/i.test(href) && digits(href).length < 3) add('contact_link_broken', page, href);
      if (/^mailto:/i.test(href) && !/^mailto:[^\s@?]+@[^\s@?]+\.[a-z]{2,}/i.test(href)) add('contact_link_broken', page, href);
      if (/^(?:#|javascript:.*)?$/i.test(href.trim())) continue;
      const lost = exists(href, page); if (lost) { missing.add(lost); continue; }
      const url = /^(?:mailto|tel|sms):/i.test(href) ? null : local(href, page); if (!url) continue;
      const key = samePage(url.pathname); if (key !== page.key) incoming.add(key);
      const target = keys.get(key), id = safeDecode(url.hash.slice(1)).replace(/:~:.*$/, '');
      if (id && id !== 'top' && target && !target.byId.has(id) && !target.of('a').some(item => item.attrs.name === id)) anchors.add(`${key === page.key ? '' : key}#${id}`);
    }
    if (missing.size) add('link_not_in_export', page, [...missing].sort().slice(0, 8).join(', '));
    if (anchors.size) add('anchor_missing', page, [...anchors].slice(0, 8).join(', '));
    const candidates = text => (text || '').split(/,\s+/).map(item => item.trim().split(/\s+/)[0]).filter(Boolean);
    const styles = page.of('style').map(item => item.raw).concat(page.rel('stylesheet').map(item => { const url = local(item.attrs.href || '', page); return url ? site.text(safeDecode(url.pathname)) || '' : ''; }));
    const inCss = styles.flatMap(css => [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(match => match[1])).filter(href => !/^(?:data:|#|%23)/.test(href));
    const assets = page.elements.flatMap(item => [['img', 'script', 'video', 'iframe', 'source', 'audio', 'embed'].includes(item.tag) && item.attrs.src, item.attrs.poster, item.tag === 'link' && /stylesheet|icon|preload|manifest/i.test(item.attrs.rel || '') && item.attrs.href, ...(['img', 'source'].includes(item.tag) ? candidates(item.attrs.srcset) : [])]).filter(Boolean).concat(meta('og:image'), inCss.filter(href => href.startsWith('/')), page.of('style').map(item => item.raw).concat(page.elements.map(item => item.attrs.style || '')).flatMap(css => [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(match => match[1])).filter(href => !/^(?:data:|#|%23)/.test(href)));
    const gone = new Set(assets.map(href => exists(href, page)).filter(Boolean)); if (gone.size) add('asset_not_in_export', page, [...gone].sort().slice(0, 8).join(', '));
    if (assets.concat(inCss).some(href => /^http:\/\//i.test(href) && !isLocal(new URL(href).hostname))) add('mixed_content_review', page);
    page.assets = assets; page.styles = styles;

    // Sharing.
    const unshared = ['og:title', 'og:url', 'og:image', 'og:type', 'twitter:card'].filter(name => !meta(name).some(Boolean)); if (unshared.length) add('sharing_missing', page, unshared.join(', '));
    const icon = page.rel('icon').map(item => item.attrs.href).find(href => href && href !== 'data:,'); if (!icon && !has.has('/favicon.ico')) add('icon_missing', page);

    // One address per page.
    if (!own[0]?.trim()) add('canonical_missing', page);
    if (own.length > 1) add('canonical_multiple', page);
    if (own[0]?.trim() && !page.lost) {
      const url = (() => { try { return new URL(own[0]); } catch { return null; } })();
      if (!url || url.protocol !== 'https:' || url.hash || url.username) add('canonical_review', page, own[0]);
      else if (url.origin !== origin) add('address_mismatch', page, `${url.origin} instead of ${origin}`);
      else if (samePage(url.pathname) !== page.key || url.search) add('canonical_differs', page, own[0]);
      if (meta('og:url').some(Boolean) && !meta('og:url').some(value => sameAddress(value, own[0]))) add('sharing_url_mismatch', page);
    }
    if (page.lost) continue;

    const mark = ['robots', 'googlebot', 'bingbot'].flatMap(meta).join(',');
    page.hidden = hides(page);
    if (page.hidden && page !== home) add('index_exclusion_review', page);
    // Keeping a thank-you or privacy page out is ordinary. Keeping a page people look for out is not.
    if (!closed && !isPlain(page.key) && blocked(page.address).length) add('crawler_exclusion_review', page, blocked(page.address).join(' and '));
    if (/\bnosnippet\b|max-snippet\s*:\s*0\b/i.test(mark)) add('snippet_restricted', page);
    if (/\bnofollow\b/i.test(mark)) add('nofollow_review', page);
    for (const [name, value] of [['title', page.title[0]], ['description', meta('description')[0]], ['canonical', own[0]]]) { const key = plain(name === 'canonical' && value ? samePage(value) : value); if (key && !page.hidden) groups[name].set(key, [...(groups[name].get(key) || []), page]); }
    const everything = [page.title[0], meta('description')[0], page.text].join(' \n '), filler = PLACEHOLDER.exec(everything)?.[0] || page.elements.map(item => (item.children?.length === 1 && item.children[0].text !== undefined && !['script', 'style', 'code', 'pre'].includes(item.tag) ? item.children[0].text.trim() : '')).find(text => /^\$?(?:undefined|null|NaN)$/.test(text) || /^(?:TBC|TBD|TODO)$/.test(text))
      || [page.title[0], ...page.of('h1', 'h2', 'h3', 'h4').map(item => page.name(item))].find(text => UNFINISHED.test((text || '').trim()));
    if (filler) add('placeholder_left', page, filler);

    const alternates = page.rel('alternate').filter(item => item.attrs.hreflang).map(item => item.attrs.href || '');
    if (alternates.length) { const set = new Set(alternates.map(href => local(href, page)).filter(Boolean).map(url => samePage(url.pathname))); languages.set(page.key, set); if (!set.has(page.key)) add('hreflang_self_review', page); if (alternates.some(href => !/^https?:\/\//i.test(href))) add('hreflang_absolute_review', page); }

    // The picture a shared link shows.
    const share = meta('og:image')[0], shareUrl = share && local(share, page);
    if (share && !/^https:\/\//i.test(share) && !hostIn(share)) add('share_image_relative', page, share);
    if (shareUrl && has.has(safeDecode(shareUrl.pathname))) {
      const name = safeDecode(shareUrl.pathname), bytes = site.bytes(name), size = pictureSize(bytes);
      if (!size) add('share_image_format', page, path.extname(name)); else if (size.width < 1000 || size.height < 500) add('share_image_small', page, `${size.width} by ${size.height}`);
      if (!page.hidden) { const key = sha(bytes); shareImages.set(key, [...(shareImages.get(key) || []), page]); }
    }

    schema(page);
    answers(page);
    speed(page);
  }

  for (const [name, map] of Object.entries(groups)) for (const same of map.values()) if (same.length > 1) for (const page of same) add(`duplicate_${name}`, page, same.filter(one => one !== page).map(one => one.address).slice(0, 5).join(', '));
  for (const same of shareImages.values()) if (same.length > 1) for (const page of same) add('share_image_shared', page, `also on ${same.filter(one => one !== page).map(one => one.address).slice(0, 5).join(', ')}`);
  for (const [key, others] of languages) { const back = [...others].filter(other => keys.has(other) && !languages.get(other)?.has(key)); if (back.length) add('hreflang_return_review', keys.get(key), back.join(', ')); }
  for (const page of live) {
    if (page !== home && !incoming.has(page.key)) add('no_inbound_in_export', page);
    if (mapped.size && !mapped.has(page.key) && !page.hidden) add('not_in_sitemap', page);
    if (mapped.has(page.key) && page.hidden) add('excluded_in_sitemap', page);
  }

  // ---------------------------------------------------------------- structured data
  function schema(page) {
    const found = [], broken = page.jsonLd.some(item => item.broken); if (broken) add('jsonld_invalid', page);
    for (const { value } of page.jsonLd.filter(item => !item.broken)) { const some = [...nodes(value)]; if (!some.length) add('schema_shape_review', page); found.push(...some); }
    if (!page.jsonLd.length) { if (!page.hidden) add('schema_missing', page); return; }
    const types = new Set(), absent = new Set();
    for (const node of found) {
      const mine = typesOf(node); if (!mine.length) add('schema_shape_review', page);
      for (const type of mine) { types.add(type); if (!page.hidden) siteTypes.add(type); }
      for (const [type, fields] of [['Organization', ['name', 'url']], ['LocalBusiness', ['name']], ['Service', ['name', 'provider']], ['Product', ['name']], ['Article', ['headline']], ['SoftwareApplication', ['name']], ['BreadcrumbList', ['itemListElement']], ['FAQPage', ['mainEntity']], ['VideoObject', ['name', 'thumbnailUrl']]])
        if (mine.includes(type)) for (const field of fields) if (node[field] === undefined || node[field] === '' || (Array.isArray(node[field]) && !node[field].length)) absent.add(`${type} ${field}`);
      if (mine.includes('Product') && !['offers', 'review', 'aggregateRating'].some(field => node[field])) add('product_eligibility_review', page, node.name || '');
      if (mine.some(type => !NOT_BUSINESS.has(type)) && node.name) { const name = plain(node.name); businesses.set(name, node.name); page.business = true; }
      if (typeof node.url === 'string' && /^https?:/.test(node.url) && originOf(node.url) !== origin && !isLocal(new URL(node.url).hostname) && !mine.includes('Person')) add('schema_wrong_address', page, node.url);
    }
    if (absent.size) add('schema_fields_review', page, [...absent].join(', '));
    page.types = types; if (page.hidden) return;

    // The type fits the page.
    const has = (...names) => names.some(name => types.has(name)), section = page.key.split('/')[1] || '', depth = page.key.split('/').filter(Boolean).length;
    if (page === home && !page.business) add('schema_home_business', page);
    if (page !== home && !types.has('BreadcrumbList')) add('schema_breadcrumb_missing', page);
    if (depth > 1 && /^(?:services?|treatments?|repairs?|classes)$/.test(section) && !has('Service', ...PRODUCT, 'Course', 'Event')) add('schema_service_missing', page);
    if (depth > 1 && /^(?:products?|shop|store)$/.test(section) && !has(...PRODUCT, 'CollectionPage', 'ItemList')) add('schema_product_missing', page);
    if (depth > 1 && /^(?:blog|news|articles?|journal|guides?|stories|insights|posts?)$/.test(section) && !has(...ARTICLE, 'CollectionPage', 'HowTo')) add('schema_article_missing', page);
    const asked = questions(page).filter(item => item.answer);
    if ((asked.length >= 3 || (asked.length && /(?:^|[/-])(?:faqs?|questions)(?:$|[/-])/.test(page.key))) && !has('FAQPage', 'QAPage')) add('schema_faq_missing', page, `${asked.length} questions answered`);

    // Everything it claims is on the page or in the client's own facts.
    const said = plain(page.text), numbers = amounts(page.text), invented = new Set();
    for (const { value } of page.jsonLd.filter(item => !item.broken)) for (const node of deep(value)) {
      const mine = typesOf(node), claim = (field, ok) => { for (const value of list(node[field])) if (typeof value !== 'object' && String(value).trim() && !ok(value)) invented.add(`${field}: ${String(value).slice(0, 80)}`); };
      const onPage = value => said.includes(plain(value)), inFacts = (...values) => value => onPage(value) || plain(everyWord).includes(plain(value)) || values.flat().some(fact => plain(fact) === plain(value));
      const number = value => numbers.includes(Number(String(value).replace(/,/g, ''))) || (Number(value) === 0 && /\bfree\b/.test(said));
      for (const field of ['price', 'minPrice', 'maxPrice', 'lowPrice', 'highPrice', 'ratingValue', 'reviewCount', 'ratingCount']) claim(field, value => (/price/i.test(field) && !/\d/.test(String(value)) ? onPage(value) : number(value)));
      claim('telephone', value => numbers_.includes(phone(value)) || digits(everyWord).includes(phone(value)));
      claim('email', inFacts(business.email || '')); const place = business.address || {};
      claim('streetAddress', inFacts(place.street || '')); claim('postalCode', inFacts(place.postcode || '')); claim('addressLocality', inFacts(place.suburb || ''));
      claim('areaServed', inFacts(business.areas || [])); claim('openingHours', value => list(business.hours).some(hours => plain(hours) === plain(value)));
      claim('reviewBody', onPage); claim('award', onPage); claim('foundingDate', value => said.includes(String(value).slice(0, 4)));
      claim('datePublished', value => said.includes(String(value).slice(0, 4)));
      if (mine.includes('Question')) { claim('name', onPage); for (const reply of list(node.acceptedAnswer)) if (reply?.text && !onPage(String(reply.text).replace(/<[^>]+>/g, ' '))) invented.add(`answer: ${String(reply.text).slice(0, 80)}`); }
      if (mine.includes('Person')) claim('name', onPage);
      if (mine.some(type => /^(?:City|State|AdministrativeArea)$/.test(type))) claim('name', inFacts(business.areas || [], place.suburb || '', place.state || ''));
    }
    if (invented.size) add('schema_not_on_page', page, [...invented].slice(0, 6).join('; '));
  }
  if (businesses.size > 1) add('schema_several_businesses', null, [...businesses.values()].join(', '));
  const kind = site.state?.profile?.productKind;
  if (kind === 'service' && !siteTypes.has('Service')) add('schema_service_missing');
  if (kind === 'commerce' && !PRODUCT.some(type => siteTypes.has(type))) add('schema_product_missing');
  if (kind === 'saas-marketing' && !APP.some(type => siteTypes.has(type))) add('schema_software_missing');

  // ---------------------------------------------------------------- the main action
  // Only where the site is there to be contacted or tried, and not yet live: after that the opening is
  // the owner's choice, and nothing here should hold up a change to their opening hours. The opening is everything above the
  // first heading after the main one, and buttons that run a demonstration are not counted.
  if (home?.main && !site.state?.release && ['service', 'hybrid', 'saas-marketing'].includes(kind)) {
    const asks = node => all(node, 'form').some(form => form.attrs.role !== 'search' && all(form, 'input', 'textarea', 'select').some(field => !['hidden', 'submit', 'search'].includes(field.attrs.type)));
    const parts = [...walk(home.main)], top = parts.findIndex(item => item.tag === 'h1'), next = parts.findIndex((item, index) => index > top && item.tag === 'h2');
    const opening = next < 0 ? parts : parts.slice(0, next);
    // A page to get in touch on, without a form: a phone number or an email in its own words, or a calendar put there.
    const TOUCH = /\b(?:contact|call|ring|phone|book(?:ing|ings)?|enquir\w*|inquir\w*|quotes?|appointments?|reserv\w*|touch|ask|talk|speak|visit|find us|get started|hire|write to|email)\b/i;
    const touches = target => target.main && (/(?:^|[^\d.])(?:\+?\d[\d\s().-]{6,14}\d)(?!\d)/.test(target.mainText || '') || all(target.main, 'a').some(item => /^(?:tel|mailto|sms):/i.test(item.attrs.href || '')) || all(target.main, 'iframe').some(item => /^https?:/.test(item.attrs.src || '') && !/google\.[a-z.]+\/maps|maps\.google|openstreetmap|youtube|youtu\.be|vimeo|wistia|spotify|soundcloud/i.test(item.attrs.src)) || target.of('script', 'div').some(item => /calendly|cal\.com|acuityscheduling|squareup|setmore|simplybook|fresha|bookwhen|tidycal|savvycal|hsforms|typeform|jotform|tally\.so/i.test(`${item.attrs.src || ''} ${item.attrs['data-url'] || ''} ${item.attrs['data-tf-live'] ? 'typeform' : ''}`)));
    const reaches = (href, name = '') => {
      if (/^(?:tel|mailto|sms):/i.test(href)) return true;
      const url = local(href, home); if (!url) return /^https?:/i.test(href);
      const target = keys.get(samePage(url.pathname)), about = `${url.pathname} ${name} ${target?.of('h1').map(item => target.name(item)).join(' ') || ''}`, spot = url.hash.length > 1 && target?.byId.get(safeDecode(url.hash.slice(1)));
      if (url.hash.length > 1 && target === home) return Boolean(spot && (spot.tag === 'form' || asks(spot) || inside(spot, item => item.tag === 'form')));
      return Boolean(target && (asks(target.tree) || (TOUCH.test(about.replace(/[-_/]/g, ' ')) && touches(target))));
    };
    const presses = opening.filter(item => item.tag === 'a' && item.attrs.href?.trim() && !('hidden' in item.attrs) && home.name(item));
    const possible = live.some(page => asks(page.tree) || page.of('a').some(item => /^(?:tel|mailto):/i.test(item.attrs.href || '')));
    // What looks like a button says what the site wants. A big phone number can come first in the code and
    // still not look like something to press, so compare what is drawn as one: the header's, and the opening's first.
    const pressed = item => !all(item, 'h1', 'h2', 'h3', 'h4', 'p', 'img').length && drawnAsButton(home, item);
    // The first thing drawn as a button, or the first link when nothing is. A line of news above it doesn't count.
    const lead = presses.find(pressed) || presses[0];
    // A real button that opens the form: it names what it opens, or the only thing that could open is a dialog holding one.
    const opens = item => { const id = item.attrs['aria-controls'] || item.attrs.popovertarget || item.attrs.commandfor, target = id && home.byId.get(id); return target ? target.tag === 'form' || asks(target) : /\b(?:ask|enquir|inquir|contact|book|quote|touch|call|start|begin|talk|sign ?up|join)/i.test(home.name(item)) && home.of('dialog').some(asks); };
    const opener = opening.some(item => item.tag === 'button' && opens(item));
    if ((possible || presses.length) && !opener && !opening.some(item => item.tag === 'form' && asks({ children: [item] })) && !(lead && reaches(lead.attrs.href.trim(), home.name(lead)))) add('action_not_first', home, lead ? `the first one is "${home.name(lead).slice(0, 60)}"` : 'there is nothing to press');
    const place = item => { const href = item.attrs.href.trim(); if (/^(?:tel|sms):/i.test(href)) return href.replace(/\D/g, '').slice(-8); const url = local(href, home); return url ? samePage(url.pathname) : href.split('?')[0].toLowerCase(); };
    const button = presses.find(pressed), menu = item => inside(item, up => up.tag === 'nav');
    const boxed = home.of('header').filter(item => !inside(item, up => up.tag === 'main')).flatMap(item => all(item, 'a')).filter(item => item.attrs.href?.trim() && !('hidden' in item.attrs) && pressed(item));
    // A menu whose every link sits in a box is a menu.
    const header = boxed.filter(item => { const nav = menu(item), links = nav ? all(nav, 'a') : []; return reaches(item.attrs.href.trim(), home.name(item)) && !(links.length > 2 && links.every(link => boxed.includes(link))); });
    if (button && header.length && !header.some(item => place(item) === place(button))) add('action_split', home, `"${home.name(header[0]).slice(0, 60)}" in the header, "${home.name(button).slice(0, 60)}" in the opening`);
  }

  // ---------------------------------------------------------------- short answers in plain sight
  function answers(page) {
    const none = [], long = [];
    for (const item of questions(page)) { if (!item.answer) none.push(item.question); else if (count(item.first) > 80) long.push(item.question); }
    if (none.length) add('question_unanswered', page, none.slice(0, 5).join(' / '));
    if (long.length) add('answer_too_long', page, long.slice(0, 5).join(' / '));
  }
  if (!site.factsProblem && home) {
    const said = plain(home.text), summary = String(facts.summary || '').trim(), length = count(summary);
    const place = business.address || {}, places = [...list(business.areas), place.suburb].filter(Boolean), prices = list(business.prices).filter(Boolean);
    if (!summary) add('answer_missing', home);
    else {
      if (!said.includes(plain(summary))) add('answer_not_shown', home, summary);
      if (length > 60 || length < 6) add('answer_length', home, `${length} words`);
      const gaps = [[!plain(summary).includes(plain(facts.name)), 'who you are'], [places.length && !places.some(one => plain(summary).includes(plain(one))), 'where you work'], [prices.length && !prices.flatMap(amounts).some(one => amounts(summary).includes(one)), 'what it costs']].filter(([gap]) => gap).map(([, what]) => what);
      if (gaps.length) add('answer_incomplete', home, gaps.join(', '));
    }
    const site_ = plain(everyWord), every = digits(everyWord);
    const unused = [...[business.telephone, ...list(business.otherPhones)].filter(Boolean).map(one => [!every.includes(phone(one)), one]), [business.email && !site_.includes(plain(business.email)) && !live.some(page => page.html.toLowerCase().includes(`mailto:${business.email.toLowerCase()}`)), 'email address'], [place.street && !site_.includes(plain(place.street)), 'street address'], ...list(business.areas).map(area => [!site_.includes(plain(area)), area]), ...prices.map(price => [amounts(price).some(one => !amounts(everyWord).includes(one)), price])].filter(([gap]) => gap).map(([, what]) => what);
    if (unused.length) add('fact_not_shown', null, unused.join(', '));
    const hrefs = live.flatMap(page => page.of('a').map(item => item.attrs.href || '')), dialled = hrefs.filter(href => /^tel:/i.test(href) && digits(href).length > 6);
    // Every number on the pages has to be one the client gave, whether it can be tapped or not. Each
    // is its own finding, so an excuse for one says nothing about the next.
    const seen = new Map(live.flatMap(page => page.of('a').filter(item => dialled.includes(item.attrs.href || '')).map(item => [phone(item.attrs.href), (page.name(item).match(CALLED) || []).find(said => phone(said) === phone(item.attrs.href))?.trim() || item.attrs.href.slice(4)]).concat([...page.text.matchAll(CALLED)].map(match => [phone(match[0]), match[0].trim()]))));
    for (const [number, shown] of seen) if (!numbers_.includes(number)) add('fact_not_recorded', null, shown, shown);
    if (!business.email) for (const written of new Set(hrefs.filter(href => /^mailto:/i.test(href)).map(href => href.slice(7).split('?')[0].toLowerCase()))) add('fact_not_recorded', null, written, written);
    if (business.telephone && !dialled.length) add('phone_not_tappable');
    const blank = [[!business.telephone, 'phone number'], [!business.email, 'email address'], [!places.length, 'the areas you serve'], [!prices.length, 'prices'], [!list(business.hours).length, 'opening hours']].filter(([gap]) => gap).map(([, what]) => what);
    if (blank.length) notes.push(`Left out because you haven't given them: ${blank.join(', ')}. Nothing was made up to fill the gap.`);
  }

  // ---------------------------------------------------------------- things every site ships with
  const lost = pages.find(page => page.key === '/404');
  if (!lost) add('not_found_missing'); else if (!lost.of('a').some(item => local(item.attrs.href || '', lost)?.pathname === '/')) add('not_found_stranded', lost);
  if (site.vercel?.unreadable) add('host_settings_unread');
  const wanted = [['x-content-type-options', value => /nosniff/i.test(value)], ['referrer-policy', value => value && !/^unsafe-url$/i.test(value)], ['strict-transport-security', value => /max-age=[1-9]\d{5,}/.test(value)], ['content-security-policy', value => /default-src/.test(value) && /object-src 'none'/.test(value)], ['permissions-policy', Boolean], ['x-frame-options', value => /^(?:deny|sameorigin)$/i.test(value)]];
  if (!sets.length) add('headers_missing', null, 'none at all'); else if (site.onVercel && !site.vercel) add('headers_missing', null, 'nothing for Vercel, which is where this site is published');
  const lacking = new Set(sets.flatMap(set => wanted.filter(([name, ok]) => !ok(set[name] || '')).map(([name]) => name))); if (lacking.size) add('headers_missing', null, [...lacking].join(', '));
  for (const policy of new Set(sets.map(set => set['content-security-policy']).filter(Boolean))) for (const page of pages) {
    const stopped = new Set(); let form = false; const test = (directive, href) => { if (href && /^(?:https?:)?\/\//i.test(href) && !policyAllows(policy, directive, href, origin)) { stopped.add(new URL(href, origin).hostname); form ||= directive === 'form-action'; } };
    for (const item of page.elements) { const a = item.attrs; if (item.tag === 'script') test('script-src', a.src); if (item.tag === 'iframe') test('frame-src', a.src); if (item.tag === 'form') test('form-action', a.action); if (item.tag === 'link' && /stylesheet/i.test(a.rel || '')) test('style-src', a.href); if (item.tag === 'img') test('img-src', a.src); if (['video', 'audio'].includes(item.tag)) test('media-src', a.src); }
    for (const css of page.styles || []) for (const [, href] of css.matchAll(/@import\s+(?:url\()?["']?([^"')\s;]+)/g)) test('style-src', href);
    for (const text of page.of('script').filter(item => !item.attrs.src).map(item => item.raw).concat(scriptsOf(page).map(name => site.text(name) || ''))) for (const [, href] of text.matchAll(/\bfetch\(\s*["'`](https?:\/\/[^"'`]+)/g)) test('connect-src', href);
    if (stopped.size) add('policy_blocks_content', page, [...stopped].join(', '), undefined, form);
  }

  // ---------------------------------------------------------------- old addresses
  const map = site.map && !site.map.unreadable ? Object.entries(site.map) : [];
  if (site.map?.unreadable) add('redirects_unread');
  const moved = new Map(map.map(([from, to]) => [samePage(from), typeof to === 'string' ? to : to?.destination || '']));
  for (const [from, to] of moved) {
    const url = local(to);
    if (keys.has(from) || site.sources.has(from)) add('redirect_shadowed', null, from);
    if (url && !keys.has(samePage(url.pathname)) && !has.has(url.pathname) && !served(url.pathname)) add('redirect_broken', null, `${from} leads to ${to}`);
    if (url && moved.has(samePage(url.pathname))) add('redirect_broken', null, `${from} leads to another old address`);
    const wired = (site.text('/_redirects') || '').split('\n').some(line => samePage(line.trim().split(/\s+/)[0] || '') === from && line.trim()), onVercel = !site.vercel || list(site.vercel.redirects).some(rule => samePage(rule.source || '') === from);
    if (!keys.has(from) && !site.sources.has(from) && (!wired || !onVercel)) add('redirect_not_wired', null, from);
  }
  const everyForward = forwards({ redirectsFile: site.text('/_redirects'), vercel: site.vercel });
  for (const page of live) {
    const addresses = page.key === '/' ? ['/'] : [page.key, `${page.key}/`], away = everyForward.find(rule => addresses.some(address => rule.test.test(address)) && samePage((rule.to.startsWith(origin) ? rule.to.slice(origin.length) : rule.to) || '/') !== page.key);
    if (away) add('page_forwarded', page, `forwards to ${away.to}`);
  }
  // The old site's addresses have a list of their own. Without one, the routes in the profile are all there is.
  const gaps = oldSiteGaps(site.project, site.state), listed = Boolean(readList(site.project)?.pages?.length || readList(site.project)?.none);
  for (const line of preview ? [] : gaps.lost) add('old_fact_lost', null, line); for (const line of preview ? [] : gaps.made) add('fact_not_theirs', null, line); if (!preview) tell.push(...gaps.asks);
  if (gaps.unread) { const known = oldAddress(site.project, site.state); tell.push(known ? `Your old site at ${known} hasn't been read yet, so its old links lead nowhere here.` : "This site replaces an older one, and its old links lead nowhere yet. What was the old site's address?"); }
  const lost_ = gaps.nowhere.filter(from => !keys.has(from) && !moved.has(from)); if (lost_.length) tell.push(`${lost_.length} ${lost_.length === 1 ? 'page' : 'pages'} from your old site ${lost_.length === 1 ? 'has' : 'have'} no match on this one: ${grouped(lost_)}. Where should ${lost_.length === 1 ? 'it' : 'each'} lead, or shall I let ${lost_.length === 1 ? 'it' : 'them'} go?`);
  if (gaps.before.length) tell.push(stillRight(gaps.before));
  if (!listed && replaces(site.state)) for (const route of site.state.profile.routes || []) {
    if (route && typeof route === 'object' && /proposed/i.test(route.status || '')) continue;
    const value = typeof route === 'string' ? route : route?.path || route?.url || route?.value; if (typeof value !== 'string' || !/^(?:https?:\/\/\S+|\/\S*)$/.test(value) || /[*[\]]/.test(value)) continue;
    const key = samePage(new URL(value, 'https://old.invalid').pathname); if (!keys.has(key) && !moved.has(key) && !has.has(key) && !served(key)) add('old_address_lost', null, key);
  }

  // ---------------------------------------------------------------- the answer-engine summary
  const llms = site.text('/llms.txt');
  if (llms === null) add('llms_missing'); else { const dead = [...llms.matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]).filter(href => exists(href, home)); if (dead.length) add('llms_broken', null, dead.slice(0, 5).join(', ')); }

  // ---------------------------------------------------------------- what must never be published
  const drafts = site.names.filter(name => /^(?:_palate|directions|style-guide|\.palate|src)\/|palate\.project\.json$|\.map$|(?:^|\/)\.git\//.test(name)); if (drafts.length) add('draft_published', null, drafts.slice(0, 5).join(', '));
  for (const item of privateIn(site.root)) if (item.level !== 'unsure') add(item.level === 'private' ? 'secret_published' : 'settings_published', null, item.detail);
  const ids = facts.measurement || {};
  if ((ids.gtmId && (ids.ga4Id || ids.metaPixelId)) || (ids.ga4Id && !/^G-[A-Z0-9]+$/.test(ids.ga4Id)) || (ids.metaPixelId && !/^[1-9]\d+$/.test(ids.metaPixelId)) || (ids.gtmId && !/^GTM-[A-Z0-9]+$/.test(ids.gtmId))) add('measurement_id_wrong');
  for (const page of pages) if (page.of('script', 'noscript', 'iframe', 'img').some(item => { const text = `${item.attrs.src || ''} ${item.raw || ''}`; return !/privacy-choice/.test(text) && !/json/.test(item.attrs.type || '') && TAGS.some(tag => tag.test(text)); })) add('tracking_without_consent', page);

  // ---------------------------------------------------------------- speed
  function scriptsOf(page) {
    const seen = new Set(), queue = page.of('script').map(item => item.attrs.src).concat(page.rel('modulepreload').map(item => item.attrs.href)).filter(Boolean).map(href => local(href, page)?.pathname).filter(Boolean);
    for (const item of page.of('script').filter(one => !one.attrs.src && one.attrs.type === 'module')) for (const [, href] of item.raw.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)) { const url = local(href, page); if (url) queue.push(url.pathname); }
    while (queue.length) { const name = queue.pop(); if (seen.has(name) || !has.has(name)) continue; seen.add(name); for (const [, href] of (site.text(name) || '').matchAll(/(?:from|import)\s*["'](\.{0,2}\/[^"']+)["']/g)) queue.push(new URL(href, `https://x${name}`).pathname); }
    return [...seen];
  }
  function speed(page) {
    const main = page.main || page.tree, size = href => { const url = href && local(href, page), name = url && safeDecode(url.pathname); return name && has.has(name) ? site.size(name) : 0; };
    const heading = page.of('h2')[0]?.at ?? Infinity, first = all(main, 'img').find(item => item.at < heading && !(Number(item.attrs.width) < 300));
    if (first && /^lazy$/i.test(first.attrs.loading || '')) add('hero_lazy', page);
    const heavy = page.images.filter(item => { const set = (item.attrs.srcset || '').split(/,\s+/).map(part => part.trim().split(/\s+/)).filter(([, w]) => w && parseInt(w) <= 1280).map(([href]) => href); return Math.max(0, ...(set.length ? set : [item.attrs.src]).map(size)) > 400_000; });
    const behind = [...new Set(page.assets)].filter(href => /\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])/i.test(href) && !page.images.some(item => item.attrs.src === href || (item.attrs.srcset || '').includes(href)) && !page.meta('og:image').includes(href) && size(href) > 400_000);
    if (heavy.length || behind.length) add('image_heavy', page, heavy.map(item => item.attrs.src || '').concat(behind).map(href => path.basename(href).split('?')[0]).slice(0, 5).join(', '));
    const video = page.of('video').filter(item => 'autoplay' in item.attrs), weight = item => Math.max(size(item.attrs.src), ...all(item, 'source').map(one => size(one.attrs.src)), 0);
    if (video.some(item => weight(item) > 5_000_000 || !item.attrs.poster)) add('video_heavy', page);
    const script = scriptsOf(page).reduce((sum, name) => sum + gzipSync(site.bytes(name)).length, 0) + page.of('script').filter(item => !item.attrs.src && !/json/.test(item.attrs.type || '')).reduce((sum, item) => sum + gzipSync(item.raw).length, 0);
    if (script > 250_000) add('script_heavy', page, `${Math.round(script / 1000)} KB`);
    const whole = weigh(site, page, { file: href => { const url = local(href, page), name = url && safeDecode(url.pathname); return name && has.has(name) ? name : null; }, scripts: scriptsOf(page) });
    if (whole.over) add('page_weight', page, `about ${spoken(whole.total)}. The biggest: ${whole.biggest.join(', ')}`); else if (whole.heavy) heaviest.push([whole.total, page, whole.biggest]);
    if (gzipSync(page.html).length > 150_000) add('page_heavy', page, `${Math.round(gzipSync(page.html).length / 1000)} KB`);
    const faces = page.styles.flatMap(css => [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(match => match[1])), odd = new Set(), slow = new Set(); let fonts = 0; const counted = new Set();
    for (const face of faces) {
      const files = [...face.matchAll(/url\(\s*["']?([^"')]+)/g)].map(match => match[1]), name = /font-family\s*:\s*["']?([^"';]+)/.exec(face)?.[1] || 'a font';
      if (files.length && !files.some(href => /\.woff2(?:$|[?#])|^data:[^,]*woff2/i.test(href)) && !/woff2/.test(face)) odd.add(name);
      if (files.length && !/font-display\s*:\s*(?:swap|fallback|optional)/i.test(face)) slow.add(name);
      if (!/unicode-range/.test(face)) for (const href of files) { const url = local(href, page); if (url && !counted.has(url.pathname)) { counted.add(url.pathname); fonts += size(href); } }
    }
    if (odd.size) add('font_format', page, [...odd].join(', ')); if (slow.size) add('font_display', page, [...slow].join(', ')); if (fonts > 300_000) add('fonts_heavy', page, `${Math.round(fonts / 1000)} KB`);
    if (page.rel('stylesheet').some(item => /fonts\.(?:googleapis|gstatic)|use\.typekit|fonts\.bunny/i.test(item.attrs.href || '')) || page.styles.some(css => /@import[^;]*(?:fonts\.googleapis|typekit)/i.test(css))) add('font_outside', page);
  }
  heaviest.sort((a, b) => b[0] - a[0]); if (heaviest.length) notes.push(`${heaviest.length === 1 ? 'One page is' : `${heaviest.length} pages are`} heavier than they should be on a phone. ${heaviest[0][1] === home ? 'The home page' : heaviest[0][1].address} is about ${spoken(heaviest[0][0])}, and the aim is under 1.6 MB. The biggest: ${heaviest[0][2].join(', ')}. Shrink those first.`);
  // A page can give other hours for a good reason, such as the phone line, so this asks and never stops anything.
  const { leave } = readLedger(site.project), differ = live.flatMap(page => otherHours(page.text, list(business.hours)).filter(said => !leave.some(line => line.says.replace(/\s+/g, ' ').includes(said))).map(said => [page, said])); // the owner has said those are somebody else's
  if (differ.length) notes.push(`${differ[0][0] === home ? 'The home page' : differ[0][0].address} says "${differ[0][1]}", and the recorded opening hours don't.${differ.length > 1 ? ` So do ${differ.length - 1} other places.` : ''} If that's a mistake, change it with \`fact\`. If it's something else, such as the phone line, leave it.`);
  return { found, notes, tell, pages: live.length, origin };
}

const safeDecode = value => { try { return decodeURIComponent(value); } catch { return value; } };
const sameAddress = (a, b) => { try { const [x, y] = [new URL(a), new URL(b)]; return x.origin === y.origin && samePage(x.pathname) === samePage(y.pathname) && x.search === y.search; } catch { return a === b; } };
/** Real questions a visitor asks, with what follows each one. "Ready to start?" is an invitation, not a question. */
export function questions(page) {
  const out = [], body = page.main || page.tree, order = [...walk(body)];
  const asks = text => /^(?:who|what|where|when|why|how|which|do|does|can|is|are|will|should|could)\b.*\?$/i.test(text.trim());
  for (const item of order) {
    if (!/^(?:h[1-6]|summary|dt)$/.test(item.tag) || !asks(words(item)) || (/^h[1-6]$/.test(item.tag) && inside(item, one => one.tag === 'summary'))) continue;
    let first = '', text = '';
    if (item.tag === 'summary') { const rest = item.parent.children.filter(child => child !== item); text = words({ children: rest }); first = rest.filter(child => child.tag).flatMap(child => [child, ...walk(child)]).find(child => ['p', 'li'].includes(child.tag)); first = first ? words(first) : text; }
    else {
      // Everything up to the next heading or question, wherever it sits in the page.
      const end = [...walk(item)].at(-1) || item, from = order.indexOf(end) + 1;
      for (const next of order.slice(from)) { if (/^(?:h[1-6]|summary|dt)$/.test(next.tag)) break; if (!['p', 'li', 'dd', 'td', 'blockquote'].includes(next.tag) || inside(next, one => 'hidden' in one.attrs) || 'hidden' in next.attrs || inside(next, one => ['p', 'li', 'dd'].includes(one.tag) && order.indexOf(one) >= from)) continue; const said = words(next); if (!said) continue; first ||= said; text += ` ${said}`; }
      if (!text) { const next = item.parent.children.slice(item.parent.children.indexOf(item) + 1).find(child => child.tag); if (next && !/^(?:h[1-6]|dt|a|button|form|nav|details)$/.test(next.tag)) { text = words({ children: [next] }); first = text; } }
      if (!text) { const after = item.parent.children.slice(item.parent.children.indexOf(item) + 1), stop = after.findIndex(child => child.tag); text = words({ children: stop < 0 ? after : after.slice(0, stop) }); first = text; }
    }
    out.push({ question: words(item), answer: count(text) >= 2 ? text.trim() : '', first });
  }
  return out;
}
/** Width and height from the file itself. */
function pictureSize(b) {
  if (b.length > 24 && b.toString('latin1', 1, 4) === 'PNG') return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') { const bits = b.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }; }
  }
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xff) { i++; continue; } const marker = b[i + 1]; if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }; i += 2 + b.readUInt16BE(i + 2); }
  return null;
}
