// Seeds real faults into a finished site, one at a time, and checks that the site's own audit
// command names each one. The site is made with `init`, built with the real `npm run build`, and
// audited through its own copy of the command with a bare environment, so nothing here leans on
// the plugin. A fault in the source is built for real; one the starter prevents is put into the
// finished copy by hand. Needs an npm install, so it is on run.sh's slow list.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { WORDS } from '../live/audit/words.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-audit-fixtures-'));
const project = path.join(root, 'site'), saved = path.join(root, 'saved');
const bare = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: os.tmpdir(), ...(process.env.npm_config_cache ? { npm_config_cache: process.env.npm_config_cache } : {}) };
const run = (command, args, env = {}) => spawnSync(command, args, { cwd: project, encoding: 'utf8', env: { ...bare, ...env }, maxBuffer: 1 << 26 });
const PARTS = ['src', 'public', 'dist', '.palate/audit-exceptions.json', '.palate/old-site.json', 'vercel.json', 'palate.project.json', 'enquiries.json'];
const copy = (from, to) => { for (const name of PARTS) { fs.rmSync(path.join(to, name), { recursive: true, force: true }); if (fs.existsSync(path.join(from, name))) fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true, preserveTimestamps: true }); } };
const at = name => path.join(project, name);
const read = name => fs.readFileSync(at(name), 'utf8');
const write = (name, value) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), value); };
const swap = (name, from, to) => { const text = read(name); assert.ok(from instanceof RegExp ? from.test(text) : text.includes(from), `${name} has nothing to change: ${from}`); write(name, text.replace(from, to)); };
const build = env => { const result = run('npm', ['run', 'build'], env); assert.equal(result.status, 0, result.stdout + result.stderr); };
const audit = (kind = 'details') => run(process.execPath, ['scripts/palate.mjs', 'audit', kind]);
const later = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const canvas = () => createRequire(at('package.json'))('@napi-rs/canvas');
const picture = (name, width, height, type = 'image/jpeg', noisy = false) => { const c = canvas().createCanvas(width, height), x = c.getContext('2d'); x.fillStyle = '#1d4e6b'; x.fillRect(0, 0, width, height); if (noisy) { const data = x.getImageData(0, 0, width, height); let seed = 7; for (let i = 0; i < data.data.length; i++) if (i % 4 < 3) data.data[i] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16; x.putImageData(data, 0, 0); } write(name, c.toBuffer(type)); };
const page = (name, body, props = `title="${name} | Harbour Drain Co" description="About ${name}."`) => write(`src/pages/${name}.astro`, `---\nimport Page from '../components/Page.astro';\n---\n<Page ${props}><h1>${name}</h1>${body}</Page>\n`);
const linked = name => swap('src/components/Page.astro', '<a href="/about/">About</a>', `<a href="/about/">About</a><a href="/${name}/">${name}</a>`);
const HOME = 'dist/index.html', ABOUT = 'src/pages/about.astro', DRAINS = 'dist/services/blocked-drains/index.html';
const about = extra => swap(ABOUT, '</Page>', `${extra}</Page>`);
/** What was kept from an old website that said just what this one does, and `more`. */
const collected = (more = []) => write('.palate/old-site.json', JSON.stringify({ url: 'https://old-drains.example', pages: [{ from: '/', title: '', to: '/', how: 'same' }], kept: { facts: [
  { id: 'phone-1111', kind: 'phone', value: '0255500142', key: '0255500142', shown: '02 5550 0142', pages: ['/'] }, { id: 'email-1111', kind: 'email', value: 'hello@harbourdrainco.example', key: 'hello@harbourdrainco.example', shown: 'hello@harbourdrainco.example', pages: ['/'] },
  { id: 'hours-1111', kind: 'hours', value: 'Mo-Su 06:00-20:00', key: 'Mo-Su 06:00-20:00', rules: ['Mo-Su 06:00-20:00'], shown: 'Every day 6am to 8pm', pages: ['/'] }, { id: 'price-1111', kind: 'price', value: 'Blocked drain: from $180', thing: 'Blocked drain', amount: '$180', amountKey: '$180', key: 'blocked drain|$180', shown: 'from $180', pages: ['/'] }, ...more], figures: { money: ['$180', '$240'], claims: [], phones: ['0255500142'], numbers: ['180', '240'] }, left: {}, said: {} } }));
const profile = change => { const state = JSON.parse(read('palate.project.json')); state.profile = { ...state.profile, ...change }; write('palate.project.json', JSON.stringify(state)); };

// [what went wrong, the finding expected, the page it is on or null, how it is seeded, build settings or false for no build]
const FAULTS = [
  // Hidden from search, or pointing at this computer.
  ['nobody ever gave the site its address', 'address_unknown', null, () => swap('src/site.ts', "url: 'https://www.harbourdrainco.example'", "url: ''"), {}],
  ['the same site also hides itself', 'hidden_from_search', null, () => swap('src/site.ts', "url: 'https://www.harbourdrainco.example'", "url: ''"), {}],
  ['and names localhost', 'local_address', '/', () => swap('src/site.ts', "url: 'https://www.harbourdrainco.example'", "url: ''"), {}],
  ['the address was left as localhost', 'local_address', '/about/', () => swap('src/site.ts', 'https://www.harbourdrainco.example', 'http://localhost:4321'), {}],
  ['built as a preview by a setting', 'hidden_from_search', null, () => {}, { SITE_ENV: 'preview' }],
  ['built as a preview by Vercel', 'hidden_from_search', null, () => {}, { VERCEL_ENV: 'preview' }],
  ['built as a preview by Netlify', 'hidden_from_search', null, () => {}, { NETLIFY: 'true', CONTEXT: 'deploy-preview' }],
  ['built from another branch on Cloudflare', 'hidden_from_search', null, () => {}, { CF_PAGES: '1', CF_PAGES_BRANCH: 'redesign' }],
  ['a leftover file closes the site to crawlers', 'hidden_from_search', null, () => { write('public/robots.txt', 'User-agent: *\nDisallow: /\n'); fs.rmSync(at('src/pages/robots.txt.ts')); }, {}],
  ['only Bing is shut out', 'hidden_from_search', null, () => write('dist/robots.txt', `User-agent: Bingbot\nDisallow: /\n\n${read('dist/robots.txt')}`), false],
  ['the home page asks not to be listed', 'hidden_from_search', '/', () => swap('src/pages/index.astro', 'description={site.description}', 'description={site.description} noindex'), {}],
  ['a host setting hides every page', 'hidden_from_search', null, () => swap('vercel.json', '"X-Frame-Options"', '"X-Robots-Tag", "value": "noindex" }, { "key": "X-Frame-Options"'), {}],
  ['a host file hides every page', 'hidden_from_search', null, () => swap('public/_headers', '  X-Frame-Options', '  X-Robots-Tag: noindex\n  X-Frame-Options'), {}],
  ['a host setting hides one page', 'index_exclusion_review', '/about/', () => swap('vercel.json', '"headers": [', '"headers": [ { "source": "/about", "headers": [{ "key": "X-Robots-Tag", "value": "noindex" }] },'), false],
  ['the address is still the example one', 'address_unknown', null, () => swap('src/site.ts', 'https://www.harbourdrainco.example', 'https://www.example.com'), {}],
  ['the site was built for another address', 'address_mismatch', '/about/', () => {}, { SITE_URL: 'https://harbour-drain-co.netlify.example' }],
  ['a page is hidden and nobody said why', 'index_exclusion_review', '/services/blocked-drains/', () => swap('src/pages/services/blocked-drains.astro', '<Page ', '<Page noindex '), {}],
  ['a folder is closed to crawlers', 'crawler_exclusion_review', '/services/', () => swap('dist/robots.txt', 'Allow: /', 'Allow: /\nDisallow: /services/'), false],
  ['a script still calls this computer', 'script_calls_here', null, () => write('dist/_astro/enquiry.js', "fetch('http://localhost:3000/api')"), false],
  ['a page tells Google to show no words', 'snippet_restricted', '/about/', () => swap('dist/about/index.html', '<head>', '<head><meta name="robots" content="max-snippet:0">'), false],
  ['a page tells Google to ignore its links', 'nofollow_review', '/about/', () => swap('dist/about/index.html', '<head>', '<head><meta name="robots" content="nofollow">'), false],

  // One address per page.
  ['no real address given', 'canonical_missing', '/', () => swap(HOME, /<link rel="canonical"[^>]*>/, ''), false],
  ['two real addresses given', 'canonical_multiple', '/', () => swap(HOME, '</head>', '<link rel="canonical" href="https://www.harbourdrainco.example/"></head>'), false],
  ['a service page claims to be the home page', 'canonical_differs', '/services/blocked-drains/', () => swap(DRAINS, /(<link rel="canonical" href="[^"]*example\/)[^"]*/, '$1'), false],
  ['a page gives its credit to another site', 'address_mismatch', '/services/blocked-drains/', () => swap(DRAINS, 'rel="canonical" href="https://www.harbourdrainco.example', 'rel="canonical" href="https://www.other-plumber.example'), false],
  ['the real address has a # on it', 'canonical_review', '/', () => swap(HOME, 'rel="canonical" href="https://www.harbourdrainco.example/"', 'rel="canonical" href="https://www.harbourdrainco.example/#top"'), false],
  ['the shared address is another page', 'sharing_url_mismatch', '/', () => swap(HOME, 'property="og:url" content="https://www.harbourdrainco.example/"', 'property="og:url" content="https://www.harbourdrainco.example/about/"'), false],
  ['two pages claim one address', 'duplicate_canonical', '/about/', () => swap('dist/about/index.html', /rel="canonical" href="[^"]*"/, 'rel="canonical" href="https://www.harbourdrainco.example/contact/"'), false],

  // robots.txt and the sitemap.
  ['no instructions for crawlers', 'robots_missing_or_unread', null, () => fs.rmSync(at('dist/robots.txt')), false],
  ['a web page saved as robots.txt', 'robots_format_review', null, () => write('dist/robots.txt', '<html><body>Not found</body></html>'), false],
  ['the sitemap line points elsewhere', 'sitemap_declaration_review', null, () => swap('dist/robots.txt', 'sitemap-index.xml', 'sitemap.xml'), false],
  ['no sitemap', 'sitemap_missing', null, () => { for (const name of ['sitemap-index.xml', 'sitemap-0.xml']) fs.rmSync(at(`dist/${name}`)); }, false],
  ['half a sitemap', 'sitemap_parse_review', null, () => write('dist/sitemap-0.xml', read('dist/sitemap-0.xml').slice(0, 700)), false],
  ['the sitemap index names a missing file', 'sitemap_child_unchecked', null, () => fs.rmSync(at('dist/sitemap-0.xml')), false],
  ['the sitemap lists another website', 'sitemap_origin_review', null, () => swap('dist/sitemap-0.xml', '<loc>https://www.harbourdrainco.example/about/', '<loc>https://www.other-plumber.example/about/'), false],
  ['the sitemap lists a page that is gone', 'sitemap_not_in_export', null, () => swap('dist/sitemap-0.xml', '/about/<', '/team/<'), false],
  ['the sitemap leaves a page out', 'not_in_sitemap', '/about/', () => swap('dist/sitemap-0.xml', /<url><loc>[^<]*\/about\/<\/loc><\/url>/, ''), false],
  ['the sitemap lists a hidden page', 'excluded_in_sitemap', '/thanks/', () => swap('dist/sitemap-0.xml', '/about/<', '/thanks/<'), false],
  ['the sitemap lists an old address', 'sitemap_redirect', null, () => swap('dist/sitemap-0.xml', '/about/<', '/our-services/<'), false],
  ['the sitemap lists a search result', 'sitemap_variant_unchecked', null, () => swap('dist/sitemap-0.xml', '/about/<', '/about/?q=1<'), false],
  ['an old sitemap was left behind', 'sitemap_unreferenced_review', null, () => write('public/sitemap-old.xml', read('dist/sitemap-0.xml')), {}],

  // What a page says about itself.
  ['a page with no title', 'title_missing', '/about/', () => swap(ABOUT, 'title="About Harbour Drain Co"', 'title=""'), {}],
  ['a page with two titles', 'title_multiple', '/about/', () => swap('dist/about/index.html', '</head>', '<title>Again</title></head>'), false],
  ['a page with no description', 'description_missing', '/about/', () => swap(ABOUT, /description="[^"]*"/, 'description=""'), {}],
  ['a title used twice', 'duplicate_title', '/about/', () => swap(ABOUT, 'title="About Harbour Drain Co"', 'title="Drain guides | Harbour Drain Co"'), {}],
  ['a description used twice', 'duplicate_description', '/about/', () => swap(ABOUT, /description="[^"]*"/, 'description="Short guides to keeping drains clear."'), {}],
  ['no language', 'language_missing', '/about/', () => swap('dist/about/index.html', ' lang="en-AU"', ''), false],
  ['two main headings', 'h1_review', '/about/', () => about('<h1>Our people</h1>'), {}],
  ['a heading that is only a picture with no words', 'h1_empty_review', '/about/', () => swap(ABOUT, '<h1>About us</h1>', '<h1><img src="/icon.png" alt="" width="20" height="20" /></h1>'), {}],
  ['no main area', 'main_missing', '/about/', () => swap('dist/about/index.html', /<main[^>]*>([\s\S]*)<\/main>/, '<div>$1</div>'), false],
  ['stand-in text left behind', 'placeholder_left', '/about/', () => about('<p>Lorem ipsum dolor sit amet.</p>'), {}],
  ['a price that came out as undefined', 'placeholder_left', '/about/', () => about('<p>{String(undefined)}</p>'), {}],
  ['a language list that does not link back', 'hreflang_return_review', '/about/', () => swap('dist/about/index.html', '</head>', '<link rel="alternate" hreflang="en" href="https://www.harbourdrainco.example/about/"><link rel="alternate" hreflang="fr" href="https://www.harbourdrainco.example/contact/"></head>'), false],
  ['an empty page', 'page_unread', '/about/', () => write('dist/about/index.html', ''), false],

  // Sharing and the icon.
  ['one picture for every page', 'share_image_shared', '/about/', () => { picture('public/share.jpg', 1200, 630); swap('src/components/Page.astro', '<BaseLayout {...page as any}>', '<BaseLayout {...page as any} image="/share.jpg">'); }, {}],
  ['a tiny sharing picture', 'share_image_small', '/about/', () => { picture('public/small.jpg', 300, 157); swap(ABOUT, '<Page ', '<Page image="/small.jpg" '); }, {}],
  ['a sharing picture no app can show', 'share_image_format', '/about/', () => { write('public/share.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"/>'); swap(ABOUT, '<Page ', '<Page image="/share.svg" '); }, {}],
  ['a sharing picture that is missing', 'asset_not_in_export', '/about/', () => swap(ABOUT, '<Page ', '<Page image="/gone.jpg" '), {}],
  ['no sharing details', 'sharing_missing', '/about/', () => swap('dist/about/index.html', /<meta property="og:image"[^>]*>/, ''), false],
  ['no icon', 'icon_missing', '/', () => swap('src/layouts/BaseLayout.astro', '<link rel="icon" href={icon} />', ''), {}],

  // Labels for search engines.
  ['broken labels', 'jsonld_invalid', '/', () => swap(HOME, '{"@context":', '{"@context"'), false],
  ['no labels', 'schema_missing', '/about/', () => swap('dist/about/index.html', /<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''), false],
  ['a made-up star rating', 'schema_not_on_page', '/services/camera-inspections/', () => { swap('src/pages/services/camera-inspections.astro', 'price: 240 })}', "price: 240 }), aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.9, reviewCount: 212 } }}"); swap('src/pages/services/camera-inspections.astro', 'jsonLd={service(', 'jsonLd={{ ...service('); }, {}],
  ['a price the page does not show', 'schema_not_on_page', '/services/camera-inspections/', () => swap('src/pages/services/camera-inspections.astro', 'price: 240', 'price: 95'), {}],
  ['a question answered only for robots', 'schema_not_on_page', '/questions/', () => swap('src/pages/questions.astro', '{items.map(', '{items.slice(1).map('), {}],
  ['services with no label', 'schema_service_missing', '/services/blocked-drains/', () => swap('src/pages/services/blocked-drains.astro', / jsonLd=\{service\([\s\S]*?\)\}>/, '>'), {}],
  ['an article with no label', 'schema_article_missing', '/guides/tree-roots/', () => swap('src/pages/guides/tree-roots.astro', / jsonLd=\{article\([\s\S]*?\)\}>/, '>'), {}],
  ['questions with no label', 'schema_faq_missing', '/questions/', () => swap('src/pages/questions.astro', ' jsonLd={faq(items)}', ''), {}],
  ['a home page that names no business', 'schema_home_business', '/', () => swap(HOME, '"@type":"Plumber"', '"@type":"WebPage"'), false],
  ['a page with no place in the site', 'schema_breadcrumb_missing', '/about/', () => swap('dist/about/index.html', '"@type":"BreadcrumbList"', '"@type":"ItemList"'), false],
  ['labels copied from another business', 'schema_wrong_address', '/', () => swap(HOME, '"url":"https://www.harbourdrainco.example/"', '"url":"https://www.other-plumber.example/"'), false],
  ['two business names', 'schema_several_businesses', null, () => swap(ABOUT, '<Page ', "<Page jsonLd={{ '@type': 'Plumber', name: 'Dockside Drains' }} "), {}],
  ['a shop with no product labels', 'schema_product_missing', null, () => profile({ productKind: 'commerce', platform: 'unknown' }), false],
  ['a software product with no label', 'schema_software_missing', null, () => profile({ productKind: 'saas-marketing', platform: 'unknown' }), false],
  ['a product with no price', 'product_eligibility_review', '/about/', () => swap(ABOUT, '<Page ', "<Page jsonLd={{ '@type': 'Product', name: 'Drains' }} "), {}],

  // Short answers in plain sight.
  ['no short answer written', 'answer_missing', '/', () => swap('src/site.ts', /summary: '[^']*'/, "summary: ''"), {}],
  ['the short answer is not on the home page', 'answer_not_shown', '/', () => swap('src/pages/index.astro', '<p>{site.summary}</p>', ''), {}],
  ['the short answer leaves out where and how much', 'answer_incomplete', '/', () => swap('src/site.ts', /summary: '[^']*'/, "summary: 'Harbour Drain Co clears blocked drains quickly, seven days a week.'"), {}],
  ['a question with no answer', 'question_unanswered', '/about/', () => about('<h2>What areas do you cover?</h2><h2>Our van</h2><p>It is orange.</p>'), {}],
  ['an answer hidden from readers', 'question_unanswered', '/about/', () => about('<h2>What areas do you cover?</h2><div hidden><p>Newcastle and Lake Macquarie.</p></div>'), {}],
  ['an answer that rambles', 'answer_too_long', '/about/', () => about(`<h2>How long does it take?</h2><p>${'Well it depends on many things. '.repeat(20)}</p>`), {}],
  ['a price the client gave appears nowhere', 'fact_not_shown', null, () => swap('src/site.ts', "'Camera inspection $240'", "'Camera inspection $240', 'Pipe relining from $950'"), {}],
  ['the page shows a different phone number', 'fact_not_recorded', null, () => swap('src/components/Page.astro', 'const phone = site.business.telephone;', "const phone = '02 5550 0199';"), {}],
  ['a wrong phone number typed as plain words', 'fact_not_recorded', null, () => about('<p>After hours call (02) 5550 0163.</p>'), {}],
  ['the phone number cannot be tapped', 'phone_not_tappable', null, () => swap('src/components/Page.astro', /<a href=\{`tel:[^>]*>\{phone\}<\/a>/, '{phone}'), {}],

  // Links, forms, missing pages and old addresses.
  ['a mistyped link', 'link_not_in_export', '/about/', () => about('<p><a href="/servces/">Services</a></p>'), {}],
  ['a link to nowhere', 'link_empty', '/about/', () => about('<p><a href="#">Read more</a></p>'), {}],
  ['a link to a missing part of a page', 'anchor_missing', '/about/', () => about('<p><a href="/services/#prices">Prices</a></p>'), {}],
  ['a button with only a picture in it', 'link_unnamed', '/about/', () => about('<button><svg viewBox="0 0 1 1"><path d="M0 0h1v1z" /></svg></button>'), {}],
  ['a broken email link', 'contact_link_broken', '/about/', () => about('<p><a href="mailto:hello">Email</a></p>'), {}],
  ['a button called something it does not say', 'name_differs', '/about/', () => about('<a href="/contact/" aria-label="Contact us">Book a visit</a>'), {}],
  ['the way to get in touch comes second', 'action_not_first', '/', () => swap('src/pages/index.astro', '<a class="button" href="/contact/">', '<a class="button" href="/about/">About us</a> <a class="button" href="/contact/">'), {}],
  ['the header and the opening ask for different things', 'action_split', '/', () => swap('src/components/Page.astro', '</nav></header>', "</nav><a class=\"button\" href={`tel:${phone.replaceAll(' ', '')}`}>Call us</a></header>"), {}],
  ['a field with no label', 'input_unlabelled', '/contact/', () => swap('src/pages/contact.astro', '<label for="name">Your name</label>', ''), {}],
  ['a form that sends nothing anywhere', 'form_goes_nowhere', '/contact/', () => swap('src/pages/contact.astro', ' action="/api/enquiry"', ''), {}],
  ['a form that says "sent" whatever happens', 'form_says_sent', '/contact/', () => swap('src/pages/contact.astro', '</form>', `</form><p role="status"></p><script is:inline>document.querySelector('form').addEventListener('submit', event => { event.preventDefault(); fetch('/api/enquiry', { method: 'POST', body: new FormData(event.target) }); document.querySelector('[role=status]').textContent = 'Thanks, your message has been sent.'; });</script>`), {}],
  ['two things with one name', 'duplicate_id', '/contact/', () => swap('src/pages/contact.astro', 'id="phone"', 'id="name"'), {}],
  ['an embed with no name', 'frame_unnamed', '/about/', () => about('<iframe src="/contact/"></iframe>'), {}],
  ['a picture file that is missing', 'asset_not_in_export', '/about/', () => about('<img src="/team.jpg" alt="The team" width="800" height="500" />'), {}],
  ['a page nothing links to', 'no_inbound_in_export', '/rates/', () => page('rates', '<p>From $180.</p>'), {}],
  ['no page for mistyped addresses', 'not_found_missing', null, () => fs.rmSync(at('src/pages/404.astro')), {}],
  ['a not-found page with no way out', 'not_found_stranded', '/404.html', () => swap('src/pages/404.astro', '<p><a href="/">Go to the home page</a></p>', ''), {}],
  ['an old page that was forgotten in the rebuild', 'old_address_lost', null, () => profile({ productKind: 'service', platform: 'wordpress', routes: ['/', 'https://old-drains.example/hot-water-repairs/'] }), false],
  ['a licence number the old website gave, and nobody carried across', 'old_fact_lost', null, () => collected([{ id: 'licence-1a2b', kind: 'licence', value: 'licence 224466C', key: '224466c', shown: 'Licence 224466C', pages: ['/about'] }]), false],
  ['a price that neither the old website nor the owner ever gave', 'fact_not_theirs', null, () => { collected(); about('<h2>Rates</h2><p>Gutter clean: $77</p>'); }, {}],
  ['an old address that leads to a dead end', 'redirect_broken', null, () => write('src/redirects.json', '{ "/our-services": "/drain-services/" }'), {}],
  ['an old address on a live page', 'redirect_shadowed', null, () => write('src/redirects.json', '{ "/about": "/contact/" }'), {}],
  ['a permanent forward left on a live page', 'page_forwarded', '/about/', () => swap('vercel.json', '"redirects": [', '"redirects": [ { "source": "/about", "destination": "/services/", "permanent": true },'), false],
  ['old addresses the host never hears about', 'redirect_not_wired', null, () => fs.rmSync(at('dist/_redirects')), false],
  ['no summary for answer engines', 'llms_missing', null, () => fs.rmSync(at('dist/llms.txt')), false],
  ['a summary that links to a missing page', 'llms_broken', null, () => swap('dist/llms.txt', '(/about/)', '(/team/)'), false],

  // Safety and privacy.
  ['a host file with no protection', 'headers_missing', null, () => write('public/_headers', '/*\n  X-Content-Type-Options: nosniff\n'), {}],
  ['no protection on the host it goes to', 'headers_missing', null, () => fs.rmSync(at('vercel.json')), false],
  ['a map the safety settings block', 'policy_blocks_content', '/contact/', () => swap('src/pages/contact.astro', '<form', '<iframe title="Map" src="https://maps.example/embed" loading="lazy"></iframe><form'), {}],
  ['a form that posts to a blocked address', 'policy_blocks_content', '/contact/', () => swap('src/pages/contact.astro', '/api/enquiry', 'https://forms.example/f/123'), {}],
  ['a script from a stranger', 'policy_blocks_content', '/about/', () => about('<script is:inline src="https://cdn.example/slider.js"></script>'), {}],
  ['design options in the finished site', 'draft_published', null, () => write('public/directions/a/index.html', read('dist/about/index.html')), {}],
  ['a settings file in the finished site', 'settings_published', null, () => write('public/.env', 'X=1'), {}],
  ['a private key in a script', 'secret_published', null, () => about(`<script is:inline>const key = 'sk_live_${'q7Zt4KxW9bRn2MhV6cYp8LdJ'}';</script>`), {}],
  ['tracking that asks nobody', 'tracking_without_consent', '/', () => swap('src/layouts/BaseLayout.astro', '<slot name="head" />', '<script is:inline async src="https://www.googletagmanager.com/gtag/js?id=G-TEST0000"></script>'), {}],
  ['a visitor-counting ID with a typo', 'measurement_id_wrong', null, () => swap('src/site.ts', "ga4Id: ''", "ga4Id: 'UA-12345'"), {}],
  ['a picture over a connection that is not secure', 'mixed_content_review', '/about/', () => about('<img src="http://pictures.example/van.jpg" alt="Van" width="800" height="500" />'), {}],

  // Phones, eyes and speed.
  ['not set up for phones', 'viewport_missing', '/', () => swap(HOME, /<meta name="viewport"[^>]*>/, ''), false],
  ['zooming switched off', 'zoom_blocked', '/', () => swap(HOME, 'initial-scale=1', 'initial-scale=1, maximum-scale=1'), false],
  ['a picture with no description', 'alt_missing', '/about/', () => about('<img src="/icon.png" width="192" height="192" />'), {}],
  ['a picture described by its file name', 'alt_missing', '/about/', () => about('<img src="/icon.png" alt="IMG_2041.jpg" width="192" height="192" />'), {}],
  ['a background picture that is missing', 'asset_not_in_export', '/about/', () => about('<div style="background-image:url(/bench.jpg)">Bench</div>'), {}],
  ['a picture with no size', 'dimensions_review', '/about/', () => about('<img src="/icon.png" alt="Our mark" />'), {}],
  ['an opening picture that waits', 'hero_lazy', '/', () => swap('src/pages/index.astro', ' priority />', ' />'), {}],
  ['a huge picture', 'image_heavy', '/about/', () => { picture('public/team.jpg', 1900, 1300, 'image/jpeg', true); about('<img src="/team.jpg" alt="The team" width="1400" height="900" loading="lazy" />'); }, {}],
  ['a huge background picture', 'image_heavy', '/about/', () => { picture('public/team.jpg', 1900, 1300, 'image/jpeg', true); about('<div style="background-image:url(/team.jpg)">Our team</div>'); }, {}],
  ['a video that starts with nothing to show', 'video_heavy', '/about/', () => { write('public/van.mp4', Buffer.alloc(1000)); about('<video src="/van.mp4" autoplay muted loop></video>'); }, {}],
  ['a page buried in code', 'script_heavy', '/about/', () => { let seed = 1, code = ''; while (code.length < 700000) code += (seed = (seed * 48271) % 2147483647).toString(36); write('public/big.js', `window.x="${code}"`); about('<script is:inline src="/big.js"></script>'); }, {}],
  ['a font in a slow format', 'font_format', '/', () => { write('public/face.ttf', Buffer.alloc(100)); swap('src/styles/system.css', ':root', "@font-face { font-family: Face; src: url('/face.ttf'); font-display: swap; }\n:root"); }, {}],
  ['words that wait for a font', 'font_display', '/', () => { write('public/face.woff2', Buffer.alloc(100)); swap('src/styles/system.css', ':root', "@font-face { font-family: Face; src: url('/face.woff2') format('woff2'); }\n:root"); }, {}],
  ['fonts from another company', 'font_outside', '/', () => swap('src/layouts/BaseLayout.astro', '<slot name="head" />', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter" />'), {}],

  // The check itself didn't run, or was talked out of it.
  ['no finished copy at all', 'no_build', null, () => fs.rmSync(at('dist'), { recursive: true }), false],
  ['a finished copy with no pages', 'no_pages', null, () => { fs.rmSync(at('dist'), { recursive: true }); write('dist/robots.txt', 'User-agent: *\nAllow: /\n'); }, false],
  ['a change nobody built', 'stale_build', null, () => { about('<p>New.</p>'); const soon = new Date(Date.now() + 60000); fs.utimesSync(at(ABOUT), soon, soon); }, false],
  ['facts that cannot be read', 'facts_unread', null, () => { const time = fs.statSync(at('src/site.ts')); write('src/site.ts', 'export const site = {'); fs.utimesSync(at('src/site.ts'), time.atime, time.mtime); }, false],
  ['a page only a server can make', 'server_pages_unread', null, () => { page('live-prices', '', 'title="Live" description="Live."'); swap('src/pages/live-prices.astro', '---\n', '---\nexport const prerender = false;\n'); const old = new Date(Date.now() - 3600000); fs.utimesSync(at('src/pages/live-prices.astro'), old, old); }, false],
  ['an exception that ran out', 'exception_expired', '/thanks/', () => swap('.palate/audit-exceptions.json', later(300), later(-1)), false],
  ['what it excused comes back too', 'index_exclusion_review', '/thanks/', () => swap('.palate/audit-exceptions.json', later(300), later(-1)), false],
  ['an exception with no reason', 'exception_invalid', '/thanks/', () => swap('.palate/audit-exceptions.json', 'Shown only after the form is sent.', 'ok'), false],
  ['an exception that never ends', 'exception_invalid', '/thanks/', () => swap('.palate/audit-exceptions.json', later(300), '2099-01-01'), false],
  ['an exception list that cannot be read', 'exception_invalid', null, () => write('.palate/audit-exceptions.json', '{'), false],
  ['an exception for a private key', 'exception_refused', null, () => { write('.palate/audit-exceptions.json', JSON.stringify({ exceptions: [{ check: 'secret_published', page: 'site', reason: 'The client asked for it.', expires: later(30) }] })); }, false],

  // Rarer ways to break the same things.
  ['no home page', 'home_missing', null, () => fs.rmSync(at(HOME)), false],
  ['hosting settings with a stray comma', 'host_settings_unread', null, () => write('vercel.json', '{ "headers": [], }'), false],
  ['a list of old addresses with a stray comma', 'redirects_unread', null, () => { const time = fs.statSync(at('src/redirects.json')); write('src/redirects.json', '{ "/a": "/b", }'); fs.utimesSync(at('src/redirects.json'), time.atime, time.mtime); }, false],
  ['a sitemap nothing mentions, under an odd name', 'sitemap_entrypoint_review', null, () => { fs.renameSync(at('dist/sitemap-0.xml'), at('dist/sitemap-pages.xml')); fs.rmSync(at('dist/sitemap-index.xml')); swap('dist/robots.txt', /Sitemap:.*/, ''); }, false],
  ['a sitemap with the wrong label', 'sitemap_format_review', null, () => swap('dist/sitemap-0.xml', 'www.sitemaps.org/schemas/sitemap/0.9', 'example.org/other'), false],
  ['a sitemap entry with two addresses', 'sitemap_entry_review', null, () => swap('dist/sitemap-0.xml', '<url>', '<url><loc>https://www.harbourdrainco.example/</loc>'), false],
  ['a sitemap address with a space in it', 'sitemap_location_review', null, () => swap('dist/sitemap-0.xml', '/about/<', '/about us/<'), false],
  ['a sitemap that only lists another website', 'sitemap_no_usable_urls', null, () => write('dist/sitemap-0.xml', read('dist/sitemap-0.xml').replaceAll('<loc>https://www.harbourdrainco', '<loc>https://www.other-plumber')), false],
  ['a page with two descriptions', 'description_multiple', '/about/', () => swap('dist/about/index.html', '</head>', '<meta name="description" content="Again"></head>'), false],
  ['a page whose words are all pictures', 'main_empty_review', '/about/', () => swap('dist/about/index.html', /(<main[^>]*>)[\s\S]*(<\/main>)/, '$1<img src="/icon.png" alt="" width="1" height="1">$2'), false],
  ['a language list without the page itself', 'hreflang_self_review', '/about/', () => swap('dist/about/index.html', '</head>', '<link rel="alternate" hreflang="fr" href="https://www.harbourdrainco.example/contact/"></head>'), false],
  ['a language list with short addresses', 'hreflang_absolute_review', '/about/', () => swap('dist/about/index.html', '</head>', '<link rel="alternate" hreflang="en" href="/about/"></head>'), false],
  ['a sharing picture with a short address', 'share_image_relative', '/about/', () => swap('dist/about/index.html', /property="og:image" content="https:\/\/[^/]*/, 'property="og:image" content="'), false],
  ['labels that name no type', 'schema_shape_review', '/about/', () => swap('dist/about/index.html', '"@type":"BreadcrumbList"', '"kind":"BreadcrumbList"'), false],
  ['a label with nothing in it', 'schema_fields_review', '/about/', () => swap(ABOUT, '<Page ', "<Page jsonLd={{ '@type': 'Service', name: 'Drains' }} "), {}],
  ['a short answer as long as a page', 'answer_length', '/', () => swap('src/site.ts', 'from $180.', `from $180. ${'We turn up when we say we will. '.repeat(12)}`), {}],
  ['many pictures that are each allowed, and far too much together', 'page_weight', '/about/', () => { for (let n = 0; n < 16; n++) write(`dist/img/p${n}.jpg`, Buffer.alloc(390000, n)); swap('dist/about/index.html', '</main>', `${Array.from({ length: 16 }, (_, n) => `<img src="/img/p${n}.jpg" alt="Van ${n} at work" width="800" height="600" loading="lazy">`).join('')}</main>`); }, false],
  ['a page with a picture pasted into its code', 'page_heavy', '/about/', () => { let seed = 1, code = ''; while (code.length < 300000) code += (seed = (seed * 48271) % 2147483647).toString(36); swap('dist/about/index.html', '</main>', `<!-- ${code} --></main>`); }, false],
  ['every weight of a font', 'fonts_heavy', '/', () => { write('public/all.woff2', Buffer.alloc(400000)); swap('src/styles/system.css', ':root', "@font-face { font-family: Face; src: url('/all.woff2') format('woff2'); font-display: swap; }\n:root"); }, {}],
  ['a preview that invites Google in', 'preview_index_review', '/', () => {}, false, 'preview'],
];

test.before(() => {
  const made = spawnSync(process.execPath, [path.join(here, '../palate.mjs'), 'init', '--project', project, '--expect', '0', '--op', 'fixture'], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const installed = run('npm', ['ci', '--no-audit', '--no-fund']); assert.equal(installed.status, 0, installed.stderr);
  fs.cpSync(path.join(here, 'fixtures/audit-site'), project, { recursive: true });
  write('enquiries.json', JSON.stringify({ to: 'office@harbourdrainco.example', from: '' })); // with no inbox its own form reaches nobody, and the owner is asked
  swap('.palate/audit-exceptions.json', /@LATER/g, later(300));
  picture('src/assets/van.jpg', 1600, 1000);
  profile({ productKind: 'service', platform: 'unknown' });
  build(); copy(project, saved);
});
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test('the finished site passes its own audit', () => {
  const result = audit();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^Site audit passed\. 10 pages checked/);
});
test('every finding the audit can make is seeded here at least once', () => {
  const seeded = new Set(FAULTS.map(([, code]) => code));
  // check_stopped is a crash inside the check, which site-audit.test.mjs forces.
  assert.deepEqual(Object.keys(WORDS).filter(code => !seeded.has(code)), ['check_stopped']);
});
// The same form in French. Nobody here can be sure what it claims, so it's a question for the owner and stops nothing.
test('asked about, and nothing stopped: a form that says the same in French whatever happens', () => {
  copy(saved, project); swap('src/pages/contact.astro', '</form>', `</form><p role="status"></p><script is:inline>document.querySelector('form').addEventListener('submit', event => { event.preventDefault(); const body = new FormData(event.target); body.set('_took', Math.round(event.timeStamp)); fetch('/api/enquiry', { method: 'POST', body }); document.querySelector('[role=status]').textContent = 'Merci, message envoyé.'; });</script>`); build({});
  const { status, stdout } = audit(); assert.equal(status, 0, stdout); const [first] = stdout.split('\n'); assert.match(first, /1 thing for the owner to settle, below/); assert.doesNotMatch(first, /passed/); assert.match(stdout, /Tell the person: On the form on \/contact\/, when a message is turned away, people read "Merci, message envoyé\." \[say here what that means in English\]\. If that says the message went, it's wrong, because it didn't\. Is that what they should be told\?/);
});
// What this site was until it had an inbox and a form that says how long it took. Neither may pass with nothing said.
const NO_INBOX = "Tell the person: Enquiries aren't reaching anyone yet. The form on /contact/ sends to /api/enquiry, and no inbox is set for it. Want me to connect it to your inbox?", NO_TIME = "Tell the person: I tried the form on /contact/, and its message didn't say how long it took to fill in. What receives it here can turn those away. Send one real message once the site is live, and see it arrive. If it doesn't, tell me and I'll put the form right.", blank = () => write('enquiries.json', JSON.stringify({ to: '', from: '' }));
const asked = (question = NO_INBOX) => { const { status, stdout } = audit(), lines = stdout.split('\n'); assert.equal(status, 0, stdout); assert.equal(lines[0], 'Site audit: nothing to fix on 10 pages, and 1 thing for the owner to settle, below.', stdout); assert.equal(lines.filter(line => line === question).length, 1, stdout); };
test('asked about, and nothing stopped: a form with no inbox behind it', () => { copy(saved, project); blank(); asked(); });
test("asked about, and nothing stopped: the starter's own form with no inbox, pressed in a browser", () => {
  copy(saved, project); blank(); swap('src/pages/contact.astro', "import Page from '../components/Page.astro';", "import Page from '../components/Page.astro';\nimport EnquiryForm from '../launch/EnquiryForm.astro';"); swap('src/pages/contact.astro', /<form [^]*<\/form>/, '<EnquiryForm />'); build();
  assert.match(read('dist/contact/index.html'), /This form isn't connected yet|This form isn&#39;t connected yet/, 'visitors are told as well'); asked();
});
test('asked about, and nothing stopped: a form that sends by script and never says how long it took', () => { copy(saved, project); swap('src/pages/contact.astro', '</form>', `</form><p role="status"></p><script is:inline>document.querySelector('form').addEventListener('submit', async event => { event.preventDefault(); const reply = await fetch('/api/enquiry', { method: 'POST', body: new FormData(event.target) }); document.querySelector('[role=status]').textContent = reply.ok ? 'Thanks, your message has been sent.' : "Your message wasn't sent. Please ring us."; });</script>`); build({}); asked(NO_TIME); });
let caught = 0;
for (const [what, code, where, seed, env, kind] of FAULTS) test(`caught: ${what}`, () => {
  copy(saved, project);
  seed();
  if (env) build(env);
  const result = audit(kind), text = result.stdout;
  assert.equal(result.status, 1, `the audit let it through:\n${text}${result.stderr}`);
  const block = text.split(/\n(?=\d+\. )/).find(part => part.includes(kind ? WORDS[code].wrong : `Name for an exception: ${code}`));
  assert.ok(block, `expected ${code}, got:\n${text}${result.stderr}`);
  if (where) assert.match(block, new RegExp(where === '/' ? 'the home page' : `${where.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\n|:|$)`), `${code} should name ${where}:\n${block}`);
  caught++;
});
test('an old address taken off the list stops forwarding, and rules somebody added by hand stay', () => {
  copy(saved, project); fs.rmSync(at('.palate/forwards.json'), { force: true });
  const hand = { source: '/old-blog/:path*', destination: '/guides/', permanent: true }, sources = () => JSON.parse(read('vercel.json')).redirects.map(rule => rule.source);
  write('vercel.json', JSON.stringify({ ...JSON.parse(read('vercel.json')), redirects: [hand] }));
  write('src/redirects.json', '{ "/team": "/about/", "/our-services": "/services/" }'); build(); assert.deepEqual(sources(), ['/old-blog/:path*', '/team', '/team/', '/our-services', '/our-services/']);
  write('src/redirects.json', '{ "/our-services": "/services/" }'); build(); assert.deepEqual(sources(), ['/old-blog/:path*', '/our-services', '/our-services/']);
  write('src/redirects.json', '{}'); build(); assert.deepEqual(sources(), ['/old-blog/:path*']);
});
test('a rebuild whose old site nobody read, and an old page with no match, are said and stop nothing', () => {
  copy(saved, project); profile({ productKind: 'service', platform: 'wordpress' }); const unread = audit(); assert.equal(unread.status, 0, unread.stdout); assert.match(unread.stdout, /Tell the person: This site replaces an older one, and its old links lead nowhere yet/);
  write('.palate/old-site.json', JSON.stringify({ url: 'https://old-drains.example', pages: [{ from: '/raffle', title: 'Raffle', to: null, how: 'nowhere' }] }));
  const result = audit(); assert.equal(result.status, 0, result.stdout); assert.match(result.stdout, /Tell the person: 1 page from your old site has no match on this one: \/raffle\. Where should it lead, or shall I let it go\?/); fs.rmSync(at('.palate/old-site.json'));
});
test('a site that says what the old one said is clean, and one new price is the only thing called out', () => {
  copy(saved, project); collected(); const same = audit(); assert.equal(same.status, 0, same.stdout);
  about('<h2>Rates</h2><p>Gutter clean: $77</p>'); build({}); const { status, stdout } = audit(); assert.equal(status, 1); assert.match(stdout, /1 thing to fix before this site goes live/); assert.match(stdout, /Where: The price "Gutter clean", \$77 \(on \/about\)\n/); assert.equal(stdout.split('(on /').length, 2, stdout);
});
test('the not-found page names its own address', () => {
  copy(saved, project); assert.match(read('dist/404.html'), /rel="canonical" href="https:\/\/www\.harbourdrainco\.example\/404\.html"/);
});
test('pictures are drawn with the font that ships, whatever this computer has', async () => {
  copy(saved, project); const { shareCard, icon } = await import(at('src/launch/card.mjs'));
  const design = family => ({ background: '#fff', text: '#111', accent: '#d9480f', heading: { family, weight: '700' }, body: { family, weight: '400' }, faces: [] }), page = { title: 'Blocked drains', name: 'Harbour Drain Co', address: 'harbourdrainco.example' };
  const plain = await shareCard(design([]), page); for (const family of [['Nowhere Sans'], ['serif'], ['system-ui', 'sans-serif']]) assert.ok(plain.equals(await shareCard(design(family), page)), family.join());
  assert.ok(!plain.equals(await shareCard(design([]), { ...page, title: '\u200b' })), 'the words are there'); assert.ok(icon(design(['serif']), 'Harbour', 192).equals(icon(design([]), 'Harbour', 192)));
});
test('a computer that cannot draw pictures still gets a finished build, a plain sentence and a failed audit', () => {
  copy(saved, project); const folder = at('node_modules/@napi-rs'), binary = fs.readdirSync(folder).filter(name => name.startsWith('canvas-')); assert.ok(binary.length);
  for (const name of binary) fs.renameSync(path.join(folder, name), path.join(root, name));
  try {
    fs.rmSync(at('dist'), { recursive: true }); const result = run('npm', ['run', 'build']), said = result.stdout + result.stderr;
    assert.equal(result.status, 0, said); assert.match(said, /couldn't be drawn/); assert.doesNotMatch(said, /native binding|package-lock/); assert.ok(fs.existsSync(at('dist/llms.txt'))); assert.ok(fs.existsSync(at('dist/_redirects')));
    const checked = audit(); assert.equal(checked.status, 1); assert.match(checked.stdout, /asset_not_in_export/);
  } finally { for (const name of binary) fs.renameSync(path.join(root, name), path.join(folder, name)); }
});
test('the site is clean again once the last fault is taken out', () => {
  copy(saved, project); build();
  const result = audit();
  assert.equal(result.status, 0, result.stdout);
  assert.equal(caught, FAULTS.length);
  console.log(`AUDIT FIXTURES: ${caught} of ${FAULTS.length} seeded faults caught, and the clean site passes`);
});
