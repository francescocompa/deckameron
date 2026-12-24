// A saved card opens where it lies: its place in the list grows until it fills the screen and
// shrinks back into it (D-041). It is the same card as on the pile, with a close button only.
import { createCard, drawRibbon, markSaved, esc } from './card.js';
import { readHTML } from './read.js';
import { ICON } from './icons.js';
import { Spring, clamp, mix } from './motion.js';
import { lamp, shine, onLook } from './surface.js';

const RADIUS = 18;
const CALM = matchMedia('(prefers-reduced-motion: reduce)');

/** How much of a card in the list shows: the next one lies over the rest. */
const shows = (source, r) => {
  const next = source.nextElementSibling;
  return next ? Math.min(r.height, Math.max(58, next.getBoundingClientRect().top - r.top)) : r.height;
};

export class SavedRead {
  /**
   * `geometry()` is the pile's layout. `on`: saved(id), toggle(id) returns the new state,
   * opened() and closed(element) around the read, and failed() when its story cannot be had.
   */
  constructor(root, { labels, loadRead, geometry, on }) {
    Object.assign(this, { root, labels, loadRead, geometry, on, now: null, raf: 0 });
    // A turned phone or a resized window: the pile has laid itself out first.
    const again = () => { if (this.now) this.paint(this.now); };
    new ResizeObserver(again).observe(root);
    onLook(again);
    CALM.addEventListener('change', again);          // the light comes or goes
  }

  get isOpen() { return !!this.now; }
  get calm() { return CALM.matches; }

  open(card, source) {
    if (this.now) return;
    const R = this.root.getBoundingClientRect(), r = source.getBoundingClientRect();

    const over = document.createElement('div');
    over.className = 'reading';
    const el = createCard(card, this.labels);
    el.classList.add('isopen', 'live');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', card.ctx);
    markSaved(el, this.on.saved(card.id));
    el.querySelector('.in').insertAdjacentHTML('beforeend', `<div class="wcopy" aria-hidden="true">${source.querySelector('.wo').innerHTML}</div>`);
    over.append(el);
    over.insertAdjacentHTML('beforeend', `<div class="row float"><button class="rate shut" type="button" aria-label="Close" title="Close (Esc)">${ICON.close}</button></div>`);
    this.root.append(over);

    const rd = el.querySelector('.rd'), more = el.querySelector('.more');
    const now = this.now = {
      card, el, over, source, rd, more, row: over.querySelector('.row'),
      from: { x: r.left - R.left, y: r.top - R.top, w: r.width, h: shows(source, r) },
      e: new Spring(this.calm ? 1 : 0), ribbon: new Spring(this.on.saved(card.id) ? 1 : 0), to: 1,
    };
    this.loadRead(card).then((read) => {
      more.innerHTML = readHTML(read, null, card);
      this.wake();
    }).catch((error) => {
      console.warn(error);
      if (this.now !== now) return;
      this.close();
      this.on.failed?.();
    });

    over.querySelector('.shut').addEventListener('click', () => this.close());
    el.querySelector('.bm').addEventListener('click', () => {
      markSaved(el, this.on.toggle(card.id));
      this.wake();
    });
    source.style.visibility = 'hidden';
    this.on.opened();
    this.paint(now);
    this.wake();
    rd.tabIndex = 0;
    rd.focus({ preventScroll: true });
  }

  close() {
    const now = this.now;
    if (!now) return;
    now.rd.scrollTop = 0;
    now.to = 0;
    const R = this.root.getBoundingClientRect(), r = now.source.getBoundingClientRect();
    Object.assign(now.from, { x: r.left - R.left, y: r.top - R.top, w: r.width, h: shows(now.source, r) });    // the list may have been laid out again
    if (this.calm) this.shut(); else this.wake();
  }

  shut() {
    const now = this.now;
    this.now = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    now.over.remove();
    this.root.classList.remove('readfull');
    now.source.style.visibility = '';
    this.on.closed(now.source);
  }

  wake() {
    if (this.raf || !this.now) return;
    let t0 = performance.now();
    const tick = (t) => {
      const now = this.now;
      if (!now) return;
      const dt = clamp((t - t0) / 1000, 0.001, 0.034);
      t0 = t;
      let live = false;
      const saved = this.on.saved(now.card.id) ? 1 : 0;
      for (let n = 0; n < 2; n++) {
        if (this.calm) { now.e.set(now.to); now.ribbon.set(saved); continue; }
        live = now.e.step(now.to, now.to ? 230 : 300, 0.88, dt / 2, 0.001) || now.e.x !== now.to;
        live = now.ribbon.step(saved, 340, 0.5, dt / 2, 0.002) || live;
      }
      this.paint(now);
      if (!now.to && now.e.x < 0.004) { this.shut(); return; }
      this.raf = live ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** `now.e` runs from 0, the card in the list, to 1, the whole screen. */
  paint({ el, rd, row, more, from, e, ribbon }) {
    const g = this.geometry(), W = this.root.clientWidth, H = this.root.clientHeight;
    // Nothing under a read that fills the screen is drawn (styles/pile.css).
    this.root.classList.toggle('readfull', e.x > 0.99);
    const x = e.x, q = clamp(x, 0, 1.02), k = g.inX * clamp(x, 0, 1), lower = g.inset.top * clamp(x, 0, 1);
    const S = el.style;
    S.width = `${mix(from.w, W, q).toFixed(1)}px`;
    S.height = `${mix(from.h, H, q).toFixed(1)}px`;
    S.transform = `translate(${mix(from.x, 0, q).toFixed(2)}px,${mix(from.y, 0, q).toFixed(2)}px)`;
    shine(el, lamp(g), { x: 0, y: 0, w: mix(from.w, W, q), h: mix(from.h, H, q) }, { x: mix(from.x, 0, q), y: mix(from.y, 0, q), r: 0, s: 1 }, this.calm);
    el.style.setProperty('--lr', `${lamp(g).r}px`);
    S.borderRadius = `${(RADIUS * (1 - clamp(x, 0, 1))).toFixed(1)}px`;
    S.setProperty('--edge', (1 - clamp(x, 0, 1)).toFixed(3));
    S.setProperty('--lift', clamp(x * 3, 0, 1));
    S.setProperty('--t', clamp(x * 2.4 - 0.3, 0, 1).toFixed(3));
    S.setProperty('--lower', `${lower.toFixed(1)}px`);
    el.querySelector('.ct').style.transform = `translate(${k.toFixed(2)}px,${((1 - x) * 20).toFixed(2)}px)`;
    el.querySelector('.tags').style.transform = `translateX(${k.toFixed(2)}px)`;
    el.querySelector('.bm').style.transform = `translateX(${(-k).toFixed(2)}px)`;
    rd.style.setProperty('--fade', clamp(x, 0, 1).toFixed(3));        // styles/read.css
    [...more.children].forEach((child, n) => { child.style.opacity = clamp((x - 0.25 - n * 0.12) / 0.55, 0, 1).toFixed(3); });
    row.style.opacity = clamp(x * 2 - 1, 0, 1);
    drawRibbon(el, ribbon.x, lower);
  }
}
