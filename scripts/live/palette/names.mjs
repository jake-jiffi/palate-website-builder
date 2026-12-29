import { lchOf, labOf } from './colour.mjs';
import { WORDS } from './words.mjs';

/** A colour's name in ordinary words. */
export function nameOf(hex) {
  const { l, c } = lchOf(hex);
  if (c < 0.012) return l > 0.985 ? 'white' : l > 0.93 ? 'off-white' : l > 0.75 ? 'pale grey' : l > 0.4 ? 'grey' : l > 0.24 ? 'charcoal' : 'black';
  // Hue counts for more than lightness: a very dark green is a green, not coal.
  const [x, y, z] = labOf(hex), gap = word => { const [l2, a2, b2] = labOf(WORDS[word]); return Math.hypot((x - l2) * 0.45, (y - a2) * 1.6, (z - b2) * 1.6); };
  const name = Object.keys(WORDS).reduce((best, word) => (gap(word) < gap(best) ? word : best)), step = l - lchOf(WORDS[name]).l;
  return step < -0.1 ? `deep ${name}` : step > 0.1 ? `pale ${name}` : name;
}
