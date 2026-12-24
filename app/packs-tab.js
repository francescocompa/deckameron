// The Packs tab (D-063, D-065): one pack a page, sideways, then a page for pack ideas. What is fixed
// at the foot speaks for the page in front: the feed switch and the deep dive button on a pack, the
// field for an idea on the last page. With no packs the tab is that last page only.
import { esc } from './card.js';
import { ICON } from './icons.js';
import { packPile, emptyPile } from './pack-pile.js';
import { IDEA_MAX, ideaWords, cardsWord } from './packs.js';
import { keepFocus, note, toggleNote, withButton } from './note.js';

const LATE = 3000;          // ms: with no answer by then an idea says it goes out later
const TOLD = {              // how an idea fared (app/inbox.js)
  sent: ['Idea sent', 'Thank you.'],
  kept: ['Your idea is kept here', 'It goes out when you are online.'],
  later: ['Your idea is kept here', 'It goes out later.'],
  tomorrow: ['Your idea goes out tomorrow', 'Thank you, that is a lot for one day. It is kept here until then.'],
};
const KEYBOARD = 80;        // a visual viewport this much shorter means a keyboard is up
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => (CALM.matches ? 'auto' : 'smooth');

const progress = ({ total, seen }) => (seen
  ? `<div class="prg" role="img" aria-label="${seen} of ${total} cards seen"><i style="--p:${seen / total}"></i><b>${seen}/${total}</b></div>`
  : `<div class="prg none"><b>${cardsWord(total)}</b></div>`);

const packPage = (pack) => `<article class="pk" data-pk="${esc(pack.id)}">${packPile(pack, 'big')}<div class="pt"><h3>${esc(pack.name)}</h3>${progress(pack)}<p>${esc(pack.line)}</p></div></article>`;

const ideaPage = (empty) => `<div class="idp">${emptyPile()}<h3>${empty ? 'No packs yet' : 'What comes next?'}</h3>
  <div class="ask-for"><p>${withButton(empty ? 'A pack is a set of cards on one subject. New ones come with updates.' : 'Send a subject you would like a pack about.', 'idea-ip')}</p>${note('Only the words of an idea are sent.', 'kept', 'idea-ip')}</div>
  <div class="idone" role="status"></div></div>`;

export class PacksTab {
  /**
   * `page` is the drawer's Packs page and `host` the drawer, where the foot lies. `on`: list() gives
   * the packs, mix(id, on) and dive(id or null) change what the pile holds.
   * `outbox` sends an idea (app/inbox.js).
   */
  constructor(page, host, { state, on, outbox }) {
    Object.assign(this, { page, host, state, on, outbox, packs: [], i: 0, at: null, draft: '', held: 0, turn: null });
    const foot = this.foot = document.createElement('div');
    foot.className = 'pf';
    foot.hidden = true;
    host.append(foot);
    for (const el of [page, foot]) el.addEventListener('click', (e) => this.click(e));
    keepFocus(page);
    foot.addEventListener('submit', (e) => { e.preventDefault(); this.add(); });
    foot.addEventListener('input', (e) => { this.draft = e.target.value; if (this.draft) this.told(null); });
    foot.addEventListener('focusin', () => this.fit());
    foot.addEventListener('focusout', () => setTimeout(() => this.fit(), 0));
    page.addEventListener('scroll', (e) => this.scrolled(e), { capture: true, passive: true });
    host.addEventListener('keydown', (e) => this.key(e));
    for (const type of ['resize', 'scroll']) window.visualViewport?.addEventListener(type, () => this.fit());
    new ResizeObserver(() => { if (!this.page.hidden) this.place('auto'); }).observe(page);
  }

  /** The tab has just been shown. `id` asks for one pack; without it, the page seen last. */
  show(id) {
    const packs = this.packs = this.on.list(), lone = !packs.length;
    const want = id ?? this.at ?? this.state.dive;
    this.i = want === 'ideas' || lone ? packs.length : Math.max(0, packs.findIndex((p) => p.id === want));
    this.page.innerHTML = lone ? `<div class="pid lone">${ideaPage(true)}</div>`
      : `<div class="pks" tabindex="0" aria-label="Packs">${packs.map(packPage).join('')}<article class="pk pid">${ideaPage(false)}</article></div>`;
    this.foot.innerHTML = `${lone ? '' : `<div class="dots" aria-hidden="true">${'<i></i>'.repeat(packs.length + 1)}</div>`}
      <button class="fsw" type="button" role="switch" data-do="mix"><span>Mix into your feed</span><i aria-hidden="true"></i></button>
      <div class="pfr"><button class="pill" type="button" data-do="dive"></button></div>
      <form class="idr"><input class="idf" type="text" maxlength="${IDEA_MAX}" enterkeyhint="send" autocomplete="off" placeholder="An idea for a pack" aria-label="An idea for a pack"><button class="pill" type="submit">Send</button></form>`;
    this.field = this.foot.querySelector('.idf');
    this.field.value = this.draft;
    this.foot.hidden = false;
    this.turn = null;
    this.mark(this.i);
    this.place('auto');
  }

  /** Another tab, or the drawer has shut. */
  hide() {
    this.foot.hidden = true;
    this.field?.blur();
    this.fit();
  }

  get pages() { return [...this.page.querySelectorAll('.pk')]; }
  get pack() { return this.packs[this.i]; }

  /** The foot speaks for page `i`. */
  mark(i) {
    this.i = i;
    this.at = this.packs[i]?.id ?? 'ideas';
    const pack = this.pack;
    this.pages.forEach((el, n) => el.classList.toggle('up', n === i));
    this.foot.querySelectorAll('.dots i').forEach((dot, n) => dot.classList.toggle('on', n === i));
    this.foot.classList.toggle('onid', !pack);
    if (!pack) return;
    const dive = this.foot.querySelector('[data-do=dive]'), mix = this.foot.querySelector('[data-do=mix]');
    dive.textContent = pack.diving ? 'Leave the deep dive' : `Deep dive into ${pack.name}`;
    dive.classList.toggle('dk', !pack.diving);
    mix.setAttribute('aria-checked', pack.on);
    mix.setAttribute('aria-label', `Mix ${pack.name} into your feed`);
  }

  /** Brings the page in front to the middle. */
  place(behavior) {
    const box = this.page.querySelector('.pks'), el = this.pages[this.i];
    if (!box || !el) return;
    this.held = Date.now() + (behavior === 'smooth' ? 600 : 0);   // the way there does not count as scrolling
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior });
  }

  go(i) {
    if (i < 0 || i >= this.pages.length) return;
    this.mark(i);
    this.place(calm());
  }

  scrolled(e) {
    const box = e.target;
    if (!box.classList?.contains('pks') || Date.now() < this.held) return;
    const middle = box.scrollLeft + box.clientWidth / 2, pages = this.pages;
    const off = (el) => Math.abs(el.offsetLeft + el.offsetWidth / 2 - middle);
    const i = pages.reduce((best, el, n) => (off(el) < off(pages[best]) ? n : best), 0);
    if (i !== this.i) this.mark(i);
  }

  key(e) {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    // The tabs use the arrows themselves, and in the field they move the caret.
    if (!by || this.foot.hidden || e.defaultPrevented || e.target.closest('input, .tabs')) return;
    e.preventDefault();
    this.go(this.i + by);
  }

  click(e) {
    const button = e.target.closest('button'), page = e.target.closest('.pk');
    if (!button) { if (page && this.pages.indexOf(page) !== this.i) this.go(this.pages.indexOf(page)); return; }
    if (button.dataset.r === 'info') { toggleNote(button); return; }
    const what = button.dataset.do, pack = this.pack;
    if (what === 'mix' && pack) {
      this.on.mix(pack.id, !pack.on);
      pack.on = !pack.on;
      this.mark(this.i);
    } else if (what === 'dive' && pack) this.on.dive(pack.diving ? null : pack.id);
  }

  /* ---------- ideas ---------- */
  /** Sends what is in the field, and says what became of it. */
  add() {
    const words = ideaWords(this.field.value);
    if (!words) return;
    this.field.value = this.draft = '';
    this.field.blur();                                  // the keyboard goes, and the answer shows
    this.told(null);
    const turn = this.turn = {};
    const say = (how) => { if (this.turn === turn) this.told(how); };
    const late = setTimeout(say, LATE, 'kept');
    this.outbox.idea(words).then((how) => { clearTimeout(late); say(how); });
  }

  /** `how` an idea fared, one of TOLD, in place of the request. Null takes the answer away. */
  told(how) {
    const done = this.page.querySelector('.idone');
    if (!done || (!how && !done.firstChild)) return;
    if (!how) this.turn = null;
    this.page.querySelector('.ask-for').hidden = !!how;
    done.innerHTML = how ? `<div class="told ${how}">${ICON[how === 'sent' ? 'sent' : 'kept']}<p><b>${TOLD[how][0]}</b>${TOLD[how][1]}</p></div>` : '';
  }

  /** A phone does not resize the page for its keyboard: the foot rises with the visual viewport. */
  fit() {
    const view = window.visualViewport, typing = !this.foot.hidden && document.activeElement === this.field;
    const under = typing && view ? Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)) : 0;
    this.keyboard(under > KEYBOARD ? under : 0);
  }

  /** `height` of what covers the foot of the screen. */
  keyboard(height) {
    this.host.style.setProperty('--kb', `${height}px`);
    this.host.classList.toggle('kbd', height > 0);
  }
}
