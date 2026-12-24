// A pack is a small pile of cards (D-062): four crooked ones in the colours of the themes it holds
// most of, with its icon on the top one. Big and fanned on its page, closed at the end of its deep
// dive, outlined and empty where there is no pack yet.
import { esc } from './card.js';

/** A pack's icon: one path for a 24 by 24 box, drawn as a line. */
export const packIcon = (path) => `<svg class="pi" viewBox="0 0 24 24" aria-hidden="true"><path d="${esc(path)}"/></svg>`;

/** `kind` is 'big' or 'closed'. The top card is the last, so it lies over the others. */
export const packPile = (pack, kind) => `<div class="ppile ${kind}" aria-hidden="true">${[3, 2, 1, 0].map((k) => `<i class="col t-${esc(pack.themes[k])} c${k}">${k ? '' : packIcon(pack.icon)}</i>`).join('')}</div>`;

export const emptyPile = () => `<div class="ppile out" aria-hidden="true"><i class="c2"></i><i class="c1"></i><i class="c0"></i></div>`;
