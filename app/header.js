// The header over the pile: the name, the filter button with the number of strong filters, and
// the menu button (D-042, D-043). In a deep dive the name is the pack's icon and name with a cross
// (D-061). It lies under the cards, so one that is scrolled away passes over
// it (D-071): it sits in the pile's stage, which is the only place between the cards and the page.
// It fades out while a card is open.
import { ICON } from './icons.js';
import { packIcon } from './pack-pile.js';
import { esc } from './card.js';
import { clamp } from './motion.js';

export class Header {
  /** `on`: menu(), leave() a deep dive. `on.filters()` opens the strip. `name` is the one already on screen. */
  constructor(stage, on, name) {
    const el = this.el = document.createElement('header');
    el.className = 'hd';
    el.innerHTML = `<h1 class="nm">Deckameron</h1>
      <button class="hb flt" type="button" aria-label="Filters">${ICON.filter}<b aria-hidden="true"></b></button>
      <button class="hb mn" type="button" aria-label="Menu" aria-haspopup="dialog" aria-expanded="false">${ICON.menu}</button>`;
    if (name) el.querySelector('.nm').replaceWith(name);
    stage.prepend(el);
    this.filters = el.querySelector('.flt');
    this.menu = el.querySelector('.mn');
    this.name = el.querySelector('.nm');
    this.name.addEventListener('click', (e) => { if (e.target.closest('.dn')) on.leave?.(); });
    new ResizeObserver(() => this.fit()).observe(this.name);
    document.fonts.ready.then(() => this.fit());
    this.filters.addEventListener('click', () => on.filters?.());
    this.menu.addEventListener('click', () => on.menu());
  }

  /** The pack of the deep dive, or null for the feed. */
  dive(pack) {
    this.name.innerHTML = pack ? `<button class="dn" type="button" aria-label="Leave the deep dive: ${esc(pack.name)}">${packIcon(pack.icon)}<span>${esc(pack.name)}</span>${ICON.x}</button>` : 'Deckameron';
    this.fit();
  }

  /** A long pack name steps down until it fits (D-072). */
  fit() {
    const span = this.name.querySelector('span');
    this.name.classList.remove('small');
    if (span && span.scrollWidth > span.clientWidth) this.name.classList.add('small');
  }

  /** `n` strong filters are on. */
  count(n) {
    this.filters.classList.toggle('on', n > 0);
    this.filters.querySelector('b').textContent = n || '';
    this.filters.setAttribute('aria-label', n ? `Filters, ${n} on` : 'Filters');
  }

  /** `o` runs from 0, the pile, to 1, a card fully open. */
  fade(o) {
    const shown = clamp(1 - o * 2.5, 0, 1);
    if (shown === this.shown) return;
    this.shown = shown;
    this.el.style.opacity = shown;
    this.gone = shown < 0.5;
    this.el.inert = this.gone || !!this.covered;
  }

  /** The drawer is over it. */
  cover(on) {
    this.covered = on;
    this.el.inert = this.gone || on;
    this.menu.setAttribute('aria-expanded', on);
  }
}
