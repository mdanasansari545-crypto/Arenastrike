/**
 * Audio - 100% procedural sound design with the Web Audio API.
 * No external assets: every weapon, hit, UI blip and the background track
 * is synthesized (noise bursts, filtered oscillators, envelopes).
 */
import { clamp } from './utils.js';

export const Audio = {
  ctx: null,
  master: null,
  sfx: null,
  music: null,
  noiseBuf: null,
  volumes: { master: 0.8, sfx: 0.9, music: 0.4 },
  voices: 0,
  maxVoices: 18,
  musicOn: false,
  musicTimer: null,
  musicStep: 0,
  nextNoteTime: 0,

  /** Must be called from a user gesture (browser autoplay policy). */
  init() {
    if (this.ctx) return true;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return false; }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volumes.master;
    this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = this.volumes.sfx;
    this.sfx.connect(this.master);
    this.music = this.ctx.createGain();
    this.music.gain.value = this.volumes.music;
    this.music.connect(this.master);

    // 1 second of white noise, reused by every impact sound.
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  },

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  setVolumes(v) {
    Object.assign(this.volumes, v);
    if (this.master) {
      this.master.gain.value = v.master;
      this.sfx.gain.value = v.sfx;
      this.music.gain.value = v.music;
    }
  },

  _out(pan) {
    if (pan !== undefined && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      p.connect(this.sfx);
      return p;
    }
    return this.sfx;
  }

  ,

  _noise(dur, { filterType = 'bandpass', freq = 1200, q = 1, vol = 1, pan, attack = 0.001, endFreq } = {}) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freq, t);
    if (endFreq) flt.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt).connect(g).connect(this._out(pan));
    src.start(t);
    src.stop(t + dur + 0.05);
  },

  _tone(type, f0, f1, dur, { vol = 0.5, pan, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this._out(pan));
    o.start(t);
    o.stop(t + dur + 0.05);
  },

  /** Main dispatcher. opts: { vol 0..1, pan -1..1 } */
  play(name, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.voices > this.maxVoices) return;
    const v = opts.vol === undefined ? 1 : opts.vol;
    const pan = opts.pan;
    this.voices++;
    setTimeout(() => this.voices--, 300);
    switch (name) {
      case 'pistol':
        this._noise(0.09, { freq: 1900, endFreq: 500, q: 0.8, vol: 0.5 * v, pan });
        this._tone('square', 260, 90, 0.06, { vol: 0.22 * v, pan });
        break;
      case 'rifle':
        this._noise(0.08, { freq: 1400, endFreq: 420, q: 0.7, vol: 0.45 * v, pan });
        this._tone('sawtooth', 200, 80, 0.05, { vol: 0.16 * v, pan });
        break;
      case 'shotgun':
        this._noise(0.22, { filterType: 'lowpass', freq: 1100, endFreq: 260, vol: 0.75 * v, pan });
        this._tone('sine', 110, 45, 0.18, { vol: 0.4 * v, pan });
        break;
      case 'sniper':
        this._noise(0.26, { filterType: 'lowpass', freq: 1600, endFreq: 200, vol: 0.7 * v, pan });
        this._tone('sawtooth', 170, 40, 0.22, { vol: 0.3 * v, pan });
        this._noise(0.18, { filterType: 'lowpass', freq: 700, endFreq: 150, vol: 0.3 * v, pan }); // tail
        break;
      case 'hitmark':
        this._tone('triangle', 1500, 950, 0.05, { vol: 0.3 * v, pan });
        break;
      case 'kill':
        this._tone('triangle', 660, 660, 0.07, { vol: 0.3 * v, pan });
        this._tone('triangle', 990, 990, 0.1, { vol: 0.3 * v, pan, delay: 0.08 });
        break;
      case 'hurt':
        this._tone('sine', 190, 70, 0.16, { vol: 0.5 * v });
        this._noise(0.12, { filterType: 'lowpass', freq: 500, vol: 0.4 * v });
        break;
      case 'death':
        this._tone('sawtooth', 300, 40, 0.55, { vol: 0.45 * v });
        this._noise(0.4, { filterType: 'lowpass', freq: 800, endFreq: 120, vol: 0.4 * v });
        break;
      case 'respawn':
        this._tone('triangle', 320, 940, 0.2, { vol: 0.3 * v });
        break;
      case 'reloadStart':
        this._noise(0.03, { filterType: 'highpass', freq: 2500, vol: 0.3 * v });
        this._noise(0.03, { filterType: 'highpass', freq: 2000, vol: 0.25 * v, pan });
        break;
      case 'reloadEnd':
        this._noise(0.03, { filterType: 'highpass', freq: 2200, vol: 0.35 * v });
        this._tone('square', 500, 300, 0.04, { vol: 0.15 * v });
        break;
      case 'empty':
        this._noise(0.025, { filterType: 'highpass', freq: 3000, vol: 0.25 * v });
        break;
      case 'wall':
        this._noise(0.05, { freq: 900, endFreq: 300, q: 2, vol: 0.2 * v, pan });
        break;
      case 'click':
        this._tone('triangle', 950, 700, 0.035, { vol: 0.18 * v });
        break;
      case 'hover':
        this._tone('triangle', 520, 520, 0.03, { vol: 0.07 * v });
        break;
      case 'beep':
        this._tone('sine', 880, 880, 0.08, { vol: 0.25 * v });
        break;
      case 'go':
        this._tone('sawtooth', 440, 440, 0.12, { vol: 0.3 * v });
        this._tone('sawtooth', 660, 660, 0.25, { vol: 0.3 * v, delay: 0.1 });
        this._tone('sawtooth', 880, 880, 0.3, { vol: 0.3 * v, delay: 0.2 });
        break;
      case 'join':
        this._tone('triangle', 500, 760, 0.12, { vol: 0.2 * v });
        break;
      default: break;
    }
  },

  /* ── generative background track: dark synth pulse + arp ── */

  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this._schedule(), 120);
  },

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  },

  _schedule() {
    if (!this.musicOn || !this.ctx) return;
    const stepDur = 60 / 104 / 2; // 104 BPM, 8th notes
    while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
      const t = this.nextNoteTime;
      const s = this.musicStep % 16;
      // Bass pulse (A minor)
      if (s % 4 === 0) this._mNote('sine', [110, 110, 87.3, 98][(this.musicStep >> 4) % 4], t, stepDur * 3.6, 0.5);
      // Kick
      if (s % 4 === 0) this._mKick(t);
      // Hat
      if (s % 2 === 1) this._mHat(t);
      // Arp lead (sparse, echoey)
      const arp = [220, 261.6, 329.6, 392, 329.6, 261.6, 246.9, 293.7];
      if (s % 2 === 0 && (this.musicStep % 3 !== 2)) {
        this._mNote('triangle', arp[(this.musicStep / 2 | 0) % 8] * 2, t, stepDur * 1.6, 0.1);
        this._mNote('triangle', arp[(this.musicStep / 2 | 0) % 8] * 2, t + stepDur, stepDur * 0.8, 0.04);
      }
      this.nextNoteTime += stepDur;
      this.musicStep++;
    }
  },

  _mNote(type, freq, t, dur, vol) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + dur + 0.05);
  },

  _mKick(t) {
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.2);
  },

  _mHat(t) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 2;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(f).connect(g).connect(this.music);
    src.start(t);
    src.stop(t + 0.08);
  },
};
