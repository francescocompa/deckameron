// The Backup row at the foot of Your feed (D-068), folded like Sensitive subjects. It opens to Save a
// backup and Restore, and says there how it went.
import { ICON } from './icons.js';
import { makeBackup, readBackup, restore, fileName } from './backup.js';

const today = () => { const d = new Date(), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** "12 December", from 2026-12-12. */
const day = (date) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }); };

/** Puts the file where the reader can keep it. False if they thought better of it. */
async function keepFile(file) {
  // On an iPhone's home screen a download does nothing: the share sheet takes the file instead.
  if (navigator.standalone && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (error) {
      if (error.name === 'AbortError') return false;
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return true;
}

export class BackupRow {
  /**
   * `section` is its place in the page. `packs` are the ids of the packs. `on`: changed() after the
   * reader's state has changed by a restore or its Undo, keep() after the date of a backup, and
   * reveal(element) scrolls to it.
   */
  constructor(section, { state, packs, on }) {
    // `added` and `file` belong to `undo`: what that restore said, and the text of its file.
    Object.assign(this, { section, state, packs, on, open: false, said: null, undo: null, added: '', file: '' });
    section.innerHTML = `<button class="fold" type="button" aria-expanded="false" aria-controls="yf-backup"><span><b>Backup</b><small></small></span>${ICON.go}</button>
      <div class="bko" id="yf-backup" hidden><p class="hint" aria-live="polite"></p><p class="hint new was" hidden></p>
        <div class="bkb"><button class="pill" type="button" data-bk="save">Save a backup</button><button class="pill" type="button" data-bk="load">Restore</button></div>
        <input type="file" accept=".json,application/json" hidden></div>`;
    this.fold = section.querySelector('.fold');
    this.text = section.querySelector('.hint');
    this.was = section.querySelector('.was');
    this.input = section.querySelector('input');
    this.input.addEventListener('change', () => this.load());
    section.addEventListener('click', (e) => this.click(e));
  }

  /** The drawer has shut. What a restore added can still be taken back, until the app is closed. */
  close() { this.said = this.undo ? { kind: 'done', words: this.added } : null; }

  draw() {
    const { backup } = this.state;
    this.fold.setAttribute('aria-expanded', this.open);
    this.fold.querySelector('small').textContent = backup ? `Last one: ${backup === today() ? 'today' : day(backup)}` : 'None yet';
    this.section.querySelector('.bko').hidden = !this.open;
    const said = this.said;
    this.text.className = `hint${said ? ' new' : ''}${said?.kind === 'bad' ? ' bad' : ''}`;
    this.text.textContent = said?.words ?? 'Likes, saves and filters, in one file.';
    // Undo stands after what the restore said. If something else has been said since, both show.
    const own = said?.kind === 'done' && said.words === this.added;
    this.was.hidden = own || !this.undo;
    this.was.textContent = this.was.hidden ? '' : this.added;
    if (this.undo) (own ? this.text : this.was).insertAdjacentHTML('beforeend', ' <button class="tx" type="button" data-bk="undo">Undo</button>');
  }

  say(kind, words) {
    this.said = { kind, words };
    this.open = true;
    this.draw();
    this.on.reveal(this.section);
  }

  async save() {
    const date = today(), name = fileName(date);
    const data = JSON.stringify(makeBackup(this.state, this.packs, date));
    if (!(await keepFile(new File([data], name, { type: 'application/json' })))) return;
    this.state.backup = date;
    this.on.keep();
    this.say('saved', `Backup made: ${name}. Keep it somewhere other than this device.`);
  }

  async load() {
    const file = this.input.files[0];
    this.input.value = '';                    // so the same file can be chosen again
    if (!file) return;
    const text = await file.text().catch(() => ''), data = readBackup(text);
    if (!data) return this.say('bad', 'That file is not a Deckameron backup. Nothing was changed.');
    const done = restore(this.state, data);
    const cards = done.saved ? `${done.saved} saved card${done.saved === 1 ? '' : 's'}, ` : '';
    const words = `Added from the backup of ${day(data.date)}: ${cards}your likes and your filters.`;
    // A file that adds nothing leaves the last Undo, and the same file again its message too.
    const again = !done.changed && this.undo && text === this.file;
    if (done.changed || !this.undo) Object.assign(this, { undo: done.undo, added: words, file: text });
    if (done.changed) this.on.changed();
    this.say('done', again ? this.added : words);
  }

  click(e) {
    const button = e.target.closest('button');
    if (!button) return;
    const what = button.dataset.bk;
    if (button === this.fold) { this.open = !this.open; this.draw(); if (this.open) this.on.reveal(this.section); }
    else if (what === 'save') this.save().catch((error) => console.warn('The backup could not be made', error));
    else if (what === 'load') this.input.click();
    else if (what === 'undo') {
      this.undo();
      this.undo = this.said = null;
      this.added = this.file = '';
      this.on.changed();
      this.draw();
      this.section.querySelector('[data-bk=load]').focus({ preventScroll: true });
    }
  }
}
