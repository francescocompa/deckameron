// The end of the feed or of a deep dive (D-044, D-066): a few words and a way on, straight on the
// empty background. It lies under the cards, so the last one is lifted or swiped away to show it.
// Which words and buttons depends only on the filters and the cards (D-049, D-054). At the end of a
// dive the pack's closed pile stands above the words, marked as complete.
import * as feed from './feed.js';
import { packPile } from './pack-pile.js';

/**
 * The words and the buttons, the dark one marked. `cards` is the whole library and `pack` the one of
 * the dive, if there is one; `pile` comes back when its pile is to be drawn.
 */
export function ending(state, cards, pack) {
  const mine = feed.pool(state, cards);
  const passing = mine.filter((card) => feed.passes(state, card)).length;
  // Sensitive subjects stay on Never, so when only those are left there is nothing to clear.
  const less = feed.clearable(state).length ? { act: 'clear', label: 'Clear filters', dark: true }
    : feed.strong(state).length ? { act: 'change', label: 'Change filters', dark: true } : null;
  const again = { act: 'again', label: 'Start again' };
  const none = 'No card fits all your filters. Remove one to get cards back.';
  const filtered = !!less && passing < mine.length;
  if (state.dive) {
    const leave = { act: 'leave', label: 'Back to your feed', dark: true };
    if (!passing) return { words: none, buttons: less ? [leave, { ...less, dark: false }] : [leave] };
    return { words: `You have seen every card in ${pack.name}${filtered ? ' that fits your filters' : ''}.`, buttons: [leave, again], pile: pack };
  }
  if (!passing) return { words: none, buttons: less ? [less] : [] };
  if (filtered) return { words: 'You have seen every card that fits your filters.', buttons: [less, again] };
  return { words: 'You have seen every card. New ones are added over time.', buttons: [again] };
}

const SEAL = `<span class="seal"><svg viewBox="0 0 24 24"><path d="m5.5 12.5 4.5 4.5L18.5 7.5"/></svg></span>`;

export class Ending {
  /** `write()` gives what to say, as `ending` does. `on`: clear(), change(), again(), leave(). */
  constructor(stage, { write, on }) {
    Object.assign(this, { write, on, shown: 0, stale: true, piled: null, closing: 0 });
    const el = this.el = document.createElement('div');
    el.className = 'ending';
    el.setAttribute('role', 'status');
    el.hidden = true;
    el.inert = true;
    stage.append(el);
    el.addEventListener('click', (e) => { const act = e.target.closest('button')?.dataset.act; if (act) this.on[act](); });
  }

  /** `shown` runs from 0, a card over it, to 1. `here` is true once the pile has come to its end. */
  show(shown, here) {
    const o = shown < 0.02 ? 0 : shown;
    if (o && this.stale) this.draw();
    if (o !== this.shown) {
      this.shown = o;
      this.el.hidden = !o;
      this.el.style.opacity = o;
      this.close();
    }
    if (this.el.inert === here) this.el.inert = !here;
  }

  /** The filters or the dive have changed: it says something else now. */
  refresh() {
    this.stale = true;
    if (this.shown) { this.draw(); this.close(); }
  }

  draw() {
    this.stale = false;
    const { words, buttons, pile } = this.write();
    this.el.innerHTML = `${pile ? `<div class="epile" aria-hidden="true">${packPile(pile, 'closed')}${SEAL}</div>` : ''}<p></p><div class="acts"></div>`;
    this.el.querySelector('p').textContent = words;
    this.el.querySelector('.acts').innerHTML = buttons.map((b) => `<button class="pill${b.dark ? ' dk' : ''}" type="button" data-act="${b.act}">${b.label}</button>`).join('');
    if (this.piled !== (pile?.id ?? null)) this.el.classList.remove('shut');
    this.piled = pile?.id ?? null;
  }

  /** The pile closes from a fan and then gets its mark, once the card over it is all but gone. */
  close() {
    if (!this.shown) {
      cancelAnimationFrame(this.closing);
      this.closing = 0;
      this.el.classList.remove('shut');
    } else if (this.shown > 0.9 && !this.closing && !this.el.classList.contains('shut')) {
      // Two frames, so the fan has been drawn before it closes.
      this.closing = requestAnimationFrame(() => {
        this.closing = requestAnimationFrame(() => { this.closing = 0; this.el.classList.add('shut'); });
      });
    }
  }
}
