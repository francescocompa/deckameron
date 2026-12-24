// From the loading screen to the cards (D-069). index.html draws the screen; here the cards are dealt
// from below while the name, the same element, travels to its place in the header.
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const NAME_TIME = 600, DEAL_TIME = 1100;    // the name's journey, and the whole moment
const FACE_TIME = 1000;                     // no cards wait longer than this for a face

/** The box of the words themselves: the header's name is as wide as the room it has. */
const words = (el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
};
const middle = (r) => [r.x + r.width / 2, r.y + r.height / 2];

/** Moves `name` from where its words stood, `from`, to where it lies now. */
function travel(name, from) {
  const to = words(name), box = name.getBoundingClientRect(), [x0, y0] = middle(from), [x1, y1] = middle(to);
  name.style.transformOrigin = `${(x1 - box.x).toFixed(1)}px ${(y1 - box.y).toFixed(1)}px`;
  name.style.transform = `translate(${(x0 - x1).toFixed(1)}px,${(y0 - y1).toFixed(1)}px) scale(${(from.width / to.width).toFixed(4)})`;
  return () => {
    name.style.transition = `transform ${NAME_TIME}ms cubic-bezier(.3, .9, .25, 1)`;
    name.style.transform = '';
  };
}

/**
 * `start(name)` builds the app on `root` and may put the loading screen's name in its header. If the
 * screen was never seen, or motion is reduced, the cards are simply there.
 */
export async function deal(root, start) {
  const layer = document.querySelector('.boot');
  if (!layer || getComputedStyle(layer).visibility !== 'visible' || CALM.matches) {
    layer?.remove();
    return start();
  }
  // The name is measured in its own face, if that comes in time.
  await Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, FACE_TIME))]);
  const name = layer.querySelector('.nm'), from = words(name);
  root.classList.add('booting');
  const app = start(name);
  const go = root.contains(name) ? travel(name, from) : null;    // in a deep dive the header has the pack's
  // Two frames, so the cards have been drawn below the screen before they set off.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.classList.replace('booting', 'dealing');
    layer.classList.add('dealt');
    go?.();
    setTimeout(() => {
      root.classList.remove('dealing');
      name.removeAttribute('style');
      layer.remove();
    }, DEAL_TIME);
  }));
  return app;
}
