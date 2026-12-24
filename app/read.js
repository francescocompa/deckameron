// The read under the gist: body, then the sources as their own list (D-036). A card from a pack in
// the feed ends with a row that names it (D-064).
import { esc } from './card.js';
import { ICON } from './icons.js';
import { packIcon } from './pack-pile.js';
import { reportLine } from './report.js';

/** "BBC News: birds use spikes" and "Bird control spike (Wikipedia)" become who and what. */
export function splitSource({ title, url }) {
  let m = title.match(/^(.*) \(([^)]+)\)$/);
  if (m) return [m[2], m[1]];
  m = title.match(/^([^:]{2,48}): (.+)$/);
  if (m) return [m[1], m[2][0].toUpperCase() + m[2].slice(1)];
  return [new URL(url).hostname.replace(/^www\./, ''), title];
}

/** The list of sources opens and shuts under its name, in any read inside `root`. */
export function foldSources(root) {
  root.addEventListener('click', (e) => {
    const button = e.target.closest('.sh');
    if (!button) return;
    const open = button.getAttribute('aria-expanded') !== 'true', list = button.nextElementSibling, read = button.closest('.rd');
    button.setAttribute('aria-expanded', open);
    list.hidden = !open;
    if (!open || !read) return;
    // Far enough for the list to be read, and never past its name (not scrollIntoView: it moves ancestors).
    const view = read.getBoundingClientRect(), over = list.getBoundingClientRect().bottom - view.bottom + 130;
    const room = button.getBoundingClientRect().top - view.top - 16;
    if (over > 0) read.scrollBy({ top: Math.min(over, room), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  });
}

export function readHTML({ body, src, wiki }, pack, card) {
  const paragraphs = body.split(/\n+/).map((x) => `<p>${esc(x)}</p>`).join('');
  const rows = src.map((s) => {
    const [who, what] = splitSource(s);
    return `<li><a href="${esc(s.url)}" target="_blank" rel="noopener"><b>${esc(who)}</b><span>${esc(what)}</span>${ICON.out}</a></li>`;
  }).join('');
  const credit = wiki ? `<p class="cr">Adapted from Wikipedia. This text is shared under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>` : '';
  const from = pack ? `<button class="pkr" type="button">${packIcon(pack.icon)}<span><b>${esc(pack.name)}</b><small>This card is from a pack</small></span>${ICON.go}</button>` : '';
  return `<div class="txt">${paragraphs}</div><div class="src"><button class="sh" type="button" aria-expanded="false">Sources<span>${src.length}</span>${ICON.go}</button><ul hidden>${rows}</ul>${credit}${card ? reportLine(card) : ''}${from}</div>`;
}
