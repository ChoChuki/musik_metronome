(() => {
  'use strict';
  const R = window.MusikRhythm, locales = window.MusikLocales, display = window.MusikDisplay;
  const $ = (id) => document.getElementById(id);
  const storageKey = 'musik-metronome.settings.v1';
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch (_) { /* Storage may be unavailable in a private view. */ }
  const config = R.settings(saved);
  if (!Object.prototype.hasOwnProperty.call(locales, config.language)) config.language = 'zh-CN';
  const t = (key, n) => locales[config.language][key].replace('{n}', String(n));
  function save() { try { localStorage.setItem(storageKey, JSON.stringify(config)); } catch (_) { /* The controls also work without storage. */ } }
  let status = 'idle', frameId = 0, currentBeat = -1, tapTimer, tapLabel = '', wakeTicket = 0, screenLock = null;
  const tapTempo = new R.TapTempo();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const dial = new display.Pendulum($('pendulum'));
  const player = new window.MusikAudio.Player(handleState);

  function makeChoice(value, content, callback) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'choice'; button.dataset.value = value;
    if (typeof content === 'string') button.textContent = content;
    else button.append(...content);
    button.addEventListener('click', callback); return button;
  }
  for (const meter of Object.keys(R.METERS)) {
    $('meters').append(makeChoice(meter, meter, () => {
      if (config.meter === meter) return;
      config.meter = meter; player.edit(config, 'pattern'); updatePattern(); save();
    }));
  }
  for (let division = 1; division <= 4; division++) {
    const marks = document.createElement('span'); marks.className = 'pulse-mark'; marks.setAttribute('aria-hidden','true');
    for (let n = 0; n < division; n++) marks.append(document.createElement('i'));
    const count = document.createElement('span'); count.textContent = String(division) + '×';
    $('divisions').append(makeChoice(division, [marks, count], () => {
      const pat = config.patterns[config.meter]; if (pat.division === division) return;
      pat.division = division; player.edit(config, 'pattern'); updatePattern(); save();
    }));
  }
  for (const sound of R.SOUNDS) {
    $('sounds').append(makeChoice(sound, '', () => {
      if (config.sound === sound) return;
      config.sound = sound; player.edit(config, 'sound'); updateSound(); save();
    }));
  }
  const pressed = (button, active) => button.setAttribute('aria-pressed', String(active));
  function updatePattern() {
    const { meter, division, mask } = R.patternOf(config);
    const spec = R.METERS[meter];
    for (const btn of $('meters').children) pressed(btn, btn.dataset.value === meter);
    for (const btn of $('divisions').children) {
      pressed(btn, +btn.dataset.value === division); btn.setAttribute('aria-label', t('parts', btn.dataset.value));
    }
    $('unit-hint').textContent = t(spec.compound ? 'compoundUnit' : 'simpleUnit');
    const pads = $('beat-pads');
    if (pads.children.length !== spec.beats) {
      pads.replaceChildren();
      for (let i = 0; i < spec.beats; i++) {
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'beat-pad'; btn.textContent = String(i + 1);
        btn.addEventListener('click', () => {
          config.patterns[config.meter].mask ^= 1 << i;
          player.edit(config, 'pattern'); updatePattern(); save();
        });
        pads.append(btn);
      }
    }
    Array.from(pads.children).forEach((btn, i) => { pressed(btn, !!(mask & (1 << i))); btn.setAttribute('aria-label',t('beat',i + 1)); });
    highlight(-1, true);
    if (player.state === 'playing') updateVisual();
  }
  function highlight(beat, force = false) {
    if (currentBeat === beat && !force) return;
    currentBeat = beat;
    Array.from($('beat-pads').children).forEach((btn, i) => btn.classList.toggle('current', beat === i));
  }
  function updateVisual() {
    const frame = player.frame();
    if (!frame || frame.position < 0) { highlight(-1); return; }
    highlight(frame.meter === config.meter ? frame.index : -1);
    const angle = reducedMotion.matches ? 0 : -.66 * Math.cos(Math.PI * (frame.position % 2));
    if (Math.abs(angle - dial.angle) > .00007) dial.draw(angle);
  }
  function animate() {
    if (player.state !== 'playing') return;
    updateVisual(); frameId = requestAnimationFrame(animate);
  }
  function updateTempo() {
    $('bpm').value = String(config.bpm); $('bpm').style.setProperty('--digits', String(config.bpm).length);
    $('tempo-range').value = config.bpm; $('tempo-range').style.setProperty('--fill', (config.bpm - R.MIN) / (R.MAX - R.MIN) * 100 + '%');
    $('slower').disabled = config.bpm <= R.MIN; $('faster').disabled = config.bpm >= R.MAX;
  }
  function setTempo(value) {
    if (!Number.isFinite(value)) { updateTempo(); return; }
    const bpm = R.clamp(Math.round(value), R.MIN, R.MAX);
    if (bpm !== config.bpm) { config.bpm = bpm; player.edit(config, 'tempo'); save(); }
    updateTempo();
  }
  function applyTypedTempo() {
    const value = $('bpm').value.trim(); setTempo(/^\d+$/.test(value) ? Number(value) : NaN);
  }
  $('bpm').addEventListener('focus', () => $('bpm').select());
  $('bpm').addEventListener('input', () => $('bpm').style.setProperty('--digits', Math.max(1, $('bpm').value.length)));
  $('bpm').addEventListener('change', applyTypedTempo);
  $('bpm').addEventListener('blur', applyTypedTempo);
  $('bpm').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('bpm').blur(); }
    else if (e.key === 'Escape') { updateTempo(); $('bpm').blur(); }
    else if (['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); setTempo(config.bpm + (e.key === 'ArrowUp' ? 1 : -1)); }
  });
  $('tempo-range').addEventListener('input', e => setTempo(Number(e.target.value)));
  $('slower').addEventListener('click', () => setTempo(config.bpm - 1));
  $('faster').addEventListener('click', () => setTempo(config.bpm + 1));
  function updateSound() {
    for (const btn of $('sounds').children) { pressed(btn, btn.dataset.value === config.sound); btn.textContent = t(btn.dataset.value); }
    const audibleVolume = config.muted ? 0 : config.volume;
    $('volume').value = audibleVolume; $('volume').style.setProperty('--fill', audibleVolume + '%');
    $('volume-value').textContent = audibleVolume + '%';
    $('mute').setAttribute('aria-label', t('mute')); $('mute').title = t('mute'); pressed($('mute'), audibleVolume === 0);
    display.icon($('speaker-icon'), config.muted || !config.volume ? 'silent' : 'speaker');
  }
  $('volume').addEventListener('input', e => { config.volume = Number(e.target.value); config.muted = false; player.edit(config, 'volume'); updateSound(); save(); });
  $('mute').addEventListener('click', () => {
    if (config.volume === 0) { config.volume = 75; config.muted = false; } else config.muted = !config.muted;
    player.edit(config, 'volume'); updateSound(); save();
  });
  function updateTransport() {
    const engaged = player.state !== 'idle';
    $('status-text').textContent = t(engaged ? player.state : 'ready');
    $('play-text').textContent = t(engaged ? 'stop' : 'start');
    $('play').classList.toggle('engaged', engaged); document.body.classList.toggle('is-playing', player.state === 'playing');
    $('audio-notice').hidden = !['interrupted','unavailable'].includes(status);
    $('audio-notice').textContent = $('audio-notice').hidden ? '' : t(status);
    $('tap-text').textContent = tapLabel === 'again' ? t('again') : (tapLabel || t('tap'));
    $('tap').setAttribute('aria-label', t('tap'));
  }
  async function manageScreen(keep) {
    const ticket = ++wakeTicket;
    if (screenLock) { const lock = screenLock; screenLock = null; await lock.release().catch(() => {}); }
    if (!keep || !navigator.wakeLock || document.hidden || ticket !== wakeTicket) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (ticket !== wakeTicket || player.state !== 'playing') { await lock.release(); return; }
      screenLock = lock;
    } catch (_) { /* Screen wake lock is optional. */ }
  }
  function handleState(next) {
    status = next; cancelAnimationFrame(frameId); updateTransport();
    if (next === 'playing') { manageScreen(true); animate(); }
    else { manageScreen(false); highlight(-1); dial.draw(-.66); }
  }
  function togglePlayback() {
    if (player.state === 'idle') player.start(config);
    else player.stop();
  }
  $('play').addEventListener('click', togglePlayback);
  function tap() {
    const bpm = tapTempo.tap(performance.now());
    if (bpm !== null) { setTempo(bpm); tapLabel = bpm + ' BPM'; }
    else if (tapTempo.intervals.length === 0) tapLabel = 'again';
    $('tap').classList.add('tapped'); updateTransport(); clearTimeout(tapTimer);
    tapTimer = setTimeout(() => { tapTempo.reset(); tapLabel = ''; $('tap').classList.remove('tapped'); updateTransport(); }, 3500);
  }
  $('tap').addEventListener('pointerdown', e => { if (e.isPrimary && e.button === 0) tap(); });
  $('tap').addEventListener('click', e => { if (e.detail === 0 || !('PointerEvent' in window)) tap(); });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input,select,textarea,[contenteditable=true]')) return;
    if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); if (!e.repeat) togglePlayback(); }
    else if (e.code === 'KeyT' && !e.repeat) { e.preventDefault(); tap(); }
  });
  function translate() {
    document.documentElement.lang = config.language; document.title = t('title') + ' · Musik'; $('language').value = config.language;
    for (const el of document.querySelectorAll('[data-text]')) el.textContent = t(el.dataset.text);
    for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label',t(el.dataset.label));
    updatePattern(); updateSound(); updateTransport();
  }
  $('language').addEventListener('change', e => { config.language = e.target.value; translate(); save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && player.state !== 'idle') player.stop('interrupted'); });
  window.addEventListener('pagehide', () => { if (player.state !== 'idle') player.stop('interrupted'); });
  for (const el of document.querySelectorAll('[data-icon]')) display.icon(el);
  updateTempo(); translate();
  if (!document.documentElement.hasAttribute('data-portable') && 'serviceWorker' in navigator && ['https:', 'http:'].includes(location.protocol)) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./service-worker.js').catch(() => {}); });
  }
})();
