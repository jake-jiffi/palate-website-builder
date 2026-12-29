// Structured data built only from facts the client gave. Each helper drops what is blank, so a
// missing fact is missing and never guessed. Pass the result to BaseLayout's jsonLd.
import { site } from '../site';
import { special } from './hours.mjs';

type Node = Record<string, unknown>;
const empty = (value: unknown): boolean => value === undefined || value === null || value === '' || value === false
  || (Array.isArray(value) && !value.length) || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value as Node).some(key => key !== '@type'));
/** Removes blanks, all the way down. */
export function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean).filter(item => !empty(item)) as T;
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item)]).filter(([, item]) => !empty(item))) as T;
}
const at = (path?: string) => (path ? new URL(path, import.meta.env.SITE).href : undefined);
export const businessId = () => at('/#business');
const maker = () => ({ '@id': businessId() });
/** A price as search engines read it: '$1,200' becomes 1200. */
const amount = (price?: string | number) => (price === undefined || price === '' ? undefined : Number(String(price).replace(/[^\d.]/g, '')) || undefined);

const hhmm = (at: number) => `${String(Math.floor((at % 1440) / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
/** A day that is different. Closed all day is written as opening and closing at midnight, as Google reads it. */
const oneDay = ({ date, times }: { date: string; times: [number, number][] }) => ({ '@type': 'OpeningHoursSpecification', validFrom: date, validThrough: date, opens: hhmm(times[0]?.[0] ?? 0), closes: hhmm(times[times.length - 1]?.[1] ?? 0) });

export function business(): Node {
  const { business: b } = site, a = b.address;
  const place = clean({ '@type': 'PostalAddress', streetAddress: a.street, addressLocality: a.suburb, addressRegion: a.state, postalCode: a.postcode, addressCountry: a.country });
  // A street address makes it a place people can go. Nothing else does.
  const type = b.type === 'Organization' && a.street ? 'LocalBusiness' : b.type;
  return clean({ '@type': type, '@id': businessId(), name: site.name, url: at('/'), description: site.summary || site.description, telephone: b.telephone, email: b.email, address: Object.keys(place).length > 1 ? place : undefined, areaServed: b.areas, openingHours: type === 'Organization' ? undefined : b.hours.filter(rule => /\d/.test(rule)), specialOpeningHoursSpecification: type === 'Organization' ? undefined : special(b.otherDays ?? []).map(oneDay), sameAs: b.profiles });
}
interface Offered { name: string; description?: string; price?: string | number; from?: boolean; currency?: string }
const offer = ({ price, from, currency = 'AUD' }: Offered, more: Node = {}) => {
  const value = amount(price);
  if (value === undefined) return undefined;
  return from
    ? { '@type': 'Offer', priceCurrency: currency, priceSpecification: { '@type': 'PriceSpecification', minPrice: value, priceCurrency: currency }, ...more }
    : { '@type': 'Offer', price: value, priceCurrency: currency, ...more };
};
export const service = (s: Offered & { areas?: string[] }) => clean({ '@type': 'Service', name: s.name, description: s.description, provider: maker(), areaServed: s.areas ?? site.business.areas, offers: offer(s) });
export const product = (p: Offered & { image?: string; sku?: string; brand?: string; inStock?: boolean }) => clean({ '@type': 'Product', name: p.name, description: p.description, image: at(p.image), sku: p.sku, brand: p.brand && { '@type': 'Brand', name: p.brand },
  offers: offer(p, p.inStock === undefined ? {} : { availability: `https://schema.org/${p.inStock ? 'InStock' : 'OutOfStock'}` }) });
export const software = (s: Offered & { category?: string; systems?: string }) => clean({ '@type': 'SoftwareApplication', name: s.name, description: s.description, applicationCategory: s.category ?? 'BusinessApplication', operatingSystem: s.systems, publisher: maker(), offers: offer(s) });
export const article = (a: { headline: string; description?: string; published?: string; modified?: string; author?: string; image?: string }) => clean({ '@type': 'Article', headline: a.headline, description: a.description, datePublished: a.published, dateModified: a.modified, image: at(a.image), author: a.author ? { '@type': 'Person', name: a.author } : maker(), publisher: maker() });
/** The same questions and answers the page shows, word for word. */
export const faq = (items: { question: string; answer: string }[]) => clean({ '@type': 'FAQPage', mainEntity: items.map(item => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) });

/** Home, then each page above this one that exists, then this page. */
export function breadcrumbs(path: string, title: string, exists: (path: string) => boolean): Node | undefined {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return undefined;
  const words = (part: string) => { const text = decodeURIComponent(part).replace(/[-_]+/g, ' '); return text[0].toUpperCase() + text.slice(1); };
  const trail = parts.slice(0, -1).map((part, index) => ({ name: words(part), path: `/${parts.slice(0, index + 1).join('/')}/` })).filter(item => exists(item.path));
  return { '@type': 'BreadcrumbList', itemListElement: [{ name: 'Home', path: '/' }, ...trail, { name: title, path }].map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: at(item.path) })) };
}
