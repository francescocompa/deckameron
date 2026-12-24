// The Your feed tab (D-040, D-051): filter, tuning and exclusions in one. A wall of theme tiles and
// one of tones, where a tile's height is its share of the next cards (D-104); a switch for each pack (D-060); the topics
// the feed noticed; the sensitive subjects; Reset; the seen cards; Appearance; and the backup. The rules themselves are in feed.js.
import { ICON } from './icons.js';
import { esc } from './card.js';
import * as feed from './feed.js';
import { packIcon } from './pack-pile.js';
import { cardsLine } from './packs.js';
import { BackupRow } from './backup-row.js';

const NAME = { only: 'Only', more: 'More', normal: 'Normal', less: 'Less', never: 'Never' };
// `high` is the height in px of a whole share on a wall 379px wide, `cap` that of the tiles at full width.
const WALL = { th: { list: 'themes', high: 1010, cap: 190 }, tn: { list: 'tones', high: 440, cap: 120 } };
const DRAG = 6;                            // px before a press on a scale is a drag
const GAP = 4, LOW = 38, TALL = 56;        // between tiles, the lowest tile, and the lowest at full width
const SCALE = { th: ['only', 'more', 'normal', 'less', 'never'], tn: ['only', 'more', 'normal', 'less', 'never'], tp: ['more', 'normal', 'less', 'never'] };
const LISTS = { th: 'themes', tn: 'tones', tp: 'topics' };
const LOOKS = { auto: 'Auto', light: 'Light', dark: 'Dark' };      // Appearance (D-080)

/** The words for a key such as 'tp:roads'. Say why and the feed screen call things the same. */
export function keyName(labels, key, full = false) {
  const id = key.slice(3), name = labels[LISTS[key.slice(0, 2)]][id] ?? id;
  return full && key.startsWith('tn:') ? `${name} stories` : name;
}

/** What the panel says of a share from 0 to 1. */
export function often(share) {
  const n = Math.round(share * 100);
  if (share <= 0) return 'None of your next cards.';
  if (n < 1) return 'Less than 1 of your next 100 cards.';
  return n >= 100 ? 'All of your next cards.' : `About ${n} of your next 100 cards.`;
}

/** Which of the two columns each tile is in, settled once from the shares of the library as it is. */
export function columnsOf(ids, share) {
  const sum = [0, 0], side = {};
  for (const id of ids) { const c = sum[1] < sum[0] ? 1 : 0; side[id] = c; sum[c] += share[id] ?? 0; }
  return side;
}

/**
 * Where each tile of a wall lies, in px: `{ at: { id: { x, y, w, h } }, height }`. `top` are those at
 * full width, over the others: the ones on Only, at one height, or the few that still come.
 */
export function wall(ids, share, width, { high, cap, side, only }) {
  const half = (width - GAP) / 2, have = ids.filter((id) => share[id] > 0);
  const top = only.length ? only : have.length < ids.length / 2 ? have : [];
  // The number the panel says (often()): tiles that say the same are as high, on either side.
  const n = (id) => Math.round((share[id] ?? 0) * 100) / 100;
  const at = {};
  let y = 0;
  for (const id of top) {
    const h = Math.max(TALL, only.length ? cap / only.length : n(id) * cap);
    at[id] = { x: 0, y, w: width, h };
    y += h + GAP;
  }
  const columns = [0, 1].map((c) => ids.filter((id) => !top.includes(id) && side[id] === c));
  if (top.length) {                     // the rest are all low: as many on one side as on the other
    for (const [a, b] of [columns, [...columns].reverse()]) while (a.length > b.length + 1) b.push(a.pop());
  }
  // One scale for both columns, so they need not end on one line.
  const h = Object.fromEntries(columns.flat().map((id) => [id, top.length ? LOW : Math.max(LOW, n(id) * high * 379 / width)]));
  columns.forEach((c, n) => {
    let below = y;
    for (const id of c) { at[id] = { x: n * (half + GAP), y: below, w: half, h: h[id] }; below += h[id] + GAP; }
  });
  return { at, height: Math.max(0, ...Object.values(at).map((r) => r.y + r.h)) };
}

export class YourFeed {
  /**
   * `state` is the reader's own, changed in place. `on.changed()` is told after every change.
   * `on.packs()` gives the packs and `on.mix(id, on)` turns one on or off. `on.restored()` is told
   * after a restore or its Undo has changed the state, and `on.keep()` after a backup is made.
   */
  constructor(page, { labels, state, on }) {
    Object.assign(this, { page, labels, state, on, picked: null, order: [], unfolded: false, before: null, forgot: null, share: {}, side: {} });
    page.innerHTML = `<section>
        <h3>What you get</h3><p class="hint">A bigger tile means more of it. Tap one to change it.</p>
        ${this.wallHTML('th')}
        <p class="sub" id="yf-tones">Stories that are</p>
        ${this.wallHTML('tn')}
      </section>
      <section class="mix" hidden>
        <h3>Packs</h3><p class="hint">Turn a pack on to mix its cards into your feed.</p>
        <ul class="sw"></ul>
      </section>
      <section class="noticed">
        <h3>Topics it noticed</h3><p class="hint none">None yet.</p>
        <ul></ul>
        <div class="again"></div>
      </section>
      <section class="out">
        <button class="fold" type="button" aria-expanded="false" aria-controls="yf-sensitive"><span><b>Sensitive subjects</b><small></small></span>${ICON.go}</button>
        <ul class="sw" id="yf-sensitive" hidden>${Object.entries(labels.sensitivity).map(([id, label]) => `<li><button type="button" role="switch" data-se="${id}"><span>${esc(label)}</span><em aria-hidden="true"></em><i aria-hidden="true"></i></button></li>`).join('')}</ul>
      </section>
      <section class="look seen">
        <span><b>Seen cards</b><small role="status"></small></span>
        <button class="pill" type="button"></button>
      </section>
      <section class="look">
        <b id="yf-look">Appearance</b>
        <div class="three" role="group" aria-labelledby="yf-look">${Object.entries(LOOKS).map(([id, label]) => `<button type="button" data-look="${id}">${label}</button>`).join('')}</div>
      </section>
      <section class="out bks"></section>
      <p class="cred">Likes, saves and filters stay on this device. Card texts are shared under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>`;
    this.tiles = [...page.querySelectorAll('.ti')];
    this.list = page.querySelector('.noticed ul');
    this.none = page.querySelector('.none');
    this.again = page.querySelector('.again');
    this.fold = page.querySelector('.fold');
    this.switches = [...page.querySelectorAll('.out [role=switch]')];
    this.mix = page.querySelector('.mix');
    this.backup = new BackupRow(page.querySelector('.bks'), {
      state, packs: (labels.packs ?? []).map((pack) => pack.id),
      on: {
        // A reset from before the restore can no longer be taken back: it would undo the restore too.
        changed: () => { this.before = null; this.picked = null; this.render(); this.on.restored(); },
        keep: () => this.on.keep(),
        reveal: (el) => this.reveal(el),
      },
    });
    // The scale of a tile stands at the foot of the drawer, so the wall can be seen changing over it.
    this.foot = document.createElement('div');
    this.foot.className = 'tf';
    this.foot.inert = true;
    page.after(this.foot);
    for (const part of [page, this.foot]) {
      part.addEventListener('click', (e) => this.click(e));
      part.addEventListener('keydown', (e) => this.key(e));
    }
    new ResizeObserver(() => this.lay()).observe(page);      // a turned phone, a new window
    for (const part of [page, this.foot]) this.draggable(part);
  }

  /** The chosen step of a scale can also be dragged along it. It is set where it is let go. */
  draggable(part) {
    let slide = null, slid = false;
    const at = (x) => {
      const steps = [...slide.seg.children];
      return steps.find((b) => x < b.getBoundingClientRect().right) ?? steps.at(-1);
    };
    const show = (step) => { for (const b of slide.seg.children) b.setAttribute('aria-pressed', b === step); };
    part.addEventListener('pointerdown', (e) => {
      const seg = e.target.closest('.seg');
      slid = false;
      if (seg && !e.button) slide = { seg, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, was: seg.querySelector('[aria-pressed=true]') };
    });
    part.addEventListener('pointermove', (e) => {
      if (!slide || e.pointerId !== slide.id) return;
      const dx = Math.abs(e.clientX - slide.x);
      if (!slide.on) {
        if (dx < DRAG || dx < Math.abs(e.clientY - slide.y)) return;
        slide.on = true;
        try { slide.seg.setPointerCapture(slide.id); } catch { /* the pointer is already gone */ }
      }
      show(at(e.clientX));
    });
    const end = (e) => {
      if (!slide || e.pointerId !== slide.id) return;
      const { seg, on, was } = slide;
      if (!on) { slide = null; return; }
      const step = e.type === 'pointerup' ? at(e.clientX) : was;
      show(step);
      slide = null;
      slid = true;                              // the drag must not also end in a tap
      if (step !== was) this.set(seg, step.dataset.set);
    };
    part.addEventListener('pointerup', end);
    part.addEventListener('pointercancel', end);
    part.addEventListener('click', (e) => { if (slid && e.detail > 0 && e.target.closest('.seg')) { slid = false; e.stopPropagation(); } }, true);
  }

  /** Sets what the scale `el` speaks of to `value`. */
  set(el, value) {
    const key = el.closest('.ln')?.dataset.key ?? this.picked;
    if (!key) return;                                    // the panel on its way out
    this.change(() => feed.setValue(this.state, key, value));
    if (document.activeElement === document.body) this.focusPanel();   // "Add this one" gives way to a scale
  }

  wallHTML(group) {
    const tiles = Object.entries(this.labels[WALL[group].list]).map(([id, label]) => `<button class="ti ${group === 'th' ? `col t-${id}` : 'gr'}" type="button" data-pick="${group}:${id}" aria-expanded="false"><span>${esc(label)}</span><em></em></button>`);
    return `<div class="wall w-${group}" role="group" ${group === 'tn' ? 'aria-labelledby="yf-tones"' : 'aria-label="Themes"'}>${tiles.join('')}</div>`;
  }

  label(key) { return keyName(this.labels, key); }
  lone(group) { return Object.keys(this.state.set).filter((key) => key.startsWith(`${group}:`) && this.state.set[key] === 'only'); }

  /** The tab has just been shown: nothing is picked and the topics are read afresh. */
  show() { this.picked = null; this.order = []; this.render(); }
  /** The drawer has shut: a reset can no longer be taken back. */
  close() { this.picked = null; this.before = null; this.forgot = null; this.backup.close(); }
  render() { this.drawWalls(); this.drawPacks(); this.drawTopics(); this.drawReset(); this.drawSensitive(); this.drawLook(); this.drawSeen(); this.backup.draw(); }

  drawLook() {
    const chosen = globalThis.appearance?.choice ?? 'auto';
    for (const button of this.page.querySelectorAll('[data-look]')) button.setAttribute('aria-pressed', button.dataset.look === chosen);
  }

  /** How many cards will not come round again, and the way to bring them back. Then its Undo. */
  drawSeen() {
    const row = this.page.querySelector('.seen'), button = row.querySelector('button'), n = this.state.seen.size;
    row.querySelector('small').textContent = this.forgot ? 'They will come round again.' : n ? `${n} ${n === 1 ? 'card' : 'cards'}, not shown again` : 'None yet';
    button.textContent = this.forgot ? 'Undo' : 'Show again';
    button.dataset.do = this.forgot ? 'unforget' : 'forget';
    button.hidden = !this.forgot && !n;
  }

  /** One row a pack. With no packs the section is not there. */
  drawPacks() {
    const packs = this.on.packs?.() ?? [], ul = this.mix.querySelector('ul');
    this.mix.hidden = !packs.length;
    const rows = [...ul.querySelectorAll('[data-mix]')];
    if (rows.map((b) => b.dataset.mix).join() !== packs.map((p) => p.id).join()) {
      ul.innerHTML = packs.map((p) => `<li><button type="button" role="switch" data-mix="${esc(p.id)}">${packIcon(p.icon)}<span>${esc(p.name)}<small></small></span><em aria-hidden="true"></em><i aria-hidden="true"></i></button></li>`).join('');
    }
    ul.querySelectorAll('[data-mix]').forEach((button, i) => {
      button.setAttribute('aria-checked', packs[i].on);
      button.querySelector('small').textContent = cardsLine(packs[i]);
      button.querySelector('em').textContent = packs[i].on ? 'On' : 'Off';
    });
  }

  // Tiles stay in the page, so their place and height animate through CSS transitions.
  drawWalls() {
    const only = { th: this.lone('th').length > 0, tn: this.lone('tn').length > 0 };
    for (const tile of this.tiles) {
      const key = tile.dataset.pick, v = feed.value(this.state, key), off = only[key.slice(0, 2)] && v !== 'only';
      for (const x of Object.keys(NAME)) tile.classList.toggle(`v-${x}`, x === v);
      tile.classList.toggle('off', off);
      tile.classList.toggle('on', key === this.picked);
      tile.setAttribute('aria-expanded', key === this.picked);
      tile.setAttribute('aria-label', `${this.label(key)}, ${off && v !== 'never' ? 'not shown now' : NAME[v]}`);
      tile.lastElementChild.textContent = v !== 'normal' && (!off || v === 'never') ? NAME[v] : '';
    }
    this.lay();
    this.drawPanel();
  }

  /** Places every tile by its share of the next cards (D-104). Not while the tab is not shown. */
  lay() {
    const cards = this.on.cards();
    for (const group of ['th', 'tn']) {
      const box = this.page.querySelector(`.w-${group}`), width = box.clientWidth;
      if (!width) return;
      const ids = Object.keys(this.labels[WALL[group].list]), share = feed.shares(this.state, cards, group);
      for (const id of ids) this.share[`${group}:${id}`] = share[id] ?? 0;
      this.side[group] ??= columnsOf(ids, feed.shares(feed.emptyState(), cards, group));
      const only = this.lone(group).map((key) => key.slice(3)).filter((id) => ids.includes(id));
      const made = wall(ids, share, width, { ...WALL[group], side: this.side[group], only: ids.filter((id) => only.includes(id)) });
      box.style.height = `${made.height.toFixed(1)}px`;
      for (const tile of box.children) {
        const r = made.at[tile.dataset.pick.slice(3)];
        Object.assign(tile.style, { left: `${r.x.toFixed(1)}px`, top: `${r.y.toFixed(1)}px`, width: `${r.w.toFixed(1)}px`, height: `${r.h.toFixed(1)}px` });
        tile.classList.toggle('flat', r.h < 58 && r.w > 130);
      }
    }
  }

  /** The panel at the foot: the share of the picked tile, and its scale or the offer. */
  drawPanel() {
    const key = this.picked, on = !!key && !key.startsWith('tp:');
    this.foot.classList.toggle('on', on);
    this.foot.inert = !on;
    if (!on) { this.page.style.paddingBottom = ''; return; }
    const group = key.slice(0, 2), lone = this.lone(group), offer = lone.length > 0 && this.state.set[key] !== 'only';
    const id = offer ? `offer ${key} ${lone}` : `scale ${key}`;     // a scale stays put while its value changes
    if (this.foot.dataset.id !== id) {
      this.foot.dataset.id = id;
      this.foot.innerHTML = `<div class="tfh"><p><b>${esc(keyName(this.labels, key, true))}</b><small role="status"></small></p><button class="hb" type="button" data-pick="${key}" aria-label="Done">${ICON.x}</button></div>`;
      this.foot.append(offer ? this.offer(key, lone) : this.scale(key));
    }
    this.foot.querySelector('small').textContent = often(this.share[key] ?? 0);
    this.press(this.foot.lastElementChild, key);
    this.page.style.paddingBottom = `${this.foot.offsetHeight + 16}px`;     // the last tiles can be scrolled clear of it
  }

  scale(key) {
    const el = document.createElement('div');
    el.className = 'seg panel';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', keyName(this.labels, key, true));
    el.innerHTML = SCALE[key.slice(0, 2)].map((v) => `<button type="button" data-set="${v}">${NAME[v]}</button>`).join('');
    return el;
  }

  // Another tile is on Only: before this one can have a scale, that has to go. Or this one joins it.
  offer(key, lone) {
    const el = document.createElement('div'), group = key.slice(0, 2), many = lone.length > 1;
    el.className = 'ofr panel';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', keyName(this.labels, key, true));
    el.innerHTML = `<p>${many ? `Only ${lone.length} ${WALL[group].list} are shown now.` : `Only ${esc(this.label(lone[0]))} is shown now.`}</p>
      <div><button class="pill dk" type="button" data-lift="${group}">${many ? 'Show all again' : 'Remove Only'}</button><button class="pill" type="button" data-set="only">Add this one</button></div>`;
    return el;
  }

  press(panel, key) {
    if (!panel.classList.contains('seg')) return;
    const v = feed.value(this.state, key);
    for (const button of panel.children) button.setAttribute('aria-pressed', button.dataset.set === v);
  }

  drawTopics() {
    const noticed = feed.noticed(this.state);
    // A topic keeps its place while the tab is open, and the picked one stays whatever its value.
    this.order = this.order.filter((key) => noticed.includes(key) || key === this.picked);
    for (const key of noticed) if (!this.order.includes(key)) this.order.push(key);
    const rows = new Map([...this.list.children].map((li) => [li.dataset.key, li]));
    for (const [key, li] of rows) if (!this.order.includes(key)) li.remove();
    this.order.forEach((key, i) => {
      let li = rows.get(key);
      if (!li) {
        li = document.createElement('li');
        li.className = 'ln';
        li.dataset.key = key;
        li.innerHTML = `<button class="lb" type="button" data-pick="${esc(key)}"><span>${esc(this.label(key))}<small></small></span><em></em></button>`;
      }
      if (this.list.children[i] !== li) this.list.insertBefore(li, this.list.children[i] ?? null);
      const v = feed.value(this.state, key), head = li.firstElementChild, on = key === this.picked;
      head.setAttribute('aria-expanded', on);
      head.querySelector('small').textContent = feed.reason(this.state, key);
      const word = head.querySelector('em');
      word.textContent = NAME[v];
      word.className = `v-${v}`;
      let panel = li.querySelector('.seg');
      if (!on) { panel?.remove(); return; }
      if (!panel) { panel = this.scale(key); li.append(panel); }
      this.press(panel, key);
    });
    this.none.hidden = this.order.length > 0;
  }

  /** "Reset what it learned" when there is something to reset; after a reset, its Undo. */
  drawReset() {
    const keys = [...this.tiles.map((t) => t.dataset.pick), ...this.order];
    const learnt = keys.some((key) => ['more', 'less'].includes(feed.value(this.state, key))) || Object.values(this.state.set).includes('normal');
    const what = learnt ? 'reset' : this.before ? 'undo' : '';
    if (this.again.dataset.what === what) return;
    this.again.dataset.what = what;
    this.again.innerHTML = what === 'reset' ? `<button class="tx" type="button" data-do="reset">Reset what it learned</button>`
      : what === 'undo' ? `<p class="hint" role="status">Reset. <button class="tx" type="button" data-do="unreset">Undo</button></p>` : '';
  }

  drawSensitive() {
    const out = this.switches.filter((b) => this.state.set[`se:${b.dataset.se}`] === 'never').length;
    this.fold.setAttribute('aria-expanded', this.unfolded);
    this.fold.querySelector('small').textContent = out ? `${out} of ${this.switches.length} left out` : 'All shown';
    this.switches[0].closest('ul').hidden = !this.unfolded;
    for (const button of this.switches) {
      const shown = this.state.set[`se:${button.dataset.se}`] !== 'never';
      button.setAttribute('aria-checked', shown);
      button.querySelector('em').textContent = shown ? 'Shown' : 'Never';
    }
  }

  /** A change to what is set: a reset can then no longer be taken back. */
  change(how) { how(); this.before = null; this.render(); this.on.changed(); }

  click(e) {
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset, byKey = e.detail === 0;
    if (d.pick) this.pick(d.pick, byKey);
    else if (d.set) {
      this.set(button, d.set);
    } else if (d.lift) {
      this.change(() => { for (const key of this.lone(d.lift)) delete this.state.set[key]; });
      this.focusPanel();
    } else if (d.mix) {
      this.on.mix(d.mix, !this.state.mix.includes(d.mix));
      this.drawPacks();
    } else if (d.look) {
      globalThis.appearance?.choose(d.look);
      this.drawLook();
    } else if (d.se) {
      const key = `se:${d.se}`;
      this.change(() => feed.setValue(this.state, key, this.state.set[key] === 'never' ? 'normal' : 'never'));
    } else if (button === this.fold) {
      this.unfolded = !this.unfolded;
      this.drawSensitive();
    } else if (d.do === 'forget' || d.do === 'unforget') {
      if (d.do === 'forget') this.forgot = feed.forgetSeen(this.state);
      else { feed.undoForget(this.state, this.forgot); this.forgot = null; }
      this.on.seen();
      this.drawSeen();
    } else if (d.do === 'reset' || d.do === 'unreset') {
      if (d.do === 'reset') this.before = feed.reset(this.state);
      else { feed.undoReset(this.state, this.before); this.before = null; }
      this.picked = null;
      this.render();
      this.on.changed();
      this.again.querySelector('button')?.focus({ preventScroll: true });
    }
  }

  /** Opens what is under a tile or a topic, or shuts it. From a key, the focus goes into it. */
  pick(key, byKey) {
    this.picked = this.picked === key ? null : key;
    this.render();
    if (!this.picked) {
      if (byKey) this.page.querySelector(`[data-pick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (byKey) this.focusPanel();
    if (key.startsWith('tp:')) { this.reveal(this.page.querySelector('.ln .seg')); return; }
    // The tile's own place, not where it is on its way there, and clear of the panel.
    const tile = this.tiles.find((t) => t.dataset.pick === key), box = tile.parentElement.getBoundingClientRect();
    this.scrollPast(box.top + parseFloat(tile.style.top) + parseFloat(tile.style.height) + this.foot.offsetHeight);
  }

  focusPanel() {
    const panel = this.foot.classList.contains('on') ? this.foot.querySelector('.panel') : this.page.querySelector('.ln .seg');
    (panel?.querySelector('[aria-pressed=true]') ?? panel?.querySelector('button'))?.focus({ preventScroll: true });
  }

  /** Scrolls just far enough for `el` to be clear of the foot of the page (not scrollIntoView: it moves ancestors). */
  reveal(el) { this.scrollPast(el.getBoundingClientRect().bottom); }
  scrollPast(bottom) {
    const over = bottom - this.page.getBoundingClientRect().bottom + 12;
    if (over > 0) this.page.scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  // Escape shuts the panel of a tile, or what is under a topic, before it shuts the drawer
  // (app.js skips a key whose default was prevented).
  key(e) {
    if (e.key !== 'Escape' || !this.picked || !e.target.closest('.tf, .ln, .ti')) return;
    e.preventDefault();
    const key = this.picked;
    this.picked = null;
    this.render();
    this.page.querySelector(`[data-pick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
}
