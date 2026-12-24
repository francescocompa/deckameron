// "Report a problem" at the end of a read, and its sheet (D-106, D-107). The line in the read
// becomes the answer. Until the read is opened again there is no second report on that card.
import { esc } from './card.js';
import { ICON } from './icons.js';
import { NOTE_MAX, REASONS } from './inbox.js';
import { infoButton, keepFocus, note, toggleNote } from './note.js';

const WHY = { fact: 'A fact is wrong', misleading: 'It is misleading', tags: 'Wrong theme or topic', source: 'A source does not work', hidden: 'It shows a subject I hid', other: 'Something else' };
/* How a report fared (app/inbox.js). */
const TOLD = {
  sent: 'Your report is sent. Thank you.',
  kept: 'Your report is kept here. It goes out when you are online.',
  later: 'Your report is kept here. It goes out later.',
  tomorrow: 'That is a lot for one day, thank you. It goes out tomorrow.',
};
const LATE = 3000;          // ms: with no answer by then it is, so far, kept here
const DETAIL = 'Add a detail, if you like';
const KEYBOARD = 80;        // a visual viewport this much shorter means a keyboard is up
const TICK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';

/** The foot of a read, after the licence line (app/read.js). */
export const reportLine = (card) => `<div class="rp" data-id="${card.id}" data-name="${esc(card.ctx)}"><button class="rpl" type="button">Report a problem</button><div class="rps" role="status"></div></div>`;

/** The read has been opened again: the line is offered again. */
export function offerReport(el) {
  const box = el.querySelector('.rp');
  if (!box) return;
  const sources = el.querySelector('.sh');                  // shut again, like the line below them
  sources?.setAttribute('aria-expanded', 'false');
  if (sources) sources.nextElementSibling.hidden = true;
  box.turn = null;
  box.querySelector('.rpl').hidden = false;
  box.querySelector('.rps').textContent = '';
}

export class Report {
  /** `root` is the app, where the sheet lies over everything; `outbox` sends it (app/inbox.js). */
  constructor(root, { outbox, hides = () => false }) {
    Object.assign(this, { root, outbox, hides, now: null });
    root.addEventListener('click', (e) => {
      const link = e.target.closest('.rpl');
      if (link) this.open(link.closest('.rp'));
    });
    for (const type of ['resize', 'scroll']) window.visualViewport?.addEventListener(type, () => this.fit());
  }

  get isOpen() { return !!this.now; }

  open(box) {
    if (this.now) return;
    const sheet = document.createElement('div');
    sheet.className = 'ask rpa';
    sheet.innerHTML = `<div class="askb" role="dialog" aria-modal="true" aria-labelledby="rp-title" aria-describedby="rp-card">
      <div class="rpsc"><p><b><span id="rp-title">What is wrong?</span>${infoButton('rp-ip')}</b><span id="rp-card" hidden>${esc(box.dataset.name)}</span></p>
      ${note('Only the card, what you ticked and your words are sent.', 'rpk', 'rp-ip')}
      <div class="rpw" role="group" aria-labelledby="rp-title">${REASONS.filter((r) => r !== 'hidden' || this.hides()).map((r) => `<button type="button" role="checkbox" aria-checked="false" data-why="${r}"><span>${WHY[r]}</span>${TICK}</button>`).join('')}</div></div>
      <div class="rpm"><textarea rows="2" maxlength="${NOTE_MAX}" placeholder="${DETAIL}" aria-label="${DETAIL}"></textarea></div>
      <div class="rpb"><button class="pill" type="button" data-r="no">Cancel</button><button class="pill dk" type="button" data-r="send" disabled>Send</button></div></div>`;
    // Everything else waits. What was already out of reach is left as it was.
    const held = [...this.root.children].filter((child) => !child.inert);
    for (const child of held) child.inert = true;
    this.root.append(sheet);
    this.now = { sheet, box, held, why: new Set(), text: sheet.querySelector('textarea') };

    // What happens in here is for the sheet alone: a button that takes the sheet away must not be
    // read by the card under it as a tap, nor a typed letter as a key of the app.
    sheet.addEventListener('click', (e) => { e.stopPropagation(); this.click(e); });
    sheet.addEventListener('keydown', (e) => { e.stopPropagation(); this.key(e); });
    sheet.addEventListener('pointerdown', (e) => e.stopPropagation());
    keepFocus(sheet);
    sheet.addEventListener('input', () => this.ready());
    sheet.addEventListener('focusin', () => this.fit());
    sheet.addEventListener('focusout', () => setTimeout(() => this.fit(), 0));
    this.ready();
    sheet.querySelector('[role=checkbox]').focus({ preventScroll: true });
  }

  click(e) {
    const button = e.target.closest('button');
    if (!button) { if (e.target === this.now.sheet) this.cancel(); }
    else if (button.dataset.why) this.pick(button.dataset.why);
    else if (button.dataset.r === 'send') this.send();
    else if (button.dataset.r === 'info') this.about(button);
    else this.cancel();
  }

  /** The note on what is sent, at the head of the sheet. With little room the rows' box shows it. */
  about(button) {
    const note = toggleNote(button), box = this.now.sheet.querySelector('.rpsc');
    if (!note.hidden) box.scrollTop += Math.max(0, note.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom);
  }

  key(e) {
    if (e.key === 'Escape') { e.preventDefault(); this.cancel(); }
  }

  /** Ticks a reason, or takes its tick away: there can be several. */
  pick(why) {
    const { sheet, text } = this.now, chosen = this.now.why;
    if (!chosen.delete(why)) chosen.add(why);
    sheet.querySelector(`[data-why=${why}]`).setAttribute('aria-checked', chosen.has(why));
    text.placeholder = chosen.has('other') ? 'What is it?' : DETAIL;
    text.setAttribute('aria-label', text.placeholder);
    this.ready();
  }

  ready() {
    const { sheet, why, text } = this.now;
    sheet.querySelector('[data-r=send]').disabled = !why.size || (why.has('other') && !text.value.trim());
  }

  /** Takes the sheet away and gives the rest back. */
  close() {
    const now = this.now;
    if (!now) return null;
    this.now = null;
    now.sheet.remove();
    for (const child of now.held) child.inert = false;
    return now;
  }

  cancel() {
    this.close()?.box.querySelector('.rpl').focus({ preventScroll: true });
  }

  send() {
    const { box, why, text } = this.close();
    const link = box.querySelector('.rpl'), said = box.querySelector('.rps'), turn = box.turn = {};
    const say = (how) => { if (box.turn === turn) said.innerHTML = `<div class="told ${how}">${ICON[how === 'sent' ? 'sent' : 'kept']}<p>${TOLD[how]}</p></div>`; };
    link.hidden = true;
    box.closest('.rd')?.focus({ preventScroll: true });
    const late = setTimeout(say, LATE, 'kept');
    this.outbox.report(Number(box.dataset.id), [...why], text.value).then((how) => {
      clearTimeout(late);
      say(how);
    });
  }

  /** A phone does not resize the page for its keyboard: the sheet rises with the visual viewport. */
  fit() {
    const view = window.visualViewport;
    if (!this.now) return;
    const typing = document.activeElement === this.now.text;
    const under = typing && view ? Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)) : 0;
    this.keyboard(under > KEYBOARD ? under : 0);
  }

  /** `height` of what covers the foot of the screen. The rows scroll away above the field. */
  keyboard(height) {
    if (!this.now) return;
    const { sheet } = this.now;
    sheet.style.setProperty('--kb', `${height}px`);
    sheet.classList.toggle('kbd', height > 0);
    if (!height) return;
    // Only the rows' own box is scrolled (not scrollIntoView: it moves ancestors, the app among them).
    const box = sheet.querySelector('.rpsc'), row = sheet.querySelector('[aria-checked=true]');
    if (row) box.scrollTop += Math.max(0, row.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom);
  }
}
