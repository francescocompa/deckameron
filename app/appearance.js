// Appearance (D-080): Auto follows the device, Light and Dark stay put. A plain script, not a module,
// so that index.html can run it before the first paint and nothing flashes. The choice is kept on the
// device and is not part of the backup.
(() => {
  const KEY = 'deckameron.look';
  const BAR = { light: '#eceded', dark: '#131416' };      // --bg in styles/tokens.css
  const device = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === 'light' || kept === 'dark') choice = kept;
  } catch { /* storage is blocked: Auto */ }

  const apply = () => {
    const look = choice === 'auto' ? (device.matches ? 'dark' : 'light') : choice;
    const root = document.documentElement;
    root.dataset.look = look;                // the styles go by this
    root.style.colorScheme = look;
    for (const meta of document.querySelectorAll('meta[name=theme-color]')) meta.content = BAR[look];
  };
  device.addEventListener('change', apply);
  apply();

  globalThis.appearance = {
    get choice() { return choice; },
    choose(to) {
      choice = to;
      try {
        if (to === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, to);
      } catch { /* kept for this visit only */ }
      apply();
    },
  };
})();
