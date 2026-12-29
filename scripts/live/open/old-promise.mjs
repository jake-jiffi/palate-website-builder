// What a business promises in a sentence: a guarantee, a discount, an award, something free. The same promise is made in
// many ways, so it goes by what's promised and its number, and never by the wording.
const DIGITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, twentyfive: 25, thirty: 30, fifty: 50 }, count = word => (DIGITS[word.toLowerCase().replace(/[- ]/g, '')] ?? Number(word)), N = `(\\d+|${Object.keys(DIGITS).join('|')}|twenty[- ]five)`;
const TERM = new RegExp(`\\b${N}[- ]?(day|week|month|year)s?\\b`, 'i'), DECADE = '(?:(?:19|20)?\\d0s|(?:sixties|seventies|eighties|nineties))';
const NOT = /\b(?:no|not|never|cannot|without)\b|n['’]t\b/i, noun = word => word.toLowerCase().replace(/(?:ies)$/, 'y').replace(/s$/, '');
/** [name, how it's said, what makes one different from another, what shows the old site spoke of it at all]. */
const KINDS = [
  ['guarantee', /\b(?:guarant\w+|warrant(?:y|ies|ied|ed))\b/i, said => { if (/\blife[- ]?time\b|\bfor life\b/i.test(said)) return 'lifetime'; const [, many, unit] = TERM.exec(said) || []; if (many) { const n = count(many), kind = unit.toLowerCase(); return kind === 'month' && n % 12 === 0 ? `${n / 12} year` : `${n} ${kind}`; } return /satisf/i.test(said) ? 'satisfaction' : ''; }, /guarant|warrant/],
  ['discount', new RegExp(`\\b${N}\\s?(?:%|per ?cent)\\s*(?:off|discount|less|cheaper)|\\b(?:save|discount of|less)\\s+${N}\\s?(?:%|per ?cent)`, 'i'), said => { const [, a, b] = KINDS[1][1].exec(said); return String(count(a || b)); }, /\d ?% ?(?:off|discount|less)|(?:save|discount)/],
  ['award', /\baward[- ]?winning\b|\b(?:winners?|finalists?|won|named|voted)\b[^.!?]{0,50}\b(?:awards?|best|prize|of the year)\b|\bawards?\b[^.!?]{0,20}\b(?:won|winners?)\b/i, said => /\b(?:19|20)\d\d\b/.exec(said)?.[0] || '', /award|\bwon\b|winner|finalist/],
  ['accredited', /\b(?:accredited|accreditation(?! (?:program|course|training)))\b/i, () => '', /accredit/], ['certified', /\bcertified\b/i, () => '', /certif/], ['insured', /\b(?:fully |are |is |and )insured\b|\binsured\b(?= (?:and|up to|for))/i, () => '', /insur/], ['licensed', /\b(?:fully |are |is |and )licen[sc]ed\b|\blicen[sc]ed (?:and|plumb\w*|electric\w*|build\w*|gas\w*|trade\w*|contractors?|roof\w*|asbestos|pest\w*)\b/i, () => '', /licen[sc]/],
  ['number one', /\bnumber (?:one|1)\b|\bno\.? ?1\b|#\s?1\b(?=\s+\p{L})/iu, () => '', /number (?:one|1)\b|\bno 1\b|# ?1\b/],
  ['since', new RegExp(`\\bsince (?:the )?${DECADE}`, 'i'), said => new RegExp(DECADE, 'i').exec(said)[0].toLowerCase(), new RegExp(DECADE, 'i')],
  ['all hours', /\b24\s?\/\s?7\b|\b24 hours a day\b|\baround the clock\b/i, () => '', /24 ?\/? ?7|24 hours|around the clock/],
  ['best', /\bthe (?:very )?best (?!times?\b|ways?\b|things?\b|parts?\b|of\b|results?\b|places? to\b|we\b|you\b)\p{L}+|\b(?:the|\p{L}+['’]s) (?:finest|leading|top)\b/iu, () => '', /\b(?:best|finest|leading|top)\b/],
];
const FREE = [/(?<!\b(?:feel|dairy|gluten|sugar|nut|fat|lactose|cruelty|stress|hassle|toll|smoke|chemical|risk) )(?<![-\p{L}])free,? (?!of\b|to\b|from\b|range\b|time\b|up\b|and\b|for\b|as\b|on\b|in\b|when\b|spirit|flow)(?:no[- ]obligation )?([\p{L}-]+)/giu, /([\p{L}-]+) (?:is|are|comes?) (?:completely |totally )?free\b(?! (?:of|from|to)\b)/giu];
/** Losing or adding one of these is a fact about the business. The rest may only be somebody's way of talking, so they're asked about. */
export const FIRM = new Set(['guarantee', 'discount', 'award', 'accredited', 'certified', 'insured', 'licensed']);
/** A question that opens the way somebody asks one. "Want 25% off?" is an offer with a question mark on it. */
const ASKING = /^\W*(how|what|when|where|which|who|is|are|do|does|can|could|will|would|have|has)\b[^]*\?\W*$/i, SPLIT = /(?<=[.!?])\s+(?=[^\da-z])|\n/;
/** "Do you want 20% off?" is the business offering. "Do you offer 20% off?" is a customer asking. */
const OFFERING = /\b(?:you|your \w+) (?:\w+ )?(?:want|like|need|fancy|love|interested|keen|looking|ready|after|hear|heard|know|see|seen|tried|claim(?:ed)?|use|enjoy|prefer|miss|missed)\b|\b(?:give|get|save|interest|tempt|help|suit) you\b|\bwho (?:wants|needs|likes|fancies)\b/i;
/** A yes, or the short answers that mean one. They have to end there: "We are." is a yes, and "We are based in Hobart" isn't. */
const YES = /^\W*(?:(?:yes|yep|yeah|absolutely|certainly|definitely|of course|always)\b|(?:sure|fully|both|indeed|correct|you bet|that['’]s right|(?:we|they|it|i) (?:sure |certainly |definitely )?(?:are|do|is|does|have|am|will)(?: both| indeed| too)?)\s*(?:[,.!;:–—-]|$))/i, NO = /^\W*(?:no|nope|not|sorry|unfortunately)\b/i;
/** An answer that starts with how long, and one that says what the time is for. */
const TERMS = new RegExp(`^\\W*(?:(?:for|up to|at least|a|a full|our) )?(?:${N}[- ]?(?:day|week|month|year)|life)`, 'i'), COVERS = /\b(?:cover\w*|guarant\w+|warrant\w*|back(?:ed)? by|stand(?:s|ing)? (?:behind|by)|good for|lasts?|put (?:it|that|them|things) right|fix(?:ed)? (?:it|that|them|for free)|free of charge|no charge|come back|protected|promise\w*)\b/i;
const PERCENT = new RegExp(`\\b${N}\\s?(?:%|per ?cent)`, 'i');
const promise = (family, what, shown, index = 0, unsure = false) => ({ family, what, key: `${family} ${what}`.trim(), shown: shown.trim().slice(0, 140), index, ...(unsure && { unsure }) });
/** The promises in one sentence, whatever it's for. */
function inOne(said, shown = said) {
  const out = [];
  for (const [family, rule, what] of KINDS) { const found = rule.exec(said); if (found && !(family === 'guarantee' && NOT.test(said.slice(Math.max(0, found.index - 24), found.index)))) out.push(promise(family, what(said), shown, found.index)); }
  for (const rule of FREE) for (const { 1: thing, index } of said.matchAll(rule)) if (!/^(?:if|while|over|under|only|always|now|one|first|it|that|this|these|with|today|now|your|our|the|a)$/i.test(thing)) out.push(promise('free', noun(thing), shown, index));
  return out;
}
/** Does a question take this promise as given? "What does the 10-year guarantee cover?" does, and so do "our lifetime guarantee" and an offer. */
function taken(said, word, one) {
  const before = said.slice(0, one.index), as = said.slice(one.index).split(/\s/)[0], ours = /(?:ed|ied)\W*$/i.test(as) ? /\bour (?:(?:fully|highly|own|local|friendly|award[- ]winning) )*$/i : /\bour (?:[^\s,;.]+ ){0,4}$/i;
  return OFFERING.test(said) || ours.test(before) || (/^(?:how|wh)/i.test(word) && one.family !== 'free' && (one.family === 'award' || /\d|life/.test(one.what)));
}
/** What some sentences say back to a question, when it asks about a guarantee or a discount. `near` is right under it, where a bare "yes" is an answer too. */
function answered(question, parts, near) {
  if (near && NO.test(parts[0])) return [];
  // "Are you insured?" and "Yes" are read as "you are insured: Yes".
  const plain = question.replace(/\?\W*$/, '').replace(/^\W*(is|are) ((?:the|your|our|all) \S+|\S+) /i, '$2 $1 '), asks = inOne(plain).filter(one => one.family !== 'free' || YES.test(parts[0])), shown = part => `${question.trim()} ${part.trim()}`, out = [];
  if (asks.some(one => one.family === 'guarantee')) {
    const terms = parts.map(part => ({ part, at: part.search(TERM), life: /\blife[- ]?time\b|\bfor (?:the )?life\b/i.test(part) })).filter(one => (one.at >= 0 || one.life) && !NOT.test(one.part.slice(0, Math.max(one.at, 0)))), sure = one => TERMS.test(one.part) || COVERS.test(one.part) || (YES.test(one.part) && one.part.length < 80), best = terms.find(sure) || (near && terms[0]);
    if (best) out.push(promise('guarantee', best.life ? 'lifetime' : KINDS[0][2](best.part), shown(best.part), 0, !sure(best)));
  }
  const percent = /\bdiscounts?\b|\b(?:money|per ?cent|%) off\b/i.test(plain) && parts.find(part => PERCENT.test(part)); if (percent) out.push(promise('discount', String(count(PERCENT.exec(percent)[1])), shown(percent)));
  if (near && YES.test(parts[0])) out.push(...asks.filter(one => !out.some(item => item.family === one.family && !item.unsure)).map(one => promise(one.family, one.what, shown(parts[0]))));
  return out;
}
export const asksOnly = said => ASKING.test(String(said).split(SPLIT).at(-1));
/**
 * Every promise in some words: [{ family, what, key, shown, unsure }]. A question promises nothing until it's answered:
 * "Is the work guaranteed?" and then "Every job is covered for seven years". `above` is the question these words sit
 * under, and `near` says they're the line right after it. `unsure` is a time that may be about something else.
 */
export function promisesIn(text, above = '', near = true) {
  const out = [], parts = String(text).split(SPLIT).filter(part => /\S/.test(part)); let question = asksOnly(above) ? String(above).split(SPLIT).at(-1) : '', close = near, under = [];
  const settle = () => { if (question && under.length) { const own = under.flatMap(part => inOne(part)); out.push(...answered(question, under, close).filter(one => !own.some(item => item.family === one.family))); } under = []; };
  for (const said of parts) {
    const word = ASKING.exec(said)?.[1]; if (word) { settle(); question = said; close = true; out.push(...inOne(said).filter(one => taken(said, word, one))); continue; }
    out.push(...inOne(said)); under.push(said);
  } settle();
  return out.map(({ index, ...one }) => one);
}
/** Did the old site speak of this sort of thing in any words? Then a new line about it may only be said differently. */
export const spokeOf = (family, words) => (family === 'free' ? /\bfree\b/ : KINDS.find(([name]) => name === family)[3]).test(words);
