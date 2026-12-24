// Numbers for motion: a damped spring and a few helpers. No page access.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => t * t * (3 - 2 * t);
/** A fixed value between -1 and 1 for a place in the pile. */
export const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  set(x) { this.x = x; this.v = 0; }
  /** Moves towards `to` with stiffness `k` and damping `ratio`. False once it has arrived. */
  step(to, k, ratio, dt, eps = 0.0006) {
    this.v += (k * (to - this.x) - 2 * Math.sqrt(k) * ratio * this.v) * dt;
    this.x += this.v * dt;
    if (Math.abs(to - this.x) < eps && Math.abs(this.v) < eps * 8) { this.x = to; this.v = 0; return false; }
    return true;
  }
}
