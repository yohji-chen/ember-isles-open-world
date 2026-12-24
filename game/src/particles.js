// CPU particle pool rendered as soft points: lantern embers, pickup
// sparkles, combat bursts, fireflies, rain and drifting petals.
import { Rng } from './random.js';

const MAX = 2600;
export class Particles {
  constructor() {
    this.items = [];
    this.data = new Float32Array(MAX * 8);
    this.rng = new Rng(777);
  }
  spawn(x, y, z, opts = {}) {
    if (this.items.length >= MAX) this.items.splice(0, 40);
    const spread = opts.spread ?? 1;
    this.items.push({
      x, y, z,
      vx: (opts.vx || 0) + this.rng.range(-spread, spread),
      vy: (opts.vy ?? 1.6) + this.rng.range(-spread * 0.4, spread * 0.4),
      vz: (opts.vz || 0) + this.rng.range(-spread, spread),
      life: 0, ttl: opts.ttl || this.rng.range(0.7, 1.6),
      size: opts.size || this.rng.range(0.5, 1.1),
      color: opts.color || [1, 0.72, 0.3],
      gravity: opts.gravity ?? -0.6,
      drag: opts.drag ?? 0.6,
    });
  }
  burst(x, y, z, color, n = 22, speed = 3.4) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const up = this.rng.range(0.5, 2.6);
      this.spawn(x, y, z, {
        vx: Math.cos(a) * speed * this.rng.range(0.3, 1),
        vz: Math.sin(a) * speed * this.rng.range(0.3, 1),
        vy: up, color, spread: 0.25, ttl: this.rng.range(0.6, 1.5),
        size: this.rng.range(0.55, 1.25), gravity: -2.4,
      });
    }
  }
  update(dt) {
    const alive = [];
    for (const p of this.items) {
      p.life += dt;
      if (p.life >= p.ttl) continue;
      p.vy += p.gravity * dt;
      const drag = Math.max(0, 1 - p.drag * dt);
      p.vx *= drag; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      alive.push(p);
    }
    this.items = alive;
  }
  fill() {
    let n = 0;
    for (const p of this.items) {
      if (n >= MAX) break;
      const t = p.life / p.ttl;
      const alpha = Math.sin(Math.min(1, t) * Math.PI) * 0.95;
      const o = n * 8;
      this.data[o] = p.x; this.data[o + 1] = p.y; this.data[o + 2] = p.z;
      this.data[o + 3] = p.color[0]; this.data[o + 4] = p.color[1]; this.data[o + 5] = p.color[2];
      this.data[o + 6] = alpha; this.data[o + 7] = p.size;
      n++;
    }
    return n;
  }
}
