// The backup (D-068): likes, saves and filters in one file, and a restore that adds it to what is on
// the device. No page here: every function takes the reader's state, so all of it can be tested.
import * as feed from './feed.js';

const FORMAT = 1;
// Everything a backup holds. The deep dive, the place in the pile and the drawer's tab stay behind.
const PARTS = ['set', 'tally', 'ratings', 'seen', 'before', 'saved', 'mix'];
const copy = (state) => structuredClone(Object.fromEntries(PARTS.map((part) => [part, state[part]])));

export const fileName = (date) => `deckameron-${date}.json`;

/** What goes in the file. `packs` are the ids of all the packs, so that a switch that is off counts too. */
export function makeBackup(state, packs, date) {
  const { mix, seen, before, ...kept } = copy(state);
  return { app: 'deckameron', format: FORMAT, date, ...kept, seen: [...seen], before: [...before],
    packs: Object.fromEntries([...new Set([...packs, ...mix])].map((id) => [id, mix.includes(id)])) };
}

const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const ids = (x) => Array.isArray(x) && x.every((id) => Number.isInteger(id) && id > 0);
const words = (x) => Array.isArray(x) && x.every((s) => typeof s === 'string');
const entries = (x, ok) => isMap(x) && Object.entries(x).every(([key, value]) => ok(key, value));
const points = (key, n) => /^(th|tn|tp|se):/.test(key) && Number.isFinite(n) && n >= 0;
const rating = (id, r) => /^\d+$/.test(id) && isMap(r) && (r.way === 'yes' || r.way === 'no') && entries(r.add, points) && (r.why === undefined || words(r.why));

/** The backup in `text`, or null if it is not one that can be read. */
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  const fine = isMap(data) && data.app === 'deckameron' && data.format === FORMAT && /^\d{4}-\d\d-\d\d$/.test(data.date)
    && entries(data.set, feed.allowed) && entries(data.ratings, rating) && ids(data.seen) && ids(data.saved)
    // A file made before there were packs has none of these.
    && (data.before === undefined || ids(data.before)) && (data.packs === undefined || entries(data.packs, (id, on) => typeof on === 'boolean'));
  return fine ? data : null;
}

/**
 * Adds a backup to what is on the device: saved and seen cards from both are kept, a card rated in
 * both counts once, and where both have a setting for the same thing the file wins. Returns how many
 * saved cards were new, whether anything changed at all, and `undo()`.
 */
export function restore(state, data) {
  const was = copy(state);
  Object.assign(state.set, data.set);
  for (const [id, r] of Object.entries(data.ratings)) {
    // restoreRating takes the old one back out of what was learned, so nothing counts twice.
    if (JSON.stringify(state.ratings[id]) !== JSON.stringify(r)) feed.restoreRating(state, id, structuredClone(r));
  }
  for (const id of data.seen) { state.seen.add(id); state.before.delete(id); }
  for (const id of data.before ?? []) if (!state.seen.has(id)) state.before.add(id);
  const saved = data.saved.filter((id) => !state.saved.includes(id));
  state.saved = [...state.saved, ...saved];
  for (const [id, on] of Object.entries(data.packs ?? {})) if (state.mix.includes(id) !== on) feed.setMix(state, id, on);
  const after = copy(state);
  return { saved: saved.length, changed: !same(was, after), undo: () => undo(state, was, after) };
}

const sorted = (x) => (x instanceof Set ? [...x].sort() : isMap(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** What the restore added goes; what was done since then stays. */
function undo(state, was, after) {
  for (const part of ['set', 'ratings']) {
    for (const key of new Set([...Object.keys(was[part]), ...Object.keys(after[part])])) {
      if (!same(state[part][key], after[part][key])) continue;            // changed since: leave it
      if (key in was[part]) state[part][key] = structuredClone(was[part][key]); else delete state[part][key];
    }
  }
  // What was learned follows the ratings.
  const now = sums(state.ratings), then = sums(was.ratings);
  state.tally = {};
  for (const key of new Set([...Object.keys(was.tally), ...Object.keys(now), ...Object.keys(then)])) {
    const t = [0, 1].map((i) => Math.max(0, (was.tally[key]?.[i] ?? 0) + ((now[key]?.[i] ?? 0) - (then[key]?.[i] ?? 0))));
    if (t[0] || t[1]) state.tally[key] = t;
  }
  const back = (list, a, w) => [...list.filter((x) => !(a.includes(x) && !w.includes(x))), ...w.filter((x) => !a.includes(x) && !list.includes(x))];
  for (const part of ['saved', 'mix']) state[part] = back(state[part], after[part], was[part]);
  for (const part of ['seen', 'before']) state[part] = new Set(back([...state[part]], [...after[part]], [...was[part]]));
}

function sums(ratings) {
  const out = {};
  for (const r of Object.values(ratings)) {
    for (const [key, n] of Object.entries(r.add)) (out[key] ??= [0, 0])[r.way === 'yes' ? 0 : 1] += n;
  }
  return out;
}
