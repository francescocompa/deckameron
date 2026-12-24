// What this device remembers: filters, what the swipes added up to, ratings, seen and saved, the
// pack switches, the deep dive, what waits to be sent and the day of the last backup.
import { emptyState } from './feed.js';
import { readOutbox, readSends } from './inbox.js';

export const KEY = 'deckameron.v1';
const box = () => { try { return globalThis.localStorage; } catch { return null; } };    // blocked storage throws on access
const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

export function read(storage = box()) {
  const state = emptyState();
  try {
    const kept = JSON.parse(storage.getItem(KEY));
    if (kept?.v !== 1) return state;
    for (const name of ['set', 'tally', 'ratings']) if (isMap(kept[name])) state[name] = kept[name];
    for (const name of ['seen', 'before']) if (Array.isArray(kept[name])) state[name] = new Set(kept[name]);
    if (Array.isArray(kept.saved)) state.saved = kept.saved;
    for (const name of ['mix']) if (Array.isArray(kept[name])) state[name] = kept[name].filter((x) => typeof x === 'string');
    if (kept.outbox) state.outbox = readOutbox(kept.outbox);
    const sends = readSends(kept.sends);
    if (sends) state.sends = sends;
    if (Number.isFinite(kept.after)) state.after = kept.after;
    if (typeof kept.dive === 'string') state.dive = kept.dive;
    if (typeof kept.tab === 'string') state.tab = kept.tab;     // the drawer's tab used last
    if (typeof kept.backup === 'string') state.backup = kept.backup;
  } catch (error) {
    console.warn('What was kept on this device could not be read', error);
  }
  return state;
}

/* The soft stop's clock is kept apart: it is written often, and it is not something to back up. */
export const REST_KEY = 'deckameron.rest';
export function readRest(storage = box()) {
  try {
    const kept = JSON.parse(storage.getItem(REST_KEY));
    return ['spent', 'next', 'seen'].every((name) => Number.isFinite(kept?.[name])) ? kept : undefined;
  } catch { return undefined; }
}
export function writeRest(rest, storage = box()) {
  try { storage.setItem(REST_KEY, JSON.stringify(rest)); } catch { /* the count then starts again on a reload */ }
}

export function write(state, storage = box()) {
  try {
    storage.setItem(KEY, JSON.stringify({ v: 1, ...state, seen: [...state.seen], before: [...state.before] }));
  } catch (error) {
    console.warn('Nothing could be kept on this device', error);
  }
}
