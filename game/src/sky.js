// Day/night cycle and weather: sun position, sky palette, fog and the
// rain that sweeps in over the island every few minutes.
import { clamp, lerp, hexColor, mixColor } from './math.js';

const STOPS = [
  { t: 0.00, zenith: '#16264d', horizon: '#31456e', fog: '#2c3d5e', sun: '#8fb4e8', sunI: 0.16, amb: '#54688f', stars: 1 },
  { t: 0.22, zenith: '#2c4a7c', horizon: '#e8956d', fog: '#c98d72', sun: '#ffb37a', sunI: 0.55, amb: '#7d84a0', stars: 0.25 },
  { t: 0.32, zenith: '#2f83cc', horizon: '#bfe2f2', fog: '#a9cfe2', sun: '#fff2d8', sunI: 1.05, amb: '#9db8c4', stars: 0 },
  { t: 0.55, zenith: '#1f74c2', horizon: '#c4e6f4', fog: '#a5cde4', sun: '#ffffff', sunI: 1.18, amb: '#a8c2cc', stars: 0 },
  { t: 0.72, zenith: '#2c5fa8', horizon: '#f4c98d', fog: '#b9c3d4', sun: '#ffcf96', sunI: 0.85, amb: '#93a3b4', stars: 0 },
  { t: 0.80, zenith: '#2a3f7e', horizon: '#f08a5c', fog: '#8d86a8', sun: '#ff9a5c', sunI: 0.42, amb: '#6d7694', stars: 0.35 },
  { t: 0.88, zenith: '#1a2c54', horizon: '#4a4a72', fog: '#39466a', sun: '#a8c0e8', sunI: 0.18, amb: '#576b92', stars: 0.9 },
  { t: 1.00, zenith: '#16264d', horizon: '#31456e', fog: '#2c3d5e', sun: '#8fb4e8', sunI: 0.16, amb: '#54688f', stars: 1 },
].map((s) => ({
  ...s,
  zenith: hexColor(s.zenith), horizon: hexColor(s.horizon), fog: hexColor(s.fog),
  sun: hexColor(s.sun), amb: hexColor(s.amb),
}));

export class Sky {
  constructor() {
    this.time = 0.36;          // fraction of a day; starts mid-morning
    this.dayLength = 420;      // seconds per full cycle
    this.weather = 0;          // 0 clear .. 1 storm
    this.weatherTarget = 0;
    this.weatherTimer = 70;
  }
  update(dt) {
    this.time = (this.time + dt / this.dayLength) % 1;
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 55 + Math.random() * 80;
      this.weatherTarget = Math.random() < 0.34 ? 0.55 + Math.random() * 0.45 : 0;
    }
    this.weather += clamp(this.weatherTarget - this.weather, -dt * 0.05, dt * 0.05);
  }
  get isNight() { return this.time < 0.24 || this.time > 0.83; }
  clockLabel() {
    const mins = Math.floor(this.time * 24 * 60);
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  sunDirection() {
    const a = (this.time - 0.25) * Math.PI * 2;
    const elev = Math.sin(a);
    const dir = [Math.cos(a) * 0.72, Math.max(elev, -0.32), 0.45];
    const len = Math.hypot(...dir);
    return dir.map((v) => v / len);
  }
  palette() {
    let i = 0;
    while (i < STOPS.length - 2 && STOPS[i + 1].t < this.time) i++;
    const a = STOPS[i], b = STOPS[i + 1];
    const t = clamp((this.time - a.t) / (b.t - a.t), 0, 1);
    const w = this.weather;
    const grey = hexColor('#8fa3ad');
    const mixW = (c) => mixColor(c, grey, w * 0.55);
    const sunI = lerp(a.sunI, b.sunI, t) * (1 - w * 0.55);
    return {
      zenith: mixW(mixColor(a.zenith, b.zenith, t)),
      horizon: mixW(mixColor(a.horizon, b.horizon, t)),
      fog: mixW(mixColor(a.fog, b.fog, t)),
      sun: mixColor(a.sun, b.sun, t).map((v) => v * sunI),
      sunGlow: mixColor(a.sun, b.sun, t).map((v) => v * (1 - w * 0.8)),
      ambient: mixW(mixColor(a.amb, b.amb, t)).map((v) => v * 0.46),
      stars: lerp(a.stars, b.stars, t) * (1 - w),
      fogNear: lerp(170, 46, w),
      fogFar: lerp(620, 190, w),
    };
  }
}
