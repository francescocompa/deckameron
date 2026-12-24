import { loadFeed, loadRead, keepReads, findHeld, held } from './data.js';
import { start } from './app.js';
import { deal } from './boot.js';
import * as store from './store.js';

/** The cards, however many tries it takes (D-069). The loading screen is up meanwhile. */
async function cardsAndLabels() {
  for (;;) {
    try { return await loadFeed(); } catch (error) {
      console.warn('The cards did not arrive', error);
      await new Promise((again) => window.noCards((clear) => { clear(); again(); }));
    }
  }
}

const { cards, labels } = await cardsAndLabels();
const state = store.read();
const offline = () => !navigator.onLine;
const found = findHeld();                                  // what earlier visits left on the device
if (offline()) await found;                                // the pile is dealt with it
const keep = () => keepReads(state.saved, labels.size);     // a saved card opens without a connection (D-069)
const root = document.getElementById('app');
await deal(root, (name) => start(root, {
  cards, labels, state, name,
  story: { offline, held: (card) => held.has(card.id) },
  persist: () => { store.write(state); keep(); },
  rest: { kept: store.readRest(), keep: (rest) => store.writeRest(rest) },
  loadRead: (card) => loadRead(card.id, labels.size),
}));
keep();
addEventListener('online', keep);

// The app is kept on the device and opens without a connection. A new version is fetched while the
// old one runs, and shows the next time the app is opened.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' }).then((registration) => {
    // An installed app can stay open for days without loading a page again.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => {}); });
  }).catch((error) => console.warn('The app could not be kept on this device', error));
}
