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
      const attack = Math.min(.012, length / 4), decay = Math.min(.2, length * .45);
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
      setVolume(kind, value) {
        const gain = kind === 'music' ? musicGain : chordGain;
        const volume = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
        gain.gain.setTargetAtTime(volume, context.currentTime, .012);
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
        for (const slider of sliders) engine.setVolume(slider.dataset.volume, Number(slider.value) / 100);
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

// Shared browser-side recognition and voicing vocabulary. Keep in the existing
// audio bundle so microphone mode needs no model or additional network request.
(function (root) {
  'use strict';
  const names = 'C C# D D# E F F# G G# A A# B'.split(' ');
  const types = {
    '': [0,4,7], m: [0,3,7], dim: [0,3,6], aug: [0,4,8],
    sus2: [0,2,7], sus4: [0,5,7], 7: [0,4,7,10], m7: [0,3,7,10],
    maj7: [0,4,7,11], dim7: [0,3,6,9], m7b5: [0,3,6,10],
    add9: [0,4,7,2], madd9: [0,3,7,2], 6: [0,4,7,9], m6: [0,3,7,9],
    '7sus4': [0,5,7,10], 9: [0,4,7,10,2], m9: [0,3,7,10,2], maj9: [0,4,7,11,2]
  };
  function tones(chord) {
    const type = chord.suffix.split('/')[0];
    return (Object.hasOwn(types, type) ? types[type] : []).map(i => (i + chord.root) % 12);
  }
  const choices = names.flatMap((_, root) => Object.keys(types).map(suffix => ({
    root, suffix, pcs: tones({root, suffix})
  })));
  const zeros = () => Array(12).fill(0);
  const maxIndex = a => a.indexOf(Math.max(...a));
  const profiles = [
    [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],
    [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17]
  ];
  function keyOf(hist) {
    if (hist.filter(x => x > .02 * Math.max(...hist)).length < 4) return null;
    const mean = hist.reduce((a,b) => a+b) / 12;
    const norm = Math.sqrt(hist.reduce((s,x) => s+(x-mean)**2,0));
    let best = null;
    profiles.forEach((profile, mode) => {
      const avg = profile.reduce((a,b) => a+b)/12;
      const scale = Math.sqrt(profile.reduce((s,x) => s+(x-avg)**2,0));
      for (let root = 0; root < 12; root++) {
        const fit = profile.reduce((s,x,i) => s+(x-avg)*(hist[(root+i)%12]-mean),0)/(scale*norm);
        if (fit > (best?.fit ?? .4)) best = {root, suffix: mode ? 'm' : '', fit};
      }
    });
    return best;
  }
  function songKey(rows) {
    const hist = zeros();
    for (const r of rows) {
      const duration = (r.en ?? r.end) - (r.st ?? r.start);
      for (const pc of tones(r.chord)) hist[pc] += duration;
      hist[r.chord.root] += duration * .65;
    }
    return keyOf(hist);
  }
  // Weak key prior only. Borrowed chords can still win on acoustic evidence.
  function bias(key) {
    const scale = key?.suffix ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11];
    return choices.map(c => key ? -.035 * key.fit *
      c.pcs.filter(p => !scale.includes((p-key.root+12)%12)).length : 0);
  }
  function score(c, {p,bass}) {
    let value = c.root === bass ? .26 : 0;
    for (const pc of c.pcs) value += p[pc];
    // A seventh or ninth must earn its place over the simpler triad.
    const extension = c.suffix.includes('7') ? .55 : .63;
    return value - extension * (c.pcs.length-3) - .18 * (1-p[c.root]);
  }
  function describe(c, frame) {
    const {p,bass} = frame;
    const hit = c.pcs.reduce((s,i) => s+p[i],0);
    const precision = hit / (p.reduce((s,x) => s+x,0) || 1);
    const coverage = hit / c.pcs.length;
    const weak = c.pcs.filter(i => p[i] >= .32).length < 3;
    const confidence = Math.min(weak ? .54 : 1, precision * coverage ** .6);
    const slash = bass != null && bass !== c.root && c.pcs.includes(bass) && p[bass] > .28;
    return {root:c.root, suffix:c.suffix + (slash ? '/' + names[bass] : ''), confidence};
  }
  function live(frame) {
    if (frame.p.filter(x => x > .26).length < 2) return null;
    const scores = choices.map(c => score(c, frame));
    return describe(choices[maxIndex(scores)], frame);
  }

  // Keep actual onset times for boundary refinement. Ignore a beat grid unless
  // several independent attacks agree on both its period and phase.
  function beatGrid(attacks) {
    if (attacks.length < 6) return null;
    let best = null;
    const sample = attacks.slice(0,512);
    for (let bpm=60; bpm<=190; bpm++) {
      const period = 60/bpm, angle = 2*Math.PI/period;
      let x=0, y=0;
      for (const t of sample) { x+=Math.cos(angle*t); y+=Math.sin(angle*t); }
      const fit = Math.hypot(x,y)/sample.length;
      if (fit > (best?.fit ?? .58)) best = {period, phase:Math.atan2(y,x)/angle, fit};
    }
    return best;
  }
  function refine(rows, attacks, bassEvents) {
    const grid = beatGrid(attacks);
    let k=0, low=0;
    for (let i=1; i<rows.length; i++) {
      const a=rows[i-1], b=rows[i], t=b.st;
      if (t-a.en > .11) continue;
      while (k<attacks.length && attacks[k]<t-.22) k++;
      let edge=t, distance=.22;
      for (let j=k; j<attacks.length && attacks[j]<=t+.22; j++) {
        const d=Math.abs(t-attacks[j]);
        if (d<distance) { distance=d; edge=attacks[j]; }
      }
      // Prefer an actual low-string attack over a passing melody note.
      while (low<bassEvents.length && bassEvents[low].start<t-.38) low++;
      let closest=.38;
      for (let j=low; j<bassEvents.length && bassEvents[j].start<t+.38; j++) {
        const n=bassEvents[j], d=Math.abs(n.start-t);
        if (d<closest && n.midi%12===(b.bass??b.chord.root)) { edge=n.start; closest=d; }
      }
      if (grid) {
        const beat=grid.phase+Math.round((edge-grid.phase)/grid.period)*grid.period;
        if (Math.abs(beat-edge)<.055) edge=beat;
      }
      if (edge>a.st+.16 && edge<b.en-.16) a.en=b.st=edge;
    }
  }
  // Uniform transition cost: only the best previous state and a switch flag
  // per candidate are needed for Viterbi, rather than a quadratic search.
  function decodeRun(run, prior, hop, rows) {
    if (!run.length) return;
    const prev = new Float64Array(choices.length);
    const back = [], cost=.16/hop;
    for (const frame of run) {
      const winner=maxIndex(prev), change=prev[winner]-cost*(frame.attack ? .5 : 1);
      const links = new Uint16Array(choices.length);
      for (let j=0; j<choices.length; j++) {
        links[j] = prev[j] < change ? winner : j;
        prev[j] = Math.max(prev[j],change) + score(choices[j],frame) + prior[j];
      }
      back.push(links);
    }
    let state=maxIndex(prev);
    for (let i=run.length-1; i>=0; i--) {
      run[i].choice=choices[state];
      // Bass memory helps select a chord, but only observed bass can prove an inversion.
      if ('observed' in run[i]) run[i].bass=run[i].observed;
      state=back[i][state];
    }
    // A bass line can change inversion without changing the upper triad.
    // Split only on sustained chord tones, not on a single passing note.
    let anchor=null;
    for (let i=0; i<run.length;) {
      const f=run[i];
      if (!i || f.choice!==run[i-1].choice) anchor=null;
      let j=i+1;
      while (j<run.length && run[j].choice===f.choice && run[j].bass===f.bass) j++;
      if ((j-i)*hop>=.6 && f.choice.pcs.includes(f.bass)) {
        f.split=f.lowRegister!==false && anchor!=null && anchor!==f.bass;
        anchor=f.bass;
      }
      i=j;
    }
    for (let i=0; i<run.length;) {
      const first=run[i], p=zeros(), votes=zeros(), lowVotes=zeros();
      let j=i;
      while (j<run.length && run[j].choice===first.choice && (j===i || !run[j].split)) {
        const f=run[j++];
        for (let pc=0; pc<12; pc++) p[pc]+=f.p[pc];
        if (f.bass!=null) {
          votes[f.bass]++;
          if (f.lowRegister) lowVotes[f.bass]++;
        }
      }
      const count=j-i, end=run[j-1].en;
      i=j;
      if (end-first.st < .18) continue;
      for (let pc=0; pc<12; pc++) p[pc]/=count;
      const sustainedLow=Math.max(...lowVotes)>=Math.max(.4/hop,count*.3);
      const bass=sustainedLow ? maxIndex(lowVotes) : Math.max(...votes)>=count*.52 ? maxIndex(votes) : null;
      const chord=describe(first.choice,{p,bass});
      const pcs=names.map((_,pc)=>pc).filter(pc=>p[pc]>.26).sort((a,b)=>p[b]-p[a]);
      if (pcs.length<2 || chord.confidence<.22) continue;
      rows.push({st:first.st,en:end,chord,pcs,bass});
    }
  }
  function decode(frames, hop, attacks, bassEvents=[]) {
    const hist=zeros(), rows=[], run=[];
    for (const f of frames) if (f) f.p.forEach((x,i)=>hist[i]+=x);
    const prior=bias(keyOf(hist));
    for (const f of frames) {
      if (f) run.push(f);
      else { decodeRun(run,prior,hop,rows); run.length=0; }
    }
    decodeRun(run,prior,hop,rows);
    refine(rows,attacks,bassEvents);
    return rows;
  }

  async function fromNotes(notes, duration, current=()=>true) {
    const events=notes.map(n=>({start:Math.max(0,n.st), end:Math.min(duration,n.st+n.dur),
      midi:n.pm, amp:n.amp ?? 1})).filter(n=>n.end>n.start && n.amp>0).sort((a,b)=>a.start-b.start);
    const frames=[], attacks=[], hop=.1;
    for (const n of events) if (!attacks.length || n.start-attacks.at(-1)>.09) attacks.push(n.start);
    // A new block chord can be much shorter than a picking pattern.
    // Bound the window by simultaneous attacks, not individual plucks.
    const clusters=[];
    for (let i=0; i<events.length;) {
      const start=events[i].start, pcs=new Set();
      while (i<events.length && events[i].start<=start+.095) {
        const n=events[i++];
        if (n.amp>.25 && n.end-n.start>.08) pcs.add(n.midi%12);
      }
      // Basic Pitch can restart sustained notes at an inference chunk seam.
      // Ignore repeated attacks if every pitch was already ringing.
      if (pcs.size>=3) {
        const previous=new Set();
        for (let j=i-1; j>=0 && events[j].start>start-2; j--) {
          const n=events[j];
          if (n.start<start-.095 && n.end>=start-.06) previous.add(n.midi%12);
        }
        if ([...pcs].some(pc=>!previous.has(pc))) clusters.push({start,pcs});
      }
    }
    const blocks=clusters.filter(({start,pcs},i)=>{
      const changed=other=>other && Math.abs(start-other.start)<.85 &&
        Math.abs(start-other.start)>.25 && [...pcs].some(pc=>!other.pcs.has(pc)) &&
        [...other.pcs].some(pc=>!pcs.has(pc));
      return changed(clusters[i-1]) || changed(clusters[i+1]);
    }).map(c=>c.start);
    let active=[], k=0, bassNote=null, nextBass=0, block=0;
    // The thumb often plays the low string only once per picking pattern.
    // Keep it as a weak anchor while upper strings continue, never over rests.
    const bassEvents=events.filter(n=>n.midi<=52 && n.amp>.26 && n.end-n.start>.1);
    for (let i=0; i*hop<duration; i++) {
      if (i%300===0) {
        await new Promise(resolve=>setTimeout(resolve,0));
        if (!current()) return [];
      }
      const st=i*hop, en=Math.min(duration,st+hop), t=(st+en)/2;
      while (block<blocks.length && blocks[block]<=t) block++;
      const left=Math.max(t-.6,blocks[block-1]??0);
      const right=Math.min(t+.6,blocks[block]??duration);
      const attack=block>0 && t-blocks[block-1]<hop;
      while (k<events.length && events[k].start<t+.6) active.push(events[k++]);
      active=active.filter(n=>n.end>t-.6);
      let low=Infinity, sounding=false, overlap=false;
      const energy=zeros();
      for (const n of active) {
        const d=Math.min(n.end,right)-Math.max(n.start,left);
        if (d<=0) continue;
        if (n.end>st && n.start<en) sounding=true;
        if (!overlap && active.some(other=>other.midi%12!==n.midi%12 &&
            Math.min(other.end,n.end,right)-Math.max(other.start,n.start,left)>.045)) overlap=true;
        const center=Math.max(0,Math.min(n.end,t+.22,right)-Math.max(n.start,t-.22,left));
        energy[n.midi%12]+=(d+.55*center)*n.amp*(n.midi>=72 ? .58 : 1);
        if (d>.12 && n.start<t+.08 && n.end>t-.08 && n.amp>.2 && n.midi<low) low=n.midi;
      }
      while (nextBass<bassEvents.length && bassEvents[nextBass].start<=t) {
        const attack=bassEvents[nextBass++];
        if (!bassNote || attack.midi<=bassNote.midi || attack.start>=bassNote.end-.02) bassNote=attack;
      }
      if (!sounding) bassNote=null;
      const peak=Math.max(.001,...energy);
      const p=energy.map(x=>Math.sqrt(x/peak));
      const lowRegister=low<=52; const observed=low<Infinity ? low%12 : null;
      if (bassNote && bassNote.end>(blocks[block-1]??0) && t-bassNote.end<1.4 && bassNote.midi<=low) {
        low=bassNote.midi;
        p[low%12]=Math.max(p[low%12],.65);
      }
      const distinct=p.filter(x=>x>.24).length;
      const picking=distinct>=3 && active.some(n=>n.midi<=52) && active.some(n=>n.midi>=57);
      frames.push(sounding && (overlap || picking) && distinct>=2 ?
        {st,en,p,attack,lowRegister,observed,bass:low<Infinity ? low%12 : null} : null);
    }
    return decode(frames,hop,attacks,bassEvents);
  }
  function fft(real, imag) {
    const n = real.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [real[i], real[j]] = [real[j], real[i]]; [imag[i], imag[j]] = [imag[j], imag[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const angle = -2 * Math.PI / len;
      const wR = Math.cos(angle), wI = Math.sin(angle);
      for (let i = 0; i < n; i += len) {
        let wr = 1, wi = 0;
        for (let j = 0; j < len / 2; j++) {
          const uR = real[i+j], uI = imag[i+j];
          const vR = real[i+j+len/2] * wr - imag[i+j+len/2] * wi;
          const vI = real[i+j+len/2] * wi + imag[i+j+len/2] * wr;
          real[i+j] = uR + vR; imag[i+j] = uI + vI;
          real[i+j+len/2] = uR - vR; imag[i+j+len/2] = uI - vI;
          const nwR = wr * wR - wi * wI;
          wi = wr * wI + wi * wR; wr = nwR;
        }
      }
    }
  }


  // Interpolate spectral peaks before rounding to MIDI. Summing every bin
  // biases chroma toward treble and confuses harmonics with independent notes.
  function spectrum(samples, sr) {
    const n=2**Math.ceil(Math.log2(Math.max(8192,samples.length)));
    const re=new Float32Array(n), im=new Float32Array(n);
    for (let i=0; i<samples.length; i++)
      re[i]=samples[i]*(.5-.5*Math.cos(2*Math.PI*i/(samples.length-1 || 1)));
    fft(re,im);
    const hi=Math.min(n/2-1,Math.ceil(2400*n/sr));
    let peak=0;
    for (let b=1; b<=hi+1; b++) {
      re[b]=Math.hypot(re[b],im[b]);
      if (b*sr/n>=38) peak=Math.max(peak,re[b]);
    }
    const p=zeros(), peaks=[];
    if (peak<samples.length*.00008 || samples.length<128) return {p,bass:null};
    for (let b=Math.max(2,Math.ceil(38*n/sr)); b<=hi; b++) {
      const a=re[b-1], m=re[b], c=re[b+1];
      if (m<=a || m<=c || m<peak*.09) continue;
      const freq=(b+.5*(a-c)/(a-2*m+c))*sr/n;
      const midi=Math.round(69+12*Math.log2(freq/440));
      const overtone=peaks.some(q=>{
        const ratio=freq/q.freq;
        return q.mag>m*1.6 && ratio>1.9 && Math.abs(ratio-Math.round(ratio))<.045;
      });
      if (overtone) continue;
      peaks.push({freq,mag:m});
      p[midi%12]+=m/Math.sqrt(Math.max(1,freq/350));
    }
    const base=peaks.find(q=>q.freq<330 && q.mag>peak*.18);
    const max=Math.max(...p,1e-8);
    return {p:p.map(x=>Math.sqrt(x/max)),bass:base ? Math.round(69+12*Math.log2(base.freq/440))%12 : null};
  }

  async function fromAudio(mono,sr,bassTrack,current,progress,notes=[]) {
    const ordered=notes.slice().sort((a,b)=>a.st-b.st);
    let cursor=0, active=[];
    const hop=.15, frames=[], attacks=[], duration=mono.length/sr;
    const width=2**Math.round(Math.log2(.4*sr));
    let last=zeros();
    for (let i=0; i*hop<duration; i++) {
      if (i%12===0) {
        await progress(Math.floor(i*hop/duration*100));
        if (!current()) return [];
      }
      const st=i*hop, en=Math.min(duration,st+hop);
      const center=Math.round((st+en)*sr/2);
      const slice=audio=>audio.subarray(Math.max(0,center-width/2),center+width/2);
      const {p,bass}=spectrum(slice(mono),sr);
      // Pool sustained piano/guitar notes across nearby plucks. Keep some
      // FFT evidence when the transcription misses a quiet chord tone.
      if (ordered.length) {
        const t=(st+en)/2, weights=zeros();
        while(cursor<ordered.length && ordered[cursor].st<t+.42) active.push(ordered[cursor++]);
        active=active.filter(n=>n.st+n.dur>t-.42);
        for (const n of active) {
          const overlap=Math.min(t+.42,n.st+n.dur)-Math.max(t-.42,n.st);
          weights[n.pm%12]+=overlap*n.amp;
        }
        const peak=Math.max(...weights);
        if (peak>.06 && Math.max(...p)>0) {
          const blend=weights.filter(v=>v>.15*peak).length>=2 ? .58 : .2;
          for(let pc=0;pc<12;pc++) p[pc]=(1-blend)*p[pc]+blend*Math.sqrt(weights[pc]/peak);
        }
      }
      const low=bassTrack ? spectrum(slice(bassTrack),sr).bass : null;
      if (low!=null) p[low]=Math.max(p[low],.82);
      if (p.reduce((s,x,i)=>s+Math.max(0,x-last[i]),0)>.85) attacks.push(st);
      last=p;
      frames.push(p.filter(x=>x>.26).length>=2 ? {st,en,p,bass:low??bass} : null);
    }
    return decode(frames,hop,attacks).map(({st:start,en:end,...row})=>{
      const mid=frames[Math.floor((start+end)/2/hop)];
      const topNotes=row.pcs.map(pc=>({pc,value:mid?.p[pc]??0}));
      return {...row,start,end,topNotes,pitch:topNotes[0]};
    });
  }

  // Side signal reduces centered vocals. Retain low mid frequencies and a
  // little midrange so a centered bass or a narrow stereo mix survives.
  function reduceCenter(left,right,out,sr) {
    const alpha=1-Math.exp(-2*Math.PI*145/sr);
    let low=0, sidePower=0, midPower=0;
    for (let i=0; i<out.length; i++) {
      const mid=(left[i]+right[i])*.5, side=(left[i]-right[i])*.5;
      low+=alpha*(mid-low);
      midPower+=mid*mid;
      sidePower+=side*side;
      out[i]=Math.max(-1,Math.min(1,side+.65*low+.15*mid));
    }
    if (sidePower<=midPower*.0001) out.set(left);
  }
  root.Harmony={tones,songKey,live,spectrum,fromNotes,fromAudio,reduceCenter,beatGrid};
})(globalThis);

// Shared by file recognition and the accompaniment stem.
(function(root){
const SR=22050,MO=21;
function gm(a){return a.reduce((p,r)=>Math.max(p,...r),0)}
function msd(a){let s=0,q=0,n=0;for(const r of a)for(const v of r){s+=v;q+=v*v;n++}return[s/n,Math.sqrt((1/(n-1))*(q-(s*s)/n))]}
function wg(a,t){const x=[],y=[];for(let i=0;i<a.length;i++)for(let j=0;j<a[i].length;j++)if(a[i][j]>t){x.push(i);y.push(j)}return[x,y]}
function arm(a,o=1){const r=[];for(let c=0;c<a[0].length;c++)for(let ro=0;ro<a.length;ro++){let ok=true;for(let rr=Math.max(0,ro-o);ok&&rr<=Math.min(a.length-1,ro+o);rr++)if(rr!==ro)ok=ok&&a[ro][c]>a[rr][c];if(ok)r.push([ro,c])}return r}
function m3(a){const m=a[0].map(r=>[...r]);for(let x=1;x<a.length;x++)for(let y=0;y<m.length;y++)for(let z=0;z<m[0].length;z++)m[y][z]=Math.min(m[y][z],a[x][y][z]);return m}
function x3(a){const m=a[0].map(r=>[...r]);for(let x=1;x<a.length;x++)for(let y=0;y<m.length;y++)for(let z=0;z<m[0].length;z++)m[y][z]=Math.max(m[y][z],a[x][y][z]);return m}
function otnp(fr,on,ot=.5,ft=.3,mnl=5,io=true){const[mu,sd]=msd(fr);const ift=ft!==null?ft:mu+sd;let io2=on;
  if(io){const d=[1,2].map(n=>{const p=Array(n).fill(null).map(()=>Array(fr[0].length).fill(0)).concat(fr);return p.slice(n).map((r,i)=>r.map((v,c)=>v-p.slice(0,-n)[i][c]))});
    let fd=m3(d).map(r=>r.map(v=>Math.max(v,0)));fd=fd.map((r,i)=>i<2?r.fill(0):r);const om=gm(on),fdm=gm(fd)||1;fd=fd.map(r=>r.map(v=>(om*v)/fdm));io2=x3([on,fd])}
  const pm=io2.map(o=>o.map(()=>0));arm(io2).forEach(([r,c])=>{pm[r][c]=io2[r][c]});const[ns,fi]=wg(pm,ot);ns.reverse();fi.reverse();
  const re=fr.map(f=>[...f]);const ne=[];ns.forEach(s=>{const fc=fi.shift();if(s>=fr.length-1)return;let i=s+1,k=0;while(i<fr.length-1&&k<11){if(re[i][fc]<ift)k++;else k=0;i++}i-=k;if(i-s<=mnl)return;
    for(let j=s;j<i;j++){re[j][fc]=0;if(fc<87)re[j][fc+1]=0;if(fc>0)re[j][fc-1]=0}ne.push({sf:s,df:i-s,pm:fc+MO,amp:fr.slice(s,i).reduce((a,r)=>a+r[fc],0)/(i-s)})});
  while(gm(re)>ift){let br=0,bc=0,bv=0;for(let r=0;r<re.length;r++)for(let c=0;c<re[r].length;c++)if(re[r][c]>bv){bv=re[r][c];br=r;bc=c}re[br][bc]=0;
    let i=br+1,k=0;while(i<fr.length-1&&k<11){if(re[i][bc]<ift)k++;else k=0;re[i][bc]=0;if(bc<87)re[i][bc+1]=0;if(bc>0)re[i][bc-1]=0;i++}const ie=i-1-k;i=br-1;k=0;
    while(i>0&&k<11){if(re[i][bc]<ift)k++;else k=0;re[i][bc]=0;if(bc<87)re[i][bc+1]=0;if(bc>0)re[i][bc-1]=0;i--}const is=i+1+k;if(is<0||ie>=fr.length||ie-is<=mnl)continue;
    ne.push({sf:is,df:ie-is,pm:bc+MO,amp:fr.slice(is,ie).reduce((a,r)=>a+r[bc],0)/(ie-is)})}return ne}
function mft(f){return(f*256)/SR}
function ntt(n){return n.map(n=>{const s=mft(n.sf);return{...n,st:s,dur:mft(n.sf+n.df)-s}})}

async function extract(model,mono,sampleRate,current,progress){
  const oc=new OfflineAudioContext(1,Math.ceil(mono.length*SR/sampleRate),SR);
  const src=oc.createBufferSource();const b=oc.createBuffer(1,mono.length,sampleRate);b.getChannelData(0).set(mono);src.buffer=b;src.connect(oc.destination);src.start();
  const a22=(await oc.startRendering()).getChannelData(0);if(!current())return;
  // The model discards 15 frames at each edge, including the final chunk.
  const AW=SR*2-256,OL=30*256,HS=AW-OL,pl=OL+a22.length;const pad=new Float32Array(pl);pad.set(a22,Math.floor(OL/2));
  const nF=Math.max(1,Math.ceil((pl-AW)/HS)+1);const allN=[];
  for(let i=0;i<nF;i++){const st=i*HS,en=st+AW;const fr=pad.slice(st,Math.min(en,pl));if(fr.length<512)break;
    if(!current())return;
    const inp=new Float32Array(AW);inp.set(fr.subarray(0,Math.min(AW,fr.length)));
    const tensors=tf.tidy(()=>{const tensor=tf.tensor(inp,[1,AW,1]);const res=model.execute(tensor,["Identity_1","Identity_2","Identity"]),no=15;
      return [res[0].slice([0,no,0],[-1,res[0].shape[1]-2*no,-1]).reshape([-1,res[0].shape[2]]),res[1].slice([0,no,0],[-1,res[1].shape[1]-2*no,-1]).reshape([-1,res[1].shape[2]])]});
    let fA,oA;try{[fA,oA]=await Promise.all(tensors.map(tensor=>tensor.array()))}finally{tf.dispose(tensors)}
    if(!current())return;
    const ns=otnp(fA,oA,.5,.3,5,true),off=i*(HS/256);ns.forEach(n=>n.sf+=off);allN.push(...ns);
    const pct=Math.round((i/nF)*100);progress(pct);await new Promise(resolve=>setTimeout(resolve,0))}
  return ntt(allN);
}
root.PitchReader={extract,url:"https://cdn.jsdelivr.net/npm/@spotify/basic-pitch/model/model.json"};
})(globalThis);
