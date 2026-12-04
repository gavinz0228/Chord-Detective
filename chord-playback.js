(function (root) {
  'use strict';
  const wrap = value => ((value % 12) + 12) % 12;

  function chordNotes(chord, transpose = 0) {
    if (!chord || !Number.isFinite(chord.root)) return [];
    let suffix = String(chord.suffix || '').replaceAll('♯', '#').replaceAll('♭', 'b');
    const slash = suffix.match(/\/([A-G])([#b]?)$/);
    if (slash) suffix = suffix.slice(0, slash.index);
    const major = /^(maj|M|Δ|∆)/.test(suffix);
    const minor = !major && /^(m|min|-)/.test(suffix);
    let intervals = [0, minor ? 3 : 4, 7];
    if (/dim|°|ø/.test(suffix)) intervals = [0, 3, 6];
    else if (/aug|\+/.test(suffix)) intervals = [0, 4, 8];
    else if (/sus2/.test(suffix)) intervals = [0, 2, 7];
    else if (/sus/.test(suffix)) intervals = [0, 5, 7];
    if (/b5/.test(suffix)) intervals[2] = 6;
    if (/#5/.test(suffix)) intervals[2] = 8;
    if (/7|9|11|13|ø/.test(suffix) && !/add|6\/9/.test(suffix)) intervals.push(/dim7|°7/.test(suffix) ? 9 : major ? 11 : 10);
    if (/6/.test(suffix) && !/13/.test(suffix)) intervals.push(9);
    if (/9|11|13/.test(suffix)) intervals.push(/b9/.test(suffix) ? 13 : /#9/.test(suffix) ? 15 : 14);
    if (/11/.test(suffix)) intervals.push(/#11/.test(suffix) ? 18 : 17);
    if (/13/.test(suffix)) intervals.push(/b13/.test(suffix) ? 20 : 21);
    const pitch = wrap(chord.root + transpose);
    let bass = pitch;
    if (slash) {
      const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      bass = wrap(natural[slash[1]] + (slash[2] === '#' ? 1 : slash[2] === 'b' ? -1 : 0) + transpose);
    }
    return [...new Set([36 + bass, ...intervals.map(interval => 48 + pitch + interval)])];
  }

  // Both the file and chord voices use one AudioContext clock. The timer only
  // fills a short scheduling window; chord boundaries are sample-timed by Web Audio.
  function createEngine(context) {
    const musicGain = context.createGain(), chordGain = context.createGain(), output = context.createDynamicsCompressor();
    output.threshold.value = -3; output.knee.value = 12; output.ratio.value = 8;
    output.attack.value = .003; output.release.value = .12; output.connect(context.destination);
    musicGain.gain.value = .5; chordGain.gain.value = 1;
    musicGain.connect(output); chordGain.connect(output);
    let timeline = [], signature = '', transport = null, cursor = 0, timer = null, enabled = true;
    const voices = new Set();
    function clearVoices() {
      const now = context.currentTime;
      for (const voice of voices) {
        try {
          if (voice.gain.gain.cancelAndHoldAtTime) voice.gain.gain.cancelAndHoldAtTime(now);
          else { voice.gain.gain.cancelScheduledValues(now); voice.gain.gain.setValueAtTime(voice.gain.gain.value, now); }
          voice.gain.gain.linearRampToValueAtTime(0, now + .018);
          voice.osc.stop(now + .02);
        } catch (_) { /* Already ended voices need no further cleanup. */ }
      }
      voices.clear();
    }
    function stopTimer() { if (timer !== null) root.clearInterval(timer); timer = null; }
    function sound(notes, start, end) {
      const length = end - start;
      if (length <= .004) return;
      const attack = Math.min(.004, length / 4), decay = Math.min(.2, length * .45);
      const release = Math.min(.06, length / 4), peak = .15 / Math.sqrt(notes.length);
      for (const midi of notes) {
        const osc = context.createOscillator(), gain = context.createGain();
        const voice = { osc, gain }; voices.add(voice);
        osc.type = 'triangle'; osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(peak, start + attack);
        gain.gain.exponentialRampToValueAtTime(peak * .28, start + decay);
        gain.gain.setValueAtTime(peak * .28, end - release);
        gain.gain.linearRampToValueAtTime(0, end);
        osc.connect(gain); gain.connect(chordGain);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); voices.delete(voice); };
        osc.start(start); osc.stop(end + .005);
      }
    }
    function pump() {
      if (!transport || !enabled) return;
      const now = context.currentTime, position = transport.offset + now - transport.when;
      if (position >= transport.duration) { stopTimer(); return; }
      while (cursor < timeline.length && timeline[cursor].start <= position + 1.25) {
        const segment = timeline[cursor++];
        const start = Math.max(now, transport.when, transport.when + segment.start - transport.offset);
        const end = transport.when + Math.min(segment.end, transport.duration) - transport.offset;
        if (segment.end > position && segment.start < transport.duration && segment.notes.length) sound(segment.notes, start, end);
      }
      if (cursor >= timeline.length) stopTimer();
    }
    function reschedule() {
      stopTimer(); clearVoices(); cursor = 0;
      if (transport && enabled && timeline.length) {
        timer = root.setInterval(pump, 100); pump();
      }
    }
    return {
      connectSource(source) { source.connect(musicGain); },
      setTimeline(segments, transpose = 0) {
        const next = segments.map(segment => ({ start: segment.start ?? segment.st, end: segment.end ?? segment.en, notes: chordNotes(segment.chord, transpose) }))
          .filter(segment => Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.start >= 0 && segment.end > segment.start)
          .sort((a, b) => a.start - b.start);
        const key = JSON.stringify(next);
        if (key === signature) return;
        signature = key; timeline = next; reschedule();
      },
      start(when, offset, duration) { transport = { when, offset, duration }; reschedule(); },
      stop() { transport = null; stopTimer(); clearVoices(); },
      setEnabled(value) { enabled = Boolean(value); reschedule(); },
      setVolume(kind, value, immediate = false) {
        const gain = kind === 'music' ? musicGain : chordGain;
        const volume = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
        if (immediate) gain.gain.setValueAtTime(volume, context.currentTime);
        else gain.gain.setTargetAtTime(volume, context.currentTime, .012);
      },
      dispose() { this.stop(); musicGain.disconnect(); chordGain.disconnect(); output.disconnect(); }
    };
  }

  function mount(host, adapter) {
    let engine = null, context = null;
    host.classList.add('chord-playback-mixer');
    host.innerHTML = '<label class="chord-playback-toggle"><input type="checkbox" checked><span data-copy="syncChords"></span></label><label class="chord-playback-volume"><span data-copy="musicVolume"></span><input data-volume="music" type="range" min="0" max="100" value="50"><output>50%</output></label><label class="chord-playback-volume"><span data-copy="chordVolume"></span><input data-volume="chords" type="range" min="0" max="100" value="100"><output>100%</output></label><small data-copy="syncChordsHint"></small>';
    const toggle = host.querySelector('input[type="checkbox"]');
    const sliders = [...host.querySelectorAll('[data-volume]')];
    function ensureEngine() {
      const next = adapter.context();
      if (!engine || context !== next) {
        engine?.dispose(); context = next; engine = createEngine(context);
        engine.setEnabled(toggle.checked);
        for (const slider of sliders) engine.setVolume(slider.dataset.volume, Number(slider.value) / 100, true);
      }
      return engine;
    }
    function refresh() {
      host.hidden = adapter.hasAudio ? !adapter.hasAudio() : false;
      engine?.setTimeline(adapter.segments(), adapter.transpose?.() || 0);
      host.querySelector('small').textContent = root.ChordI18n.t(adapter.transpose?.() ? 'transposedChordsHint' : 'syncChordsHint');
    }
    function translate() {
      for (const node of host.querySelectorAll('[data-copy]')) node.textContent = root.ChordI18n.t(node.dataset.copy);
      for (const slider of sliders) slider.setAttribute('aria-label', root.ChordI18n.t(slider.dataset.volume === 'music' ? 'musicVolume' : 'chordVolume'));
      refresh();
    }
    toggle.addEventListener('change', () => { engine?.setEnabled(toggle.checked); sliders[1].disabled = !toggle.checked; });
    for (const slider of sliders) slider.addEventListener('input', () => {
      slider.nextElementSibling.value = slider.value + '%';
      engine?.setVolume(slider.dataset.volume, Number(slider.value) / 100);
    });
    root.addEventListener('chorddetective:languagechange', translate);
    root.addEventListener('pagehide', () => { adapter.stop?.(); engine?.stop(); });
    translate();
    return {
      connectSource(source) { ensureEngine().connectSource(source); },
      start(when, offset, duration) { ensureEngine(); refresh(); engine.start(when, offset, duration); },
      stop() { engine?.stop(); }, refresh
    };
  }
  root.ToolPlayback = { chordNotes, createEngine, mount };
})(globalThis);
