(() => {
  'use strict';

  const METERS = Object.freeze({
    '2/4': { beats: 2, compound: false }, '3/4': { beats: 3, compound: false },
    '4/4': { beats: 4, compound: false }, '6/8': { beats: 2, compound: true },
    '9/8': { beats: 3, compound: true }, '12/8': { beats: 4, compound: true }
  });
  const SOUNDS = ['wood', 'click', 'bell'];
  const MIN = 20, MAX = 300;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const integer = (value, low, high, fallback) => Number.isFinite(value)
    ? clamp(Math.round(value), low, high) : fallback;
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  function settings(raw = {}) {
    raw = raw || {};
    const patterns = {};
    for (const [meter, spec] of Object.entries(METERS)) {
      const entry = raw.patterns?.[meter];
      patterns[meter] = {
        division: integer(entry?.division, 1, 4, spec.compound ? 3 : 1),
        mask: integer(entry?.mask, 0, (1 << spec.beats) - 1, 1)
      };
    }
    return {
      bpm: integer(raw.bpm, MIN, MAX, 96), meter: has(METERS, raw.meter) ? raw.meter : '4/4',
      sound: SOUNDS.includes(raw.sound) ? raw.sound : 'wood', volume: integer(raw.volume, 0, 100, 75),
      muted: raw.muted === true, language: typeof raw.language === 'string' ? raw.language : 'zh-CN', patterns
    };
  }
  function patternOf(config) { return { meter: config.meter, ...config.patterns[config.meter] }; }

  // A tempo edit adds a continuous point on the audio clock. A meter edit starts a bar at the next beat.
  function segmentAt(list, key, value) {
    let lo = 0, hi = list.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (list[mid][key] <= value) lo = mid;
      else hi = mid;
    }
    return list[lo];
  }
  class Timeline {
    constructor(start, bpm, pattern) {
      this.start = start;
      this.tempos = [{ time: start, beat: 0, bpm }];
      this.patterns = [{ beat: 0, bar: 0, ...pattern }];
    }
    positionAt(time) {
      const point = segmentAt(this.tempos, 'time', time);
      return point.beat + (time - point.time) * point.bpm / 60;
    }
    timeAt(beat) {
      const point = segmentAt(this.tempos, 'beat', beat);
      return point.time + (beat - point.beat) * 60 / point.bpm;
    }
    changeTempo(bpm, time) {
      const at = Math.max(this.start, time);
      const beat = this.positionAt(at);
      while (this.tempos.length > 1 && this.tempos.at(-1).time >= at) this.tempos.pop();
      if (at === this.start) this.tempos[0].bpm = bpm;
      else if (this.tempos.at(-1).bpm !== bpm) this.tempos.push({ time: at, beat, bpm });
    }
    configurePattern(pattern, time) {
      const beat = Math.max(0, Math.ceil(this.positionAt(time) - 1e-10));
      while (this.patterns.length > 1 && this.patterns.at(-1).beat >= beat) this.patterns.pop();
      const prev = this.patterns.at(-1);
      const bar = prev.meter === pattern.meter ? prev.bar : beat;
      const entry = { beat, bar, ...pattern };
      if (beat === 0) this.patterns[0] = entry;
      else if (prev.meter !== entry.meter || prev.division !== entry.division || prev.mask !== entry.mask) {
        this.patterns.push(entry);
      }
    }
    frameAt(time) {
      const position = this.positionAt(time);
      const beat = Math.floor(Math.max(0, position));
      const pat = segmentAt(this.patterns, 'beat', beat);
      return { position, meter: pat.meter, index: (beat - pat.bar) % METERS[pat.meter].beats };
    }
    events(from, until) {
      const output = [];
      const endBeat = Math.floor(this.positionAt(until) + 1e-9);
      for (let beat = Math.max(0, Math.floor(this.positionAt(from)) - 1); beat <= endBeat; beat++) {
        const pat = segmentAt(this.patterns, 'beat', beat);
        const index = (beat - pat.bar) % METERS[pat.meter].beats;
        for (let sub = 0; sub < pat.division; sub++) {
          const time = this.timeAt(beat + sub / pat.division);
          if (time < from || time >= until) continue;
          const voice = sub > 0 ? 'sub' : ((pat.mask & (1 << index)) ? 'accent' : 'beat');
          output.push({ time, beat, sub, index, voice });
        }
      }
      return output;
    }
    prune(time) {
      const beat = this.positionAt(time);
      while (this.tempos.length > 1 && this.tempos[1].time < time) this.tempos.shift();
      while (this.patterns.length > 1 && this.patterns[1].beat < beat) this.patterns.shift();
    }
  }

  class TapTempo {
    constructor() { this.reset(); }
    reset() { this.last = null; this.intervals = []; }
    tap(time) {
      if (this.last === null || time <= this.last || time - this.last > 3500) {
        this.last = time; this.intervals = []; return null;
      }
      const delta = time - this.last;
      if (delta < 160) return null;
      this.last = time;
      this.intervals.push(delta);
      if (this.intervals.length > 6) this.intervals.shift();
      const sorted = [...this.intervals].sort((a, b) => a - b);
      const kept = sorted.length >= 4 ? sorted.slice(1, -1) : sorted;
      return integer(60000 * kept.length / kept.reduce((a, b) => a + b, 0), MIN, MAX, 96);
    }
  }

  const api = { METERS, SOUNDS, MIN, MAX, clamp, settings, patternOf, Timeline, TapTempo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.MusikRhythm = api;
})();
