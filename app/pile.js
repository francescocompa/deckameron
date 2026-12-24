// The feed as a pile of cards (D-030). Native scrolling with snap drives it: one index,
// scrollTop / pitch, says which card is on top. Everything else is a spring:
//   u[i]     how deep card i is in the pile       bm[i]  its ribbon
//   lean     the turn of a card as it is lifted   press  the give under a finger
//   o        the open card's box, closed to open  og     its text, a touch later
//   hold     an open card picked up sideways: it shrinks and gets its corners back (D-039)
//   sx       the sideways drag                    sc     where the text was scrolled, on closing
// Cards that are rated fly off with their own simple physics.
// Only the cards that can move are `live`: they alone get layers of their own for the things that
// move in them, because the phone gives a page 256 MB for layers and leaves pieces out past that (D-079).
import { Spring, clamp, mix, ease } from './motion.js';
import { layout, pileSlot, visibleRange, tilt, swipeLimit, BELOW } from './geometry.js';
import { createCard, drawRibbon, markSaved, PACK_LIFT } from './card.js';
import { readHTML } from './read.js';
import { offerReport } from './report.js';
import { listen } from './gestures.js';
import { Row } from './controls.js';
import { lamp, shine, onLook, dress } from './surface.js';

const CALM = matchMedia('(prefers-reduced-motion: reduce)');
// A lit card rounds off the layers inside it with a mask layer, which Chrome needs only while the card
// is turned. A card exactly straight loses the mask and gets a new one as it turns again, and on a phone
// the card lost parts and blinked meanwhile (D-116). A hair of a turn, too little to see, keeps it.
const HAIR = 0.001;                                              // degrees
const turned = (r) => (Math.abs(r) < HAIR ? HAIR : r);

export class Pile {
  /**
   * `loadRead(card)` gives the body and sources, `markOf(card)` the pack to name on it,
   * `themeOf(card)` the theme it shows, and
   * `canRead(card)` is false while its story cannot be had. `rated` (id → 'yes' | 'no') and `saved` (ids) are
   * what this device already knows. `on` is told what the reader does: open, rate(card, way),
   * clear(card), undo(card), save(card, on), leave(card): the card is no longer on top, pack(card):
   * the row that names its pack was pressed.
   * `on.frame(o)` runs on every drawn frame with how open the top card is, 0 to 1, and
   * `on.end(shown, here)` with how much of what lies after the last card can be seen.
   *
   * The pile ends: one place after the last card holds no card, and there `top()` is `cards.length`.
   */
  constructor(root, { cards, labels, loadRead, canRead = () => true, markOf = () => null, themeOf, at = 0, rated = new Map(), saved = new Set(), on = {} }) {
    Object.assign(this, { root, cards, labels, loadRead, canRead, markOf, themeOf, at, rated, saved, on });
    root.innerHTML = `<div class="scr" tabindex="0" aria-label="Cards"><div class="stage"><div class="deck"></div></div><div class="tail"></div></div><i class="insets" aria-hidden="true"></i>`;
    this.scr = root.querySelector('.scr');
    this.stage = root.querySelector('.stage');
    this.deck = root.querySelector('.deck');          // the cards, apart from the header under them
    this.tail = root.querySelector('.tail');
    this.row = new Row(root, {
      rate: (way) => this.rate(way),
      close: () => this.hide(),
      undo: () => this.undo(),
      why: (key, picked) => this.on.why?.(this.cards[this.disliked.i], key, picked),
      hint: (dir) => { this.hint = dir; this.wake(); },
    });
    this.els = new Map();           // index → card element, only for cards near the top
    this.u = new Map();             // index → spring
    this.bm = new Map();
    this.gh = new Map();            // index → height of its gist
    for (const name of ['lean', 'press', 'o', 'og', 'sc', 'hold', 'sx']) this[name] = new Spring(0);
    Object.assign(this, { open: null, shut: null, drag: null, pull: null, pressed: 0, hint: 0, turn: 1, flyers: [], disliked: null, raf: 0, aim: null });
    this.deal();
    listen(this);
    this.watch();
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(root);
    this.layout();
    document.fonts.ready.then(() => this.layout());
  }

  get calm() { return CALM.matches; }

  /** One snap point per card and one for the end. Only the difference is added or taken away. */
  deal() {
    const snaps = this.scr.querySelectorAll('.snap'), places = this.cards.length + 1;
    for (let i = places; i < snaps.length; i++) snaps[i].remove();
    const more = document.createDocumentFragment();
    for (let i = snaps.length; i < places; i++) { const s = document.createElement('div'); s.className = 'snap'; more.append(s); }
    this.tail.before(more);
  }

  /** Replaces the cards from `from` on. Only call it for a place too deep to be seen. */
  setTail(from, cards) {
    for (const i of this.els.keys()) if (i >= from) this.drop(i);
    this.cards = this.cards.slice(0, from).concat(cards);
    this.deal();
    this.wake();
  }

  /**
   * A new list after a change of filters, with `at` as the card on top. It may be empty: then the
   * pile is at its end.
   */
  replace(cards, at) {
    for (const i of [...this.els.keys()]) this.drop(i);
    this.flyers.forEach((f) => f.el.remove());
    Object.assign(this, { cards, flyers: [], disliked: null, lastTop: undefined, shut: null, aim: null });
    this.row.show('');
    this.deal();
    if (!this.g) return;
    this.scr.scrollTop = clamp(at, 0, cards.length) * this.g.pitch;
    this.lastP = this.p();
    this.draw(this.lastP);
    this.wake();
  }

  watch() {
    this.scr.addEventListener('scroll', () => {
      // Undo and Say why stay until the next scroll.
      if (this.row.bar && Math.abs(this.p() - this.disliked.at) > 0.4) this.row.show(this.row.under);
      if (this.row.kind === 'gone' && Math.abs(this.p() - this.goneAt) > 0.4) this.row.show(this.row.under);
      this.wake();
    }, { passive: true });
    for (const type of ['pointerdown', 'wheel', 'touchstart']) this.scr.addEventListener(type, () => { this.aim = null; }, { passive: true });
    this.scr.addEventListener('scrollend', () => { this.aim = null; });
    CALM.addEventListener('change', () => this.layout());
    onLook(() => this.wake());
  }

  /* ---------- where we are ---------- */
  p() { return this.g ? this.scr.scrollTop / this.g.pitch : 0; }
  top() { return this.open ?? clamp(Math.round(this.p()), 0, this.cards.length); }

  go(i) {
    this.aim = clamp(i, 0, this.cards.length);
    this.scr.scrollTo({ top: this.aim * this.g.pitch, behavior: this.calm ? 'auto' : 'smooth' });
    this.wake();
  }
  next(by = 1) { if (this.open === null) this.go((this.aim ?? Math.round(this.p())) + by); }

  /* ---------- open and close ---------- */
  prefetch(i) { this.loadRead(this.cards[i]).catch(() => {}); }

  fill(i) {
    const card = this.cards[i], more = this.els.get(i).querySelector('.more');
    if (more.firstChild) return;
    this.loadRead(card).then((read) => {
      if (!more.firstChild) more.innerHTML = readHTML(read, this.markOf(card), card);
      this.wake();
    }).catch((error) => {                          // the connection is gone after all: it closes again
      console.warn(error);
      if (this.open === null || this.cards[this.open] !== card) return;
      this.hide();
      this.gone();
    });
  }

  /** Says why the card stays closed (D-069). */
  gone() {
    this.goneAt = this.p();
    this.row.show('gone');
  }

  show(i) {
    if (this.open !== null || !this.cards[i]) return;
    if (!this.canRead(this.cards[i])) { this.gone(); return; }
    this.on.open?.(this.cards[i]);
    const el = this.card(i);
    offerReport(el);
    this.fill(i);
    this.open = i;
    this.shut = null;
    this.aim = null;
    this.hint = 0;
    this.scr.classList.add('locked');
    el.classList.add('isopen');
    el.inert = false;
    const rd = el.querySelector('.rd');
    rd.tabIndex = 0;
    rd.focus({ preventScroll: true });
    this.row.show('open');
    this.pullable(true);
    this.wake();
  }

  /** Unlocks the pile and hands focus back to it. The card's box is left to the springs. */
  release(i) {
    const rd = this.els.get(i).querySelector('.rd');
    rd.scrollTop = 0;
    rd.removeAttribute('tabindex');
    this.open = null;
    this.scr.classList.remove('locked');
    this.scr.focus({ preventScroll: true });
    this.row.show('');
    this.pullable(false);
  }

  hide() {
    const i = this.open;
    if (i === null) return;
    this.sc.set(this.els.get(i).querySelector('.rd').scrollTop);
    this.release(i);
    this.shut = i;
    this.scr.scrollTop = i * this.g.pitch;
    this.lastP = this.p();
    this.wake();
  }

  /* ---------- save, rate, undo ---------- */
  save(i = this.top()) {
    const card = this.cards[i];
    if (!card) return;
    const on = !this.saved.has(card.id);
    if (on) this.saved.add(card.id); else this.saved.delete(card.id);
    const el = this.els.get(i);
    if (el) markSaved(el, on);
    this.on.save?.(card, on);
    this.wake();
  }

  /** Ratings were changed elsewhere (a restore): the buttons follow. */
  setRated(rated) {
    this.rated = rated;
    this.wake();
  }

  /** What is saved was changed elsewhere (the Saved list): the ribbons follow. */
  setSaved(ids) {
    this.saved = new Set(ids);
    for (const [i, el] of this.els) markSaved(el, this.saved.has(this.cards[i].id));
    this.wake();
  }

  /**
   * `way` is 'yes' or 'no'. `from` is where a swipe left the card; without it a button or key was used.
   * True when the card leaves.
   */
  rate(way, from) {
    const i = this.top(), card = this.cards[i];
    if (!card) return false;
    if (!from && this.rated.get(card.id) === way) {       // pressing a filled button clears it
      this.rated.delete(card.id);
      this.on.clear?.(card);
      this.wake();
      return false;
    }
    const before = this.rated.get(card.id);
    this.rated.set(card.id, way);
    this.on.rate?.(card, way);
    if (from) navigator.vibrate?.(8);

    const el = this.els.get(i), stay = el.cloneNode(true), g = this.g, dir = way === 'yes' ? 1 : -1;
    // The card itself flies, with the layers it already has, and a plain copy takes its place, out of
    // sight. The other way round, the phone had to draw the whole card again as it left.
    stay.classList.remove('live', 'isopen', 'away');
    dress(stay);                  // a copy of a picture is empty
    el.classList.add('ghost');
    el.removeAttribute('data-i');
    el.inert = true;
    this.els.set(i, stay);
    this.deck.append(stay);
    const flyer = {
      el, way, dir, t: 0, x: from ? from.x : this.sx.x, y: from ? from.y : 0, v: from ? from.v : 0, turn: from ? from.turn : 1,
      wait: from || this.calm ? 0 : 0.1,                  // a button winds the card up before throwing it
      base: { ...this.base }, openW: this.open !== null ? g.W : 0, hold: this.hold.x,
      off: g.W / 2 + Math.max(g.w, g.W) * 0.75,
    };
    flyer.x0 = flyer.x;
    for (const f of this.flyers) f.el.classList.add('old');
    this.flyers.push(flyer);

    // The pile moves on at once: the scroll jumps one card and the springs carry the motion.
    if (this.open !== null) this.release(i);
    for (const s of [this.o, this.og, this.sc, this.sx, this.hold]) s.set(0);
    Object.assign(this, { shut: null, hint: 0, aim: null });
    this.scr.scrollTop = (i + 1) * g.pitch;
    this.lastP = this.p();
    if (way === 'no') { this.disliked = { i, at: i + 1, before }; this.row.show('bar', this.on.reasons?.(card)); }
    else this.row.show('');
    this.wake();
    return true;
  }

  undo() {
    if (!this.row.bar) return;
    const { i, before } = this.disliked, card = this.cards[i];
    if (before) this.rated.set(card.id, before); else this.rated.delete(card.id);
    this.on.undo?.(card);
    this.row.show(this.row.under);
    this.flyers.forEach((f) => f.el.remove());
    this.flyers = [];
    this.scr.scrollTop = i * this.g.pitch;
    this.lastP = this.p();
    this.lastTop = i;               // the card that goes back under was not passed
    this.depth(i, i).set(0);
    this.turn = 1;
    if (!this.calm) this.sx.set(-(this.g.W / 2 + this.g.w * 0.6));
    this.scr.focus({ preventScroll: true });
    this.wake();
  }

  /* ---------- geometry ---------- */
  insets() {
    const s = getComputedStyle(this.root.querySelector('.insets'));
    return { top: parseFloat(s.paddingTop) || 0, bottom: parseFloat(s.paddingBottom) || 0 };
  }

  layout() {
    const W = this.root.clientWidth, H = this.root.clientHeight;
    if (!W || !H) return;
    const at = this.g ? this.top() : this.at;
    const g = this.g = layout(W, H, this.insets());
    this.root.classList.toggle('wide', g.wide);
    this.root.classList.toggle('short', g.short);
    this.row.fit(g.wide);
    this.light = lamp(g);
    const vars = { lr: this.light.r, w: g.w, h: g.h, top: g.top, pitch: g.pitch, H, col: g.col, head: g.head, pad: g.pad, padt: g.padT };
    for (const [k, v] of Object.entries(vars)) this.root.style.setProperty(`--${k}`, `${v}px`);
    this.gh.clear();
    this.aim = null;
    this.scr.scrollTop = at * g.pitch;
    this.lastP = this.open ?? this.p();
    for (const [i, u] of this.u) u.set(Math.max(0, i - this.lastP));
    this.draw(this.lastP);
  }

  /* ---------- the cards in the page ---------- */
  card(i) {
    let el = this.els.get(i);
    if (!el) {
      el = createCard(this.cards[i], this.labels, this.markOf(this.cards[i]), this.themeOf?.(this.cards[i]));
      el.dataset.i = i;
      markSaved(el, this.saved.has(this.cards[i].id));
      this.els.set(i, el);
      this.deck.append(el);
    }
    return el;
  }
  drop(i) { this.els.get(i)?.remove(); this.els.delete(i); this.u.delete(i); this.bm.delete(i); this.gh.delete(i); }
  depth(i, p) {
    let u = this.u.get(i);
    if (!u) { u = new Spring(Math.max(0, i - p)); this.u.set(i, u); }
    return u;
  }
  ribbon(i) {
    let s = this.bm.get(i);
    if (!s) { s = new Spring(this.saved.has(this.cards[i].id) ? 1 : 0); this.bm.set(i, s); }
    return s;
  }

  /** How far down the gist sits on a closed card, from the top of the read area. */
  gistTop(i) {
    if (!this.gh.has(i)) this.gh.set(i, this.els.get(i).querySelector('.gist').offsetHeight);
    const lift = this.els.get(i).classList.contains('packed') ? PACK_LIFT : 0;
    return this.g.h - this.g.padB - this.gh.get(i) - this.g.head - 12 - lift;
  }

  /* ---------- motion ---------- */
  wake() {
    if (this.raf || !this.g) return;
    this.t0 = performance.now();
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }
  tick(now) {
    const dt = clamp((now - this.t0) / 1000, 0.001, 0.034);
    this.t0 = now;
    this.raf = this.step(dt) ? requestAnimationFrame((t) => this.tick(t)) : 0;
  }

  /** Advances every spring by `dt` seconds and draws. True while something still moves. */
  step(dt) {
    const p = this.p(), cur = this.top(), calm = this.calm, sideways = !!this.drag?.sideways;
    const vel = clamp((p - this.lastP) / dt, -9, 9);
    this.lastP = p;
    let live = Math.abs(vel) > 0.001 || sideways || !!this.pull;
    const [from, to] = visibleRange(p, this.cards.length);
    const swiped = clamp(Math.abs(this.sx.x) / swipeLimit(this.g.w), 0, 1), goal = this.open !== null ? 1 : 0;

    for (let n = 0; n < 2; n++) {
      const h = dt / 2;
      const move = (s, to, k, ratio, eps) => { if (calm) { s.set(to); return; } live = s.step(to, k, ratio, h, eps) || live; };
      move(this.lean, vel, 150, 0.62);
      move(this.press, this.pressed, 520, 0.5);
      if (this.pull) { const q = 1 - 0.62 * (1 - Math.exp(-this.pull.dy / 260)); this.o.set(q); this.og.set(q); }
      else { move(this.o, goal, goal ? 230 : 300, goal ? 0.84 : 0.9); move(this.og, goal, goal ? 165 : 270, 0.86); }
      move(this.sc, 0, 260, 1, 0.1);
      move(this.hold, !calm && this.open !== null && sideways ? 1 : 0, 360, 0.82);
      if (sideways) this.sx.set(this.drag.dx);           // under the finger, even with reduced motion
      else move(this.sx, this.hint * 7, 300, 0.7, 0.02);
      for (let i = from; i <= to; i++) {
        const base = Math.max(0, i - p), target = i > cur ? Math.max(0, base - 0.3 * swiped) : base;   // the pile rises while you drag
        move(this.depth(i, p), target, mix(420, 170, clamp(base / BELOW, 0, 1)), 0.84);
        move(this.ribbon(i), this.saved.has(this.cards[i].id) ? 1 : 0, 340, 0.5, 0.002);
      }
    }
    if (this.open === null && this.shut !== null && this.o.x < 0.02) { this.els.get(this.shut)?.classList.remove('isopen'); this.shut = null; }
    this.flyers = this.flyers.filter((f) => { live = true; return this.fly(f, dt); });
    this.draw(p);
    return live;
  }

  /** Moves a leaving card on by `dt`. False once it is gone. */
  fly(f, dt) {
    f.t += dt;
    const S = f.el.style;
    if (this.calm) {                                       // no lean, no throw: it fades where it is
      S.opacity = clamp(1 - f.t / 0.16, 0, 1);
      if (f.t <= 0.16) return true;
      f.el.remove();
      return false;
    }
    if (f.openW) f.hold = mix(f.hold, 1, 1 - Math.exp(-dt * 16));
    if (f.t < f.wait) f.x = f.x0 - f.dir * 11 * Math.sin((f.t / f.wait) * Math.PI / 2);
    else { f.v += f.dir * 7800 * dt; f.v = f.dir * Math.max(f.dir * f.v, 420); f.x += f.v * dt; f.y += 46 * dt; }
    if (Math.abs(f.x) > f.off) { f.el.remove(); return false; }
    const b = f.base;
    const at = { x: b.x + f.x, y: b.y + f.y, r: turned(b.r + tilt(f.x, f.turn, this.g.w, f.openW)), s: 1 - 0.1 * f.hold };
    S.transform = `translate3d(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px,0) rotate(${at.r.toFixed(3)}deg) scale(${at.s.toFixed(4)})`;
    // An open card lies over the whole screen, a closed one in its place in the pile.
    shine(f.el, this.light, this.box(f.openW ? 1 : 0), at, false);
    if (f.openW) { S.borderRadius = `${(28 * f.hold).toFixed(1)}px`; S.setProperty('--edge', clamp(f.hold, 0, 1).toFixed(3)); }
    S.zIndex = 900;
    S.setProperty('--lift', 1);
    return true;
  }

  /** Where a card lies before it is moved: in the pile (`e` 0), growing, or the whole screen (1). */
  box(e) {
    const g = this.g, w = mix(g.w, g.W, e);
    return { x: (g.W - w) / 2, y: g.top, w, h: mix(g.h, g.H, e) };
  }

  draw(p) {
    const n = this.cards.length, sideways = !!this.drag?.sideways;
    const g = this.g, cur = this.top(), calm = this.calm, o = this.o.x, sx = this.sx.x;
    const swiped = clamp(Math.abs(sx) / swipeLimit(g.w), 0, 1);
    const act = this.shut ?? cur;                          // the card the box springs belong to
    if (this.lastTop !== cur) {
      if (this.cards[this.lastTop]) this.on.leave?.(this.cards[this.lastTop]);
      this.lastTop = cur;
    }
    if (this.drag?.sideways) this.turn = this.drag.turn;
    const [from, to] = visibleRange(p, this.cards.length);
    for (const i of this.els.keys()) if ((i < from || i > to) && i !== this.open) this.drop(i);
    let above = null;
    for (let i = from; i <= to; i++) {
      const d = i - p, u = this.depth(i, p);
      // The deepest card is added only while it is still on its way out from behind the one above.
      const show = d > -1.3 && (d <= BELOW || (d < BELOW + 3 && u.x < BELOW - 0.01));
      if (!show) { this.drop(i); continue; }
      const el = this.card(i), top = i === act, t = Math.max(0, -d), q = pileSlot(i, t, u.x, g.pitch, calm);
      let hidden = 0;
      if (above && u.x > BELOW - 1) {                      // start exactly behind the card above and slide out: nothing pops in
        hidden = ease(clamp(u.x - BELOW + 1, 0, 1));
        for (const n of ['x', 'y', 'r', 'dim']) q[n] = mix(q[n], above[n], hidden);
      }
      above = q;

      const S = el.style;
      let { x, y } = q, r = q.r + (t > 0 && t < 1 && !calm ? this.lean.x * -0.16 : 0), s = 1;
      let lift = q.lift * (1 - ease(clamp((t - 0.75) / 0.2, 0, 1)));
      let boxed = false;
      if (top) {
        const e = Math.max(0, o), press = this.press.x;
        r *= 1 - clamp(e * 1.6, 0, 1);
        x *= 1 - e;
        y = y * (1 - e) - g.top * e;                        // the open card is the whole screen
        s = (1 - 0.014 * press) * (1 - 0.1 * this.hold.x);
        this.base = { x, y, r };
        x += sx;
        y += this.drag?.sideways ? this.drag.dy * 0.2 : 0;
        if (!calm) r += tilt(sx, this.turn, g.w, o > 0.5 ? g.W : 0);
        // No wide shadow for a card that only grows: it would be drawn again at every size.
        lift = Math.max((lift - press * 0.3) * (1 - clamp(e * 3, 0, 1)), clamp(Math.abs(sx) / 50, 0, 1));
        if (e > 0.0005) {
          boxed = true;
          const w = mix(g.w, g.W, e);
          S.width = `${w.toFixed(1)}px`;
          S.height = `${mix(g.h, g.H, e).toFixed(1)}px`;
          S.marginLeft = `${(-w / 2).toFixed(1)}px`;
          S.borderRadius = `${Math.max(20 * (1 - clamp(e, 0, 1)), 28 * this.hold.x).toFixed(1)}px`;
          S.setProperty('--edge', Math.max(1 - clamp(e, 0, 1), clamp(this.hold.x, 0, 1)).toFixed(3));
        }
      }
      if (!boxed && S.width) { S.removeProperty('--edge'); S.width = S.height = S.marginLeft = S.borderRadius = ''; }
      const fade = top ? clamp(o, 0, 1).toFixed(3) : null;       // styles/read.css
      if (fade !== null && el.fade !== fade) { el.fade = fade; el.querySelector('.rd').style.setProperty('--fade', fade); }

      // Theme, context and ribbon drop below the notch as the card grows; the text column moves in.
      const lower = top ? g.inset.top * clamp(o, 0, 1) : 0, ix = top ? g.inX * Math.max(0, o) : 0;
      S.setProperty('--lower', `${lower.toFixed(1)}px`);
      const e = top ? this.og.x : 0;
      el.querySelector('.ct').style.transform = `translate(${ix.toFixed(2)}px,${(this.gistTop(i) * (1 - e) - (top ? this.sc.x : 0)).toFixed(2)}px)`;
      el.querySelector('.tags').style.transform = ix ? `translateX(${ix.toFixed(2)}px)` : '';
      el.querySelector('.bm').style.transform = ix ? `translateX(${(-ix).toFixed(2)}px)` : '';
      if (top) [...el.querySelector('.more').children].forEach((c, n) => {
        c.style.opacity = clamp((o - 0.25 - n * 0.12) / 0.55, 0, 1).toFixed(3);
        c.style.transform = calm ? '' : `translateY(${((1 - this.og.x) * (34 + n * 26)).toFixed(1)}px)`;
      });

      // A card open to the whole screen has no corner to round, so it lies exactly straight. With reduced
      // motion no card ever turns, and none has a mask.
      if (!calm && !(top && o >= 1 && this.hold.x <= 0)) r = turned(r);
      S.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${r.toFixed(3)}deg) scale(${s.toFixed(4)})`;
      // Live: the leaving card, the top one and the next. With a card open the next shows a thin edge
      // at most, and its memory is needed. A new one comes in only once the pile is still.
      const live = this.open === null ? i === cur || (d > -0.98 && (el.lit ? u.x < 1.7 : u.x < 1.05 && !this.flyers.length)) : i === cur;
      if (el.lit !== live) { el.lit = live; el.classList.toggle('live', live); }
      if (live) shine(el, this.light, this.box(top ? Math.max(0, o) : 0), { x, y, r, s }, calm);
      // Behind a card that fills the screen the others stay drawn, or closing it would draw them all
      // at once. Only their shades go: a flat colour is quick to bring back.
      const away = this.open !== null && o > 0.99 && !sideways && !this.pull && i !== cur;
      if (el.away !== away) { el.away = away; el.classList.toggle('away', away); }
      S.zIndex = top && o > 0.001 ? 500 : t > 0 ? 200 + (i - cur) : 100 - (i - cur);
      S.setProperty('--sh', (1 - hidden).toFixed(3));
      S.setProperty('--dim', q.dim.toFixed(3));
      S.setProperty('--lift', clamp(lift, 0, 1).toFixed(3));
      S.setProperty('--gone', clamp(t, 0, 1).toFixed(3));
      // Written only when it changes: writing it again works out the style of the whole card again.
      if (el.inert !== (i !== cur)) el.inert = i !== cur;
      drawRibbon(el, this.ribbon(i).x, lower);
    }
    // Past the last card there are no rating buttons; a card just thrown still has its own lit.
    const out = cur === n && !this.flyers.length;
    if (out && this.row.el.contains(document.activeElement) && document.activeElement.classList.contains('rate')) this.scr.focus({ preventScroll: true });
    this.row.el.classList.toggle('empty', out);
    this.on.end?.(clamp(Math.max(p - (n - 1), cur === n - 1 ? swiped : 0), 0, 1), cur === n);
    this.row.update({
      pull: clamp(sx / swipeLimit(g.w), -1, 1), dx: sx,
      rated: this.rated.get(this.cards[cur]?.id),
      floating: this.open !== null || o > 0.3,
      flying: this.flyers.at(-1)?.way,
    });
    this.on.frame?.(clamp(o, 0, 1));
  }
}
