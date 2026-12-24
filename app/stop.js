// The soft stop (D-045): a message fades over the cards, with one way on. It never covers a read or
// the drawer, and waits until they are closed. When it is due is worked out in rest.js.
import { Rest } from './rest.js';
import { draw } from './stops.js';

const EVERY = 1000;       // how often the clock is read
const SAVE = 15;          // and every how many readings it is kept
const FADE = 500;

export class SoftStop {
  /**
   * `wide()` is the Mac. `busy()` is true while something must not be covered. `kept` is what `keep`
   * was last handed, from this device. `on`: shown(), closed().
   */
  constructor(root, { wide, busy, kept, keep = () => {}, on = {} }) {
    Object.assign(this, { wide, busy, save: keep, on, isOpen: false, readings: 0 });
    const el = this.el = document.createElement('div');
    el.className = 'stop';
    el.hidden = true;
    el.tabIndex = -1;
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-label', 'Time for a break');
    el.setAttribute('aria-describedby', 'stop-text');
    el.innerHTML = '<p id="stop-text"></p><button class="pill dk" type="button">Keep reading</button>';
    root.append(el);
    el.querySelector('button').addEventListener('click', () => this.close());
    this.now = () => Date.now();                 // a test puts its own clock here
    this.used = Array.isArray(kept?.used) ? [...kept.used] : [];
    this.rest = new Rest(this.now(), kept);
    this.tick();
    setInterval(() => this.tick(), EVERY);
    for (const name of ['visibilitychange', 'pagehide']) addEventListener(name, () => { this.tick(); this.keep(); });
  }

  tick() {
    const front = document.visibilityState === 'visible';
    // Ten minutes away is the break the message asked for.
    if (this.rest.read(this.now(), front, this.isOpen) && this.isOpen) this.close();
    if (front && !this.isOpen && this.rest.due && !this.busy()) this.open();
    else if (++this.readings % SAVE === 0) this.keep();
  }

  keep() { this.save({ ...this.rest.keep(), used: this.used }); }

  open() {
    this.isOpen = true;
    this.el.inert = false;
    this.from = document.activeElement;
    this.el.querySelector('p').textContent = draw(this.used, this.wide(), this.rest.minutes);
    this.rest.shown();
    this.keep();
    clearTimeout(this.gone);
    this.el.hidden = false;
    this.el.offsetWidth;                         // so that it fades in
    this.el.classList.add('on');
    this.on.shown?.();
    // Not on the button: a key already on its way to the pile would press it.
    this.el.focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.remove('on');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.gone = setTimeout(() => { this.el.hidden = true; }, calm ? 0 : FADE);
    this.el.inert = true;
    this.on.closed?.(this.from);
  }
}
