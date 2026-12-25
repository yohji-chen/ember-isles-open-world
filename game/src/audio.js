// Procedural WebAudio: a gentle pentatonic music loop, wind and waves,
// and short synthesized effects. No audio files, nothing to download.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.step = 0;
    this.nextNote = 0;
  }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.32;
    this.musicGain.connect(this.master);
    this.startAmbience();
    this.nextNote = this.ctx.currentTime + 0.2;
  }
  startAmbience() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 480;
    this.ambGain = ctx.createGain();
    this.ambGain.gain.value = 0.11;
    src.connect(filter).connect(this.ambGain).connect(this.master);
    src.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.045;
    lfo.connect(lfoGain).connect(this.ambGain.gain);
    lfo.start();
  }
  tone(freq, dur, type = 'sine', gain = 0.2, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  // A slow original melody in D major pentatonic over soft pad chords.
  updateMusic(night) {
    if (!this.ctx || this.muted) return;
    const scale = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99];
    const melody = [4, -1, 5, 4, 2, -1, 3, 4, -1, 2, 1, 2, 0, -1, -1, 2,
      4, -1, 5, 6, 5, 4, 3, -1, 2, 3, 4, -1, 2, -1, -1, -1];
    const chords = [[146.83, 220, 293.66], [98, 196, 246.94], [110, 220, 329.63], [123.47, 246.94, 369.99]];
    while (this.nextNote < this.ctx.currentTime + 0.4) {
      const when = Math.max(0, this.nextNote - this.ctx.currentTime);
      const idx = melody[this.step % melody.length];
      if (idx >= 0) {
        const f = scale[idx] * (night ? 0.5 : 1);
        this.tone(f, 1.15, 'triangle', 0.13, when);
        this.tone(f * 2, 0.7, 'sine', 0.035, when);
      }
      if (this.step % 8 === 0) {
        const chord = chords[Math.floor(this.step / 8) % chords.length];
        for (const f of chord) this.tone(f, 3.6, 'sine', 0.045, when);
      }
      this.step++;
      this.nextNote += 0.46;
    }
  }
  pickup() { this.tone(880, 0.16, 'sine', 0.16); this.tone(1318, 0.3, 'sine', 0.14, 0.08); }
  quest() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.16, i * 0.11)); }
  lantern() {
    this.tone(392, 1.4, 'sine', 0.2); this.tone(587, 1.4, 'sine', 0.13, 0.05);
    this.tone(784, 1.8, 'triangle', 0.12, 0.12);
  }
  // Combo steps rise in pitch so a three-hit string sounds like one.
  swing(step = 0) {
    const base = [620, 760, 940][step] || 620;
    this.tone(base, 0.14, 'sawtooth', 0.035, 0, base * 0.3);
    if (step === 2) this.tone(1560, 0.2, 'triangle', 0.05, 0.02, 520);
  }
  hit(step = 0) {
    const base = [180, 220, 300][step] || 180;
    this.tone(base, 0.18, 'square', 0.1, 0, base * 0.4);
    if (step === 2) this.tone(90, 0.3, 'sine', 0.16, 0, 45);
  }
  hurt() { this.tone(240, 0.3, 'sawtooth', 0.12, 0, 110); }
  alert() { this.tone(1180, 0.09, 'triangle', 0.07); this.tone(1560, 0.13, 'triangle', 0.07, 0.09); }
  splash() { this.tone(300, 0.35, 'sine', 0.08, 0, 90); }
  talk() { this.tone(660, 0.09, 'triangle', 0.08); this.tone(880, 0.12, 'triangle', 0.07, 0.07); }
  levelUp() { [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.15, i * 0.09)); }
  // Wind ring: a rising whoosh-chime as the lift catches you.
  ring() {
    this.tone(523, 0.5, 'sine', 0.14, 0, 1046);
    this.tone(784, 0.55, 'triangle', 0.12, 0.07, 1568);
    this.tone(300, 0.4, 'sawtooth', 0.025, 0, 900);
  }
  // Golden moth: each one caught sings a step higher than the last.
  moth(n = 0) {
    const base = 660 * Math.pow(2, Math.min(n, 8) / 12);
    this.tone(base, 0.35, 'sine', 0.15);
    this.tone(base * 1.5, 0.45, 'triangle', 0.12, 0.09);
  }
  eliteDown() {
    [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.16, i * 0.08));
    this.tone(98, 0.5, 'sine', 0.18, 0, 49);
  }
  gather() { this.tone(740, 0.18, 'triangle', 0.13); this.tone(1108, 0.26, 'sine', 0.11, 0.07); }
  craft() { [523, 659, 880].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.13, i * 0.08)); this.tone(220, 0.3, 'sine', 0.08, 0, 440); }
  nova() { this.tone(160, 0.55, 'sawtooth', 0.12, 0, 880); this.tone(80, 0.6, 'sine', 0.2, 0, 40); }
  spit() { this.tone(980, 0.16, 'square', 0.045, 0, 420); }
  dash() { this.tone(420, 0.22, 'sawtooth', 0.05, 0, 1250); }
  bossRoar() { this.tone(82, 0.9, 'sawtooth', 0.2, 0, 55); this.tone(123, 0.8, 'square', 0.1, 0.08, 73); }
  fishBite() { this.tone(1560, 0.1, 'triangle', 0.12); this.tone(1560, 0.1, 'triangle', 0.12, 0.14); }
  neigh() { this.tone(660, 0.32, 'triangle', 0.1, 0, 990); this.tone(880, 0.24, 'triangle', 0.08, 0.18, 587); }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }
}
