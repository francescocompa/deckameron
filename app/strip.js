// The filter strip (D-043): the Only and Never filters as tags, each with a cross, and a plus that
// opens Your feed. It lists what is strong and nothing else, so it is a shortcut and not a second
// filter screen (D-006). It lives in the header: under the header on a phone, inside it on the Mac.
import { ICON } from './icons.js';
import { esc } from './card.js';
import { keyName } from './your-feed.js';
import * as feed from './feed.js';

export class Strip {
  /**
   * `root` is told when the strip is open, so the pile can step back. `header` is the one it lives in,
   * `state` the reader's own. `on`: remove(key), add().
   */
  constructor(root, header, { labels, state, on }) {
    Object.assign(this, { root, header, labels, state, on, isOpen: false });
    const el = this.el = document.createElement('div');
    el.className = 'strip';
    el.id = 'strip';
    el.hidden = true;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Active filters');
    header.filters.before(el);
    header.filters.setAttribute('aria-controls', 'strip');
    header.filters.setAttribute('aria-expanded', 'false');
    el.addEventListener('click', (e) => this.click(e));
    this.draw();
  }

  /** The words on a tag: what is shown only, or what is left out. */
  name(key, never) {
    if (!never) return keyName(this.labels, key, true);
    // A sensitive subject is not one of the lists the screens name things from.
    const id = key.slice(3), name = key.startsWith('se:') ? this.labels.sensitivity[id] ?? id : keyName(this.labels, key, true);
    // Topics are often names, so their capitals stay.
    return `No ${key.startsWith('tp:') ? name : name.toLowerCase()}`;
  }

  draw() {
    const keys = feed.strong(this.state);
    const tags = keys.map((key) => {
      const never = this.state.set[key] === 'never', name = this.name(key, never);
      const look = never ? 'no' : key.startsWith('th:') ? `col t-${key.slice(3)}` : 'yes';
      return `<button class="tag ${look}" type="button" data-rm="${esc(key)}" aria-label="Remove ${esc(name)}"><span>${esc(name)}</span>${ICON.x}</button>`;
    });
    this.el.innerHTML = `${tags.join('') || '<span class="none">Everything</span>'}<button class="tag add" type="button" aria-label="Add a filter">${ICON.plus}</button>`;
  }

  click(e) {
    const tag = e.target.closest('button');
    if (!tag) return;
    if (!tag.dataset.rm) { this.close(); this.on.add(); return; }
    const at = [...this.el.querySelectorAll('button')].indexOf(tag);
    this.on.remove(tag.dataset.rm);                 // the strip is drawn again
    // From the keyboard, the next tag takes the focus of the one that left.
    if (e.detail === 0) this.el.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }
  open() { this.set(true); this.el.scrollLeft = 0; }
  close() {
    if (!this.isOpen) return;
    const held = this.el.contains(document.activeElement);
    this.set(false);
    if (held) this.header.filters.focus({ preventScroll: true });
  }
  set(on) {
    this.isOpen = on;
    this.el.hidden = !on;
    this.root.classList.toggle('stripped', on);
    this.header.filters.setAttribute('aria-expanded', on);
  }
}
