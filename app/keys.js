// What each key does. No page access.
/**
 * `open`: a card is open, so the arrows that scroll are left to its text.
 * `inControl`: a button or link has focus, so space and Enter belong to it.
 */
export function keyAction({ key, shiftKey, ctrlKey, metaKey, altKey, repeat }, { open = false, inControl = false } = {}) {
  if (ctrlKey || metaKey || altKey) return null;
  const once = (action) => (repeat ? null : action);     // a held key rates or saves one card, not a row of them
  if (key === 'ArrowLeft') return once('dislike');
  if (key === 'ArrowRight') return once('like');
  if (key === 's' || key === 'S') return once('save');
  if (key === 'z' || key === 'Z') return once('undo');
  if (key === 'Enter') return inControl ? null : once(open ? 'close' : 'open');
  if (open) return key === 'Escape' ? 'close' : null;
  if (key === 'ArrowDown' || key === 'j') return 'next';
  if (key === 'ArrowUp' || key === 'k') return 'previous';
  if (key === ' ' && !inControl) return shiftKey ? 'previous' : 'next';
  return null;
}
