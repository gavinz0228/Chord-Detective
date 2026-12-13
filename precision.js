function validSeparation(result,left,right) {
  // A sum of all four stems should approximate the input on both channels.
  // Check before playback or analysis, including non-finite ONNX output.
  for (const channel of ['left','right']) {
    const source=channel==='left'?left:right;
    const tracks=['drums','bass','other','vocals'].map(k=>result?.[k]?.[channel]);
    if (!source.length || tracks.some(x=>x?.length!==source.length)) return false;
    const [drums,bass,other,vocals]=tracks;
    let energy=0, residual=0;
    for (let i=0;i<source.length;i++) {
      const diff=source[i]-(drums[i]+bass[i]+other[i]+vocals[i]);
      energy+=source[i]*source[i];
      residual+=diff*diff;
    }
    if (!Number.isFinite(residual) || residual>Math.max(energy*.25,source.length*1e-8)) return false;
  }
  return true;
}

let processor;

export async function separate(source, current, progress) {
  if (!processor) {
    const [ort, {DemucsProcessor, CONSTANTS}] = await Promise.all([
      import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.all.min.mjs'),
      import('https://cdn.jsdelivr.net/npm/demucs-web@1.0.2/src/index.js')
    ]);
    if (!current()) return;
    const model = new DemucsProcessor({ort, sessionOptions:{executionProviders:['wasm']}});
    await model.loadModel(CONSTANTS.DEFAULT_MODEL_URL);
    processor = model;
  }
  if (!current()) return;
  let input = source;
  if (source.sampleRate !== 44100) {
    const ctx = new OfflineAudioContext(Math.min(2,source.numberOfChannels),Math.ceil(source.duration*44100),44100);
    const node = ctx.createBufferSource();
    node.buffer = source;
    node.connect(ctx.destination);
    node.start();
    input = await ctx.startRendering();
  }
  if (!current()) return;
  const left = input.getChannelData(0);
  const right = input.numberOfChannels>1 ? input.getChannelData(1) : left.slice();
  processor.onProgress = ({progress:value})=>{if(current()) progress(Math.min(100,Math.round(value*100)))};
  try {
    const tracks = await processor.separate(left,right);
    if (!current()) return;
    if (!validSeparation(tracks,left,right)) throw Error('invalidStems');
    return tracks;
  } finally {
    processor.onProgress = ()=>{};
  }
}

export async function recognize(tracks, model, current, progress) {
  const mono = track=>track.left.map((x,i)=>(x+track.right[i])*.5);
  const audio = mono(tracks.other);
  let notes=[], fallback=!model;
  if(model) {
    try {
      notes=await PitchReader.extract(model,audio,44100,current,pct=>progress(Math.floor(pct*.7)));
    } catch (error) {
      fallback=true;
      console.warn('Using spectral fallback',error);
    }
  }
  if(!current()) return;
  const rows=await Harmony.fromAudio(audio,44100,mono(tracks.bass),current,async pct=>{
    progress(70+Math.floor(pct*.3));
    await new Promise(resolve=>setTimeout(resolve,0));
  },notes);
  return {fallback,rows:rows.map(({start:st,end:en,chord,pcs})=>({st,en,chord,pcs}))};
}
