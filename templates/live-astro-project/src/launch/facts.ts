// The facts in src/site.ts, worded for a page. Use these and never type a phone number, an address,
// a price or a time by hand: `fact` then changes one record, and every page follows.
//   {facts.phone.text}  {facts.phone.href}  {facts.email}  {facts.address}  {facts.price('Blocked drain')}
//   {facts.hours.sentence}      Monday to Friday 7am to 5pm, Saturday 8am to 12pm
//   {facts.hours.list}          the same, as rows of { days, time }
//   {facts.hours.closes('Mo-Fr')}  5pm, or '5pm (3pm Friday)' when one of those days is different
// <Hours /> in this folder shows them, and says whether you're open now.
import { site } from '../site';
import * as say from './hours.mjs';

const { business } = site, { hours } = business, days = business.otherDays ?? [];
const { street, suburb, state, postcode, country } = business.address;
/** The number a phone dials. An Australian one gets its country code, so it works from anywhere. */
const dialled = (text: string) => { const digits = text.replace(/[^\d+]/g, ''); return digits.startsWith('0') && /^(?:au|aus|australia|)$/i.test(country) ? `+61${digits.slice(1)}` : digits; };
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);

export const facts = {
  name: site.name,
  phone: { text: business.telephone, href: `tel:${dialled(business.telephone)}` },
  email: business.email,
  address: [street, [suburb, state, postcode].filter(Boolean).join(' ')].filter(Boolean).join(', '),
  /** The price of one thing, by the words its line in src/site.ts starts with. */
  price(thing: string): string {
    const line = business.prices.find(item => item.toLowerCase().startsWith(thing.toLowerCase())), amount = line && /[$£€]\s?\d[\d,.]*(?<=\d)/.exec(line);
    if (!amount) throw new Error(`There's no price for "${thing}" in src/site.ts.`);
    return amount[0];
  },
  hours: {
    list: say.list(hours),
    sentence: say.sentence(hours),
    opens: (on = '') => say.opens(hours, on),
    closes: (on = '') => say.closes(hours, on),
    /** Days that are different, such as public holidays. */
    otherDays: say.special(days).filter(day => day.date >= yesterday),
  },
};
