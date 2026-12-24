// Loads the shards written by tools/shard, and says which stories are on the device.
const base = new URL('../shards/', import.meta.url);
const READS = 'deckameron-reads';      // where the read files are kept; sw.js uses the same name

async function get(name, options) {
  const res = await fetch(new URL(name, base), options);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

/** Labels, and the gist and tags of every card. */
export async function loadFeed() {
  const manifest = await get('manifest.json');
  const parts = await Promise.all(manifest.shards.map((n) => get(`feed-${n}.json`)));
  return { labels: manifest, cards: parts.flat() };
}

const shardOf = (id, size) => Math.floor((id - 1) / size);
const readName = (n) => `read-${n}.json`;

/** Ids of the cards whose story can be opened without a connection. */
export const held = new Set();
const hold = (file) => { for (const id of Object.keys(file)) held.add(Number(id)); return file; };

const reads = new Map();
const PATIENCE = 10000;      // a story that has not come by then is not coming: say so, and ask again next time
/** The body and sources of one card. A whole shard is fetched and kept. */
export async function loadRead(id, size) {
  const n = shardOf(id, size);
  if (!reads.has(n)) reads.set(n, get(readName(n), { signal: AbortSignal.timeout(PATIENCE) }).then(hold).catch((error) => { reads.delete(n); throw error; }));
  const read = (await reads.get(n))[id];
  if (!read) { reads.delete(n); throw new Error(`card ${id} is not in ${readName(n)}`); }    // an old file: ask again next time
  return read;
}

/* ---------- what is kept on the device ---------- */
const disk = async () => { try { return await globalThis.caches?.open(READS); } catch { return undefined; } };
const stored = new Set();              // ids known to be in the cache, so it is not asked again
const fileIn = async (cache, url) => (await cache.match(url, { ignoreVary: true }))?.json().catch(() => undefined);
const note = (file) => { for (const id of Object.keys(hold(file))) stored.add(Number(id)); };

/** Finds what earlier visits left on the device. */
export async function findHeld() {
  const cache = await disk();
  if (!cache) return;
  for (const request of await cache.keys()) {
    const file = await fileIn(cache, request);
    if (file) note(file);
  }
}

const keeping = new Map();
/** A saved card keeps its full story on the device (D-069): the whole file that holds it. */
export function keepReads(ids, size) {
  const wanted = ids.filter((id) => !stored.has(id));
  return Promise.all([...new Set(wanted.map((id) => shardOf(id, size)))].map((n) => {
    if (!keeping.has(n)) keeping.set(n, keepFile(n, wanted.filter((id) => shardOf(id, size) === n)).finally(() => keeping.delete(n)));
    return keeping.get(n);
  }));
}

async function keepFile(n, wanted) {
  const cache = await disk();
  if (!cache) return;
  const url = new URL(readName(n), base).href;
  let file = await fileIn(cache, url);
  if (!file || wanted.some((id) => !file[id])) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) { await cache.put(url, res.clone()); file = await res.json(); }
    } catch { /* no connection, or no room: the next change tries again */ }
  }
  if (file) note(file);
}
