/**
 * WebAudio synthesis. Zero audio files ship with this game (quality-bar s4).
 *
 * One AudioContext created lazily on the first user gesture (autoplay policy), one master
 * gain, one shared pre-rendered noise buffer. Nothing is decoded or allocated per shot beyond
 * the short-lived nodes WebAudio requires.
 */
const A4 = 440;
const SCALE = [0, 2, 4, 7, 9];   // major pentatonic - every clear lands consonant

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.noise = null;
    this.muted = localStorage.getItem('glungy.muted') === '1';
    this.musicOn = false;
    this._musicTimer = null;
    this._step = 0;
    this._root = 0;
    this._tempo = 108;
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.16;
    this.musicGain.connect(this.master);

    // one shared noise buffer, reused by every noisy voice
    const n = this.ctx.sampleRate * 1.0;
    this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('glungy.muted', this.muted ? '1' : '0');
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.03);
    }
    return this.muted;
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  // ------------------------------------------------------------ primitives

  _env(node, t, { a = 0.005, d = 0.12, peak = 0.5 } = {}) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    node.connect(g);
    g.connect(this.master);
    return g;
  }

  tone(freq, { type = 'sine', a = 0.005, d = 0.12, peak = 0.4, slideTo = null, at = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.now + at;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + a + d);
    this._env(o, t, { a, d, peak });
    o.start(t);
    o.stop(t + a + d + 0.02);
  }

  noiseBurst({ d = 0.12, peak = 0.3, hp = 400, lp = 6000, at = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.now + at;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const hi = this.ctx.createBiquadFilter();
    hi.type = 'highpass'; hi.frequency.value = hp;
    const lo = this.ctx.createBiquadFilter();
    lo.type = 'lowpass'; lo.frequency.value = lp;
    s.connect(hi); hi.connect(lo);
    this._env(lo, t, { a: 0.004, d, peak });
    s.start(t);
    s.stop(t + d + 0.05);
  }

  static note(semitone) { return A4 * Math.pow(2, semitone / 12); }

  // ------------------------------------------------------------ voices

  move(lane) { this.tone(520 + lane * 40, { type: 'triangle', d: 0.05, peak: 0.16 }); }

  catchGlung(depth) {
    this.tone(180 + depth * 34, { type: 'sine', d: 0.13, peak: 0.42, slideTo: 120 + depth * 30 });
    this.noiseBurst({ d: 0.05, peak: 0.10, hp: 900, lp: 3200 });
  }

  drop() { this.tone(340, { type: 'triangle', d: 0.14, peak: 0.3, slideTo: 150 }); }

  blocked() {
    this.tone(110, { type: 'square', d: 0.1, peak: 0.22, slideTo: 78 });
    this.noiseBurst({ d: 0.09, peak: 0.16, hp: 120, lp: 900 });
  }

  /** Clear arpeggio - the root climbs one scale step per cascade level, so audio teaches it. */
  clear(cascade, size, diagonal) {
    const base = -4 + SCALE[Math.min(cascade - 1, SCALE.length - 1)];
    const n = Math.min(size, 5);
    for (let i = 0; i < n; i++) {
      this.tone(Audio.note(base + SCALE[i % SCALE.length] + 12), {
        type: 'triangle', d: 0.20, peak: 0.30, at: i * 0.045,
      });
    }
    if (diagonal || size >= 4) {
      this.tone(Audio.note(base + 24), { type: 'sine', d: 0.42, peak: 0.20, at: 0.06 });
      this.noiseBurst({ d: 0.30, peak: 0.07, hp: 4000, lp: 14000, at: 0.05 });
    }
  }

  chunkShatter() { this.noiseBurst({ d: 0.19, peak: 0.28, hp: 1600, lp: 9000 }); }

  charge() {
    this.tone(300, { type: 'sawtooth', d: 0.26, peak: 0.22, slideTo: 1500 });
  }

  mend() {
    this.tone(Audio.note(4), { type: 'sine', d: 0.26, peak: 0.28 });
    this.tone(Audio.note(11), { type: 'sine', d: 0.34, peak: 0.24, at: 0.10 });
  }

  fumble() {
    this.tone(260, { type: 'sawtooth', d: 0.34, peak: 0.30, slideTo: 70 });
    this.noiseBurst({ d: 0.24, peak: 0.24, hp: 200, lp: 2400 });
  }

  streak() {
    [0, 4, 7].forEach((s, i) => this.tone(Audio.note(12 + s), { type: 'square', d: 0.12, peak: 0.16, at: i * 0.05 }));
  }

  fanfare(up = true) {
    const seq = up ? [0, 4, 7] : [7, 4, 0];
    seq.forEach((s, i) => this.tone(Audio.note(s + 12), { type: 'triangle', d: 0.22, peak: 0.30, at: i * 0.09 }));
  }

  victory() {
    [0, 4, 7, 12, 16, 19].forEach((s, i) =>
      this.tone(Audio.note(s + 12), { type: 'triangle', d: 0.40, peak: 0.30, at: i * 0.12 }));
  }

  gameOver() {
    this.tone(300, { type: 'sawtooth', d: 1.1, peak: 0.30, slideTo: 48 });
    this.tone(297, { type: 'sine', d: 1.2, peak: 0.20, slideTo: 44 });
  }

  uiTick() { this.tone(880, { type: 'square', d: 0.03, peak: 0.10 }); }
  uiConfirm() { this.tone(660, { type: 'triangle', d: 0.10, peak: 0.20, slideTo: 990 }); }

  // ------------------------------------------------------------ music bed

  startMusic(wave = 1) {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this._root = -12 + ((wave - 1) % 4) * 2;
    this._tempo = 108 + (wave - 1) * 2;
    const beat = () => {
      if (!this.musicOn) return;
      if (!this.muted) {
        const s = SCALE[this._step % SCALE.length];
        const oct = this._step % 8 < 4 ? 0 : 12;
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        const t = this.now;
        o.frequency.setValueAtTime(Audio.note(this._root + s + oct), t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        o.connect(g); g.connect(this.musicGain);
        o.start(t); o.stop(t + 0.5);
      }
      this._step++;
      this._musicTimer = setTimeout(beat, (60 / this._tempo) * 1000);
    };
    beat();
  }

  stopMusic() {
    this.musicOn = false;
    if (this._musicTimer) { clearTimeout(this._musicTimer); this._musicTimer = null; }
  }

  setWave(wave) {
    this._root = -12 + ((wave - 1) % 4) * 2;
    this._tempo = Math.min(150, 108 + (wave - 1) * 2);
  }
}
