/**
 * The facts every page, the structured data and the answer-engine summary read from. A fact
 * corrected here is corrected everywhere. Leave anything the client hasn't given blank: a blank
 * is left out of the site, a guess is published.
 */
export const site = {
  name: 'Website project',
  /** The site's real address, for example https://www.harbourdrains.example. Search engines are told this one. */
  url: '',
  description: 'The project is ready for design.',
  /**
   * The short answer: who, what, where, and the price if there is one, in one or two sentences.
   * The home page shows it word for word, because that is what search and answer engines quote.
   */
  summary: '',
  business: {
    /** The closest schema.org type: Plumber, Store, Dentist, SoftwareApplication's maker is an Organization. */
    type: 'Organization',
    telephone: '',
    /** Any other numbers people can ring, each with who it reaches, like 'Tanks (Sam) 02 5550 0177'. */
    otherPhones: [] as string[],
    email: '',
    address: { street: '', suburb: '', state: '', postcode: '', country: '' },
    /** Towns, suburbs or regions served. */
    areas: [] as string[],
    /** One rule per line, like 'Mo-Fr 07:00-17:00'. */
    hours: [] as string[],
    /** Prices as the client gave them, like 'Blocked drain from $180'. */
    prices: [] as string[],
    /** Full addresses of the business's own social and directory profiles. */
    profiles: [] as string[],
  },
  /** Visitor counting. Blank means nothing loads. Use a tag manager ID alone, or the other two. */
  measurement: { ga4Id: '', metaPixelId: '', gtmId: '' },
};
