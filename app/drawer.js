// The one drawer (D-042): a sheet on a phone, a 430px panel on the Mac, with three tabs (D-055).
// This is the shell only: each tab's page is filled by whoever owns it.
import { ICON } from './icons.js';

const TABS = [['feed', 'Your feed'], ['saved', 'Saved'], ['packs', 'Packs']];
const PULL_AWAY = 90;     // pixels the header has to be pulled down to close
const SLACK = 6;          // a press that moves less than this is still a tap
const COVERED = 450;      // by then the sheet lies still over the pile
const GONE = 400;         // and by then, after closing, it has slid away

export class Drawer {
  /**
   * `tab` is the one used last. `on`: open(), tab(name) after a tab is shown, close() once it shuts.
   * `behind()` gives the elements to switch off while it is open.
   */
  constructor(root, { tab = 'feed', behind, on = {} }) {
    Object.assign(this, { root, behind, on, tab: TABS.some(([name]) => name === tab) ? tab : 'feed', isOpen: false });
    const holder = document.createElement('div');
    holder.innerHTML = `<div class="scrim"></div>
      <section class="dr" role="dialog" aria-modal="true" aria-label="Menu" inert>
        <div class="dh"><i class="grab" aria-hidden="true"></i>
          <div class="tabs" role="tablist" aria-label="Menu">${TABS.map(([name, label]) => `<button id="tab-${name}" type="button" role="tab" data-tab="${name}" aria-controls="pg-${name}">${ICON[name]}<span>${label}</span></button>`).join('')}</div>
          <button class="hb cl" type="button" aria-label="Close" title="Close (Esc)">${ICON.x}</button>
        </div>
        ${TABS.map(([name]) => `<div class="pg pg-${name}" id="pg-${name}" role="tabpanel" aria-labelledby="tab-${name}" tabindex="-1" hidden></div>`).join('')}
      </section>`;
    this.scrim = holder.querySelector('.scrim');
    this.el = holder.querySelector('.dr');
    root.append(this.scrim, this.el);
    this.head = this.el.querySelector('.dh');
    this.pages = Object.fromEntries(TABS.map(([name]) => [name, this.el.querySelector(`.pg-${name}`)]));
    this.tabs = [...this.el.querySelectorAll('[role=tab]')];

    this.scrim.addEventListener('click', () => this.close());
    this.el.querySelector('.cl').addEventListener('click', () => this.close());
    for (const button of this.tabs) button.addEventListener('click', () => this.show(button.dataset.tab));
    this.el.querySelector('.tabs').addEventListener('keydown', (e) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const i = this.tabs.findIndex((t) => t.dataset.tab === this.tab), next = this.tabs[(i + by + this.tabs.length) % this.tabs.length];
      this.show(next.dataset.tab);
      next.focus();
    });
    this.pullable();
  }

  open(tab = this.tab) {
    this.isOpen = true;
    this.el.inert = false;
    for (const el of this.behind()) el.inert = true;
    clearTimeout(this.leaving);
    this.root.classList.add('dopen', 'under');        // .under: the pile may give up layers (surface.css)
    this.on.open?.();
    this.show(tab);
    this.current().focus({ preventScroll: true });
    this.cover();
  }

  /** Once the sheet of a phone lies over the pile, the pile is not drawn (styles/pile.css). */
  cover() {
    if (!this.isOpen) return;                         // a pull let go after Escape had closed it
    clearTimeout(this.covering);
    this.covering = setTimeout(() => this.root.classList.add('covered'), COVERED);
  }
  uncover() { clearTimeout(this.covering); this.root.classList.remove('covered'); }

  /** Shows one of the pages. It is the one the drawer opens on next time. */
  show(tab) {
    this.tab = tab;
    for (const button of this.tabs) {
      const on = button.dataset.tab === tab;
      button.setAttribute('aria-selected', on);
      button.tabIndex = on ? 0 : -1;                        // arrows move between them
    }
    for (const [name, page] of Object.entries(this.pages)) page.hidden = name !== tab;
    this.on.tab?.(tab);
  }

  current() { return this.tabs.find((t) => t.dataset.tab === this.tab); }

  close() {
    if (!this.isOpen) return;
    this.uncover();
    this.isOpen = false;
    this.root.classList.remove('dopen', 'noanim');
    this.leaving = setTimeout(() => this.root.classList.remove('under'), GONE);
    this.el.style.transform = '';
    this.el.inert = true;
    for (const el of this.behind()) el.inert = false;
    this.on.close?.();
  }

  /** On a phone the sheet follows its header down and, far enough, is gone. */
  pullable() {
    let pull = null, pulled = false;
    const start = (e) => {
      pulled = false;
      if (e.button || this.root.classList.contains('wide') || e.target.closest('.cl')) return;
      pull = { id: e.pointerId, y: e.clientY, on: false };
    };
    const move = (e) => {
      if (!pull || e.pointerId !== pull.id) return;
      const dy = e.clientY - pull.y;
      if (!pull.on) {
        if (dy < SLACK) return;
        pull.on = true;
        this.uncover();
        this.root.classList.add('noanim');
        try { this.head.setPointerCapture(pull.id); } catch { /* the pointer is already gone */ }
      }
      this.el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const end = (e) => {
      if (!pull || e.pointerId !== pull.id) return;
      const { on, y } = pull;
      pull = null;
      if (!on) return;
      pulled = true;
      this.root.classList.remove('noanim');
      this.el.offsetWidth;                                  // the way back, or away, is animated
      this.el.style.transform = '';
      if (e.type === 'pointerup' && e.clientY - y > PULL_AWAY) this.close();
      else this.cover();
    };
    this.head.addEventListener('pointerdown', start);
    this.head.addEventListener('pointermove', move);
    this.head.addEventListener('pointerup', end);
    this.head.addEventListener('pointercancel', end);
    // A pull that began on a tab must not also choose it.
    this.head.addEventListener('click', (e) => { if (pulled) { pulled = false; e.stopPropagation(); e.preventDefault(); } }, true);
  }
}
