// Pitch detection uses YIN's cumulative mean normalized difference.
export const FRAME_INTERVAL = 0.025;
export const RECORDING_LIMIT = 60;
export const NOTE_MIN = 36;
export const NOTE_MAX = 84;
const TICKS_PER_BEAT = 480;
const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export const midiFrequency = pitch => 440 * 2 ** ((pitch - 69) / 12);
export const noteName = pitch => NOTE_NAMES[pitch % 12] + (Math.floor(pitch / 12) - 1);

export function createPitchDetector(sampleRate, frameSize) {
  // Average samples before decimation to suppress high harmonics and keep work
  // per frame small enough to run alongside the interface on a phone.
  const stride = Math.max(1, Math.floor(sampleRate / 20000));
  const rate = sampleRate / stride;
  const size = Math.floor(frameSize / stride);
  const signal = new Float32Array(size);
  const minLag = Math.max(2, Math.floor(rate / midiFrequency(NOTE_MAX + 1)));
  const maxLag = Math.min(Math.ceil(rate / midiFrequency(NOTE_MIN - 1)), Math.floor(size / 2));
  const differences = new Float32Array(maxLag + 1);

  return frame => {
    let mean = 0;
    for (let i = 0; i < size; i++) {
      let sum = 0;
      for (let j = 0; j < stride; j++) sum += frame[i * stride + j];
      signal[i] = sum / stride;
      mean += signal[i];
    }
    mean /= size;
    let energy = 0;
    for (const value of signal) energy += (value - mean) ** 2;
    if (Math.sqrt(energy / size) < 0.004 || minLag >= maxLag) return null;

    const length = size - maxLag;
    let running = 0;
    differences[0] = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < length; i++) {
        const delta = signal[i] - signal[i + lag];
        sum += delta * delta;
      }
      running += sum;
      differences[lag] = running > 0 ? sum * lag / running : 1;
    }
    for (let lag = minLag; lag < maxLag; lag++) {
      if (differences[lag] >= 0.16) continue;
      while (lag < maxLag && differences[lag + 1] < differences[lag]) lag++;
      const left = differences[lag - 1];
      const center = differences[lag];
      const right = differences[lag + 1] ?? center;
      const curvature = left + right - 2 * center;
      const adjustment = curvature > 0 ? Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature))) : 0;
      const midi = 69 + 12 * Math.log2(rate / (lag + adjustment) / 440);
      return midi >= NOTE_MIN - 0.5 && midi < NOTE_MAX + 0.5 ? midi : null;
    }
    return null;
  };
}

export function segmentMelody(frames, duration) {
  const notes = [];
  const rounded = frames.map(frame => frame.midi === null ? null : Math.round(frame.midi));
  let pitch = null;
  let first = 0;
  for (let i = 0; i <= frames.length; i++) {
    let next = i < rounded.length ? rounded[i] : null;
    // Repair a single ambiguous frame only if both neighbours agree and
    // sampling was continuous. Leave real silences and missed frames as rests.
    if (i > 0 && i + 1 < frames.length &&
        frames[i + 1].time - frames[i - 1].time < FRAME_INTERVAL * 3 &&
        rounded[i - 1] === rounded[i + 1]) next = rounded[i - 1];
    const discontinuity = i > 0 && i < frames.length && frames[i].time - frames[i - 1].time > FRAME_INTERVAL * 2.5;
    if (pitch === next && !discontinuity) continue;
    if (pitch !== null) {
      const start = frames[first].time;
      const end = Math.min(duration, frames[i]?.time ?? Infinity, frames[i - 1].time + FRAME_INTERVAL);
      if (end - start >= 0.06) notes.push({ pitch, start, end });
    }
    pitch = next;
    first = i;
  }
  return notes;
}

export function melodyTiming(notes, bpm, snap) {
  if (!snap) return notes;
  const step = 60 / bpm / 4;
  let previousEnd = 0;
  return notes.map(note => {
    const start = Math.max(previousEnd, Math.round(note.start / step) * step);
    const end = Math.max(start + step, Math.round(note.end / step) * step);
    previousEnd = end;
    return { ...note, start, end };
  });
}

function variableLength(value) {
  const bytes = [value & 0x7f];
  for (value >>>= 7; value; value >>>= 7) bytes.unshift((value & 0x7f) | 0x80);
  return bytes;
}

export function encodeMelodyMidi(notes, bpm) {
  const tempo = Math.round(60_000_000 / bpm);
  const track = [0, 0xff, 0x51, 3, (tempo >>> 16) & 0xff, (tempo >>> 8) & 0xff, tempo & 0xff, 0, 0xc0, 0];
  const toTick = seconds => Math.round(seconds * bpm / 60 * TICKS_PER_BEAT);
  let previousEnd = 0;
  for (const note of notes) {
    const start = Math.max(previousEnd, toTick(note.start));
    const end = Math.max(start + 1, toTick(note.end));
    track.push(...variableLength(start - previousEnd), 0x90, note.pitch, 84);
    track.push(...variableLength(end - start), 0x80, note.pitch, 0);
    previousEnd = end;
  }
  track.push(0, 0xff, 0x2f, 0);
  const size = track.length;
  return Uint8Array.from([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, TICKS_PER_BEAT >>> 8, TICKS_PER_BEAT & 0xff,
    0x4d, 0x54, 0x72, 0x6b, size >>> 24, size >>> 16, size >>> 8, size, ...track,
  ]);
}
