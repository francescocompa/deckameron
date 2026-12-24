// Expansion packs (D-055, D-060 to D-065): what each one holds and how far the reader is in it, the
// mark on a card from a pack, and the words of a pack idea. No page access.
import { IDEA_MAX } from './inbox.js';

export { IDEA_MAX };
const PILE = 4;                   // cards in a pack's pile

/** The four colours of a pile: the themes the pack holds most of, repeating when there are fewer. */
export function pileThemes(labels, cards) {
  const count = new Map(), order = Object.keys(labels.themes);
  for (const card of cards) count.set(card.th[0], (count.get(card.th[0]) ?? 0) + 1);
  const most = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || order.indexOf(a) - order.indexOf(b)).slice(0, PILE);
  return Array.from({ length: PILE }, (_, i) => most[i % most.length]);
}

/** The packs there are cards for, in the order of data/packs.json. Seen counts cards ever seen. */
export function packList(labels, cards, state) {
  return (labels.packs ?? []).map((pack) => {
    const own = cards.filter((card) => card.pk === pack.id);
    const seen = own.filter((card) => state.seen.has(card.id) || state.before.has(card.id)).length;
    return { ...pack, total: own.length, seen, themes: pileThemes(labels, own), on: state.mix.includes(pack.id), diving: state.dive === pack.id };
  }).filter((pack) => pack.total);
}

export const cardsWord = (n) => `${n} card${n === 1 ? '' : 's'}`;
/** "100 cards \u00b7 12 seen", for Your feed. */
export const cardsLine = ({ total, seen }) => `${cardsWord(total)}${seen >= total ? ' \u00b7 all seen' : seen ? ` \u00b7 ${seen} seen` : ''}`;

/** The pack to name on a card: only while it is mixed into the feed, not in a deep dive (D-064). */
export function markOf(labels, state, card) {
  if (!card.pk || state.dive || !state.mix.includes(card.pk)) return null;
  return labels.packs?.find((pack) => pack.id === card.pk) ?? null;
}

/** A pack idea as it is sent: one line, IDEA_MAX at most. Empty when there is nothing to send. */
export const ideaWords = (text) => text.replace(/\s+/g, ' ').trim().slice(0, IDEA_MAX).trim();
