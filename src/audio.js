// Ski World — the sound of the mountain.
//
// Everything here is synthesised in the Web Audio API: no sound files to
// download. Wind rises with speed and altitude, skis hiss and crunch on the
// snow, the village murmurs and rings its bells, the chairlift hums and
// clacks through its stations, and a slow alpine score follows the run —
// relaxed in the village, brighter and quicker when the skier is flying.
//
// The context is only created from a user gesture (dropping in) so browsers
// allow it; the mute choice is remembered on the device.

const STORAGE_KEY = 'skiworld.audio.v1';

const MASTER = 0.72;

function now(ctx) {
  return ctx.currentTime;
}

function ramp(param, value, time, duration = 0.2) {
  param.setTargetAtTime(value, time, Math.max(0.01, duration / 3));
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

export class MountainAudio {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === 'muted';
    } catch (err) {
      void err;
    }
    this.time = 0;
    this.bellTimer = 6 + Math.random() * 8;
    this.liftTimer = 0;
    this.surface = 'groomed';
    this.nextChord = 0;
    this.nextArp = 0;
    this.chordIndex = 0;
    this.arpStep = 0;
    this.musicMode = 'menu';
  }

  /* ------------------------------------------------------------------ setup */

  start() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.started = true;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 3;
    this.comp.attack.value = 0.006;
    this.comp.release.value = 0.25;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.4);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.26;
    this.reverb.connect(this.wet);
    this.wet.connect(this.master);

    this.fx = ctx.createGain();
    this.fx.gain.value = 0.9;
    this.fx.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.35;
    this.musicBus.connect(this.master);
    this.musicSend = ctx.createGain();
    this.musicSend.gain.value = 0.42;
    this.musicBus.connect(this.musicSend);
    this.musicSend.connect(this.reverb);

    this.ambience = ctx.createGain();
    this.ambience.gain.value = 1;
    this.ambience.connect(this.master);

    this.noise = this._noiseBuffer(2.5);
    this._buildWind();
    this._buildSki();
    this._buildVillage();
    this._buildLift();
    this._buildMusic();

    const t = now(ctx);
    this.nextChord = t + 0.3;
    this.nextArp = t + 1.2;
    this._setChord(0, t, true);
    this._schedule();
    if (ctx.state === 'suspended') ctx.resume();
  }

  _noiseBuffer(seconds) {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  _impulse(seconds) {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const env = Math.pow(1 - t, 2.6);
        data[i] = (Math.random() * 2 - 1) * env * (ch ? 0.9 : 1);
      }
    }
    return buffer;
  }

  _loopSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }

  _buildWind() {
    const ctx = this.ctx;
    this.wind = this._loopSource();
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.wind.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ambience);
    this.wind.start();

    this.whistle = this._loopSource();
    this.whistleFilter = ctx.createBiquadFilter();
    this.whistleFilter.type = 'bandpass';
    this.whistleFilter.frequency.value = 1900;
    this.whistleFilter.Q.value = 8;
    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0;
    this.whistle.connect(this.whistleFilter);
    this.whistleFilter.connect(this.whistleGain);
    this.whistleGain.connect(this.ambience);
    this.whistle.start();
  }

  _buildSki() {
    const ctx = this.ctx;
    this.ski = this._loopSource();
    this.skiFilter = ctx.createBiquadFilter();
    this.skiFilter.type = 'bandpass';
    this.skiFilter.frequency.value = 1600;
    this.skiFilter.Q.value = 0.8;
    this.skiGain = ctx.createGain();
    this.skiGain.gain.value = 0;
    this.ski.connect(this.skiFilter);
    this.skiFilter.connect(this.skiGain);
    this.skiGain.connect(this.fx);
    this.ski.start();

    // A dry, grainy layer under the hiss: the sound of snow under the base.
    this.snow = this._loopSource();
    this.snowFilter = ctx.createBiquadFilter();
    this.snowFilter.type = 'highpass';
    this.snowFilter.frequency.value = 2600;
    this.snowGain = ctx.createGain();
    this.snowGain.gain.value = 0;
    this.snow.connect(this.snowFilter);
    this.snowFilter.connect(this.snowGain);
    this.snowGain.connect(this.fx);
    this.snow.start();
  }

  _buildVillage() {
    const ctx = this.ctx;
    this.village = this._loopSource();
    this.villageFilter = ctx.createBiquadFilter();
    this.villageFilter.type = 'lowpass';
    this.villageFilter.frequency.value = 520;
    this.villageGain = ctx.createGain();
    this.villageGain.gain.value = 0;
    this.village.connect(this.villageFilter);
    this.villageFilter.connect(this.villageGain);
    this.villageGain.connect(this.ambience);
    this.village.start();
  }

  _buildLift() {
    const ctx = this.ctx;
    this.liftGain = ctx.createGain();
    this.liftGain.gain.value = 0;
    this.liftGain.connect(this.fx);

    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 190;
    this.humFilter.Q.value = 1.1;
    this.humFilter.connect(this.liftGain);

    this.hum = [];
    for (const [freq, type, gain] of [[48, 'sawtooth', 0.12], [73, 'triangle', 0.18], [146, 'sine', 0.04]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g);
      g.connect(this.humFilter);
      osc.start();
      this.hum.push(osc);
    }
    this.liftTimer = 1.1;
  }

  _buildMusic() {
    const ctx = this.ctx;
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 760;
    this.padFilter.Q.value = 0.4;
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0.26;
    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.musicBus);

    this.pad = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = 220;
      osc.detune.value = (i - 1.5) * 5;
      const g = ctx.createGain();
      g.gain.value = 0.16;
      osc.connect(g);
      g.connect(this.padFilter);
      osc.start();
      this.pad.push(osc);
    }
  }

  /* ------------------------------------------------------------------ music */

  _setChord(index, at, immediate = false) {
    const chords = [
      [220.0, 261.63, 329.63, 392.0], // A minor 7
      [174.61, 220.0, 261.63, 349.23], // F major 7
      [130.81, 164.81, 196.0, 246.94], // C major 7
      [196.0, 246.94, 293.66, 392.0], // G
    ];
    this.chord = chords[index % chords.length];
    this.chordIndex = index % chords.length;
    this.pad.forEach((osc, i) => {
      const target = this.chord[i];
      if (immediate) osc.frequency.setValueAtTime(target, at);
      else osc.frequency.setTargetAtTime(target, at, 1.6);
    });
  }

  _pluck(at, freq, vol, pan = 0) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) {
      p.pan.setValueAtTime(clamp(pan, -1, 1), at);
      g.connect(p);
      p.connect(this.musicBus);
      p.connect(this.musicSend);
    } else {
      g.connect(this.musicBus);
    }
    osc.connect(g);
    osc.start(at);
    osc.stop(at + 0.62);
  }

  _schedule() {
    if (!this.started || !this.ctx) return;
    const ctx = this.ctx;
    const t = now(ctx);
    if (this.nextChord < t + 0.1) {
      this._setChord(this.chordIndex + 1, Math.max(t, this.nextChord));
      this.nextChord = Math.max(t, this.nextChord) + 9;
    }
    if (this.nextArp < t + 0.15) {
      const speed = this.speed || 0;
      const interval = this.musicMode === 'menu'
        ? 0.85
        : (this.onLift ? 0.72 : (speed > 14 ? 0.34 : 0.5));
      const seq = [1, 2, 3, 1, 2, 0];
      const idx = seq[this.arpStep % seq.length];
      const freq = this.chord[3 - (idx % 3)] * (idx === 3 ? 2 : 1.5);
      this._pluck(Math.max(t, this.nextArp), freq, 0.038, Math.sin(this.arpStep * 0.7));
      this.arpStep++;
      this.nextArp = Math.max(t, this.nextArp) + interval;
    }
  }

  /* ----------------------------------------------------------------- effects */

  _burst(at, dur, vol, freq = 500, q = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(freq, at);
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.fx);
    g.connect(this.musicSend);
    const offset = Math.random() * Math.max(0, this.noise.duration - dur - 0.1);
    src.start(at, offset);
    src.stop(at + dur + 0.03);
  }

  _tone(at, freq, dur, vol, type = 'sine', endFreq = null) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(this.fx);
    g.connect(this.musicSend);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  _clatter(vol = 0.03, spread = 0.18, count = 5) {
    if (!this.started) return;
    const t = now(this.ctx);
    for (let i = 0; i < count; i++) {
      const at = t + Math.random() * spread;
      this._burst(at, 0.045 + Math.random() * 0.03, vol * (0.6 + Math.random() * 0.7), 380 + Math.random() * 260, 1.4);
    }
  }

  _bell() {
    if (!this.started) return;
    const t = now(this.ctx);
    this._tone(t, 660, 1.4, 0.018, 'sine');
    this._tone(t + 0.01, 1320, 1.1, 0.008, 'sine');
    this._tone(t + 0.02, 1980, 0.7, 0.004, 'sine');
  }

  event(name) {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = now(ctx);
    switch (name) {
      case 'board':
        this._clatter(0.05, 0.16, 6);
        this._tone(t + 0.02, 150, 0.12, 0.016, 'sine', 100);
        break;
      case 'unload':
        this._clatter(0.035, 0.14, 4);
        break;
      case 'crash':
        this._burst(t, 0.32, 0.16, 340, 0.8);
        this._burst(t + 0.03, 0.5, 0.1, 120, 0.7);
        this._tone(t, 90, 0.45, 0.05, 'sine', 45);
        break;
      case 'checkpoint':
        this._tone(t, 660, 0.35, 0.03, 'sine');
        this._tone(t + 0.12, 990, 0.45, 0.025, 'sine');
        break;
      case 'trick':
        this._tone(t, 880, 0.22, 0.025, 'triangle');
        this._tone(t + 0.08, 1100, 0.22, 0.02, 'triangle');
        this._tone(t + 0.16, 1320, 0.3, 0.018, 'triangle');
        break;
      case 'wipeout':
        this._tone(t, 220, 0.4, 0.03, 'triangle', 110);
        this._burst(t, 0.18, 0.025, 300, 1);
        break;
      case 'start':
        this._burst(t, 0.7, 0.06, 700, 0.5);
        this._tone(t + 0.1, 330, 0.6, 0.02, 'sine', 660);
        break;
      case 'click':
        this._tone(t, 1200, 0.06, 0.006, 'sine');
        break;
      default:
        break;
    }
  }

  /* ---------------------------------------------------------------- per frame */

  toggle() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORAGE_KEY, this.muted ? 'muted' : 'on');
    } catch (err) {
      void err;
    }
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER, now(this.ctx), 0.08);
    }
    return this.muted;
  }

  update(dt, { skier, mode = 'menu', onLift = false } = {}) {
    if (!this.started || !this.ctx) return;
    this.time += dt;
    const ctx = this.ctx;
    const t = now(ctx);

    const speed = skier ? skier.speedKmh / 3.6 : 0;
    const alt = skier ? skier.altitude : 1400;
    const grounded = skier ? skier.grounded : false;
    const crashed = skier ? skier.crashed : false;
    const lateral = skier ? Math.abs(skier.vLateral || 0) : 0;
    const brake = skier ? (skier.brakeAmt || 0) : 0;
    const surface = skier ? (skier.surface || 'groomed') : 'groomed';
    this.speed = speed;
    this.onLift = onLift;
    this.musicMode = mode;

    // Wind: always there, stronger with speed and height.
    const wind = mode === 'menu'
      ? 0.055
      : 0.04 + Math.min(1, speed / 24) * 0.15 + clamp((alt - 1400) / 800, 0, 1) * 0.04;
    ramp(this.windGain.gain, wind, t, 0.35);
    ramp(this.windFilter.frequency, 360 + Math.min(1, speed / 28) * 900 + alt * 0.05, t, 0.4);
    ramp(this.whistleGain.gain, mode === 'riding' ? Math.min(0.02, speed / 1600) : 0, t, 0.4);
    ramp(this.whistleFilter.frequency, 1700 + speed * 30, t, 0.4);

    // Skis: hiss on the snow and a crunch under the edge; silent in the air,
    // on the lift and after a crash.
    const carve = mode === 'riding' && grounded && !crashed && !onLift
      ? Math.min(0.16, speed / 15 * 0.1) + Math.min(0.05, lateral * 0.012) + brake * 0.035
      : 0;
    ramp(this.skiGain.gain, carve, t, 0.12);
    ramp(this.snowGain.gain, carve * 0.55, t, 0.12);
    const freq = surface === 'powder' ? 720
      : surface === 'ice' ? 2400
        : surface === 'slush' ? 980
          : 1700;
    ramp(this.skiFilter.frequency, freq + Math.min(900, speed * 22), t, 0.15);
    ramp(this.snowFilter.frequency, freq * 1.7, t, 0.15);

    // Village murmur and bells near the base.
    const villageX = 210;
    const villageZ = 1000;
    const dist = skier ? Math.hypot(skier.pos.x - villageX, skier.pos.z - villageZ) : 9999;
    const near = clamp(1 - dist / 300, 0, 1);
    ramp(this.villageGain.gain, near * 0.06, t, 0.5);
    this.bellTimer -= dt;
    if (this.bellTimer <= 0) {
      this.bellTimer = 8 + Math.random() * 14;
      if (near > 0.22) this._bell();
    }

    // The chairlift: hum while on it, and a sheave clack every second or so.
    ramp(this.liftGain.gain, onLift ? 0.045 : 0, t, 0.4);
    ramp(this.humFilter.frequency, onLift ? 210 : 160, t, 0.4);
    if (onLift) {
      this.liftTimer -= dt;
      if (this.liftTimer <= 0) {
        this.liftTimer = 0.95 + Math.random() * 0.5;
        this._burst(t, 0.04, 0.012, 300 + Math.random() * 200, 1.6);
      }
    }

    // The score: softer on the lift, fuller in the menu, brighter at speed.
    const music = mode === 'menu' ? 0.5 : (onLift ? 0.28 : 0.36);
    ramp(this.musicBus.gain, this.muted ? 0 : music, t, 0.5);
    ramp(this.padFilter.frequency, 640 + Math.min(1100, speed * 34) + (mode === 'menu' ? 160 : 0), t, 0.6);
    this._schedule();
  }
}
