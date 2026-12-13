import assert from 'node:assert/strict';
import './tool-core.js';
import './chord-playback.js';

const {fromNotes, fromAudio, reduceCenter, spectrum, live, beatGrid, songKey}=globalThis.Harmony;
const names=rows=>rows.map(row=>ToolCore.chordName(row.chord));
const block=(pitches,st=0,dur=2)=>pitches.map(pm=>({pm,st,dur,amp:.65}));
for (const [name, pitches] of Object.entries({
  C:[48,52,55], 'C/E':[40,48,55], 'G/B':[47,55,62], 'D/F#':[42,50,57],
  Cadd9:[48,52,55,62], Cmadd9:[48,51,55,62], C6:[48,52,55,57], Cm6:[48,51,55,57],
  G9:[43,47,50,53,57], Dm9:[50,53,57,60,64], Cmaj9:[48,52,55,59,62],
  G7sus4:[43,48,50,53], Cm7b5:[48,51,54,58], Cdim7:[48,51,54,57],
  Csus2:[48,50,55], Csus4:[48,53,55], Caug:[48,52,56]
})) {
  const rows=await fromNotes(block(pitches),2);
  assert.deepEqual(names(rows),[name]);
  assert.ok(rows[0].chord.confidence>.65);
  assert.deepEqual(new Set(ToolPlayback.chordNotes(rows[0].chord).map(n=>n%12)),new Set(pitches.map(n=>n%12)));
}
const progression=[[48,52,55],[45,48,52],[41,45,48],[43,47,50]];
for (const d of [.4,.5,1,2]) {
  const rows=await fromNotes(progression.flatMap((ch,i)=>block(ch,i*d,d)),4*d);
  assert.deepEqual(names(rows),['C','Am','F','G']);
  assert.equal(ToolCore.chordName(songKey(rows)),'C');
  rows.forEach((row,i)=>{
    assert.ok(Math.abs(row.st-i*d)<.06 && row.en<=4*d);
    if (i) assert.ok(row.st>=rows[i-1].en);
  });
}
assert.equal(beatGrid([0,.5,1,1.5,2,2.5,3]).period,.5);
assert.equal(beatGrid([0,.5,1]),null);
assert.deepEqual(await fromNotes([],1),[]);
assert.deepEqual(await fromNotes(block([52]),2),[]);
assert.deepEqual(await fromNotes(block([48,52,55]),2,()=>false),[]);
const gaps=await fromNotes([...block([48,52,55],0,1),...block([48,52,55],2,1)],3);
assert.equal(gaps.length,2);
assert.ok(gaps[1].st-gaps[0].en>.8);
const weak=await fromNotes(block([48,55]),2);
assert.ok(weak[0].chord.confidence<.65);
const picking=[50,57,60,66,60,57,60,66].flatMap((pm,i)=>block([pm],i*.25,Math.min(.62,2-i*.25)));
assert.deepEqual(names(await fromNotes(picking,2)),['D7']);
const melody=[...block([48,52,55]),...block([81],.7,.2)];
assert.deepEqual(names(await fromNotes(melody,2)),['C']);
const change=[...block([48,52,55],0,1),...block([40,48,55],1,1)];
assert.deepEqual(names(await fromNotes(change,2)),['C','C/E']);
const sr=44100;
const tone=(freqs,n=sr)=>Float32Array.from({length:n},(_,i)=>freqs.reduce((s,f)=>s+.12*Math.sin(2*Math.PI*f*i/sr),0));
assert.equal(live(spectrum(new Float32Array(32768),sr)),null);
assert.equal(live(spectrum(tone([110],32768),sr)),null);
const frame=spectrum(tone([82.41,130.81,196],32768),sr);
assert.equal(frame.bass,4);
assert.equal(ToolCore.chordName(live(frame)),'C/E');
const original=tone([130.81,196,329.63]);
const out=new Float32Array(sr);
reduceCenter(original,original,out,sr);
assert.deepEqual(out,original);
const separated=await fromAudio(original,sr,tone([82.41]),()=>true,async()=>{});
assert.deepEqual(names(separated),['C/E']);
assert.equal(separated[0].end,1);
const center=tone([880]), side=tone([196]), low=tone([82.41]);
const left=center.map((x,i)=>x+side[i]+low[i]);
const right=center.map((x,i)=>x-side[i]+low[i]);
reduceCenter(left,right,out,sr);
const gain=input=>out.reduce((s,x,i)=>s+x*input[i],0)/input.reduce((s,x)=>s+x*x,0);
assert.ok(gain(side)>.95 && gain(center)<.25 && gain(low)>.55);
console.log('PASS: extended chords, bass changes, rapid changes, picking, rests, key, beat, confidence, FFT, stems and mono fallback');

// Fusion must preserve a real inversion and fall back when no notes are detected.
const fused=await fromAudio(original,sr,tone([82.41]),()=>true,async()=>{},block([48,55,64],0,1));
assert.deepEqual(names(fused),['C/E']);
assert.deepEqual(await fromAudio(original,sr,null,()=>false,async()=>{},block([48,55,64])),[]);
