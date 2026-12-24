// What a reader sends: a report on a card, or an idea for a pack (D-090, D-107, D-108). It waits on
// the device and goes out once, when there is a connection. Only the card, the reason and the words
// are sent. The lengths here are also the inbox's (inbox/handler.js). One device sends only so much a
// day, and after the inbox says no for now it waits an hour (D-134). No page access.

/** Where the inbox is. Empty until it is put online: everything then waits on the device. */
export const INBOX = 'https://deckameron-inbox.fcomfy.workers.dev';

export const REASONS = ['fact', 'misleading', 'tags', 'source', 'hidden', 'other'];
export const NOTE_MAX = 300;      // characters of a report's detail
export const IDEA_MAX = 80;       // characters of a pack idea
export const PER_DAY = { report: 10, idea: 3 };     // what one device sends in a day; the rest waits
export const REST = 60 * 60 * 1000;                  // ms of no tries after a 429 or a 5xx
const WAIT = 10000;               // ms: after this a send is given up and kept
const NEVER = [400, 413];         // answers that say this one can never be taken

/** The message as it is sent: these fields and no others. */
const body = (item) => (item.kind === 'idea'
  ? { words: item.words }
  : { card: item.card, reasons: item.reasons, ...(item.note ? { note: item.note } : {}) });
const same = (a, b) => a.kind === b.kind && a.words === b.words && a.card === b.card && String(a.reasons) === String(b.reasons) && a.note === b.note;

/** What the device kept, without anything that is not a message. */
export function readOutbox(kept) {
  if (!Array.isArray(kept)) return [];
  return kept.filter((item) => (item?.kind === 'idea' && typeof item.words === 'string')
    || (item?.kind === 'report' && Number.isInteger(item.card) && Array.isArray(item.reasons) && item.reasons.length > 0 && item.reasons.every((r) => REASONS.includes(r)) && typeof item.note === 'string'));
}

/** The day on the device's own clock, so that "tomorrow" is the reader's tomorrow. */
export const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** The count of what went out, as the device kept it, or nothing. */
export function readSends(kept) {
  const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
  return typeof kept?.day === 'string' ? { day: kept.day, report: count(kept.report), idea: count(kept.idea) } : undefined;
}

/**
 * The queue on the device: `state.outbox` waits, `state.sends` counts what went out today and
 * `state.after` is when the next try may be made.
 */
export class Outbox {
  constructor({ state, persist = () => {}, url = INBOX, fetcher = (...args) => fetch(...args), now = () => Date.now() }) {
    this.state = state;
    state.outbox ??= [];
    this.persist = persist;
    this.url = url.replace(/\/$/, '');
    this.fetcher = fetcher;
    this.now = now;
    this.going = null;                 // the send under way: there is only ever one
    this.listeners = new Set();
  }

  /** `fn` runs when a message has gone. Returns how to stop listening. */
  listen(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /**
   * Both answer 'sent', or why the message waits on the device: 'tomorrow' (today's share has gone),
   * 'later' (the inbox said no for now) or 'kept' (no connection).
   */
  report(card, reasons, note = '') {
    return this.add({ kind: 'report', card, reasons: REASONS.filter((r) => reasons.includes(r)), note: note.trim().slice(0, NOTE_MAX).trim() });
  }
  idea(words) { return this.add({ kind: 'idea', words }); }

  async add(item) {
    if (!this.state.outbox.some((other) => same(other, item))) {
      this.state.outbox = [...this.state.outbox, item];
      this.persist();
    }
    await this.flush();
    // It may have been added while an earlier send was ending.
    if (this.waits(item) && !this.stuck) await this.flush();
    return this.waits(item) ? this.why(item) : 'sent';
  }

  waits(item) { return this.state.outbox.some((other) => same(other, item)); }

  why(item) {
    const place = this.state.outbox.filter((other) => other.kind === item.kind).findIndex((other) => same(other, item));
    if (this.today()[item.kind] + place >= PER_DAY[item.kind]) return 'tomorrow';
    return this.resting() ? 'later' : 'kept';
  }

  /** What has gone out today. A new day starts from nothing. */
  today() {
    const day = dayOf(this.now());
    if (this.state.sends?.day !== day) this.state.sends = { day, report: 0, idea: 0 };
    return this.state.sends;
  }

  /** Within the hour after a no. A time further off than that is a clock that was moved. */
  resting() {
    const left = (this.state.after ?? 0) - this.now();
    return left > 0 && left <= REST;
  }

  /** Sends what waits, oldest first, until one does not get through or nothing more may go today. */
  flush() {
    this.going ??= this.send().finally(() => { this.going = null; });
    return this.going;
  }

  async send() {
    this.stuck = false;
    while (this.url && !this.resting()) {
      const sent = this.today();
      // A kind whose share has gone does not hold up the other.
      const item = this.state.outbox.find((one) => sent[one.kind] < PER_DAY[one.kind]);
      if (!item) break;
      let status;
      try {
        const res = await this.fetcher(`${this.url}/${item.kind}`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(item)),
          credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(WAIT),
        });
        status = res.status;
      } catch {
        status = 0;                    // no connection, or no answer in time
      }
      const gone = status >= 200 && status < 300;
      if (!gone && !NEVER.includes(status)) {
        if (status === 429 || status >= 500) { this.state.after = this.now() + REST; this.persist(); }
        break;
      }
      this.today()[item.kind]++;
      this.state.outbox = this.state.outbox.filter((other) => !same(other, item));
      this.persist();
      for (const fn of this.listeners) fn(item);
    }
    this.stuck = this.state.outbox.length > 0;
  }
}
