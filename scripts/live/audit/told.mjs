// What a line on a page tells somebody about their message. Only what can't be mistaken is settled here: a plain
// "sent" and a plain "not sent". Everything else, in any language, is shown to a person who can read it.
const THING = String.raw`(?:message|enquir(?:y|ies)|inquir(?:y|ies)|request|booking|order|application|details|form|email|e-mail|note|question)`;
/** Anything that turns the words round, or only says what would happen. */
const TURNED = /\b(?:no|not|never|nothing|nobody|none|neither|nor|without|cannot|unable|fail\w*|un(?:sent|delivered)|isnt|wasnt|hasnt|havent|cant|couldnt|wont|didnt|if|once|when|whenever|until|unless|before|after|as soon as|would|will|can|could|should|may|might|must|to be|being|gets?|instead|ring|call|phone|whether|pretend\w*|supposed)\b|n['’]t\b|\?$/i;
const SENT = new RegExp([
  String.raw`\b${THING}s?(?: (?:to|for|from|about) [\w' ]{1,24}?)? (?:has|have|was|were|is|are)(?: now| just| already)?(?: been)?(?: successfully| safely)? (?:sent|submitted|received|delivered)\b`,
  String.raw`^\W*(?:success\W+)?(?:(?:your|the|a|test)\s+)?${THING}?\s*(?:was |has been )?(?:successfully )?(?:sent|submitted|received|delivered)(?: successfully| safely)?\W*$`,
  String.raw`\bwe(?:['’]ve| have)(?: now| just)? (?:got |received )?(?:it|(?:your|the) ${THING})\b`, String.raw`\bwe (?:got|received) (?:it|(?:your|the) ${THING})\b`,
].join('|'), 'i');
const parts = line => line.split(/(?<=[.!?;])\s+|[()[\]]|,?\s+(?:although|though|but|because|so|however)\s+|\s[-–—]\s/i).map(part => part?.trim()).filter(Boolean);
/** It says the message went, and nothing in the same breath turns that round. */
export const saysSent = line => parts(line).some(part => SENT.test(part) && !TURNED.test(part));

const UNSENT = [
  /^\W*not (?:sent|submitted|delivered)\b/i,
  /\b(?:nothing|no (?:message|enquiry|inquiry|request|booking|email|form|details))\b[^.!?;]{0,24}\b(?:sent|submitted|delivered|received|gone|saved)\b(?! to (?:any|other|third))/i,
  new RegExp(String.raw`\b(?:${THING}|it|this|that)\b[^.!?;]{0,28}(?:n['’]t|\bnot|\bnever|\bcannot|\bunable to|\bfailed to)(?: yet| been| be| get| actually)* (?:sent|send|go(?:ne)?(?! (?!through\b)\w)|submit(?:ted)?|deliver(?:ed)?|receiv(?:e|ed)|arrived?|reach(?:ed)?)\b(?! to (?:any|other|third))`, 'i'),
  /\b(?:we|they)\b[^.!?;]{0,12}(?:n['’]t|\bnot|\bnever|\bcannot|\bunable to|\bfailed to)(?: yet| been| be| get| actually)* (?:sent|send|submit(?:ted)?|deliver(?:ed)?|receiv(?:e|ed))\b(?! to (?:any|other|third))/i,
  /\b(?:couldn['’]t|could not|can['’]t|cannot|unable to|failed to|didn['’]t)(?: be)? (?:send|sent|submit|submitted|deliver|delivered)\b/i,
];
const SHUT = /^\W*not connected\b|\bnot (?:yet )?taking (?:messages|enquiries|inquiries|requests|bookings|orders)\b|\b(?:form|demo|website|site|page|button)\b[^.!?;]{0,40}(?:n['’]t|\bnot)(?: yet)?(?: been)?(?: yet)? (?:connected|working|hooked up|set up|switched on|live|active)\b|\b(?:it|this)\b[^.!?;]{0,20}(?:n['’]t|\bnot)(?: yet)?(?: been)?(?: yet)? (?:(?:connected|hooked up|set up|switched on)\b|working yet\b)/i;
/** Somebody's details not being passed on, or no spam: a promise about something other than this message. */
const ABOUT_OTHERS = /(?:n['’]t|\bnot|\bnever)\b[^.!?;]*\b(?:share|sell|pass|give|send|sent)\b[^.!?;]*\b(?:details|data|information|address|number|spam|marketing|newsletters?|any(?:one|body)|other people|others|third part(?:y|ies))\b|\b(?:details|data|information|address|number)\b[^.!?;]*(?:n['’]t|\bnot|\bnever)[^.!?;]*\b(?:shared|sold|passed|given|sent)\b/i;
/**
 * The ordinary ways of saying it failed, which name what went wrong here. They have to be about this message, or the
 * form and what's behind it. Trouble in general isn't one: people write to somebody about a heater that's broken.
 */
const ELSE = String.raw`(?! with (?:your|the|a) (?!${THING}\b))`, WRONG = [
  new RegExp(String.raw`\b(?:something|that|it|this|things)(?:['’]s| has| have)? (?:went|gone) wrong\b${ELSE}|\bsomething (?:just )?(?:broke|failed)\b${ELSE}|\bsomething(?: isn['’]t|['’]s not| is not) (?:quite )?(?:right|working)\b${ELSE}`, 'i'),
  /^\W*(?:sorry,? |oops,? )?(?:(?:server|network|connection|unexpected|unknown|internal) )?error\b(?!-)|\b(?:server|network|connection|unexpected|unknown|internal) error\b|\ban? (?:\w+ )?(?:error|problem|issue) (?:has |just )?(?:occurred|happened|came up)\b|\bfields? (?:have|has|had) an error\b/i,
  new RegExp(String.raw`\bthere(?:['’]s| was| is| has been| seems to be) (?:an?|some)(?: \w+)? (?:error|problem|issue|fault)\b${ELSE}|\b(?:error|problem|issue) (?:sending|submitting|delivering|processing|saving)\b`, 'i'),
  /\bwe(?:['’]re| are) having (?:some |a bit of )?(?:trouble|problems|issues)\b(?= (?:right now|at the moment|sending|submitting|delivering|connecting|with (?:this|the|our) (?:form|site|website|server|mail))|\W*$)|\b(?:server|service|mail|site|website)\b[^.!?;]{0,20}\bnot responding\b/i,
  /\b(?:sending|submission|delivery|(?:your|the) (?:request|message|enquiry|booking)|it|this|that)(?: has| just)? failed\b|^\W*failed\b|\b(?:that|this|it) (?:didn['’]t|did not) (?:work|send)\b/i,
  new RegExp(String.raw`\b(?:couldn['’]t|could not|can['’]t|cannot|unable to) (?:process|get|accept|complete|handle|save|submit|send|deliver) (?:your|the|this) ${THING}\b(?! (?:wrong|enough))`, 'i'), /(?:\bplease |^\W*)try (?:that |it |this |once )?(?:again|later)\b/i,
];
/** What might happen: "Problems? Ring us." and "ring us if it doesn't arrive". */
const MAYBE = /\b(?:if|in case|unless|whenever)\b|^\W*(?:should|when)\b|\bno (?:errors?|problems?|issues?)\b/i;
/** A sentence says one of these about this message, now: nothing before the words makes it a maybe, and it isn't a question. */
const plain = (part, rules) => !/\?\W*$/.test(part) && [rules].flat().some(rule => { const found = rule.exec(part); return Boolean(found) && !MAYBE.test(part.slice(0, found.index + found[0].length)); });
/** It says plainly that this message didn't go, that something went wrong, or that the form isn't connected: a reason in words, or ''. */
export const saysUnsent = line => {
  for (const part of line.split(/(?<=[.!?;])\s+|[()]/)) {
    if (plain(part, SHUT)) return "it says it isn't connected yet"; if (ABOUT_OTHERS.test(part)) continue;
    if (plain(part, UNSENT)) return "it says the message wasn't sent"; if (plain(part, WRONG)) return 'it says something went wrong';
  }
  return '';
};

const THANKS = new RegExp(String.raw`^\W*(?:thanks|thank you|cheers)(?: (?:so|very) much| a lot)?(?:,? \w+)?(?: for (?:your |the |getting in |contacting |writing|reaching |sending )?(?:${THING}|touch|us|out|it|that)?(?: to us)?)?\W*$`, 'i');
/** Thanks for a message, and not another word: what a form says when it has worked. */
export const onlyThanks = lines => lines.length > 0 && lines.every(line => line.split(/(?<=[.!])\s+/).every(part => THANKS.test(part)));

/**
 * What a visitor is left believing, from what's on the page once it has settled: { says, why, lines, refusals }. `says` is 'sent',
 * 'unsent', 'unknown' or '' when there's nothing to read. A "not sent" counts only while it's there to be read: one that
 * has gone, or that nobody could make out, is no refusal. The one exception is a note that was plain, stood for
 * a while and went by itself, with nothing in its place. A "sent" stands, however briefly it showed, until one takes it back.
 */
export function leftWith({ said, now, last, legible }) {
  const real = list => list.filter(line => plainly(line) && (!goingOn(line) || saysSent(line))), here = real(now), lines = here.length ? here : real(last.lines);
  const refusals = (now.some(line => legible.includes(line)) ? now.filter(line => legible.includes(line)) : last.aloud || last.stood ? last.lines : []).filter(saysUnsent), why = refusals.length ? saysUnsent(refusals[0]) : '';
  return { lines, why, refusals, says: lines.some(saysSent) || onlyThanks(lines) ? 'sent' : why ? 'unsent' : said.some(saysSent) ? 'sent' : lines.length ? 'unknown' : '' };
}

/** Still going, and not an answer yet: "Sending...", whatever the language. */
export const goingOn = line => /(?:\.\.\.|…)\W*$/.test(line) || /^\W*(?:sending|please wait|loading|one moment)\W*$/i.test(line);
/**
 * The words exactly as they were read, but for a number that isn't the same when the same form is pressed again, such as
 * a time, a date or a reference. Every other number stays: a deposit of $50 and one of $500 are two different promises.
 */
const CLOCK = /^\W*(?:[ap]\.?m|(?:mon|tues|wednes|thurs|fri|satur|sun)day|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\W*$/i;
export const settled = (lines, again) => lines.map(line => {
  const parts = line.split(' '), twin = again.map(other => other.split(' ')).find(other => other.length === parts.length && other.every((word, i) => word === parts[i] || (/\d/.test(word) && /\d/.test(parts[i])) || (CLOCK.test(word) && CLOCK.test(parts[i])))); return twin ? parts.map((word, i) => (word === twin[i] ? word : '#')).join(' ') : line;
});
const ENGLISH = /\b(?:the|you|your|yours|we|we'll|we're|we've|you're|you'll|thanks|thank|cheers|please|our|with|this|that|it's|isn't|wasn't|didn't|couldn't|see|soon|sent|got|done|received|sorry|will|ring|call|and|for|sending|error|went|wrong|booked|reserved|saved|okay|all|back)\b/i;
/** Whether whoever is asked may need it put into English. A line or two of ordinary English always has one of these words in it. */
export const foreign = lines => lines.some(line => /\p{L}{2}/u.test(line) && !ENGLISH.test(line.replace(/’/g, "'")));

/** The words without a time, a count or a reference, for telling whether a page says something by itself. */
export const plainly = line => line.toLowerCase().split(/\s+/).filter(word => !/\d/.test(word)).join(' ').replace(/[^\p{L}\p{N}\p{Extended_Pictographic} ]/gu, '').replace(/\s+/g, ' ').trim();
