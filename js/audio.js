/* ============================================================
   SUNSET CITY — procedural WebAudio sound engine
   No external assets: every sound is synthesised at runtime.
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  class AudioEngine {
    constructor(settings) {
      this.settings = settings || { master: 0.8, sfx: 0.8, music: 0.35 };
      this.ctx = null;
      this.ready = false;
      this.master = null;
      this.sfxBus = null;
      this.musicBus = null;
      this.noiseBuffer = null;

      this.engineOsc = null;
      this.engineFilter = null;
      this.engineGain = null;
      this.sirenOsc = null;
      this.sirenGain = null;
      this.rainSrc = null;
      this.rainGain = null;

      this.musicOn = false;
      this.musicStep = 0;
      this.nextNoteTime = 0;
      this.stepDur = 0.3;
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') { this.ctx.resume(); }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);

        this.sfxBus = this.ctx.createGain();
        this.sfxBus.connect(this.master);
        this.musicBus = this.ctx.createGain();
        this.musicBus.connect(this.master);

        this.noiseBuffer = this.makeNoise(2.0);
        this.ready = true;
        this.applyVolumes();

        this.buildEngine();
        this.buildSiren();
        this.buildRain();
        if (this.settings.music > 0.001) this.startMusic();
      } catch (e) {
        this.ready = false;
      }
    }

    makeNoise(seconds) {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * seconds);
      const buf = this.ctx.createBuffer(1, len, rate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return buf;
    }

    applyVolumes() {
      if (!this.ready) return;
      const s = this.settings;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(U.clamp(s.master, 0, 1), t, 0.05);
      this.sfxBus.gain.setTargetAtTime(U.clamp(s.sfx, 0, 1), t, 0.05);
      this.musicBus.gain.setTargetAtTime(U.clamp(s.music, 0, 1) * 0.42, t, 0.08);
      if (s.music > 0.001 && !this.musicOn) this.startMusic();
      if (s.music <= 0.001 && this.musicOn) this.stopMusic();
    }

    /* ---------------- persistent loops ---------------- */
    buildEngine() {
      const ctx = this.ctx;
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;

      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 380;
      this.engineFilter.Q.value = 4;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxBus);
      this.engineOsc.start();
    }

    buildSiren() {
      const ctx = this.ctx;
      this.sirenOsc = ctx.createOscillator();
      this.sirenOsc.type = 'square';
      this.sirenOsc.frequency.value = 760;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;

      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;

      this.sirenOsc.connect(filter);
      filter.connect(this.sirenGain);
      this.sirenGain.connect(this.sfxBus);
      this.sirenOsc.start();
    }

    buildRain() {
      const ctx = this.ctx;
      this.rainSrc = ctx.createBufferSource();
      this.rainSrc.buffer = this.noiseBuffer;
      this.rainSrc.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;

      this.rainSrc.connect(filter);
      filter.connect(this.rainGain);
      this.rainGain.connect(this.sfxBus);
      this.rainSrc.start();
    }

    /* ---------------- frame update ---------------- */
    update(dt, s) {
      if (!this.ready) return;
      const now = this.ctx.currentTime;
      const speed = U.clamp((s.speed || 0) / 420, 0, 1);

      // engine hum
      let eg = 0;
      if (s.inVehicle) {
        eg = 0.035 + speed * 0.055 + (s.throttle > 0 ? 0.012 : 0);
        if (s.boosting) eg += 0.03;
      }
      this.engineGain.gain.setTargetAtTime(eg, now, 0.08);
      this.engineOsc.frequency.setTargetAtTime(55 + speed * 150 + (s.throttle > 0 ? 22 : 0), now, 0.08);
      this.engineFilter.frequency.setTargetAtTime(300 + speed * 1100, now, 0.1);

      // police siren (volume follows proximity)
      const siren = U.clamp(s.siren || 0, 0, 1);
      this.sirenGain.gain.setTargetAtTime(siren * 0.05, now, 0.12);
      if (siren > 0.01) {
        const wail = Math.sin(now * 7.5) > 0 ? 690 : 960;
        this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.035);
      }

      // rain hiss
      const rain = U.clamp(s.rain || 0, 0, 1);
      this.rainGain.gain.setTargetAtTime(rain * 0.075, now, 0.4);

      // music scheduling
      if (this.musicOn && this.ctx.state === 'running') this.scheduleMusic();
    }

    /* ---------------- music ---------------- */
    startMusic() {
      if (!this.ready) return;
      this.musicOn = true;
      this.nextNoteTime = this.ctx.currentTime + 0.15;
    }
    stopMusic() {
      this.musicOn = false;
    }

    scheduleMusic() {
      const chords = [
        [110.00, 164.81, 220.00, 261.63], // Am
        [87.31, 130.81, 174.61, 220.00],  // F
        [130.81, 196.00, 261.63, 329.63], // C
        [98.00, 146.83, 196.00, 246.94]   // G
      ];
      // If the tab was suspended, don't try to replay minutes of missed notes.
      if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
        this.nextNoteTime = this.ctx.currentTime + 0.05;
      }
      while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
        const t = this.nextNoteTime;
        const step = this.musicStep % 32;
        const chord = chords[Math.floor(step / 8) % 4];
        if (step % 8 === 0) {
          // soft pad chord
          for (let i = 1; i < chord.length; i++) {
            this.note(chord[i], t, 2.1, 'triangle', 0.045, this.musicBus);
          }
        }
        if (step % 4 === 0) {
          this.note(chord[0] / 2, t, 0.42, 'square', 0.06, this.musicBus);
        }
        if (step % 2 === 0) {
          const n = chord[(step / 2) % chord.length] * 2;
          this.note(n, t, 0.16, 'triangle', 0.028, this.musicBus);
        }
        this.musicStep++;
        this.nextNoteTime += this.stepDur;
      }
    }

    note(freq, time, dur, type, vol, bus) {
      if (!this.ready) return;
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(g);
      g.connect(bus || this.sfxBus);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }

    /* ---------------- one-shot effects ---------------- */
    blip(freq, dur, type, vol, slideTo) {
      if (!this.ready) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol || 0.09, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(this.sfxBus);
      osc.start(t); osc.stop(t + dur + 0.02);
    }

    noise(dur, freq, vol, type) {
      if (!this.ready) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = type || 'lowpass';
      f.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.15, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.sfxBus);
      src.start(t); src.stop(t + dur + 0.02);
    }

    click() { this.blip(1100, 0.05, 'square', 0.045); }
    horn() {
      this.blip(392, 0.22, 'square', 0.06);
      this.blip(494, 0.22, 'square', 0.05);
    }
    pickup() {
      this.blip(880, 0.08, 'square', 0.07);
      setTimeout(() => this.blip(1320, 0.1, 'square', 0.07), 80);
    }
    cash() {
      this.blip(988, 0.07, 'square', 0.06);
      setTimeout(() => this.blip(1319, 0.12, 'square', 0.055), 70);
    }
    complete() {
      const seq = [523, 659, 784, 1047];
      seq.forEach((f, i) => setTimeout(() => this.blip(f, 0.16, 'square', 0.07), i * 95));
    }
    fail() {
      this.blip(340, 0.18, 'sawtooth', 0.06, 220);
      setTimeout(() => this.blip(190, 0.28, 'sawtooth', 0.06, 110), 160);
    }
    hit() {
      this.noise(0.12, 700, 0.12);
      this.blip(90, 0.16, 'sine', 0.12, 55);
    }
    crash(intensity) {
      const k = U.clamp(intensity || 1, 0.3, 2);
      this.noise(0.2 + 0.08 * k, 900, 0.1 + 0.07 * k);
      this.blip(70, 0.22, 'sine', 0.1 + 0.05 * k, 40);
    }
    explosion() {
      this.noise(0.75, 500, 0.38);
      this.blip(55, 0.8, 'sine', 0.25, 24);
      this.noise(0.4, 2000, 0.16, 'highpass');
    }
    thunder() {
      this.noise(1.2, 380, 0.22);
      this.blip(48, 1.3, 'sine', 0.12, 30);
    }
    nitro() {
      this.noise(0.35, 2400, 0.09, 'highpass');
    }
    arrest() {
      this.blip(760, 0.12, 'square', 0.07);
      setTimeout(() => this.blip(560, 0.12, 'square', 0.07), 120);
      setTimeout(() => this.blip(380, 0.3, 'square', 0.07), 240);
    }
    engineStart() {
      if (!this.ready) return;
      this.blip(90, 0.22, 'sawtooth', 0.07, 140);
    }
  }

  G.AudioEngine = AudioEngine;
})(window.GTA);
