// The looks an AI falls into when nobody decides. A palette that lands on one is thrown away, unless
// it is the client's own brand, which stays exactly as it is.
import { lchOf } from './colour.mjs';

const between = (value, low, high) => value >= low && value <= high;
// Navy is a dark, quiet blue that leans a few degrees towards violet. It isn't purple, so purple starts later there.
const from = ({ l, c }) => (l < 0.42 && c < 0.125 ? 276 : 268);
const violet = c => c.c > 0.065 && between(c.h, from(c), 327);
export const isPurple = hex => violet(lchOf(hex));
/** A start that is itself purple, however dark: a plum brand is a purple brand. */
export const bringsPurple = hex => { const colour = lchOf(hex); return colour.c > 0.045 && between(colour.h, from(colour), 327); };
const neighbour = c => c.c > 0.07 && between(c.h, 235, 360);
const plain = c => c.c < 0.065; // pale pink and pale lilac count: indigo on either is the same look
/** Each rule returns the roles that cause the look, or nothing. */
export const RULES = {
  'purple-indigo': {
    says: 'purple or indigo carrying the page on white or black, or fading into blue or pink',
    causes: roles => {
      const names = Object.keys(roles), purple = names.filter(name => violet(roles[name])), beside = names.filter(name => neighbour(roles[name]));
      // Beside a client's real purple, a pink or a blue of ours is still the look, so those count as causes too.
      return !purple.length ? [] : beside.length > 1 ? [...new Set([...purple, ...beside])] : plain(roles.ground) ? purple : [];
    },
  },
  'cream-rust': {
    says: 'cream paper with rust, clay or a soft editorial colour on it, which usually arrives with an elegant serif',
    causes: ({ ground }) => (ground.l > 0.9 && between(ground.h, 50, 112) && between(ground.c, 0.005, 0.05) ? ['ground'] : []),
  },
  'black-neon': {
    says: 'near-black with one neon colour on it',
    causes: ({ ground, panel, accent }) => (ground.l < 0.24 && ground.c < 0.045 && accent.l > 0.6 && accent.c > 0.14 && (panel.c < 0.05 || panel.l < 0.35) ? ['ground', 'accent'] : []),
  },
};
/**
 * Which of the looks these three colours are. `own` says whether a hex belongs to the client: a look
 * made only of the client's own colours is theirs, and is reported as `theirs` instead of refused.
 */
export function tells(colours, own = () => false) {
  const roles = Object.fromEntries(['ground', 'panel', 'accent'].map(role => [role, lchOf(colours[role])]));
  const found = Object.keys(RULES).map(name => ({ name, causes: RULES[name].causes(roles) })).filter(item => item.causes.length);
  return found.map(({ name, causes }) => ({ name, theirs: causes.every(role => own(colours[role])) }));
}
