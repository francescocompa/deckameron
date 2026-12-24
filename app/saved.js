// The Saved list (D-041, D-103, D-118, D-128), newest first. Cards that all fit on the screen lie one
// under the other, whole, and one tap reads. A longer list is a wallet: the open card keeps one place
// and the rest move past it, a second tap on it reads. The page then scrolls an empty track with a
// stop for each card, a still stage lies over it, and one number, `cur`, places every card: nothing
// in the layout depends on which card is open. Closed cards move as far as whatever scrolls them.
// Under a finger the app scrolls the list itself (styles/saved.css turns the browser's scroll off), so
// that a lift runs into a card with no stop on the way: the browser's momentum cannot be steered.
// A mouse, a trackpad and keys scroll it as any page. A sideways swipe asks before removing.
import { esc, ribbonPath } from './card.js';
import { GONE, GONE_TIME } from './controls.js';
import { Spring, clamp, mix } from './motion.js';

export const STEP = 58;           // how much of a closed card shows, and the scrolling for one card
const MIN = 120;                  // the shortest open card
const GAP = 8;                    // under the open card, and between the cards of a list that fits
const FULL = 2;                   // closed cards shown whole above the open one
const EDGE = 8, EDGES = 2;        // how much of a card beyond the whole ones shows, and how many of them at each end
const DEEP = 6;                   // how far above the open one a card still casts its shadow
const ASK_PAST = 80;              // a swipe further than this asks
const DRAG_START = 9;             // pixels before a press is a swipe or a scroll
const MAIN = 0.9;                 // how far a card is open before its ribbon shows (D-139)
const COAST = 0.3;                // seconds a flick runs on for, at the speed it left the finger
const FLICK = 200;                // pixels a second from which a lifted finger lets the list run
const FASTEST = 7000;             // pixels a second, the most a flick is taken for
const RECENT = 90;                // ms of the finger's way that give its speed
const TURN = 4;                   // pixels the other way before the finger has turned back
const EASED = 0.45, LONGEST = 1.8;   // seconds onto a card from a slow finger, and a flick's longest run
const SLOW = 1100, FAST = 2600;   // pixels a second: up to the first the cards open as they pass, from the second none does
const SAY = 900;                  // ms the count stays after the last move
const LEAVE = 240;                // ms for a removed card to fly off
const CALM = matchMedia('(prefers-reduced-motion: reduce)');

const NIL = `<div class="nil"><svg class="rib" aria-hidden="true"><path d="${ribbonPath(46)}"/></svg><p>Nothing saved yet.</p><small>Tap the ribbon on a card to keep it here.</small></div>`;

export class Saved {
  /**
   * `page` is the drawer's Saved page and `host` the drawer, where the question is asked.
   * `on`: ids() and card(id) give what is saved, keep(ids) stores it, read(card, element) opens one.
   */
  constructor(page, host, { labels, on }) {
    Object.assign(this, { page, host, labels, on, list: [], off: new Set(), els: [], ribbons: new Map(), wheel: false, measured: false, fly: 0, dir: 1, at: 0, cur: null, raf: 0, quick: 0, asking: null, sw: null, swiped: false, quiet: false });
    // Where you are, while the list moves (D-103). Screen readers have the cards themselves.
    this.count = document.createElement('p');
    this.count.className = 'cnt';
    this.count.setAttribute('aria-hidden', 'true');
    host.append(this.count);
    this.listen();
    new ResizeObserver(() => this.refresh()).observe(page);
    document.fonts.ready.then(() => this.refresh());
  }

  get calm() { return CALM.matches; }

  /** Takes a fresh list, as the drawer opens. Cards no longer in the library are left out. */
  open() {
    this.dismiss();
    this.list = this.on.ids().filter((id) => this.on.card(id));
    this.off = new Set();
    this.ribbons = new Map();
    Object.assign(this, { at: 0, cur: null, top: 0, quick: 0, sw: null, swiped: false });
    this.draw();
  }

  /** A story that is not on this device, while offline: its card stays closed (D-069). */
  missing() {
    this.said?.remove();
    clearTimeout(this.saying);
    const said = this.said = document.createElement('p');
    said.className = 'offn said';
    said.setAttribute('role', 'status');
    said.textContent = GONE;
    this.host.append(said);
    this.saying = setTimeout(() => said.remove(), GONE_TIME);
  }

  /** The drawer has closed. What is on screen stays while it slides away. */
  close() {
    this.dismiss();
    this.hold();
    this.said?.remove();
    clearTimeout(this.saying);
    clearTimeout(this.leaving);
    clearTimeout(this.hush);
    this.count.classList.remove('on');
  }

  draw() {
    const { labels } = this;
    this.hold();
    this.els = [];
    this.sw = null;
    this.measured = false;
    this.count.classList.remove('on');
    if (!this.list.length) {
      this.page.classList.remove('wheel', 'short');
      this.page.innerHTML = NIL;
      return;
    }
    this.page.innerHTML = `<div class="track">${this.list.map((_, i) => `<i style="top:${i * STEP}px"></i>`).join('')}<ul class="wal">${this.list.map((id, i) => {
      const card = this.on.card(id), on = !this.off.has(id);
      return `<li class="saved-card t-${card.th[0]}" data-id="${id}" style="z-index:${i}"><button class="wo" type="button"><span class="wt"><b>${esc(labels.topics[card.tp[0]] ?? '')}</b> ${esc(labels.themes[card.th[0]] ?? card.th[0])}</span><span class="wg">${esc(card.gist)}</span></button><button class="wb" type="button" aria-pressed="${on}" aria-label="${on ? 'Remove from saved' : 'Save again'}"><svg class="rib" aria-hidden="true"><path/></svg></button></li>`;
    }).join('')}</ul></div>`;
    this.track = this.page.firstElementChild;
    this.wal = this.track.lastElementChild;
    this.els = [...this.wal.children];
    this.els.forEach((el) => this.ribbon(el));
    this.refresh();
  }

  /**
   * Measures again, for a new size, a face that has loaded or a page that shows again, and settles
   * which kind of list this is: one that fits, or a wallet. No card is drawn anew.
   */
  refresh() {
    const { page } = this, n = this.els.length;
    if (!n || !page.clientWidth || page.hidden) return;
    this.hold();
    const highs = this.els.map((el) => Math.max(MIN, 31 + el.querySelector('.wg').scrollHeight + 20));
    page.classList.remove('wheel');
    page.classList.add('short');
    const pad = getComputedStyle(page), room = page.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    this.wheel = highs.reduce((sum, h) => sum + h, GAP * (n - 1)) > room;
    page.classList.toggle('wheel', this.wheel);
    page.classList.toggle('short', !this.wheel);
    this.measured = true;
    this.cur = null;
    if (this.wheel) {
      this.head = this.host.querySelector('.dh').offsetHeight;
      this.view = page.clientHeight;
      this.high = Math.max(...highs);                  // one height for every open card: what lies below never shifts
      this.els.forEach((el) => { el.style.height = `${this.high}px`; el.b = undefined; });
      this.wal.style.height = `${this.view}px`;
      // As tall as the page and one stop a card more, so that a new window never cuts the place short.
      this.track.style.height = `calc(100% + ${(n - 1) * STEP}px)`;
      this.at = Math.min(this.at, n - 1);
      page.scrollTop = this.at * STEP;
      this.top = page.scrollTop;
    } else {
      this.track.style.height = this.wal.style.height = '';
      this.els.forEach((el, i) => {
        el.style.height = `${highs[i]}px`;
        el.style.translate = '';
        el.classList.remove('deep', 'hid');
        el.classList.add('up', 'main');                // every card is whole, and has its own ribbon
      });
      this.count.classList.remove('on');
      page.scrollTop = 0;
    }
    this.put(0);
  }

  /* ---------- the card that is open ---------- */
  /** Brings card `i` of a long list to the open place. */
  go(i) { this.page.scrollTo({ top: i * STEP, behavior: this.calm ? 'instant' : 'smooth' }); }

  /**
   * A finger has let go at `v` pixels a second. One motion from that speed onto a card: it starts as
   * fast as the finger was, only slows, and ends on the card, never behind where the finger left the
   * list (`dir` is the way it was going). With no speed it eases there.
   */
  fling(v, dir = this.dir) {
    const { page } = this, from = page.scrollTop, last = this.els.length - 1;
    v = clamp(v, -FASTEST, FASTEST);
    this.dir = Math.sign(v) || dir;
    const reach = (from + v * COAST) / STEP;
    // On to the next card the way it was going, unless it is hardly past one.
    const i = clamp(this.dir > 0 ? Math.ceil(reach - 0.1) : Math.floor(reach + 0.1), 0, last);
    const to = i * STEP, d = to - from, flick = Math.abs(v) > FLICK;
    if (Math.abs(d) < 0.5 || (this.calm && !flick)) { page.scrollTop = to; return; }
    // A cubic from (from, v) to (to, at rest). Over 3d / v it can neither overshoot nor speed up.
    const T = v * d > 0 ? Math.min(flick ? LONGEST : EASED, 3 * d / v) : EASED, m = v * d > 0 ? v * T : 0;
    const t0 = performance.now();
    const step = () => {
      const t = clamp((performance.now() - t0) / 1000 / T, 0, 1);
      page.scrollTop = t < 1 ? from + d * t * t * (3 - 2 * t) + m * t * (1 - t) * (1 - t) : to;
      this.fly = t < 1 ? requestAnimationFrame(step) : 0;
    };
    this.fly = requestAnimationFrame(step);
  }

  /** Stops the list where it is. */
  hold() {
    cancelAnimationFrame(this.fly);
    this.fly = 0;
  }

  wake() {
    if (this.raf || !this.measured) return;
    let t0 = performance.now();
    const tick = (now) => {
      const dt = clamp((now - t0) / 1000, 0.001, 0.034);
      t0 = now;
      this.raf = 0;
      if (this.put(dt)) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Moves the cards and the ribbons on by `dt` seconds. True while something still moves. */
  put(dt) {
    if (!this.measured || !this.els.length || !this.wal.isConnected) return false;
    let live = this.wheel && this.place(dt);
    for (const el of this.els) live = this.ribbon(el, dt) || live;
    return live;
  }

  /** Puts every card of the wallet where the scroll says. True while it wants another frame. */
  place(dt) {
    const { page, calm } = this, last = this.els.length - 1, top = page.scrollTop;
    this.cur = clamp(top / STEP, 0, last);
    const moved = dt > 0 && top !== this.top;
    // While the list moves very fast no card opens: each would be open for a frame or two.
    if (dt) {
      const speed = Math.abs(top - this.top) / dt, fast = calm ? 0 : clamp((speed - SLOW) / (FAST - SLOW), 0, 1);
      this.quick = mix(this.quick, fast, 1 - (fast > this.quick ? 0.7 : 0.88) ** (dt * 60));
      if (this.quick < 0.01) this.quick = 0;
    }
    // One more frame after a move, so that the next speed is taken over a whole frame.
    const live = moved || this.quick > 0;
    this.top = top;
    // A card grows at the rate the list moves: with an S-curve the next one rushed up halfway.
    const open = this.els.map((_, i) => clamp(1 - Math.abs(i - this.cur), 0, 1) * (1 - this.quick));
    const y = this.places(open), foot = this.view - this.head;
    this.els.forEach((el, i) => {
      el.style.translate = `0 ${(this.head + y[i]).toFixed(1)}px`;
      const b = open[i];
      if (b !== el.b) {
        el.b = b;
        el.classList.toggle('up', b > 0.6);
        el.classList.toggle('main', b > MAIN);
      }
      // Far above, cards lie almost on one another and their shadows would add up to a dark edge.
      el.classList.toggle('deep', i < this.cur - DEEP);
      // Not drawn: below the screen, or wholly under the card after it.
      el.classList.toggle('hid', y[i] > foot || (i < last && y[i + 1] - y[i] < 0.3));
    });
    this.tell(Math.round(this.cur), moved);
    return live;
  }

  /**
   * Where each card starts, under the header. The open place has room above for two closed cards;
   * below it the next cards wait. Of the cards beyond, two edges show at each end and the rest lie
   * under the last of them.
   */
  places(open) {
    const n = open.length, extra = this.high + GAP - STEP;
    const edge = (over) => EDGE * clamp(over, 0, EDGES);
    const above = (k) => STEP * Math.min(k, FULL) + edge(k - FULL);
    const here = above(this.cur), taken = extra * open.reduce((sum, b) => sum + b, 0);
    const room = this.view - this.head - here - STEP - taken, left = n - 2 - this.cur;
    let whole = 0;
    for (let k = 0, edges = EDGE; k < 5; k++) {
      whole = Math.max(0, (room - edges) / STEP);
      edges = EDGE + edge(left - whole);
    }
    const below = (k) => STEP * Math.min(k, whole) + edge(k - whole);
    let shift = 0;
    return open.map((b, i) => {
      const d = i - this.cur;
      const y = d <= 0 ? here - above(-d) : here + STEP * Math.min(d, 1) + below(Math.max(0, d - 1)) + shift;
      shift += extra * b;
      return y;
    });
  }

  tell(i, moved) {
    const words = `${i + 1} of ${this.els.length}`;
    if (this.count.textContent !== words) this.count.textContent = words;
    if (!moved) return;
    this.count.classList.add('on');
    clearTimeout(this.hush);
    this.hush = setTimeout(() => this.count.classList.remove('on'), SAY);
  }

  /** Outline and short once switched off, filled and long while saved (D-038). */
  ribbon(el, dt = 0) {
    const id = Number(el.dataset.id), to = this.off.has(id) ? 0 : 1;
    let s = this.ribbons.get(id);
    if (!s) { s = new Spring(to); this.ribbons.set(id, s); }
    let live = false;
    if (this.calm) s.set(to); else if (dt) live = s.step(to, 340, 0.5, dt, 0.002);
    if (el.v !== s.x) {
      el.v = s.x;
      el.querySelector('.wb path').setAttribute('d', ribbonPath(mix(24, 34, s.x), 8, 6.5));
      el.querySelector('.wb path').style.setProperty('--v', clamp(s.x * 1.4, 0, 1).toFixed(3));
    }
    return live;
  }

  /* ---------- save again, or not ---------- */
  /** Switches a card's ribbon. It stays in the list, in its place, until the drawer closes. */
  toggle(id) {
    if (this.off.has(id)) this.off.delete(id); else this.off.add(id);
    this.keep();
    const on = !this.off.has(id), button = this.page.querySelector(`.saved-card[data-id="${id}"] .wb`);
    button?.setAttribute('aria-pressed', on);
    button?.setAttribute('aria-label', on ? 'Remove from saved' : 'Save again');
    this.wake();
    return on;
  }
  keep() { this.on.keep(this.list.filter((id) => !this.off.has(id))); }

  /* ---------- the question ---------- */
  ask(el, dir) {
    const id = Number(el.dataset.id), card = this.on.card(id);
    el.style.transform = `translateX(${dir * 96}px)`;
    const box = document.createElement('div');
    box.className = 'ask';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'ask-question');
    box.setAttribute('aria-describedby', 'ask-card');
    // The short name is read to screen readers and not shown (D-138).
    box.innerHTML = `<div class="askb"><p><b id="ask-question">Remove from saved?</b><span id="ask-card" hidden>${esc(card.ctx)}</span></p><div><button class="pill" type="button" data-a="keep">Keep it</button><button class="pill dk" type="button" data-a="drop">Remove</button></div></div>`;
    for (const other of this.host.children) other.inert = true;
    this.host.append(box);
    this.asking = { el, dir, id, box };
    box.addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a) this.answer(a === 'drop');
    });
    box.querySelector('[data-a=keep]').focus({ preventScroll: true });
  }

  /** Takes the question away. */
  dismiss() {
    const q = this.asking;
    if (!q) return null;
    this.asking = null;
    q.box.remove();
    for (const other of this.host.children) other.inert = false;
    q.el.style.transform = '';
    return q;
  }

  answer(yes) {
    const q = this.dismiss();
    if (!q) return;
    if (!yes) { this.focus(q.el); return; }
    const i = this.els.indexOf(q.el);
    q.el.style.transform = `translateX(${q.dir * 480}px)`;
    q.el.inert = true;
    this.list = this.list.filter((id) => id !== q.id);
    this.off.delete(q.id);
    this.keep();
    const gone = () => {
      if (i < this.at) this.at--;                        // the same card stays in the open place
      this.draw();
      if (this.list.length) this.focus(this.els[Math.min(i, this.list.length - 1)]); else this.on.emptied();
    };
    if (this.calm) gone(); else this.leaving = setTimeout(gone, LEAVE);
  }

  /** Focus on a card without moving the list to it. */
  focus(el) {
    this.quiet = true;
    el?.querySelector('.wo').focus({ preventScroll: true });
    this.quiet = false;
  }

  /* ---------- input ---------- */
  listen() {
    const { page } = this;
    const on = (name, fn, options) => page.addEventListener(name, fn, options);

    on('scroll', () => {
      if (page.hidden || !this.wheel) return;
      this.at = clamp(Math.round(page.scrollTop / STEP), 0, this.els.length - 1);
      this.wake();
    }, { passive: true });

    on('focusin', (e) => {
      const el = e.target.closest('.saved-card');
      if (!el || this.quiet || !this.wheel || !e.target.matches(':focus-visible')) return;
      this.go(this.els.indexOf(el));
    });

    // Once a finger or a pen has been on the list, the browser's own stops would fight it, until a
    // wheel or a key takes the list back.
    const theirs = () => { this.hold(); page.classList.remove('touched'); };
    on('wheel', theirs, { passive: true });
    on('keydown', theirs);

    on('pointerdown', (e) => {
      const finger = e.pointerType !== 'mouse', stopped = !!this.fly;
      this.hold();
      if (e.button || this.asking || this.sw) return;
      if (finger) page.classList.add('touched');
      // A finger can take a long list anywhere, a swipe or a tap needs a card.
      const card = e.target.closest('.saved-card'), own = finger && this.wheel;
      const el = e.target.closest('.wb') ? null : card;
      if (!el && !own) return;
      if (stopped) this.swiped = true;                      // a tap that stops the list opens nothing
      this.sw = { el, own, stopped, x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, on: false, dx: 0 };
    });
    on('pointermove', (e) => {
      const s = this.sw;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (s.way) {
        const want = s.top - (dy - s.from), top = clamp(want, 0, (this.els.length - 1) * STEP);
        s.top += top - want;              // past an end, the list comes back as soon as the finger does
        page.scrollTop = top;
        s.way.push([e.timeStamp, e.clientY]);
        return;
      }
      if (!s.on) {
        if (Math.abs(dy) > DRAG_START && Math.abs(dy) > Math.abs(dx)) {
          if (!s.own) { this.sw = null; return; }
          Object.assign(s, { top: page.scrollTop, from: dy, way: [[s.t, s.y], [e.timeStamp, e.clientY]] });
          try { page.setPointerCapture(s.id); } catch { /* the pointer is already gone */ }
          return;
        }
        if (Math.abs(dx) < DRAG_START || !s.el) return;
        s.on = true;
        s.from = dx;
        try { page.setPointerCapture(s.id); } catch { /* the pointer is already gone */ }
        s.el.classList.add('drag');
      }
      s.dx = dx - s.from;
      s.el.style.transform = `translateX(${s.dx.toFixed(1)}px)`;
    });
    // A drag, and a tap that stops the list, must not end in a click.
    const noClick = () => {
      this.swiped = true;
      setTimeout(() => { this.swiped = false; }, 60);
    };
    const release = (e) => {
      const s = this.sw;
      if (!s || s.id !== e.pointerId) return;
      this.sw = null;
      if (s.way) {
        noClick();
        const [t, y] = s.way.at(-1), back = s.way.findLast(([, was]) => Math.abs(was - y) >= TURN);
        // A finger that stopped before it lifted lets go of a list at rest.
        const [t0, y0] = s.way.find(([at]) => e.timeStamp - at <= RECENT) ?? [t, y];
        const v = e.type === 'pointerup' && t > t0 ? (y0 - y) / (t - t0) * 1000 : 0;
        this.fling(v, back && Math.sign(back[1] - y));
        return;
      }
      if (!s.on) {
        if (s.stopped) { noClick(); this.fling(0); }
        return;
      }
      noClick();
      s.el.classList.remove('drag');
      if (e.type === 'pointerup' && Math.abs(s.dx) > ASK_PAST) this.ask(s.el, Math.sign(s.dx));
      else s.el.style.transform = '';
    };
    on('pointerup', release);
    on('pointercancel', release);

    on('click', (e) => {
      const el = e.target.closest('.saved-card');
      if (!el || this.swiped || this.asking) return;
      const id = Number(el.dataset.id);
      if (e.target.closest('.wb')) { this.toggle(id); return; }
      // In a long list a tap or a click brings a closed card to the open place, and on the open one it
      // reads. Enter reads at once: focus has brought the card there.
      if (this.wheel && e.detail > 0 && !el.classList.contains('up')) this.go(this.els.indexOf(el));
      else this.on.read(this.on.card(id), el);
    });
  }
}
