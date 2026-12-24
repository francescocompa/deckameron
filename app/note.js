// What a send carries and what happens to the address, behind a small button (D-135). The note opens
// in place: no layer, and nothing that was typed is touched.
import { ICON } from './icons.js';

export const ADDRESS = 'Your internet address is used briefly to stop spam, never saved.';

export const infoButton = (id) => `<button class="inf" type="button" data-r="info" aria-expanded="false" aria-controls="${id}" aria-label="What is sent">${ICON.info}</button>`;

/** `words` with the button after them, kept on one line with the last word. */
export function withButton(words, id) {
  const cut = words.lastIndexOf(' ') + 1;
  return `${words.slice(0, cut)}<span class="infw">${words.slice(cut)}${infoButton(id)}</span>`;
}

/** The shut note: `sent` says what is sent, and the address follows. */
export const note = (sent, cls, id) => `<p class="${cls}" id="${id}" hidden>${sent} ${ADDRESS}</p>`;

/** Opens the note of `button`, or shuts it, and returns it. */
export function toggleNote(button) {
  const open = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', open);
  const box = document.getElementById(button.getAttribute('aria-controls'));
  box.hidden = !open;
  return box;
}

/* A tap on the button must not take the focus from the field, or a phone's keyboard would shut. */
export const keepFocus = (root) => root.addEventListener('mousedown', (e) => { if (e.target.closest('.inf')) e.preventDefault(); });
