import assert from "node:assert/strict";
import { createPitchDetector, encodeMelodyMidi, FRAME_INTERVAL, melodyTiming, midiFrequency, segmentMelody } from "./melody-core.mjs";

for (const rate of [44100, 48000]) {
  const detect = createPitchDetector(rate, 4096);
  assert.equal(detect(new Float32Array(4096)), null);
  for (const pitch of [36, 48, 57, 69, 84]) {
    const hz = midiFrequency(pitch);
    const frame = Float32Array.from({ length: 4096 }, (_, index) => {
      const phase = 2 * Math.PI * hz * index / rate;
      return .025 * Math.sin(phase) + .09 * Math.sin(2 * phase) + .035 * Math.sin(3 * phase);
    });
    assert.ok(Math.abs(detect(frame) - pitch) < .15, `Detect the fundamental of MIDI ${pitch} at ${rate} Hz`);
  }
  let seed = 137;
  const noise = Float32Array.from({ length: 4096 }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed / 2 ** 32 - 0.5) * .08;
  });
  assert.equal(detect(noise), null);
}

const pitches = [null, 60, 60, 61, 60, 60, null, null, null, 60, 60, 60, 60, 64, 64, 64];
const frames = pitches.map((midi, i) => ({ time: i * FRAME_INTERVAL, midi }));
const notes = segmentMelody(frames, pitches.length * FRAME_INTERVAL);
assert.deepEqual(notes.map(note => note.pitch), [60, 60, 64]);
assert.ok(notes[1].start - notes[0].end >= .07, "Keep a pause between repeated pitches");
assert.equal(notes[1].end, notes[2].start);
assert.equal(melodyTiming(notes, 120, false), notes, "Free timing is the default");
const snapped = melodyTiming(notes, 120, true);
assert.ok(snapped.every((note, i) => note.end > note.start && note.start % .125 === 0 && (!i || note.start >= snapped[i - 1].end)));
assert.notDeepEqual(snapped, notes);

const timed = [{ pitch: 60, start: .5, end: .75 }, { pitch: 64, start: 1, end: 1.5 }];
const bytes = Buffer.from(encodeMelodyMidi(timed, 120));
assert.equal(bytes.toString("ascii", 0, 4), "MThd");
assert.equal(bytes.readUInt16BE(12), 480);
assert.equal(bytes.toString("ascii", 14, 18), "MTrk");
assert.equal(bytes.readUInt32BE(18), bytes.length - 22);
assert.deepEqual([...bytes.subarray(32)], [
  0x83, 0x60, 0x90, 60, 84, 0x81, 0x70, 0x80, 60, 0,
  0x81, 0x70, 0x90, 64, 84, 0x83, 0x60, 0x80, 64, 0, 0, 0xff, 0x2f, 0,
], "MIDI notes and rests use the expected delta times");
console.log("PASS: harmonic-rich pitch detection, silence, repeated notes with rests, optional quantization, and MIDI timing.");
