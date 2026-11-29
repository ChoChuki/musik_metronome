(() => {
  'use strict';
  const R = typeof module !== 'undefined' && module.exports ? require('./rhythm.js') : window.MusikRhythm;
  const TAU = Math.PI * 2;
  function makeClick(rate, sound, voice) {
    const pitch = voice === 'accent' ? 1.33 : voice === 'sub' ? 0.88 : 1;
    const level = voice === 'accent' ? 0.93 : voice === 'sub' ? 0.35 : 0.68;
    const duration = sound === 'bell' ? 0.075 : sound === 'wood' ? 0.05 : 0.035;
    const samples = new Float32Array(Math.ceil(rate * duration));
    let seed = 7341;
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate, phase = TAU * pitch * t;
      let value;
      if (sound === 'wood') {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const attack = (seed / 2147483648 - 1) * 0.18 * Math.exp(-t * 430);
        value = (Math.sin(phase * 810) * 0.68 + Math.sin(phase * 1493) * 0.24) * Math.exp(-t * 108) + attack;
      } else if (sound === 'bell') {
        value = Math.sin(phase * 683) * 0.55 * Math.exp(-t * 64)
          + Math.sin(phase * 1449) * 0.29 * Math.exp(-t * 91) + Math.sin(phase * 2077) * 0.15 * Math.exp(-t * 133);
      } else {
        value = (Math.sin(phase * 1175) * 0.84 + Math.sin(phase * 2350) * 0.12) * Math.exp(-t * 142);
      }
      const edge = Math.min(1, t / 0.0007, (samples.length - 1 - i) / (rate * 0.004));
      samples[i] = value * edge * level;
    }
    return samples;
  }

  class Player {
    constructor(onState, audioFactory) {
      this.onState = onState;
      this.audioFactory = audioFactory || (() => {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) throw new Error('Audio unavailable');
        return new Audio({ latencyHint: 'interactive' });
      });
      this.state = 'idle'; this.generation = 0; this.sources = new Map(); this.buffers = new Map();
    }
    getContext() {
      if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
      this.ctx = this.audioFactory();
      this.buffers.clear();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.ctx.onstatechange = () => {
        if (this.state === 'playing' && this.ctx.state !== 'running') this.stop('interrupted');
      };
      return this.ctx;
    }
    async start(config) {
      if (this.state !== 'idle') return;
      const token = ++this.generation;
      this.state = 'starting'; this.onState('starting');
      let watchdog;
      try {
        const ctx = this.getContext();
        if (ctx.state !== 'running') {
          // Call resume within the user gesture, even when the first start must wait for device audio.
          const resumed = ctx.resume();
          await Promise.race([resumed, new Promise((_, reject) => {
            watchdog = setTimeout(() => reject(new Error('Audio unavailable')), 4500);
          })]);
        }
        if (token !== this.generation) return;
        if (ctx.state !== 'running') throw new Error('Audio suspended');
        const now = ctx.currentTime;
        this.grid = new R.Timeline(now + 0.055, config.bpm, R.patternOf(config));
        this.sound = config.sound; this.applyVolume(config, true); this.until = now;
        this.state = 'playing'; this.fill();
        this.timer = setInterval(() => this.fill(), 25);
        this.onState('playing');
      } catch (error) {
        if (token === this.generation) this.stop('unavailable');
      } finally { clearTimeout(watchdog); }
    }
    applyVolume(config, immediate = false) {
      if (!this.master) return;
      const gain = this.master.gain, time = this.ctx.currentTime;
      const value = config.muted ? 0 : (config.volume / 100) ** 1.7;
      if (immediate) { gain.cancelScheduledValues(time); gain.setValueAtTime(value, time); }
      else gain.setTargetAtTime(value, time, 0.008);
    }
    buffer(voice) {
      const key = this.sound + '/' + voice;
      if (!this.buffers.has(key)) {
        const samples = makeClick(this.ctx.sampleRate, this.sound, voice);
        const buf = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
        buf.getChannelData(0).set(samples);
        this.buffers.set(key, buf);
      }
      return this.buffers.get(key);
    }
    fill() {
      if (this.state !== 'playing') return;
      const now = this.ctx.currentTime;
      const from = Math.max(this.until, now + 0.006), until = now + 0.18;
      for (const event of this.grid.events(from, until)) {
        const node = this.ctx.createBufferSource(); node.buffer = this.buffer(event.voice);
        node.connect(this.master); this.sources.set(node, event.time);
        node.onended = () => { this.sources.delete(node); node.disconnect(); };
        node.start(event.time);
      }
      this.until = until; this.grid.prune(now - 3);
    }
    edit(config, kind) {
      if (kind === 'volume') { this.applyVolume(config); return; }
      if (this.state !== 'playing') return;
      const cut = this.ctx.currentTime + 0.016;
      if (kind === 'tempo') this.grid.changeTempo(config.bpm, cut);
      else if (kind === 'pattern') this.grid.configurePattern(R.patternOf(config), cut);
      this.sound = config.sound;
      for (const [node, when] of this.sources) {
        if (when >= cut) { node.stop(); this.sources.delete(node); }
      }
      this.until = Math.min(this.until, cut); this.fill();
    }
    frame() {
      if (this.state !== 'playing') return null;
      const ctx = this.ctx, now = ctx.currentTime;
      let time = now - (ctx.outputLatency || ctx.baseLatency || 0);
      const stamp = ctx.getOutputTimestamp?.();
      if (stamp && stamp.performanceTime > 0) {
        time = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
      }
      return this.grid.frameAt(Math.min(now, time));
    }
    stop(reason = 'idle') {
      ++this.generation; this.state = 'idle'; clearInterval(this.timer);
      for (const node of this.sources.keys()) node.stop();
      this.sources.clear(); this.grid = null; this.onState(reason);
    }
  }
  const api = { makeClick, Player };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.MusikAudio = api;
})();
