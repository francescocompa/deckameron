// The rules of the feed (D-005, D-006, D-040, D-043, D-049). No page and no storage here: every
// function takes the reader's state and the cards, so all of it can be tested.
//
// One value per theme, tone, topic and sensitivity label. What the reader sets beats what the
// swipes add up to. Keys are 'th:<id>', 'tn:<id>', 'tp:<id>' and 'se:<id>'.
// Card ids and topic ids come from the data; none is named here.

/** The learning numbers (D-053). */
export const LEARN = {
  step: 2,               // net likes that make More, net dislikes that make Less
  why: 2,                // a reason picked after a dislike adds this on top of the swipe
  // One swipe is worth the same on every card, however many topics it has: 1 for the theme,
  // 1 for the tone, 1 for the shown topic and 2 split between all the hidden ones.
  firstTopic: 1,         // the topic the card shows
  hiddenTopics: 2,
  soft: 4,               // net dislikes that make a soft block: rare, never gone
  weight: { more: 2, normal: 1, less: 0.5, soft: 0.1 },
  randomEvery: 5,        // one card in this many is drawn with no regard to taste
  lookAhead: 12,         // how far the order looks to keep two cards of one theme apart
};

const ALLOWED = { th: ['only', 'more', 'normal', 'less', 'never'], tn: ['only', 'more', 'normal', 'less', 'never'], tp: ['more', 'normal', 'less', 'never'], se: ['normal', 'never'] };
const kind = (key) => key.slice(0, 2);
/** Whether `to` is something the reader can set `key` to. */
export const allowed = (key, to) => !!ALLOWED[kind(key)]?.includes(to);

export const emptyState = () => ({
  set: {},               // key → what the reader set
  tally: {},             // key → [liked, disliked] points from swipes
  ratings: {},           // card id → { way, add: { key: points } }, so it can be taken back exactly
  seen: new Set(),       // card ids, since the last Start again
  before: new Set(),     // card ids seen only before it
  saved: [],             // card ids, newest first
  mix: [],               // ids of the packs mixed into the feed
  dive: null,            // the pack in the deep dive, if there is one
  backup: null,          // the day of the last backup made here, as 2026-12-31
});

/* ---------- packs ---------- */
// A card of a pack has `pk`, and `po` when the pack is the only place it lives (D-056, D-060, D-061).
export const inPile = (state, card) => (state.dive ? card.pk === state.dive : !card.po || state.mix.includes(card.pk));
/** The cards the pile is dealt from, before the filters: the feed's, or those of the dive. */
export const pool = (state, cards) => cards.filter((card) => inPile(state, card));
export function setMix(state, id, on) {
  state.mix = state.mix.filter((x) => x !== id);
  if (on) state.mix.push(id);
}

/* ---------- what each key is worth ---------- */
const EPSILON = 1e-9;    // shares such as a fifth do not add up exactly
const net = (state, key) => { const [up, down] = state.tally[key] ?? [0, 0]; return up - down; };
export const learned = (state, key) => (net(state, key) >= LEARN.step - EPSILON ? 'more' : net(state, key) <= EPSILON - LEARN.step ? 'less' : 'normal');
export const value = (state, key) => state.set[key] ?? learned(state, key);
export const softBlocked = (state, key) => state.set[key] === undefined && net(state, key) <= EPSILON - LEARN.soft;

export function setValue(state, key, to) {
  if (!allowed(key, to)) throw new Error(`"${to}" is not a value for ${key}`);
  if (to === 'normal' && learned(state, key) === 'normal') delete state.set[key];
  else state.set[key] = to;
}

/* ---------- swipes ---------- */
function count(state, key, way, points) {
  const t = state.tally[key] ?? [0, 0];
  const i = way === 'yes' ? 0 : 1;
  t[i] = t[i] + points > EPSILON ? t[i] + points : 0;
  if (t[0] || t[1]) state.tally[key] = t; else delete state.tally[key];
}

/** Takes a rating back, with any reason given for it. Returns it, for `restoreRating`. */
export function clearRating(state, id) {
  const rating = state.ratings[id];
  if (!rating) return null;
  for (const [key, points] of Object.entries(rating.add)) count(state, key, rating.way, -points);
  delete state.ratings[id];
  return rating;
}

export function restoreRating(state, id, rating) {
  clearRating(state, id);
  if (!rating) return;
  for (const [key, points] of Object.entries(rating.add)) count(state, key, rating.way, points);
  state.ratings[id] = rating;
}

/** A swipe or a rating button. Returns the rating the card had before, or null. */
export function rate(state, card, way) {
  const before = clearRating(state, card.id);
  const add = { [`th:${card.th[0]}`]: 1, [`tn:${card.tn}`]: 1 };
  const [first, ...hidden] = card.tp;
  if (first) add[`tp:${first}`] = LEARN.firstTopic;
  for (const topic of hidden) add[`tp:${topic}`] = LEARN.hiddenTopics / hidden.length;
  for (const [key, points] of Object.entries(add)) count(state, key, way, points);
  state.ratings[card.id] = { way, add };
  return before;
}

/**
 * The theme a card shows in the pile, by name and colour: the first of its themes that is on Only, or
 * else its main one (D-085). What a rating teaches still goes to the main theme.
 */
export const shownTheme = (state, card) => card.th.find((t) => state.set[`th:${t}`] === 'only') ?? card.th[0];

/** The three reasons offered after a dislike: first topic, the theme it shows, tone (D-037, D-085). */
export const reasons = (state, card) => [card.tp[0] && `tp:${card.tp[0]}`, `th:${shownTheme(state, card)}`, `tn:${card.tn}`].filter(Boolean);

/** A reason picked, or unpicked, for a disliked card. */
export function giveReason(state, id, key, on) {
  const rating = state.ratings[id];
  if (!rating || rating.way !== 'no') return;
  rating.why ??= [];
  if (rating.why.includes(key) === on) return;
  rating.why = on ? [...rating.why, key] : rating.why.filter((k) => k !== key);
  rating.add = { ...rating.add, [key]: Math.max(0, (rating.add[key] ?? 0) + (on ? LEARN.why : -LEARN.why)) };
  count(state, key, 'no', on ? LEARN.why : -LEARN.why);
}

/* ---------- filters ---------- */
const keysOf = (card) => [...card.th.map((t) => `th:${t}`), `tn:${card.tn}`, ...card.tp.map((t) => `tp:${t}`), ...card.se.map((s) => `se:${s}`)];

/** Never wins over everything. Onlys of one kind add up; themes and tones must both fit. */
export function passes(state, card) {
  const keys = keysOf(card);
  if (keys.some((key) => state.set[key] === 'never')) return false;
  for (const group of ['th', 'tn']) {
    const only = onlys(state, group);
    if (only.length && !only.some((key) => keys.includes(key))) return false;
  }
  return true;
}

/** The strong filters, Onlys first: what the strip lists and the header counts (D-043). */
export const strong = (state) => ['only', 'never'].flatMap((v) => Object.keys(state.set).filter((key) => state.set[key] === v));

/** The strong filters that Clear filters removes: a sensitive subject stays on Never (D-049). */
export const clearable = (state) => strong(state).filter((key) => kind(key) !== 'se');
export function clearFilters(state) { for (const key of clearable(state)) delete state.set[key]; }

/* ---------- what it learned ---------- */
/** Clears the swipe counts and every More and Less; Only and Never stay. Returns what Undo needs. */
export function reset(state) {
  const before = structuredClone({ set: state.set, tally: state.tally, ratings: state.ratings });
  for (const [key, v] of Object.entries(state.set)) if (v !== 'only' && v !== 'never') delete state.set[key];
  state.tally = {};
  for (const rating of Object.values(state.ratings)) { rating.add = {}; delete rating.why; }   // the buttons stay filled
  return before;
}
export function undoReset(state, before) { Object.assign(state, structuredClone(before)); }

/** Topics to list in Your feed: every one that is not at Normal, or that the reader set, Normal included. */
export const noticed = (state) => [...new Set([...Object.keys(state.tally), ...Object.keys(state.set)])].filter((key) => kind(key) === 'tp' && (state.set[key] !== undefined || learned(state, key) !== 'normal'));

/** The line under a topic: who decided. */
export function reason(state, key) {
  if (state.set[key] !== undefined) return 'Set by you';
  const cards = { yes: 0, no: 0 };
  for (const rating of Object.values(state.ratings)) if (rating.add[key]) cards[rating.way]++;
  const way = cards.yes >= cards.no ? 'yes' : 'no', n = cards[way];
  return n ? `${n} ${way === 'yes' ? 'like' : 'dislike'}${n > 1 ? 's' : ''}` : '';
}

/* ---------- order ---------- */
function factor(state, key) {
  const set = state.set[key];
  if (set !== undefined) return LEARN.weight[set] ?? 1;            // Only filters; it does not weigh (turns() evens them)
  return softBlocked(state, key) ? LEARN.weight.soft : LEARN.weight[learned(state, key)];
}

/** How likely a card is to come early. Topics count once: the strongest liked and the strongest disliked. */
export function weight(state, card) {
  const topics = card.tp.map((t) => factor(state, `tp:${t}`));
  return factor(state, `th:${card.th[0]}`) * factor(state, `tn:${card.tn}`) * Math.max(1, ...topics) * Math.min(1, ...topics);
}

function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const softCard = (state, card) => [`th:${card.th[0]}`, `tn:${card.tn}`, ...card.tp.map((t) => `tp:${t}`)].some((key) => softBlocked(state, key));

const onlys = (state, group) => Object.keys(state.set).filter((key) => kind(key) === group && state.set[key] === 'only');

// Several themes on Only are dealt their turns evenly, whatever each one holds, and so are several
// tones (D-105). Each gives what a card counts as there; themes come first.
const turns = (state) => [['th', (card) => shownTheme(state, card)], ['tn', (card) => card.tn]].filter(([group]) => onlys(state, group).length > 1).map(([, of]) => of);

// Taste decides most places; every LEARN.randomEvery-th is drawn evenly from what is left, soft-blocked
// subjects aside (D-053). When only those are left, taste places them: rare, never gone (D-005).
// With turns, a place goes first to a theme (and tone) on Only and then to a card of it, the same way.
// `shares` below says what comes of this: the two must change together.
function draw(state, pool, random) {
  const byTaste = pool.map((card) => ({ card, at: -Math.log(1 - random()) / weight(state, card) })).sort((a, b) => a.at - b.at).map((x) => x.card);
  const byChance = shuffle(pool.filter((card) => !softCard(state, card)), random);
  const kinds = turns(state), queues = new Map();
  const queue = (card) => {
    const ids = kinds.map((of) => of(card)), key = ids.join(' ');
    if (!queues.has(key)) queues.set(key, { ids, taste: [], chance: [], t: 0, c: 0, left: 0 });
    return queues.get(key);
  };
  for (const card of byTaste) { const q = queue(card); q.taste.push(card); q.left++; }
  for (const card of byChance) queue(card).chance.push(card);
  const dealt = kinds.map(() => new Map()), used = new Set(), out = [];
  while (out.length < pool.length) {
    let open = [...queues.values()].filter((q) => q.left);
    kinds.forEach((of, k) => {
      // Whose turn it is: of those with cards left, the one dealt least, a tie drawn at random.
      const ids = [...new Set(open.map((q) => q.ids[k]))], least = Math.min(...ids.map((id) => dealt[k].get(id) ?? 0));
      const next = ids.filter((id) => (dealt[k].get(id) ?? 0) === least), id = next[Math.floor(random() * next.length)];
      dealt[k].set(id, least + 1);
      open = open.filter((q) => q.ids[k] === id);
    });
    const q = open[0];
    while (used.has(q.taste[q.t])) q.t++;
    while (used.has(q.chance[q.c])) q.c++;
    const chance = out.length % LEARN.randomEvery === LEARN.randomEvery - 1;
    const card = (chance && q.chance[q.c]) || q.taste[q.t];
    used.add(card);
    q.left--;
    out.push(card);
  }
  return out;
}

const ENOUGH = 40;       // with fewer unseen cards than this, the shares are taken over all that pass

/**
 * The share of each theme (`group` 'th') or tone ('tn') in the cards that come next, from 0 to 1: the
 * chances of `draw` above, over the cards it would deal from. A tile's height shows it (D-104).
 */
export function shares(state, cards, group) {
  const fits = pool(state, cards).filter((card) => passes(state, card));
  const unseen = fits.filter((card) => !state.seen.has(card.id)), fresh = unseen.filter((card) => !state.before.has(card.id));
  const from = fresh.length >= ENOUGH ? fresh : unseen.length >= ENOUGH ? unseen : fits;
  const of = group === 'th' ? (card) => shownTheme(state, card) : (card) => card.tn;
  const out = {};
  const count = (list, mass, kinds) => {
    if (kinds.length) {                     // each one that has a turn takes an equal part
      const parts = new Map();
      for (const card of list) { const id = kinds[0](card); if (!parts.has(id)) parts.set(id, []); parts.get(id).push(card); }
      for (const part of parts.values()) count(part, mass / parts.size, kinds.slice(1));
      return;
    }
    const taste = list.map((card) => weight(state, card)), all = taste.reduce((sum, w) => sum + w, 0);
    const soft = list.map((card) => softCard(state, card)), open = soft.filter((x) => !x).length;
    const chance = open ? 1 / LEARN.randomEvery : 0;
    list.forEach((card, i) => { out[of(card)] = (out[of(card)] ?? 0) + mass * ((1 - chance) * taste[i] / all + (soft[i] ? 0 : chance / open)); });
  };
  if (from.length) count(from, 1, turns(state));
  return out;
}

/**
 * Moves cards so that two neighbours rarely show the same theme. `after` is the theme just before the
 * list, and `theme(card)` the one a card shows.
 */
export function spread(cards, after, theme = (card) => card.th[0]) {
  const out = [...cards];
  let last = after;
  for (let i = 0; i < out.length; i++) {
    if (theme(out[i]) === last) {
      const end = Math.min(out.length, i + LEARN.lookAhead);
      let j = i + 1;
      while (j < end && theme(out[j]) === last) j++;
      if (j < end) out.splice(i, 0, ...out.splice(j, 1));
    }
    last = theme(out[i]);
  }
  return out;
}

/**
 * The pile, in order: only cards of the feed (or of the dive) that pass the filters and have not been
 * seen, so it comes to an end.
 * After Start again, cards never seen still come first (D-044). `after` is the theme just before them.
 */
export function order(state, cards, { random = Math.random, after } = {}) {
  const left = pool(state, cards).filter((card) => passes(state, card) && !state.seen.has(card.id));
  const theme = (card) => shownTheme(state, card);
  const fresh = spread(draw(state, left.filter((card) => !state.before.has(card.id)), random), after, theme);
  const old = left.filter((card) => state.before.has(card.id));
  return fresh.concat(spread(draw(state, old, random), fresh.length ? theme(fresh.at(-1)) : after, theme));
}

/** While offline, the cards whose story is on the device come first (D-069). The order is otherwise kept. */
export const heldFirst = (cards, held) => [...cards.filter(held), ...cards.filter((card) => !held(card))];

/** Start again: what passes the filters can be dealt once more. What they hide stays seen. */
export function startAgain(state, cards) {
  for (const card of pool(state, cards)) {
    if (passes(state, card) && state.seen.delete(card.id)) state.before.add(card.id);
  }
}

/** Every card may come round again, whatever the filters. Gives back what undoForget needs. */
export function forgetSeen(state) {
  const back = [...state.seen];
  for (const id of back) { state.seen.delete(id); state.before.add(id); }
  return back;
}
export function undoForget(state, back) { for (const id of back) { state.before.delete(id); state.seen.add(id); } }

/* ---------- saved ---------- */
export function save(state, id, on) {
  state.saved = state.saved.filter((x) => x !== id);
  if (on) state.saved.unshift(id);
}
