// Puts the pieces together: the feed's rules deal the pile, and what the reader does goes back to them.
import { Pile } from './pile.js';
import { Header } from './header.js';
import { Strip } from './strip.js';
import { SoftStop } from './stop.js';
import { Ending, ending } from './ending.js';
import { Drawer } from './drawer.js';
import { Saved } from './saved.js';
import { SavedRead } from './saved-read.js';
import { YourFeed, keyName } from './your-feed.js';
import { PacksTab } from './packs-tab.js';
import { packList, markOf } from './packs.js';
import { keyAction } from './keys.js';
import { Outbox } from './inbox.js';
import { Report } from './report.js';
import { foldSources } from './read.js';
import { BELOW } from './geometry.js';
import * as feed from './feed.js';

const TAIL = 10;          // cards this far down cannot be seen, so they can be dealt again
const REDEAL_AFTER = 400; // once the thrown card has gone

const ways = (state) => new Map(Object.entries(state.ratings).map(([id, rating]) => [Number(id), rating.way]));
const ALWAYS = { offline: () => false, held: () => true };

/**
 * `cards` is the whole library, packs included. `state` is what the reader has done so far and
 * `persist` keeps it.
 * `rest` keeps the soft stop's count: { kept, keep }. `deck` fixes the order of the pile, for tests
 * and captures.
 * `story` says what can be read: offline() and held(card), on the device. `name` is the loading
 * screen's, to travel into the header.
 */
export function start(root, { cards, labels, loadRead, state = feed.emptyState(), persist = () => {}, rest, deck, at = 0, story = ALWAYS, name, inbox }) {
  const canRead = (card) => !story.offline() || story.held(card);
  const before = new Map();     // card id → the rating a swipe replaced, for Undo
  if (state.dive && !labels.packs?.some((pack) => pack.id === state.dive)) state.dive = null;   // the pack is gone
  // Only unseen cards, so the pile comes to an end.
  const deal = (pool, after) => {
    const dealt = feed.order(state, pool, { after });
    return story.offline() ? feed.heldFirst(dealt, story.held) : dealt;
  };

  const shown = (card) => card && feed.shownTheme(state, card);
  let timer = 0;
  const redeal = (tail = TAIL) => {     // what was just learned reorders the part of the pile out of sight
    clearTimeout(timer);
    timer = setTimeout(() => {
      const from = pile.top() + tail;
      if (from >= pile.cards.length) return;
      const head = pile.cards.slice(0, from), kept = new Set(head.map((c) => c.id));
      pile.setTail(from, deal(cards.filter((c) => !kept.has(c.id)), shown(head.at(-1))));
    }, REDEAL_AFTER);
  };
  const see = (card) => { if (!state.seen.has(card.id)) { state.seen.add(card.id); persist(); } };

  let header = null, strip = null, end = null;      // the pile draws itself once before there is any of them
  const pile = new Pile(root, {
    cards: deck ? feed.pool(state, deck) : deal(cards),
    labels, loadRead, canRead, at,
    markOf: (card) => markOf(labels, state, card),
    themeOf: shown,
    rated: ways(state),
    saved: new Set(state.saved),
    on: {
      rate: (card, way) => { before.set(card.id, feed.rate(state, card, way)); state.seen.add(card.id); persist(); redeal(); },
      clear: (card) => { feed.clearRating(state, card.id); persist(); redeal(); },
      undo: (card) => { feed.restoreRating(state, card.id, before.get(card.id)); persist(); redeal(); },
      save: (card, on) => { feed.save(state, card.id, on); if (on) state.seen.add(card.id); persist(); },
      reasons: (card) => feed.reasons(state, card).map((key) => ({ key, label: keyName(labels, key, true) })),
      why: (card, key, on) => { feed.giveReason(state, card.id, key, on); persist(); redeal(); },
      open: (card) => { strip?.close(); see(card); },
      leave: see,
      pack: (card) => toPack(card.pk),
      frame: (o) => header?.fade(o),
      end: (shown, here) => end?.show(shown, here),
    },
  });

  /* The header, the drawer and what is in it. */
  const byId = new Map(cards.map((c) => [c.id, c]));
  const leave = () => { dive(null); pile.scr.focus({ preventScroll: true }); };
  header = new Header(pile.stage, { menu: () => drawer.open(), filters: () => strip.toggle(), leave }, state.dive ? null : name);   // under the cards (D-071)
  strip = new Strip(root, header, {
    labels, state,
    on: {
      remove: (key) => { delete state.set[key]; feedChanged(); },
      add: () => drawer.open('feed'),
    },
  });
  const filtersChanged = () => { header.count(feed.strong(state).length); strip.draw(); end?.refresh(); };
  filtersChanged();
  // A change in Your feed deals the pile again around the card on top, which stays if it still passes.
  const feedChanged = () => {
    persist();
    filtersChanged();
    clearTimeout(timer);
    const i = pile.top(), now = pile.cards[i], fits = (card) => feed.inPile(state, card) && feed.passes(state, card);
    const head = pile.cards.slice(0, i).filter(fits), stays = now && fits(now) ? [now] : [];
    const kept = new Set([...head, ...stays].map((c) => c.id));
    const tail = deal(cards.filter((c) => !kept.has(c.id)), shown(stays[0] ?? head.at(-1)));
    pile.replace([...head, ...stays, ...tail], head.length);
  };

  /* Packs. A switch changes what the feed is dealt from; a deep dive deals a pile of its own. */
  const packs = () => packList(labels, cards, state);
  const diving = () => packs().find((pack) => pack.diving) ?? null;
  const mix = (id, on) => { feed.setMix(state, id, on); feedChanged(); };
  let resume = null;                                   // the card of the feed that a dive put aside
  const dive = (id) => {
    if (id === state.dive) return;
    if (!state.dive) resume = pile.cards[pile.top()]?.id;
    state.dive = id;
    persist();
    clearTimeout(timer);
    let dealt = deal(cards);
    if (!id) dealt = [...dealt.filter((c) => c.id === resume), ...dealt.filter((c) => c.id !== resume)];
    header.dive(diving());
    end.refresh();
    pile.replace(dealt, 0);
  };

  /* The end of the feed. A button there takes itself away, so the focus goes to the cards. */
  const onward = (then) => () => { then(); pile.scr.focus({ preventScroll: true }); };
  end = new Ending(pile.stage, {
    write: () => ending(state, cards, diving()),
    on: {
      leave,
      clear: onward(() => { feed.clearFilters(state); feedChanged(); }),
      change: () => drawer.open('feed'),
      again: onward(() => { feed.startAgain(state, cards); persist(); clearTimeout(timer); pile.replace(deal(cards), 0); end.refresh(); }),
    },
  });
  header.dive(diving());
  pile.wake();
  const drawer = new Drawer(root, {
    tab: state.tab,
    behind: () => [pile.scr, pile.row.el],
    on: {
      open: () => { header.cover(true); saved.open(); },
      tab: (name) => {
        if (name === 'saved') saved.refresh();
        if (name === 'feed') yours.show();
        if (name === 'packs') packsTab.show(); else packsTab.hide();
        if (name !== (state.tab ?? 'feed')) { state.tab = name; persist(); }
      },
      close: () => { saved.close(); yours.close(); packsTab.hide(); header.cover(false); header.menu.focus({ preventScroll: true }); },
    },
  });
  const saved = new Saved(drawer.pages.saved, drawer.el, {
    labels,
    on: {
      ids: () => state.saved,
      card: (id) => byId.get(id),
      keep: (ids) => { state.saved = ids; persist(); pile.setSaved(ids); },
      read: (card, el) => (canRead(card) ? reader.open(card, el) : saved.missing()),
      emptied: () => drawer.current().focus({ preventScroll: true }),
    },
  });
  // A restore, or its Undo, changes what was rated and saved as well as the filters.
  const restored = () => { pile.setRated(ways(state)); pile.setSaved(state.saved); saved.open(); feedChanged(); };
  // Seen cards come back, or go again with Undo: the pile is dealt afresh from its first card.
  const seenChanged = () => { persist(); clearTimeout(timer); resume = null; pile.replace(deal(cards), 0); end.refresh(); };
  const yours = new YourFeed(drawer.pages.feed, { labels, state, on: { changed: feedChanged, cards: () => cards, packs, mix, restored, keep: persist, seen: seenChanged } });
  // What is sent waits on the device when it cannot go, and goes later (D-090).
  const outbox = new Outbox({ state, persist, url: inbox });
  foldSources(root);
  const report = new Report(root, { outbox, hides: () => Object.entries(state.set).some(([key, v]) => key.startsWith('se:') && v === 'never') });
  addEventListener('online', () => outbox.flush());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) outbox.flush(); });
  outbox.flush();
  const packsTab = new PacksTab(drawer.pages.packs, drawer.el, {
    state, outbox,
    on: { list: packs, mix, dive: (id) => { drawer.close(); dive(id); }, keep: persist },
  });
  // The row at the foot of a read: the card closes, then the drawer opens at its pack.
  const toPack = (id) => {
    pile.hide();
    setTimeout(() => { packsTab.at = id; drawer.open('packs'); }, pile.calm ? 0 : 280);
  };
  const reader = new SavedRead(root, {
    labels, loadRead,
    geometry: () => pile.g,
    on: {
      saved: (id) => !saved.off.has(id),
      toggle: (id) => saved.toggle(id),
      opened: () => { drawer.el.inert = true; },
      closed: (el) => { drawer.el.inert = false; saved.focus(el); },
      failed: () => saved.missing(),
    },
  });

  /* The soft stop waits for whatever is being read or dragged, and takes the strip away. */
  const stop = new SoftStop(root, {
    ...rest,
    wide: () => !!pile.g?.wide,
    busy: () => drawer.isOpen || reader.isOpen || pile.open !== null || !!pile.drag || !!pile.pull,
    on: {
      shown: () => { strip.close(); pile.scr.inert = pile.row.el.inert = true; },
      closed: (from) => {           // the focus goes back where it was, or to the cards
        pile.scr.inert = pile.row.el.inert = false;
        if (from !== document.body) from?.focus({ preventScroll: true });
        if (document.activeElement !== from || from === document.body) pile.scr.focus({ preventScroll: true });
      },
    },
  });

  /* Keys while the drawer is open. Nothing reaches the pile. */
  const drawerKey = (e) => {
    if (e.key === 'Escape') {
      if (saved.asking) saved.answer(false);
      else if (reader.isOpen) reader.close();
      else drawer.close();
    } else if (e.key === 'Enter' && reader.isOpen && !e.repeat && !e.target.closest?.('button, a')) reader.close();
    else return;
    e.preventDefault();
  };

  const actions = {
    next: () => pile.next(1),
    previous: () => pile.next(-1),
    like: () => pile.rate('yes'),
    dislike: () => pile.rate('no'),
    save: () => pile.save(),
    undo: () => pile.undo(),
    open: () => pile.show(pile.top()),
    close: () => pile.hide(),
  };
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;            // the drawer's tabs have used it
    if (report.isOpen) {                       // the sheet takes its own keys; this is for a lost focus
      if (e.key === 'Escape') { e.preventDefault(); report.cancel(); }
      return;
    }
    if (stop.isOpen) {                         // nothing reaches the pile; Esc is the other way on
      if (e.key === 'Escape') { e.preventDefault(); stop.close(); }
      return;
    }
    if (drawer.isOpen) { drawerKey(e); return; }
    if (e.key === 'Escape' && pile.open === null && strip.isOpen) { e.preventDefault(); strip.close(); return; }
    const action = keyAction(e, { open: pile.open !== null, inControl: !!e.target.closest?.('button, a') });
    if (!action) return;
    e.preventDefault();
    actions[action]();
  });
  // The connection comes and goes: what is out of sight is put in order again.
  // With no connection, what is on the device comes up right after the cards already drawn.
  addEventListener('offline', () => redeal(BELOW + 1));
  addEventListener('online', () => redeal());
  pile.scr.focus({ preventScroll: true });
  return { pile, state, header, strip, stop, end, drawer, saved, yours, packsTab, reader, report, outbox, filtersChanged, mix, dive };
}
