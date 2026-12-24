// How long the app has been in front, and when the soft stop is due (D-045): after 20 minutes, then
// every 10, and a break of 10 minutes starts the count again. No page access, and the time is handed
// in, so a test can run an evening in a moment.
const MINUTE = 60000;
export const FIRST = 20 * MINUTE, AGAIN = 10 * MINUTE, BREAK = 10 * MINUTE;
const SLICE = 2000;       // the clock is read every second; more between two readings was a machine asleep

export class Rest {
  /** `kept` is what `keep()` gave last time: a reload is not a break. */
  constructor(now, kept) {
    this.fresh(now);
    this.front = false;            // was the app in front at the last reading
    if (kept && now - kept.seen < BREAK && now >= kept.seen) Object.assign(this, { spent: kept.spent, next: kept.next, seen: kept.seen });
  }

  fresh(now) { Object.assign(this, { spent: 0, next: FIRST, seen: now }); }

  /**
   * Reads the clock. `front` says whether the app is in front now; `paused` that the time since the
   * last reading does not count. True when that time was a break, so the count has started again.
   */
  read(now, front, paused = false) {
    const gap = now - this.seen, broke = gap >= BREAK;
    if (broke) this.fresh(now);
    else if (this.front && !paused) this.spent += Math.min(Math.max(0, gap), SLICE);
    if (this.front || front) this.seen = now;       // the last moment it was known to be in front
    this.front = front;
    return broke;
  }

  get due() { return this.spent >= this.next; }
  get minutes() { return Math.round(this.spent / MINUTE); }
  /** The stop has been shown: the next one is ten minutes of reading away. */
  shown() { this.next = this.spent + AGAIN; }
  keep() { return { spent: this.spent, next: this.next, seen: this.seen }; }
}
