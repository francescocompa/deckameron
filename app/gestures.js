// Finger and mouse on the pile: tap to open, swipe sideways to rate, pull down to close.
// Vertical scrolling is the browser's own, but a mouse has none by dragging: here it drags the card up or down.
import { clamp, mix } from './motion.js';
import { swipeGoes, swipeLimit, PULL } from './geometry.js';

const UP_PAST = 0.2, UP_FLICK = 500;     // of a step, and pixels per second
const SETTLED = 700;                     // by then the pile has come to rest

export function listen(pile) {
  const { stage, scr } = pile;
  const on = (el, name, fn, options) => el.addEventListener(name, fn, options);
  let moved = false;                // a drag must not end in a tap
  let settling = 0;                 // the pile snaps again once a drag up or down has come to rest

  on(stage, 'pointerdown', (e) => {
    const el = e.target.closest('.card');
    if (!el || e.button || e.target.closest('button, a') || pile.drag || +el.dataset.i !== pile.top()) return;
    const r = el.getBoundingClientRect();
    // Held high the card leans into the swipe, held low it leans back.
    pile.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sideways: false, turn: e.clientY < r.top + r.height * 0.55 ? 1 : -1, last: e.clientX, t: e.timeStamp, v: 0, dx: 0, dy: 0 };
    pile.pressed = pile.open === null ? 1 : 0;
    moved = false;
    pile.prefetch(+el.dataset.i);
    pile.wake();
  });

  on(stage, 'pointermove', (e) => {
    const d = pile.drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.upright) {
      d.v = mix(d.v, (e.clientY - d.last) / Math.max(1, e.timeStamp - d.t) * 1000, 0.4);
      d.last = e.clientY;
      d.t = e.timeStamp;
      scr.scrollTop = (d.from - clamp(dy / pile.g.pitch, -1, 1)) * pile.g.pitch;      // one card at a time, under the pointer
      return;
    }
    if (!d.sideways) {
      if (Math.hypot(dx, dy) > 6) moved = true;
      if (e.pointerType === 'mouse' && pile.open === null && Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx)) {
        d.upright = true;
        d.from = pile.top();
        d.last = e.clientY;
        d.t = e.timeStamp;
        pile.pressed = 0;
        clearTimeout(settling);
        scr.style.scrollSnapType = 'none';
        try { stage.setPointerCapture(d.id); } catch { /* the pointer is already gone */ }
        return;
      }
      if (!(Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.25 && !pile.pull)) return;
      d.sideways = true;
      d.from = dx;
      pile.pressed = 0;
      try { stage.setPointerCapture(d.id); } catch { /* the pointer is already gone */ }
      pile.root.classList.add('dragging');
    }
    d.v = mix(d.v, (e.clientX - d.last) / Math.max(1, e.timeStamp - d.t) * 1000, 0.4);
    d.last = e.clientX;
    d.t = e.timeStamp;
    d.dx = dx - d.from;
    d.dy = dy;
    pile.wake();
  });

  const release = (e, cancelled) => {
    const d = pile.drag;
    if (!d || e.pointerId !== d.id) return;
    pile.drag = null;
    pile.pressed = 0;
    pile.root.classList.remove('dragging');
    if (e.timeStamp - d.t > 80) d.v = 0;       // the finger had stopped: distance decides, not speed
    if (d.upright) {
      const by = d.from - pile.p(), goes = !cancelled && (Math.abs(by) > UP_PAST || (Math.abs(d.v) > UP_FLICK && Math.sign(d.v) === Math.sign(by)));
      pile.go(d.from - (goes ? Math.sign(by) : 0));
      settling = setTimeout(() => { scr.style.scrollSnapType = ''; }, SETTLED);
    }
    if (d.sideways) {
      pile.sx.v = d.v;
      const goes = !cancelled && swipeGoes(d.dx, d.v, swipeLimit(pile.g.w));
      if (!(goes && pile.rate(d.dx > 0 ? 'yes' : 'no', { x: d.dx, v: d.v, turn: d.turn, y: d.dy * 0.2 }))) pile.turn = d.turn;
    }
    pile.wake();
  };
  on(stage, 'pointerup', (e) => release(e, false));
  on(stage, 'pointercancel', (e) => release(e, true));

  on(stage, 'click', (e) => {
    if (moved) { moved = false; return; }
    const el = e.target.closest('.card');
    if (!el || e.target.closest('a')) return;
    const i = +el.dataset.i;
    if (e.target.closest('.bm')) return pile.save(i);
    if (e.target.closest('.pkr')) return pile.on.pack?.(pile.cards[i]);
    if (pile.open === null) { if (i === pile.top() && Math.abs(pile.p() - i) < 0.12) pile.show(i); }
    else if (i !== pile.open) pile.hide();
  });
  on(scr, 'click', (e) => { if (pile.open !== null && !e.target.closest('.card')) pile.hide(); });

  // An open card at the top of its text: pulling down shrinks it back under the finger.
  let start = null;
  on(stage, 'touchstart', (e) => {
    if (pile.open === null || e.touches.length > 1) return;
    const rd = pile.els.get(pile.open).querySelector('.rd');
    if (rd.scrollTop <= 0) start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp };
  }, { passive: true });
  const pullMove = (e) => {
    if (!start || pile.drag?.sideways) return;
    const dy = e.touches[0].clientY - start.y, dx = Math.abs(e.touches[0].clientX - start.x);
    // Claim a downward move from its first pixel, before a phone starts its own rubber band.
    if (dy > 0 && dy >= dx && e.cancelable) e.preventDefault();
    if (!pile.pull) {
      if (dy < PULL.start || dx > dy) { if (dy < -PULL.start) start = null; return; }
      pile.pull = { dy: 0, v: 0 };
    }
    moved = true;
    pile.pull.v = (dy - pile.pull.dy) / Math.max(1, e.timeStamp - start.t);
    start.t = e.timeStamp;
    pile.pull.dy = Math.max(0, dy);
    pile.wake();
  };
  // A listener that may cancel a touch makes every scroll wait for it, so it is there only
  // while a card is open.
  pile.pullable = (yes) => {
    start = null;
    if (yes) stage.addEventListener('touchmove', pullMove, { passive: false });
    else stage.removeEventListener('touchmove', pullMove);
  };
  const letGo = () => {
    const pulled = pile.pull;
    start = null;
    pile.pull = null;
    if (pulled && (pulled.dy > PULL.distance || pulled.v > PULL.speed)) pile.hide();
    setTimeout(() => { moved = false; }, 60);
    pile.wake();
  };
  on(stage, 'touchend', letGo);
  on(stage, 'touchcancel', letGo);
}
