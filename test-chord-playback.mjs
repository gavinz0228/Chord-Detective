import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class Param {
  value = 0; events = [];
  setValueAtTime(value, time) { this.value=value; this.events.push(['set',value,time]); }
  linearRampToValueAtTime(value, time) { this.value=value; this.events.push(['linear',value,time]); }
  exponentialRampToValueAtTime(value, time) { this.value=value; this.events.push(['exponential',value,time]); }
  setTargetAtTime(value, time) { this.value=value; this.events.push(['target',value,time]); }
  cancelAndHoldAtTime(time) { this.events.push(['hold',time]); }
}
class Context {
  currentTime=10; state='running'; destination={}; oscillators=[]; sources=[]; gains=[];
  createGain() { const gain={gain:new Param(),connect(target){this.target=target;},disconnect(){this.disconnected=true;}};this.gains.push(gain);return gain; }
  createDynamicsCompressor() { return {threshold:{},knee:{},ratio:{},attack:{},release:{},connect(){},disconnect(){}}; }
  createOscillator() {
    const osc={frequency:{value:0},stops:[],connect(){},disconnect(){this.disconnected=true;},start(time){this.startTime=time;},stop(time){this.stops.push(time);}};
    this.oscillators.push(osc);return osc;
  }
  createBufferSource() {
    const source={connect(){},disconnect(){},start(...args){this.startArgs=args;},stop(){this.stopped=true;}};
    this.sources.push(source);return source;
  }
}
const timers=new Map();let timerId=0;
const sandbox=vm.createContext({setInterval(fn){timers.set(++timerId,fn);return timerId;},clearInterval(id){timers.delete(id);}});
vm.runInContext(fs.readFileSync(new URL('chord-playback.js',import.meta.url),'utf8'),sandbox);
const {chordNotes,createEngine}=sandbox.ToolPlayback;
const notes=(name,root=0,transpose=0)=>Array.from(chordNotes({root,suffix:name},transpose));
assert.deepEqual(notes(''),[36,48,52,55]);
assert.deepEqual(notes('m7'),[36,48,51,55,58]);
assert.deepEqual(notes('maj7'),[36,48,52,55,59]);
assert.deepEqual(notes('dim7'),[36,48,51,54,57]);
assert.deepEqual(notes('m7b5'),[36,48,51,54,58]);
assert.deepEqual(notes('sus4'),[36,48,53,55]);
assert.deepEqual(notes('6/9'),[36,48,52,55,57,62]);
assert.deepEqual(notes('/E',0,2),[42,50,54,57]);
assert.deepEqual(Array.from(chordNotes(null)),[]);
const context=new Context(),engine=createEngine(context);
const source=context.createBufferSource();engine.connectSource(source);
const segments=[{st:.25,en:.6,chord:{root:0,suffix:''}},{start:.8,end:1.5,chord:{root:5,suffix:'m'}}];
engine.setTimeline(segments);engine.start(10,0,2);
assert.equal(context.oscillators.length,8);
assert.deepEqual(context.oscillators.map(osc=>osc.startTime),[10.25,10.25,10.25,10.25,10.8,10.8,10.8,10.8]);
assert.equal(context.oscillators[0].stops[0],10.605);
const created=context.oscillators.length;engine.setTimeline(segments);
assert.equal(context.oscillators.length,created,'filter/language redraws must not retrigger notes');
engine.stop();assert.equal(timers.size,0);
assert.ok(context.oscillators.every(osc=>osc.stops.at(-1)===10.02),'pause cancels current and future voices');
engine.start(10,1,2);
assert.equal(context.oscillators.length,created+4,'seek starts only the chord under the cursor');
assert.equal(context.oscillators.at(-1).startTime,10);
assert.equal(context.oscillators.at(-1).stops[0],10.505);
engine.setEnabled(false);const disabledCount=context.oscillators.length;
context.currentTime=10.1;engine.setEnabled(true);
assert.equal(context.oscillators.length,disabledCount+4,'reenabling picks up the current chord');
assert.equal(context.oscillators.at(-1).startTime,10.1);
engine.setTimeline(segments,2);
assert.ok(context.oscillators.at(-1).frequency.value>0);
assert.equal(segments[1].chord.root,5,'listening transposition never changes saved results');
const defaultCtx=new Context();createEngine(defaultCtx);
assert.equal(defaultCtx.gains[0].gain.value,.5,'music bus defaults to 50%');
assert.equal(defaultCtx.gains[1].gain.value,1,'chord bus defaults to 100%');
engine.setVolume('music',0);assert.equal(context.gains[0].gain.value,0);
assert.equal(context.gains[1].gain.value,1,'muting the recording keeps the chord bus independent');
engine.setVolume('chords',.7);assert.equal(context.gains[1].gain.value,.7);
engine.setTimeline([]);assert.equal(timers.size,0);engine.dispose();

const laterContext=new Context(),later=createEngine(laterContext);
later.setTimeline([{start:3,end:4,chord:{root:9,suffix:'m'}}]);later.start(10,0,5);
assert.equal(laterContext.oscillators.length,0,'long songs schedule a bounded window');
laterContext.currentTime=12;for(const tick of [...timers.values()])tick();
assert.equal(laterContext.oscillators[0].startTime,13,'timer jitter does not shift the audio clock boundary');
later.stop();assert.equal(timers.size,0);

// Exercise the real page transports, including resume races and seek/pause.
for(const page of ['index.html','index_demucs.html']) {
  const main=page==='index.html',html=fs.readFileSync(new URL(page,import.meta.url),'utf8');
  const ctx=new Context(),buffer={duration:10};
  const state=main?{buf:buffer,ctx,playToken:0,pa:0,sa:0,playing:false,src:null}: {buffer,audioContext:ctx,playToken:0,pausedAt:0,startedAt:0,playing:false,source:null};
  const mixer={starts:[],stops:0,connectSource(){},start(...args){this.starts.push(args);},stop(){this.stops++;}};
  const ui=()=>({style:{},classList:{remove(){}}});
  const globals={S:state,state,chordPlayback:mixer,AudioContext:Context,cl:(v,l,h)=>Math.max(l,Math.min(h,v)),cancelAnimationFrame(){},setPlayUi(){},syncActiveRow(){},upPh(){},setPlayIcon(){},updatePlayhead(){},tickPlayback(){},renderResults(){},setStatus(){},$:ui,console};
  const scope=vm.createContext(globals);
  if(main){
    vm.runInContext(html.slice(html.indexOf('async function playAt(t)'),html.indexOf('function setPlayUi(')),scope);
    vm.runInContext(html.slice(html.indexOf('function stopPlay(reset='),html.indexOf('// ============ EVENTS')),scope);
  }else{
    vm.runInContext(html.slice(html.indexOf('async function playFrom(offset)'),html.indexOf('function tickPlayback()')),scope);
    vm.runInContext(html.slice(html.indexOf('function getCurTime()'),html.indexOf('function visibleTime()')),scope);
  }
  const start=offset=>vm.runInContext(`${main?'playAt':'playFrom'}(${offset})`,scope);
  const stop=()=>vm.runInContext(main?'stopPlay(false)':'stopPlayback(false)',scope);
  await start(2);assert.deepEqual(ctx.sources[0].startArgs,[10.02,2],page);
  assert.deepEqual(Array.from(mixer.starts[0]),[10.02,2,10],page+' music and chords share an epoch');
  ctx.currentTime=11;stop();assert.ok(Math.abs((main?state.pa:state.pausedAt)-2.98)<1e-8,page+' pause preserves exact position');
  await start(5);const current=main?state.src:state.source;
  ctx.sources[0].onended();assert.equal(main?state.src:state.source,current,page+' stale ended event cannot stop a seek');
  stop();ctx.state='suspended';let resume;ctx.resume=()=>new Promise(resolve=>{resume=resolve;});
  const before=ctx.sources.length,pending=start(1);stop();resume();await pending;
  assert.equal(ctx.sources.length,before,page+' pause during suspended-context resume cancels playback');
  const first=start(1),resolveFirst=resume,second=start(3),resolveSecond=resume;
  resolveSecond();await second;resolveFirst();await first;
  assert.equal(ctx.sources.length,before+1,page+' only the latest rapid seek starts');
  assert.equal(ctx.sources.at(-1).startArgs[1],3);
  stop();
  assert.match(html,/chord-playback\.js\?v=20261213-harmony/);
  assert.match(html,/chordPlayback\.refresh\(\)/);
}
console.log('PASS: chord/slash voicings, exact clock scheduling, seeks, gaps, mute/volume, live edits/transposition, bounded scheduling, cleanup and both real page transports including async resume races.');
