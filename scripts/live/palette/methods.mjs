// The published formulas, kept literal so their worked examples come out to the hex. They propose
// colours. They do not prove a palette is good: candidates.mjs checks each one and the eye decides.
import { hsb, parseHex, rgbToHsb, hueGap, oklch, lchOf } from './colour.mjs';

export const GOLDEN_ANGLE = 137.5; // 360 - 360 / 1.618
const nearest = (h, anchors) => anchors.reduce((best, anchor) => (Math.abs(hueGap(h, anchor)) < Math.abs(hueGap(h, best)) - 1e-9 ? anchor : best));

/** The accent's brightness. A choice, not part of the angle: the rotation only sets a hue, and at the main colour's own brightness the worked example's accent is a dull ochre. */
export const ACCENT_LIFT = 95;
/** The golden angle: accent 137.5 degrees back round the wheel, dark at 0.382 of the brightness, helper with 60% of the saturation gone. */
export function goldenAngle(hex, lift = ACCENT_LIFT) {
  const { h, s, b } = rgbToHsb(parseHex(hex));
  return { main: hex, rotated: hsb(h - GOLDEN_ANGLE, s, b), accent: hsb(h - GOLDEN_ANGLE, s, lift), dark: hsb(h, s, Math.round(Math.round(b) * 0.382)), helper: hsb(h, s * 0.4, b) };
}
/** One hue throughout, Fibonacci numbers for saturation and brightness, accent 144 degrees on. */
export const fibonacci = hue => ({ primary: hsb(hue, 55, 89), text: hsb(hue, 89, 55), background: hsb(hue, 5, 100), accent: hsb(hue + 144, 55, 89) });

/** A shade drops brightness, gains saturation and leans to the nearest of red, green or blue. */
export function shade(hex, amount) {
  const { h, s, b } = rgbToHsb(parseHex(hex));
  return hsb(h + hueGap(h, nearest(h, [0, 120, 240])) * amount * 0.4, s < 3 ? s : s + (100 - s) * amount * 0.5, b * (1 - amount));
}
/** A tint gains brightness, loses saturation and leans to the nearest of yellow, cyan or magenta. */
export function tint(hex, amount) {
  const { h, s, b } = rgbToHsb(parseHex(hex));
  return hsb(h + hueGap(h, nearest(h, [60, 180, 300])) * amount * 0.4, s * (1 - amount), b + (100 - b) * amount);
}
/** The hue-shifted shade or tint of a colour at a wanted perceived lightness, with a ceiling on chroma. */
export function atLightness(hex, target, ceiling = Infinity) {
  const start = lchOf(hex), step = target < start.l ? shade : tint;
  let low = 0, high = 1;
  for (let i = 0; i < 16; i++) { const mid = (low + high) / 2; if ((lchOf(step(hex, mid)).l > target) === (target < start.l)) low = mid; else high = mid; }
  const reached = lchOf(step(hex, low));
  return oklch(target, Math.min(reached.c, ceiling), reached.c < 0.004 ? start.h : reached.h);
}
