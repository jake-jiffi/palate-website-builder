// Visible text of an HTML page, as sentences. Shared by palate-crawl (the client's own pages, kept
// as the SOURCE a build is checked against) and gate-claims (the built pages, where the claims are).
//
// The footer is kept on purpose. Opening hours, the phone number and the address live there on most
// small-business sites, and a first version of the claim check that stripped it flagged every
// opening-hours line on a real build as unsourced.

const ENT = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-', hellip: '...' };
const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? ' ');

/** Visible text with block boundaries turned into sentence breaks. */
export function visibleText(html) {
  return decode(
    String(html ?? '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|svg|noscript|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '. ')
      .replace(/<\/(p|h[1-6]|li|div|section|article|blockquote|figcaption|dt|dd|td|th|tr|button|a|label|summary|address)>/gi, ' . ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/(\s\.)+/g, ' .').trim();
}

/** Sentences worth checking: long enough to say something, short enough to be one thought. */
export function sentencesOf(html) {
  const seen = new Set(), out = [];
  for (const raw of visibleText(html).split(/(?<=[.!?])\s+|\s\.\s/)) {
    const s = raw.replace(/^[.\s]+|[.\s]+$/g, '').trim();
    if (s.length < 20 || s.length > 320 || s.split(' ').length < 4 || seen.has(s)) continue;
    seen.add(s); out.push(s);
  }
  return out;
}

/** For matching only: lowercase, straight quotes, unit spacing and thousands separators removed. */
// "5pm", "5 pm", "5:00pm" and "5.00 PM" are one time. Without this the gate flagged correct hours
// as unsourced because the client's page wrote them another way.
const clock = (s) => s.replace(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b/gi, (_, h, m, ap) => `${Number(h)}:${m ?? "00"}${ap.toLowerCase()}`);
export const norm = (s) => clock(String(s)).toLowerCase().replace(/[‘’]/g, "'").replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d)\s+(mm|cm|m|kg|km|%|am|pm|years?|yrs?|hours?|days?|weeks?)\b/g, '$1$2').replace(/\s+/g, ' ');
