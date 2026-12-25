// Where a site stands with its owner: what they have, what has been proven, and what is still waiting on
// them, in the order to do it. `open`, the owner's guide and the "you're open" page all say this and nothing else.
import fs from 'node:fs';
import path from 'node:path';
import { readState } from '../project.mjs';
import { readBuilt, menuWords, isPlain } from '../drift/built.mjs';
import { oldSiteGaps, readList, replaces } from './old-site.mjs';
import { readOpen, reaching, settings } from './enquiry.mjs';
import { readRecord } from './record.mjs';
import { sentence, special } from './hours.mjs';

/** Addresses a host hands out before a domain is connected. */
const HANDED = /\.(?:vercel\.app|netlify\.app|pages\.dev|workers\.dev|github\.io|onrender\.com)$/i;
const host = url => { try { return new URL(url).hostname; } catch { return ''; } };
export const day = value => new Date(value).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const HOSTS = {
  vercel: { name: 'Vercel', signup: 'https://vercel.com/signup', cost: 'A business site needs their Pro plan, which was US$20 a month when this was written. The free one is for personal sites only. If you\'d rather compare, it can go on Netlify or Cloudflare instead.', key: 'In Vercel, open your site, then Settings, then Environment Variables. Call it RESEND_API_KEY, paste the key as the value, choose Production, and press Save.', domain: 'In Vercel, open your site, then Settings, then Domains. Press Add Existing and type your web address. Vercel shows you one or two records.' },
  netlify: { name: 'Netlify', signup: 'https://app.netlify.com/signup', cost: 'Check what their plans include before you choose one.', key: 'In Netlify, open your site, then Project configuration, then Environment variables. Call it RESEND_API_KEY, paste the key as the value and save.', domain: 'In Netlify, open your site, then Domain management. Press Add domain, then Add a domain you already own, and type your web address. Netlify shows you the record to add.' },
  cloudflare: { name: 'Cloudflare', signup: 'https://dash.cloudflare.com/sign-up', cost: 'Check what their plans include before you choose one.', key: 'In Cloudflare, open Workers & Pages, then your site, then Settings, then Variables and Secrets. Press Add, call it RESEND_API_KEY, paste the key, choose Encrypt and press Save.', domain: 'In Cloudflare, open Workers & Pages, then your site, then Custom domains. Press Set up a custom domain and type your web address. For an address without www, Cloudflare has to look after the whole domain, email records included, so copy those across first.' },
};
/** Which host this site is on, or is set up for. */
function hosting(project, state) {
  const said = `${state.release?.host || ''} ${state.release?.url || ''}`.toLowerCase(), key = /netlify/.test(said) ? 'netlify' : /cloudflare|pages\.dev|workers\.dev/.test(said) ? 'cloudflare' : 'vercel';
  return { ...HOSTS[key], known: Boolean(state.release) };
}

export async function standing(project) {
  const state = readState(project), site = await readRecord(project).catch(() => ({ name: 'Your site', business: {} })), { business: b = {} } = site, open = readOpen(project), told = open.steps || {}, sender = settings(project)?.from || '';
  let built = []; try { built = readBuilt(project, { heads: true }).pages.filter(page => !page.error && !page.redirect); } catch { /* not built */ }
  const menu = menuWords(built.find(page => page.route === '/')), place = route => (route === '/' ? -1 : isPlain(route) ? 999 : [...menu.keys()].indexOf(route) < 0 ? 500 : [...menu.keys()].indexOf(route)), pages = built.filter(page => !page.noindex).map(page => ({ route: page.route, name: page.route === '/' ? 'Home' : menu.get(page.route) || page.title.split(/\s+[|·–—]\s+/)[0].replace(/&amp;/g, '&') })).sort((x, y) => place(x.route) - place(y.route));
  const real = state.release && state.release.production !== false ? state.release : null, on = hosting(project, state), enquiries = await reaching(project), wanted = host(site.url).replace(/^www\./, '');
  const online = Boolean(real) || state.online?.yes === true, address = real?.url || (state.online?.yes ? site.url : ''), domain = online && !real?.waitingFor && Boolean(address) && !HANDED.test(host(address));
  const old = readList(project), gaps = oldSiteGaps(project, state), form = enquiries.answer !== 'no form', steps = [], dropped = (old?.pages || []).filter(page => page.how === 'dropped').length, kept = (old?.pages?.length || 0) - dropped;
  const step = (key, title, done, why, clicks, claude) => steps.push({ key, title, done, why, clicks: clicks.filter(Boolean), claude });
  step('online', 'Put it online', online, 'Until then only this computer can show it.', [
    `Make an account at ${on.signup.replace('https://', '')}, with your business email. ${on.cost}`, 'Say when you have it. A page opens in your browser asking you to allow the connection. Press the button to allow it.'],
  `${on.name === 'Vercel' ? 'Run `npx vercel login` and let the owner finish it in their browser. Then `npm run deploy`' : `Sign in with ${on.name}'s own tool, the owner finishing it in their browser, and publish \`dist/\` with the functions beside it`}, and record it with \`release\`. Follow references/release.md. Never sign up or accept terms for them.`);
  if (replaces(state) && !(old?.none && !old.pages)) step('old', 'Keep your old links working', !gaps.unread && !gaps.nowhere.length, 'People have your old pages saved, printed and linked, and so does Google.', [gaps.unread ? 'Say what the address of your old site was.' : '', gaps.nowhere.length ? `Say where ${gaps.nowhere.length === 1 ? 'this one' : 'each of these'} should lead, or let ${gaps.nowhere.length === 1 ? 'it' : 'them'} go: ${gaps.nowhere.slice(0, 6).join(', ')}.` : ''],
    gaps.unread ? 'Run `old-site` with {"url":"..."}, look over where each page now leads, then build.' : 'Record it with `old-site`, then build.');
  if (form) step('inbox', 'See an enquiry arrive', enquiries.answer === 'yes', enquiries.answer === 'yes' ? '' : enquiries.failed ? 'The last test left your site and didn\'t arrive.' : enquiries.waiting ? 'A test is in your inbox. Read out the word in it.' : enquiries.own && !enquiries.to ? 'The form is ready. It needs somewhere to send to.' : 'Nobody has seen one come through the form.', enquiries.own ? [
    enquiries.to ? '' : 'Choose the inbox enquiries should go to, and say which.', `Make an account at resend.com/signup with that same email address${enquiries.to ? ` (${enquiries.to})` : ''}. It's the service that carries the email. Its free plan covers 100 emails a day.`,
    'In Resend, open API keys and press Create API key. Copy the key straight away, because it\'s only shown once. Treat it like a password: don\'t paste it into this chat.', on.key, 'Say when it\'s saved. The site is published again and, with your yes, one test goes through the form. Read out the word in it.'] : ['Say yes to one test through your live form. Then read out the word in it.', 'If you\'d rather, fill in the form yourself and see the message arrive.'],
  enquiries.own ? `Set the inbox: \`open inbox\` with {"to":"..."}. Never take the key yourself, in chat or in a file. Once it's saved on the host, publish again, because a host only reads it then. Ask for a yes, then \`open test\`, then \`open arrived\` with the word the owner reads out.` : 'This form sends somewhere Palate didn\'t set up, and may have worked for years. After their yes, `open test`, then `open arrived` with the word they read out.');
  step('domain', 'Use your own web address', domain, real?.waitingFor ? `The site is up at ${host(real.url)}. ${host(real.waitingFor)} doesn't lead to it yet.` : 'People look for you at your own address.', [
    wanted ? `Find where ${wanted} was bought. That company's website is where the change is made.` : 'Choose and buy a web address, if you haven\'t got one. It stays yours, wherever the site lives.', on.domain, `Copy those records into the settings for your address at the company you bought it from. Change only those. Leave anything called MX alone: that's what carries your email.`,
    old?.pages?.length ? 'The moment it changes, your old site is replaced. Its old links lead to the right pages here.' : '', 'It can take from a few minutes to a day. Say when it opens.'].filter(Boolean),
  `Check \`url\` in src/site.ts is the address the owner uses, with or without www. When it opens, record it with \`release\`${form ? ', then send one more test through the form' : ''}.`);
  if (form && enquiries.own) step('sender', 'Send enquiries from your own address', Boolean(sender), 'For now they come from an address Resend shares for trying things out, so some may land in junk.', [
    `In Resend, open Domains and press Add domain. Type ${wanted ? `mail.${wanted}` : 'mail. followed by your web address'}.`, 'Copy the records it shows into the same settings as before. They sit beside your email and don\'t change it.', 'It\'s usually ready within 15 minutes. Say when Resend shows it as verified.'],
  `Set it: \`open inbox\` with {"to":"${enquiries.to || '...'}","from":"enquiries@mail.${wanted || 'their-domain'}"}, publish, and send another test: the proof starts again when the sender changes.`);
  step('google', 'Tell Google', Boolean(told.google), 'Google finds you without this, only later. The profile is what shows on the map.', [
    `Open search.google.com/search-console and press Add property. Choose URL prefix and type ${site.url || 'your web address'}. Google shows how to prove it's yours. Choose HTML tag and copy it here: the rest can be done for you.`, `Then open Sitemaps, type sitemap-index.xml and press Submit.`, 'Open business.google.com/add to add your business, or claim it if it\'s already on the map. Google will ask you to prove it.', 'Check the phone number, address and hours there match your site. They\'re kept separately, so change both.'],
  'For the HTML tag, add the meta tag to the `head` slot of the home page and publish. Record the owner\'s word for it: `open done` with {"step":"google","said":"..."}.');
  step('phone', 'Check it on your phone', Boolean(told.phone), 'It\'s how most people will see it.', [
    'Turn wifi off and open your address.', b.telephone ? 'Press your phone number. It should ring you.' : '', (b.hours || []).length ? 'Read the opening hours.' : '', 'Send your address to a friend. A picture and your name should come up with it.', 'Say if anything looks wrong.'],
  'Record it: `open done` with {"step":"phone","said":"..."}.');
  const isOpen = online && domain && (!form || enquiries.answer === 'yes') && !gaps.unread;
  const works = [online && !isOpen && `Your site is online at ${host(address)}.`, `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}, each with its own title and picture for when somebody shares it.`,
    'Your hours, phone number and prices are kept in one place, so one change shows everywhere.', kept && !gaps.nowhere.length && `${kept} ${kept === 1 ? 'address' : 'addresses'} from your old site ${kept === 1 ? 'leads' : 'lead'} to the right page here.${dropped ? ` ${dropped} ${dropped === 1 ? 'was' : 'were'} let go.` : ''}`].filter(Boolean);
  const checked = (state.verification || []).filter(item => item.result === 'passed').at(-1), proven = [enquiries.answer === 'yes' && `An enquiry reached ${enquiries.to}. You saw it arrive on ${day(enquiries.seenAt)}.`, checked && `Every page was checked on ${day(checked.at)}: its links, facts, titles and how it works on a phone.`, told.google && `You told Google on ${day(told.google.at)}.`, told.phone && `You looked at it on your phone on ${day(told.phone.at)}.`].filter(Boolean);
  const asked = [...(state.profile?.unresolved || []).map(item => (typeof item === 'string' ? item : item?.question || item?.label || '')).filter(item => item && item.length < 160 && !/[`{}<>]|--|\.\w+\//.test(item))].filter(Boolean);
  // Everything only the owner knows, for one message once the design is done.
  const said = /[^\s"'<>,;:()]+@[^\s"'<>,;:()]+\.[a-z]{2,}/i.exec(JSON.stringify(state.profile?.integrations || []))?.[0];
  const questions = [gaps.unread && 'What was the address of your old site? Its old links can be kept working.', !site.url && 'What web address will the site use?', form && enquiries.own && !enquiries.to && (said ? `Should enquiries go to ${said}?` : 'Which inbox should enquiries go to?'), gaps.nowhere.length && `${gaps.nowhere.length} old ${gaps.nowhere.length === 1 ? 'page has' : 'pages have'} no match here: ${gaps.nowhere.slice(0, 6).join(', ')}. Where should ${gaps.nowhere.length === 1 ? 'it' : 'each'} lead, or can ${gaps.nowhere.length === 1 ? 'it' : 'they'} go?`].filter(Boolean);
  let days = []; try { days = special(b.otherDays || []).filter(one => one.date >= new Date().toISOString().slice(0, 10)); } catch { /* the build says so */ }
  return { name: site.name, url: site.url, host: on, online, address: host(address), domain, isOpen, enquiries, pages, steps, works, proven, asked, questions, hours: sentence(b.hours || []), days, business: b, old: old?.pages?.length ? { host: host(old.url), count: kept } : null, sender };
}
