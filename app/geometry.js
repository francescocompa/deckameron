// Where everything sits, worked out from the size of the window. No page access.
import { clamp, ease, rnd } from './motion.js';

export const ROW = 84;      // the rating row under the pile
export const HEADER = 54;   // room kept above the pile for the header
export const BELOW = 4;     // how deep the pile is drawn; the deepest card hides behind the one above
export const WIDE = 700;
export const SHORT = 508;  // with less height than this the wide layout has no room for a card over the row
export const PULL = { start: 4, distance: 90, speed: 0.6 };   // pixels, pixels, pixels per millisecond

export function layout(W, H, inset = { top: 0, bottom: 0 }) {
  const room = H - inset.top - inset.bottom;
  // A phone held sideways (D-086): the card takes the height there is, between the name and the menu,
  // and the rating buttons stand at its sides. The rest is as on a wide window.
  const short = room < SHORT && W >= 640;
  const wide = W > WIDE || short, roomy = wide && !short;
  const w = short ? Math.min(548, W - 2 * 148) : wide ? 548 : W - 38;
  const h = short ? clamp(room - 42, 200, 340) : clamp(room - ROW - (HEADER + 30), 340, wide ? 548 : 566);
  const top = inset.top + (short ? 12 + Math.max(0, Math.round((room - 42 - h) / 2)) : HEADER + Math.max(0, Math.round((room - ROW - HEADER - h - 30) / 2)));
  const pad = roomy ? 36 : 20, padT = roomy ? 32 : 20, padB = roomy ? 34 : 22;
  const col = Math.min(620, W - 2 * pad);
  return {
    W, H, wide, short, w, h, top, pitch: h + top + 40, pad, padT, padB, col,
    inX: (W - col) / 2 - pad,       // how far an open card's text moves in, to sit in a centred column
    head: padT + (roomy ? 40 : 36) + 8,
    inset,
  };
}

/** The first and last card worth keeping in the page when the pile is at position `p`. */
export const visibleRange = (p, count) => [Math.max(0, Math.floor(p - 1.3)), Math.min(count - 1, Math.ceil(p + BELOW + 3))];

/**
 * Where card `i` lies. `t` is how far it has been lifted off the top (0 to 1),
 * `u` how deep it is in the pile. On top it lies straight and in the middle.
 */
export function pileSlot(i, t, u, pitch, calm) {
  const k = clamp(u, 0, BELOW), a = rnd(i, 2), turn = Math.sign(a) * (0.5 + 1.5 * Math.abs(a)), wait = ease(clamp(k, 0, 1));
  return {
    x: rnd(i, 1) * 4 * wait + 5 * Math.sign(a) * t * t,
    y: -t * pitch + (u < 0 ? u * 10 : 7 * k),
    r: calm ? 0 : turn * wait + turn * 0.7 * Math.sin(clamp(t, 0, 1) * Math.PI / 2),
    dim: k * 0.05,
    lift: ease(clamp(t / 0.14, 0, 1)),
  };
}

/** A swipe counts past 30% of the card's width (130px at most) or on a quick flick the same way. */
export const swipeLimit = (w) => Math.min(130, w * 0.3);
export const swipeGoes = (dx, v, limit) => Math.abs(dx) > limit || (Math.abs(v) > 650 && Math.sign(v) === Math.sign(dx) && Math.abs(dx) > 24);

/** The lean of a swiped card, in degrees. An open card (`openWidth`) leans less. */
export const tilt = (x, turn, cardWidth, openWidth = 0) => clamp(x / (openWidth || cardWidth), -1.4, 1.4) * (openWidth ? 8 : 11) * (turn || 1);
