// The card: theme, first topic and gist on the colour of its theme (D-031, D-032, D-050),
// a ribbon to save it (D-038), and room for the read. A card from a pack that is mixed into the feed
// names it at the foot (D-064).
import { mix, clamp } from './motion.js';
import { packIcon } from './pack-pile.js';
import { HTML as SURFACE, UNDER, SHADE, dress } from './surface.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** `pack` is the one to name on the card, or nothing. `theme` is the one it shows: its main theme, unless told (D-085). */
export function createCard(card, labels, pack, theme = card.th[0]) {
  const el = document.createElement('article');
  el.className = `card t-${theme}${pack ? ' packed' : ''}`;
  el.dataset.id = card.id;
  el.setAttribute('aria-label', card.ctx);       // the card's short name, for screen readers
  el.innerHTML = `${UNDER}<div class="in">${SURFACE}
    <div class="rd"><div class="ct"><p class="gist">${esc(card.gist)}</p><div class="more"></div></div></div>
    ${pack ? `<p class="pkb">${packIcon(pack.icon)}<span><span class="vh">From the pack </span>${esc(pack.name)}</span></p>` : ''}
    <div class="tags"><p class="theme">${esc(labels.themes[theme] ?? theme)}</p><p class="topic">${esc(labels.topics[card.tp[0]] ?? '')}</p></div>
    <button class="bm" type="button"><svg class="rib" aria-hidden="true"><path/></svg></button>
  </div>${SHADE}`;
  markSaved(el, false);
  dress(el);
  return el;
}

export function markSaved(el, on) {
  const button = el.querySelector('.bm');
  button.setAttribute('aria-pressed', on);
  button.setAttribute('aria-label', on ? 'Remove from saved' : 'Save this card');
}

/** The ribbon's outline: it hangs from `top` to `end`, `half` wide either side of its notch. */
export const PACK_LIFT = 32;        // how far the gist moves up to make room for the pack's name

export const ribbonPath = (end, half = 11, notch = 8.5, top = -4) =>
  `M1 ${top.toFixed(1)}V${end.toFixed(1)}L${1 + half} ${(end - notch).toFixed(1)}L${1 + 2 * half} ${end.toFixed(1)}V${top.toFixed(1)}Z`;

/** `v` runs from 0 (outline) to 1 (longer and filled). `lower` keeps it hanging from the edge when the button sits further down. */
export function drawRibbon(el, v, lower = 0) {
  const key = `${v}|${lower}`;
  if (el.ribbon === key) return;
  el.ribbon = key;
  const path = el.querySelector('.bm path'), end = mix(27, 50, v);
  path.setAttribute('d', ribbonPath(end, 11, 8.5, -4 - lower));
  path.style.setProperty('--v', clamp(v * 1.4, 0, 1).toFixed(3));
}
