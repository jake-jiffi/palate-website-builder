// The rule for everything here that could stop somebody, in one place.
//   Certain and serious    stop, say what's wrong and what to do
//   Not certain            never stop: tell the owner, in a sentence, what couldn't be checked and how to check it
//   Every stop             has a way past that the owner chooses in their own words, kept with the site
//   A truly private key    is the one thing with no way past
//   Nothing hangs          a check that runs out of time ends in "couldn't check"

/** "I couldn't check X. Here's how you can, in a minute." */
export const couldnt = (what, how) => `I couldn't check ${what}. ${how}`;

/** True once anything has been given up on. Its leftovers can keep a process open, so a command exits when it has answered. */
export let gaveUp = false;
/** Runs a check with a time limit. Past it, `late()` tidies up and its answer is used. The check is handed `over()`, which says whether that has happened, so one that finishes afterwards can leave nothing behind. */
export async function within(ms, work, late) {
  let timer, past = false; const limit = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  const running = Promise.resolve().then(() => work(() => past)); running.catch(() => {}); // it may fail after nobody is waiting
  try { const first = await Promise.race([running.then(value => ({ value })), limit.then(() => null)]); if (first) return first.value; past = true; gaveUp = true; return await late(); } finally { clearTimeout(timer); }
}

/** The owner's own words for going ahead: a reason, not a yes. */
export const reasonGiven = text => (typeof text === 'string' && text.trim().split(/\s+/).length >= 3 ? text.trim() : '');
export const wayPast = how => `If the owner has heard this and still wants it live, that's theirs to choose. Never choose it for them. Record it in their words: ${how}`;

/**
 * What to do with what was found. `stops` and `unsure` are sentences for the owner.
 * `locked` is a private key. `reason` is the owner's, when they've chosen to go ahead.
 */
export function decide({ stops = [], unsure = [], locked = false, reason = '' }) {
  if (locked) return { go: false, past: false, tell: [] };
  if (stops.length && !reason) return { go: false, past: true, tell: [] };
  return { go: true, past: false, tell: [...(stops.length ? [`Going ahead as you asked ("${reason}"). Still to fix: ${stops.join(' ')}`] : []), ...unsure] };
}
