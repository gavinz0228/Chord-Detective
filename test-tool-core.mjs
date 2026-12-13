import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { IDBFactory } from 'fake-indexeddb';

const sandbox = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('tool-core.js', import.meta.url), 'utf8'), sandbox);
const core = sandbox.ToolCore;
const tasks = core.createTasks(), first = tasks.next(), second = tasks.next();
assert.equal(tasks.current(first), false); assert.equal(tasks.current(second), true);
assert.equal(core.chordName(core.parseChord('Bbmaj7')), 'A#maj7');
assert.equal(core.chordName(core.parseChord('D/F#')), 'D/F#');
const slashChord=core.parseChord('C/G');
assert.equal(core.transposeChordName(slashChord,2),'D/A');
assert.equal(core.transposeChordName(slashChord,-2,true),'Bb/F');
assert.equal(core.transposeChordName(core.parseChord('D/F#'),-2),'C/E');
assert.equal(core.transposeChordName(core.parseChord('B/F#'),1),'C/G');
assert.equal(core.transposeChordName(core.parseChord('Bb/D'),2,true),'C/E');
assert.equal(core.transposeChordName(core.parseChord('C7(b5)/Gb'),2),'D7(b5)/G#');
assert.equal(core.transposeChordName({root:0,suffix:'/E♭'},2,true),'D/F');
assert.equal(core.transposeChordName({root:0,suffix:'6/9'},2),'D6/9','Numeric chord extensions are not slash bass notes');
assert.equal(core.transposeChordName({root:0,suffix:'m7'},-1),'Bm7');
assert.equal(core.chordName(slashChord),'C/G','Display transposition must not mutate stored/exported chords');
const slashExport=JSON.parse(core.exportData([{start:0,end:1,chord:slashChord}],'json','fixture'));
assert.equal(slashExport.segments[0].chord,'C/G');
assert.throws(() => core.parseChord('<img src=x>'), /invalidChord/);
assert.throws(() => core.parseChord('=SUM(1)'), /invalidChord/);
// Whole-chord replacement includes hidden rows and enharmonic spellings without
// changing timings, scores or engine metadata, or matching unrelated qualities.
const bulkRows = ['C#7/E#', 'Db7/F', 'C#7', 'C#m7/E#', 'C#M7/E#', 'C#7/G#'].map((name, i) => ({
  start: i + .12345, end: i + .98765, chord: { ...core.parseChord(name), confidence: i / 10 }, pcs: [i],
}));
const beforeBulk = JSON.stringify(bulkRows);
const bulkResult = core.replaceChordMatches(bulkRows, bulkRows[0].chord, core.parseChord('D7/F#'));
assert.equal(bulkResult.count, 2);
assert.equal(JSON.stringify(bulkRows), beforeBulk, 'Bulk replacement must not mutate existing results or undo snapshots');
assert.deepEqual(Array.from(bulkResult.segments, row => core.chordName(row.chord)), ['D7/F#', 'D7/F#', 'C#7', 'C#m7/E#', 'C#M7/E#', 'C#7/G#']);
for (let i = 0; i < bulkRows.length; i++) {
  const row = bulkResult.segments[i];
  assert.equal(row.start, bulkRows[i].start); assert.equal(row.end, bulkRows[i].end);
  assert.equal(row.chord.confidence, bulkRows[i].chord.confidence);
  assert.deepEqual(row.pcs, bulkRows[i].pcs);
  assert.equal(!!row.edited, i < 2);
}
assert.equal(core.replaceChordMatches(bulkRows, core.parseChord('C'), core.parseChord('G')).count, 0);
assert.equal(core.replaceChordMatches([], core.parseChord('C'), core.parseChord('G')).count, 0);
assert.throws(() => core.validateFile({ size: 65 * 1024 * 1024 }), /fileTooLarge/);
assert.throws(() => core.validateDuration(301, true), /separationTooLong/);
assert.throws(() => core.validateDuration(901), /audioTooLong/);
const segments = [{ start: 0, end: 2, chord: { root: 0, suffix: '', confidence: 0 } }, { start: 2, end: 4, chord: { root: 9, suffix: 'm', confidence: .7 } }];
core.validateSegment(segments, 0, 0, 1.9, 4);
assert.throws(() => core.validateSegment(segments, 0, 0, 2.1, 4), /overlapTime/);
assert.throws(() => core.validateSegment(segments, 0, NaN, 2, 4), /invalidTime/);
const json = JSON.parse(core.exportData(segments, 'json', 'fixture'));
assert.equal(json.segments[0].matchScore, 0);
assert.equal(json.tuning, 'original');
assert.equal(json.segments[1].chord, 'Am');
assert.match(core.exportData(segments, 'csv', ''), /0,2,C,0,false/);
assert.match(core.exportData(segments, 'txt', ''), /2\.00–4\.00\tAm/);
const preciseSegs = [{ start: 1.23456, end: 2.98765, chord: { root: 0, suffix: '', confidence: .8 } }];
assert.equal(JSON.parse(core.exportData(preciseSegs, 'json', '')).segments[0].start, 1.23456);
assert.match(core.exportData(preciseSegs, 'csv', ''), /1\.23456,2\.98765,C/);
assert.match(core.exportData(preciseSegs, 'txt', ''), /1\.23456–2\.98765\tC/);

// Seed an old v1 database and verify the upgrade preserves audio/results while
// history listing returns metadata only. No production/browser storage is touched.
const idb = new IDBFactory();
const old = await new Promise((resolve, reject) => {
  const r = idb.open('chord-detective', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' });
  r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
});
const audio = new Uint8Array([1, 2, 3, 4]).buffer;
await new Promise((resolve, reject) => {
  const tx = old.transaction('songs', 'readwrite');
  tx.objectStore('songs').put({ id: 'old', name: 'Old song', audioData: audio, results: segments });
  tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
});
old.close();
const storage = core.createStorage(idb);
let listed = await storage.list();
assert.equal(listed.length, 1);
assert.equal(listed[0].audioData, undefined);
assert.equal(listed[0].results, undefined);
assert.equal((await storage.get('old')).audioData.byteLength, 4);
await storage.put({ id: 'new', name: 'New song', size: 4, audioData: audio, results: segments, lastOpened: 2 });
assert.equal((await storage.list()).length, 2);
await storage.remove('old');
assert.equal(await storage.get('old'), undefined);
assert.equal((await storage.list()).length, 1);
await storage.clear();
assert.equal((await storage.list()).length, 0);
assert.equal(await storage.get('new'), undefined);
await storage.put({ id:'empty-edited', name:'Deliberately empty', audioData:audio, results:[], resultsReady:true });
assert.equal((await storage.get('empty-edited')).resultsReady,true,'An intentionally empty edit must stay empty on restore');
await assert.rejects(core.createStorage({ open() { throw Error('Storage disabled'); } }).list(), /Storage disabled/);

// Run the actual analysis function with controllable audio rendering to simulate
// song switching and failures at await boundaries.
const main = fs.readFileSync(new URL('index.html', import.meta.url), 'utf8');
const displayContext=vm.createContext({ToolCore:core,S:{transpose:2},$:()=>({value:'sharp'})});
vm.runInContext(main.match(/function displayChord\(chord\)\{[^\n]+/)[0],displayContext);
assert.equal(displayContext.displayChord(slashChord),'D/A','Main-page display uses slash-aware transposition');
assert.match(main,/\$\{displayChord\(r.chord\)\}/,'Table uses the shared formatter');
assert.match(main,/textContent=displayChord\(r.chord\)/,'Playback readout uses the shared formatter');
const source = main.slice(main.indexOf('async function analyzeFile(){'), main.indexOf('function showSkeleton'));
let renderResolve, renderReject, saved = 0, hidden = 0, status;
const bufferA = { sampleRate: 48000, duration: 1 }, bufferB = { sampleRate: 48000, duration: 2 };
const S = { buf: bufferA, ml: true, mode: 'file', res: [] };
const guard = core.createTasks();
const nodes = new Map();
function node(id) { if (!nodes.has(id)) nodes.set(id, { classList: { add() {}, remove() {} } }); return nodes.get(id); }
class AudioFixture {
  constructor() { this.destination = {}; }
  createBufferSource() { return { connect() {}, start() {} }; }
  createBuffer() { return { getChannelData: () => new Float32Array(48000) }; }
  startRendering() { return new Promise((resolve, reject) => { renderResolve = resolve; renderReject = reject; }); }
}
const ctx = vm.createContext({
  S, analysisTasks: guard, fileDecoding: false, resultEditor: { reset() {}, busy() {} },
  $: node, stopPlay() {}, showSkeleton() {}, hideSkeleton() { hidden++; },
  setStatus(key) { status = key; }, analysisRunning: false,
  mixMono: () => new Float32Array(48000), OfflineAudioContext: AudioFixture, SR: 22050,
  renderRes() {}, drawWaveform() {}, async persistSong() { saved++; }, console: { error() {} }
});
ctx.setTimeout=setTimeout;
vm.runInContext(fs.readFileSync(new URL('chord-playback.js',import.meta.url),'utf8'),ctx);
vm.runInContext(source, ctx);
const staleAnalysis = vm.runInContext('analyzeFile()', ctx);
guard.next(); S.buf = bufferB; S.res = [{ belongsTo: 'B' }];
renderResolve({ getChannelData: () => new Float32Array(22050) });
await staleAnalysis;
assert.equal(S.res[0].belongsTo, 'B'); assert.equal(saved, 0, 'Old task must not save into the new song');
S.resultsReady=true;
const failingAnalysis = vm.runInContext('analyzeFile()', ctx);
renderReject(Error('Fixture inference/render failure'));
await failingAnalysis;
assert.equal(status, 'analysisFailed'); assert.equal(hidden, 1);
assert.equal(S.res[0].belongsTo,'B','Reanalysis failure preserves existing edits');
assert.equal(S.resultsReady,true);
assert.equal(node('loadModelBtn').hidden,true);
S.resultsReady=false; S.res=[];
assert.equal(ctx.analysisRunning, false);
let disposed=0;
const output={shape:[1,100,88],slice(){return this},reshape(){return this},async array(){throw Error('Fixture tensor read failure')}};
S.model={execute:()=>[output,output]};
Object.assign(ctx,{
  tf:{tensor:()=>({}),tidy:work=>work(),dispose:tensors=>{disposed+=tensors.length}},
  updateSkeleton(){},zz:async()=>{}
});
const tensorFailure=vm.runInContext('analyzeFile()',ctx);
renderResolve({getChannelData:()=>new Float32Array(22050)});
await tensorFailure;
assert.equal(disposed,2,'Tensor outputs must be released even when reading them fails');
assert.equal(status,'analysisFailed');
assert.equal(node('loadModelBtn').hidden,false);
assert.equal(node('loadModelBtn').disabled,false);
console.log('PASS: task isolation, segment validation, safe chord/export handling, v1 storage migration, metadata-only listing, clear/delete, storage failure, analysis cancellation/retry cleanup');
