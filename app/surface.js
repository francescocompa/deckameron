// The light on the cards (D-077). It stands still in the window and the cards move through it, so
// everything about the light is a function of where a card is: nothing moves while the card is still.
// The big soft or repeating parts of a card are small pictures (canvases) that the page stretches, so
// they take none of the memory the phone gives a page for layers (D-117). The look of them is in
// styles/surface.css and styles/card.css.
import { clamp } from './motion.js';

const STRENGTH = 0.6;       // --amt in styles/surface.css
const TURNED = 0.34;        // a turning grain at half its way, at full strength
const SIZE = 96;            // the pool of light is drawn this small and stretched by the page
const SHARP = 192 / 104;    // pixels of a turning grain per pixel of the page: its own (styles/surface.css)
const SOFT = 1 / 4;         // pixels of the wide shadow per pixel of the page: it is all blur
const REACH = 64;           // how far the wide shadow's picture stands out around the card (styles/card.css)

const canvas = (names, more = '') => `<canvas class="${names}"${more} aria-hidden="true"></canvas>`;

/** What a card holds of it: under the card, under its words and over it. `dress` draws the pictures. */
export const UNDER = canvas('cast');
export const HTML = `<i class="still"></i>${canvas('sf tex sf-x')}${canvas('sf tex sf-y')}${canvas('sf sf-glow', ` width="${SIZE}" height="${SIZE}"`)}`;
export const SHADE = canvas('shade');

/** Where the light is, in the window: over the upper left of the card on top. `r` is how far it reaches. */
export const lamp = (g) => ({ x: g.W / 2 - g.w / 2 + g.w * 0.24, y: g.top + g.h * 0.13, r: Math.round(Math.max(g.w, g.h) * 0.78) });

/**
 * The light's place on a card. `box` is where the card lies before it is moved; it is then moved by
 * `x`, `y`, turned by `r` degrees and scaled by `s` around the point 50% 70%.
 */
export function onCard(light, box, { x, y, r, s }) {
  const ox = box.w * 0.5, oy = box.h * 0.7, a = -r * Math.PI / 180;
  const dx = (light.x - box.x - x - ox) / s, dy = (light.y - box.y - y - oy) / s;
  return { x: ox + dx * Math.cos(a) - dy * Math.sin(a), y: oy + dx * Math.sin(a) + dy * Math.cos(a) };
}

const look = () => document.documentElement.dataset.look;    // light or dark: app/appearance.js

/** The pool of light. As a CSS gradient it was a layer as large as the light, 20 MB on a phone for each card. */
function pour(glow) {
  const c = glow.getContext('2d'), h = SIZE / 2, fade = c.createRadialGradient(h, h, 0, h, h, h);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, SIZE, SIZE);
  c.fillStyle = getComputedStyle(glow).color;
  c.fillRect(0, 0, SIZE, SIZE);
  for (const [at, much] of [[0, 1], [0.28, 0.78], [0.62, 0.3], [1, 0]]) fade.addColorStop(at, `rgba(0,0,0,${much})`);
  c.globalCompositeOperation = 'destination-in';
  c.fillStyle = fade;
  c.fillRect(0, 0, SIZE, SIZE);
}

/* ---- the other pictures, each drawn for the size it is shown at ---- */
const grain = (name) => { const image = new Image(); image.src = new URL(`../grain/${name}.png`, import.meta.url); return image; };
let grains, sizes;          // made with the first card, so that the module needs no page to be read

/** A turning grain, repeated as CSS would repeat it. */
function weave(picture, w, h) {
  const image = picture.classList.contains('sf-x') ? grains.x : grains.y;
  if (!image.complete) { image.addEventListener('load', () => again(picture), { once: true }); return; }
  if (!image.naturalWidth) return;                  // it could not be had: the card goes without
  picture.width = Math.round(w * SHARP);
  picture.height = Math.round(h * SHARP);
  const c = picture.getContext('2d');
  c.fillStyle = c.createPattern(image, 'repeat');
  c.fillRect(0, 0, picture.width, picture.height);
}

/**
 * The wide shadow of a card that is lifted, as `box-shadow: 0 18px 44px -6px` drew it, in the colour
 * the styles give the canvas. The picture stands `REACH` out around the card.
 */
function cast(picture, w, h) {
  picture.width = Math.round(w * SOFT);
  picture.height = Math.round(h * SOFT);
  const c = picture.getContext('2d'), away = 4000;   // the shape lies off the picture: only its shadow is drawn
  c.scale(SOFT, SOFT);
  c.shadowColor = getComputedStyle(picture).color;
  c.shadowBlur = 44 * SOFT;                          // neither is scaled by the line above
  c.shadowOffsetX = away * SOFT;
  c.shadowOffsetY = 18 * SOFT;
  c.beginPath();
  c.roundRect(REACH + 6 - away, REACH + 6, w - 2 * REACH - 12, h - 2 * REACH - 12, 14);
  c.fill();
}

/** The flat shade of a card deeper in the pile. Its corners are in the picture: a rounded canvas would cost a mask layer. */
function shade(picture, w, h) {
  picture.width = Math.round(w);
  picture.height = Math.round(h);
  const c = picture.getContext('2d');
  c.beginPath();
  c.roundRect(0, 0, picture.width, picture.height, 20);
  c.fill();
}

/** Draws a picture for its size. One that is not shown gives its memory back. */
function paint(picture, { width, height }) {
  if (!width || !height) { if (picture.width) picture.width = picture.height = 0; return; }
  const by = picture.classList.contains('cast') ? cast : picture.classList.contains('shade') ? shade : weave;
  by(picture, width, height);
}

/** Draws a picture once more: a watch begun anew reports the size at once. */
const again = (picture) => { sizes.unobserve(picture); sizes.observe(picture); };

// A picture follows its own size, so it is right however the card got it: lit, opened, turned round.
// It is drawn after the page is laid out and before it is shown. The wide shadow also follows the
// look: it is darker in the dark.
function watch() {
  grains = { x: grain('raised-x'), y: grain('raised-y') };
  sizes = new ResizeObserver((seen) => { for (const e of seen) paint(e.target, e.contentRect); });
  new MutationObserver(() => document.querySelectorAll('canvas.cast').forEach(again)).observe(document.documentElement, { attributeFilter: ['data-look'] });
}

/** Draws the pictures of the card `el`, now and whenever they change. For a new card, and for a copy of one. */
export function dress(el) {
  if (!sizes) watch();
  for (const picture of el.querySelectorAll('canvas:not(.sf-glow)')) {
    sizes.observe(picture);
    // A phone may throw a picture away while the app is out of sight.
    picture.addEventListener('contextrestored', () => again(picture));
  }
  const glow = el.querySelector('.sf-glow');
  glow.addEventListener('contextrestored', () => pour(glow));
}

/**
 * Draws the light on the card `el`, lying as `onCard` says. With reduced motion (`calm`) there is no
 * light: the styles hide it.
 */
export function shine(el, light, box, at, calm) {
  if (calm) return;
  const sf = el.sf ??= { x: el.querySelector('.sf-x'), y: el.querySelector('.sf-y'), glow: el.querySelector('.sf-glow') };
  // Poured on first use, so a copied card gets it too (a copy of a canvas is empty), and again when
  // the look changes.
  if (sf.look !== look()) { sf.look = look(); pour(sf.glow); }
  const p = onCard(light, box, at);
  const move = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
  // Which side of a grain is lit: from the middle of the card towards the light, from -1 to 1.
  const nx = clamp((box.w * 0.5 - p.x) / (box.w * 0.55), -1, 1), ny = clamp((box.h * 0.5 - p.y) / (box.h * 0.5), -1, 1);
  const ox = (TURNED * (1 + nx) * STRENGTH).toFixed(3), oy = (TURNED * (1 + ny) * STRENGTH).toFixed(3);
  // Only what changed is written.
  if (sf.move !== move) { sf.move = move; sf.glow.style.transform = move; }
  if (sf.ox !== ox) { sf.ox = ox; sf.x.style.opacity = ox; }
  if (sf.oy !== oy) { sf.oy = oy; sf.y.style.opacity = oy; }
}

/** `on()` whenever the look turns light or dark: the light has another colour. */
export const onLook = (on) => new MutationObserver(on).observe(document.documentElement, { attributeFilter: ['data-look'] });
