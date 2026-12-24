// The row under the pile: dislike, like, and what stands between them. While a card is
// swiped the matching button says the verdict, and nothing is written on the card (D-039).
import { ICON } from './icons.js';
import { Expiry } from './expiry.js';
import { clamp } from './motion.js';
import { esc } from './card.js';

export const UNDO_TIME = 7000;
export const PICKED_TIME = 1600;    // once a reason is picked the rating buttons come back soon
export const GONE_TIME = 5000;      // how long the line about a missing story stays (D-069)
export const GONE = 'You are offline, and the rest of this story is not on this device yet.';
const VERDICT = { yes: 'More like this', no: 'Less like this' };

export class Row {
  /** `on`: rate(way), close(), undo(), why(key, picked), hint(-1 | 0 | 1). */
  constructor(root, on) {
    const el = this.el = document.createElement('div');
    el.className = 'row';
    el.innerHTML = `<button class="rate no" type="button" aria-label="${VERDICT.no}" title="${VERDICT.no} (←)"><i></i>${ICON.down}</button>
      <div class="slot" aria-live="polite"></div>
      <button class="rate yes" type="button" aria-label="${VERDICT.yes}" title="${VERDICT.yes} (→)"><i></i>${ICON.up}</button>
      <p class="verdict" aria-hidden="true"></p>`;
    root.append(el);
    this.mid = el.querySelector('.slot');
    this.verdict = el.querySelector('.verdict');
    this.buttons = { yes: el.querySelector('.rate.yes'), no: el.querySelector('.rate.no') };
    this.kind = '';
    this.reasons = [];              // what Say why offers for the card just disliked
    this.wide = false;
    this.expiry = new Expiry(UNDO_TIME, () => this.show(this.under));
    this.under = '';                // what the middle returns to when the Undo bar leaves
    for (const [way, button] of Object.entries(this.buttons)) {
      button.addEventListener('click', () => on.rate(way));
      button.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on.hint(way === 'yes' ? 1 : -1); });
      button.addEventListener('pointerleave', () => on.hint(0));
    }
    this.mid.addEventListener('click', (e) => {
      const button = e.target.closest('button'), action = button?.dataset.do;
      if (action === 'close') on.close();
      else if (action === 'undo') on.undo();
      else if (action === 'why') {
        this.show('why');
        if (e.detail === 0) this.mid.querySelector('.chip')?.focus({ preventScroll: true });
      } else if (button?.dataset.why) {
        const reason = this.reasons.find((r) => r.key === button.dataset.why);
        reason.on = !reason.on;
        button.setAttribute('aria-pressed', reason.on);
        on.why(reason.key, reason.on);
        this.expiry.start(PICKED_TIME);
      }
    });
    // Pointing at the bar, or reaching it with the keyboard, holds it.
    const hold = () => { if (this.kind === 'bar') this.expiry.stop(); }, go = () => { if (this.kind === 'bar') this.expiry.start(); };
    this.mid.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold(); });
    this.mid.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') go(); });
    this.mid.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) hold(); });
    this.mid.addEventListener('focusout', (e) => { if (e.target.isConnected && !this.mid.contains(e.relatedTarget)) go(); });
  }

  /** True while what follows a dislike is up: the bar, or its reasons on a phone. */
  get bar() { return this.kind === 'bar' || this.kind === 'why'; }

  /**
   * `''` nothing, `'open'` the close button, `'bar'` what follows a dislike, `'why'` its reasons on
   * a phone, `'gone'` the line about a story that is not on the device. `reasons` come with each new
   * dislike.
   */
  show(kind, reasons = []) {
    this.expiry.stop();
    if (kind !== 'bar' && kind !== 'why' && kind !== 'gone') this.under = kind;
    if (kind === 'gone') this.expiry.start(GONE_TIME);
    if (kind === 'bar') { this.reasons = reasons.map((r) => ({ ...r, on: false })); this.expiry.start(); }
    else if (kind === this.kind) return;
    this.kind = kind;
    this.render();
  }

  /** The Mac has room for the reasons beside Undo; a phone asks for them first (D-037). */
  fit(wide) {
    if (wide === this.wide) return;
    this.wide = wide;
    if (!this.bar) return;
    if (wide && this.kind === 'why') { this.kind = 'bar'; this.expiry.start(); }
    this.render();
  }

  render() {
    const { kind, wide } = this;
    const chips = this.reasons.map((r) => `<button class="chip" type="button" data-why="${esc(r.key)}" aria-pressed="${r.on}">${esc(r.label)}</button>`).join('');
    const undo = `<button class="tx" type="button" data-do="undo">Undo</button>`;
    this.el.classList.toggle('why', kind === 'why');
    this.mid.innerHTML = kind === 'open' ? `<button class="rate shut" type="button" data-do="close" aria-label="Close" title="Close (Esc)">${ICON.close}</button>`
      : kind === 'gone' ? `<p class="offn" role="status">${GONE}</p>`
      : kind === 'why' ? `<div class="bar whybar" role="group" aria-label="Less of what?"><div class="l1"><span class="q">Less of what?</span>${undo}</div><div class="l2">${chips}</div></div>`
      : kind !== 'bar' ? ''
      : wide && chips ? `<div class="bar wide" role="group" aria-label="Less of"><span class="q">Less of</span>${chips}${undo}</div>`
      : `<div class="bar">${undo}${chips ? '<button class="tx" type="button" data-do="why">Say why</button>' : ''}</div>`;
  }

  /**
   * `pull` runs from -1 (a full swipe left) to 1, `dx` is that swipe in pixels, `rated` the rating of
   * the card on top, `flying` the rating of a card still on its way out.
   */
  update({ pull, dx, rated, floating, flying }) {
    const over = Math.abs(pull) >= 1, say = clamp((Math.abs(pull) - 0.12) / 0.88, 0, 1);
    this.el.classList.toggle('float', floating);
    this.el.classList.toggle('over', over);
    // This runs on every frame, so words and states are written only when they change.
    const words = VERDICT[dx > 0 ? 'yes' : 'no'];
    if (say > 0 && this.verdict.textContent !== words) this.verdict.textContent = words;
    this.el.style.setProperty('--say', say.toFixed(3));
    for (const [way, v] of [['yes', pull], ['no', -pull]]) {
      const button = this.buttons[way], hit = rated === way, answering = flying === way;
      button.style.setProperty('--f', (hit || answering ? 1 : Math.abs(dx) < 12 ? 0 : clamp(v, 0, 1)).toFixed(3));
      button.classList.toggle('on', hit || answering || (over && v > 0));
      if (button.getAttribute('aria-pressed') !== String(hit)) button.setAttribute('aria-pressed', hit);
    }
  }
}
