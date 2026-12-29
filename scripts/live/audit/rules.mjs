// The two file formats search engines read first: robots.txt and the sitemap.
const literal = value => encodeURI(value).replace(/%25([\da-f]{2})/gi, '%$1').replace(/%([\da-f]{2})/gi, (all, hex) => { const c = String.fromCharCode(parseInt(hex, 16)); return /[\w.~-]/.test(c) ? c : all.toUpperCase(); });

/** May this crawler read this path? Longest rule wins, and allow wins a tie, as Google reads it. */
export function allowed(robots, agent, address) {
  const target = literal(address), groups = []; let names = [], rules = [];
  for (const line of robots.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const [key, ...rest] = line.split('#')[0].split(':'), name = key.trim().toLowerCase(), value = rest.join(':').trim();
    if (name === 'user-agent') { if (rules.length) { groups.push([names, rules]); names = []; rules = []; } names.push(value.toLowerCase()); }
    else if ((name === 'allow' || name === 'disallow') && names.length) rules.push([literal(value), name === 'allow']);
  }
  groups.push([names, rules]);
  const token = groups.some(([list]) => list.includes(agent.toLowerCase())) ? agent.toLowerCase() : '*';
  const matches = rule => {
    const exact = rule.endsWith('$'), pieces = rule.replace(/\$$/, '').split('*');
    if (!target.startsWith(pieces[0])) return false;
    if (pieces.length === 1) return !exact || target === pieces[0];
    let at = pieces[0].length;
    for (const part of pieces.slice(1, -1)) { const found = target.indexOf(part, at); if (found < 0) return false; at = found + part.length; }
    const last = pieces.at(-1);
    return exact ? target.slice(at).endsWith(last) : target.slice(at).includes(last);
  };
  let best = [0, true];
  for (const [list, set] of groups) if (list.includes(token)) for (const [rule, allow] of set) if (rule && matches(rule)) { const length = rule.replace(/\$$/, '').length; if (length > best[0] || (length === best[0] && allow)) best = [length, allow]; }
  return best[1];
}

/** 'index' or 'urls' with its addresses, or the reason it can't be read. */
export function readSitemap(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { broken: true };
  const body = xml.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, '').trim(), stack = [];
  for (const [, close, name, self] of body.matchAll(/<(\/?)([\w:-]+)(?:\s[^<>]*?)?(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name); else if (stack.pop() !== name) return { broken: true };
  }
  const root = /^<(urlset|sitemapindex)\b([^>]*)>/.exec(body);
  if (stack.length || !root) return { broken: true };
  const items = [...body.matchAll(root[1] === 'urlset' ? /<url>([\s\S]*?)<\/url>/g : /<sitemap>([\s\S]*?)<\/sitemap>/g)].map(match => [...match[1].matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/g)].map(loc => loc[1].replace(/&amp;/g, '&')));
  if (!items.length) return { broken: true };
  return { kind: root[1] === 'urlset' ? 'urls' : 'index', namespace: /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(root[2]), badEntry: items.some(locs => locs.length !== 1), addresses: items.flat() };
}

/** Response headers a static host would add to every page, from _headers or vercel.json. */
export function everyPageHeaders({ headersFile, vercel }) {
  const sets = [];
  if (headersFile !== null) {
    const found = {}; let here = false;
    for (const line of headersFile.split(/\r?\n/)) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      if (/^\S/.test(line)) here = line.trim() === '/*';
      else if (here) { const at = line.indexOf(':'); if (at > 0) found[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim(); }
    }
    sets.push(found);
  }
  if (vercel && !vercel.unreadable) {
    const found = {};
    for (const rule of Array.isArray(vercel.headers) ? vercel.headers : []) if (/^\/(?:\(\.\*\)|:path\*|\(\?:\.\*\))$/.test(rule?.source || '') && !rule.has && !rule.missing) for (const header of rule.headers || []) found[String(header.key).toLowerCase()] = String(header.value);
    sets.push(found);
  }
  return sets;
}

/** Does a Content-Security-Policy let this address through? */
export function policyAllows(policy, directive, address, origin) {
  const rules = Object.fromEntries(policy.split(';').map(part => part.trim().split(/\s+/)).filter(part => part[0]).map(([name, ...values]) => [name.toLowerCase(), values]));
  const list = rules[directive] ?? (directive === 'form-action' ? null : rules['default-src']);
  if (!list) return true;
  let url; try { url = new URL(address, origin); } catch { return true; }
  return list.some(value => {
    if (value === "'self'") return url.origin === origin;
    if (value === '*') return /^https?:$/.test(url.protocol);
    if (/^[a-z][a-z\d+.-]*:$/i.test(value)) return url.protocol === value.toLowerCase();
    const [, scheme, host] = /^(?:([a-z][a-z\d+.-]*):\/\/)?([^/:]+)/i.exec(value) || [];
    if (!host || host.startsWith("'") || (scheme && url.protocol !== `${scheme.toLowerCase()}:`)) return false;
    return host.startsWith('*.') ? url.hostname.endsWith(host.slice(1)) : url.hostname === host;
  });
}

const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** An address rule from a host's settings, such as /api/:path*, /api/(.*), /:id(\\d+) or /api/*, as a pattern for a whole address. Throws at one it can't read. */
export const patternOf = source => new RegExp(`^${source.split(/(:\w+(?:\([^)]*\))?[*+?]?|\([^)]*\)[*+?]?|\*)/).map((part, index) => { if (!(index % 2)) return escaped(part); const [, own, many] = /^(?::\w+)?(?:\(([^)]*)\))?([*+?]?)$/.exec(part) || []; return part === '*' ? '.*' : own ? `(?:${own})${many}` : /[*+]/.test(many) ? '.*' : many ? '[^/]*' : '[^/]+'; }).join('')}$`);

/** Every address a host file forwards, as { test, source, to }. Rules for one visitor or host only are left out. */
export function forwards({ redirectsFile, vercel }) {
  const out = [], compile = (source, shape) => { try { out.push({ ...shape, source, test: patternOf(source) }); } catch { /* a pattern this can't read forwards nothing it can name */ } };
  for (const rule of vercel && !vercel.unreadable && Array.isArray(vercel.redirects) ? vercel.redirects : []) if (typeof rule?.source === 'string' && !rule.has && !rule.missing) compile(rule.source, { to: String(rule.destination ?? '') });
  for (const line of (redirectsFile || '').split(/\r?\n/)) { const [from, to, status = '301', ...more] = line.trim().split(/\s+/); if (from?.startsWith('/') && to && /^30[12378]!?$/.test(status) && !more.length) compile(from, { to }); }
  return out;
}
