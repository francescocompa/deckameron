// Runs `done` once, `ms` after the last start, unless stopped. For things that leave by themselves.
export class Expiry {
  constructor(ms, done) { this.ms = ms; this.done = done; this.id = 0; }
  start(ms = this.ms) { this.stop(); this.id = setTimeout(() => { this.id = 0; this.done(); }, ms); }
  stop() { clearTimeout(this.id); this.id = 0; }
}
