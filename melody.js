import { createPitchDetector, encodeMelodyMidi, FRAME_INTERVAL, melodyTiming, midiFrequency, NOTE_MAX, NOTE_MIN, noteName, RECORDING_LIMIT, segmentMelody } from "./melody-core.mjs";

const i18n = window.ChordI18n;
const t = i18n.t;
i18n.register({
  en: {
    melodyTitle: "Hum to Melody | ChordDetective", melodyBack: "ChordDetective",
    melodyIntro: "Hum or sing a melody to turn it into notes you can play back and edit. Record up to 60 seconds. Your audio stays on this device.",
    melodyRecording: "Recording", melodyStart: "Start recording", melodyStop: "Stop recording", melodyPitch: "Current pitch", melodyTime: "Elapsed",
    melodyReady: "Hum in a quiet room. You can leave natural pauses between notes.", melodyPermission: "Waiting for microphone access…",
    melodyActive: "Recording. Hum one note at a time.", melodyRecorded: "Recording complete. You can adjust the notes below.",
    melodyInterrupted: "The microphone stopped. Any notes already recorded are shown below.",
    melodyEmpty: "No clear notes found. Try moving closer to the microphone and holding each note a little longer.",
    melodyUnavailable: "Microphone recording requires a supported browser and a secure connection.",
    melodyDenied: "Microphone access was denied. Allow access in your browser settings and try again.",
    melodyMicError: "Could not start the microphone. Check that it is connected and available.",
    melodyResult: "Recognized notes", melodyCount: "{count} notes", melodyPlay: "Play melody", melodyStopPlay: "Stop playback",
    melodyPlayError: "Could not play the melody. Check audio output and try again.",
    melodyExport: "Export MIDI", melodySnap: "Snap to 16th notes", melodyTempo: "Tempo",
    melodyPitchLabel: "Pitch", melodyOnset: "Start", melodyLength: "Length", melodyEdit: "Edit",
    melodyDown: "Lower note {index} by a semitone", melodyUp: "Raise note {index} by a semitone", melodyRemove: "Delete note {index}",
  },
  "zh-CN": {
    melodyTitle: "哼唱转旋律｜和弦侦查员", melodyBack: "和弦侦查员",
    melodyIntro: "清唱或哼一段旋律，把它变成可试听、编辑的音符。每次最多 60 秒，声音只在本机分析。",
    melodyRecording: "录音", melodyStart: "开始录音", melodyStop: "停止录音", melodyPitch: "当前音高", melodyTime: "录音时长",
    melodyReady: "请在安静的环境中哼唱，音与音之间可以自然停顿。", melodyPermission: "等待麦克风授权…",
    melodyActive: "录音中，请一次哼一个音。", melodyRecorded: "录音完成，可以在下方调整音符。",
    melodyInterrupted: "麦克风已停止，已识别的音符会保留在下方。",
    melodyEmpty: "没有识别到清晰的音符。请靠近麦克风，每个音哼得稍长一些。",
    melodyUnavailable: "录音需要支持麦克风的浏览器和安全连接。",
    melodyDenied: "麦克风权限未开启，请在浏览器设置中允许后重试。",
    melodyMicError: "无法启动麦克风，请检查设备是否可用。",
    melodyResult: "识别结果", melodyCount: "{count} 个音符", melodyPlay: "试听旋律", melodyStopPlay: "停止试听",
    melodyPlayError: "无法播放旋律，请检查音频输出后重试。",
    melodyExport: "导出 MIDI", melodySnap: "对齐到十六分音符", melodyTempo: "速度",
    melodyPitchLabel: "音高", melodyOnset: "开始", melodyLength: "时长", melodyEdit: "编辑",
    melodyDown: "第 {index} 个音符降低半音", melodyUp: "第 {index} 个音符升高半音", melodyRemove: "删除第 {index} 个音符",
  },
  "zh-TW": {
    melodyTitle: "哼唱轉旋律｜和弦偵查員", melodyBack: "和弦偵查員",
    melodyIntro: "清唱或哼一段旋律，把它變成可試聽、編輯的音符。每次最多 60 秒，聲音只在本機分析。",
    melodyRecording: "錄音", melodyStart: "開始錄音", melodyStop: "停止錄音", melodyPitch: "目前音高", melodyTime: "錄音時長",
    melodyReady: "請在安靜的環境中哼唱，音與音之間可以自然停頓。", melodyPermission: "等待麥克風授權…",
    melodyActive: "錄音中，請一次哼一個音。", melodyRecorded: "錄音完成，可以在下方調整音符。",
    melodyInterrupted: "麥克風已停止，已辨識的音符會保留在下方。",
    melodyEmpty: "沒有辨識到清晰的音符。請靠近麥克風，每個音哼得稍長一些。",
    melodyUnavailable: "錄音需要支援麥克風的瀏覽器和安全連線。",
    melodyDenied: "麥克風權限未開啟，請在瀏覽器設定中允許後重試。",
    melodyMicError: "無法啟動麥克風，請檢查裝置是否可用。",
    melodyResult: "辨識結果", melodyCount: "{count} 個音符", melodyPlay: "試聽旋律", melodyStopPlay: "停止試聽",
    melodyPlayError: "無法播放旋律，請檢查音訊輸出後重試。",
    melodyExport: "匯出 MIDI", melodySnap: "對齊到十六分音符", melodyTempo: "速度",
    melodyPitchLabel: "音高", melodyOnset: "開始", melodyLength: "時長", melodyEdit: "編輯",
    melodyDown: "第 {index} 個音符降低半音", melodyUp: "第 {index} 個音符升高半音", melodyRemove: "刪除第 {index} 個音符",
  },
});

const $ = id => document.getElementById(id);
const record = $("record");
const play = $("play");
const result = $("result");
const table = $("notes");
const timeline = $("timeline");
const audioConstructor = window.AudioContext || window.webkitAudioContext;
let notes = [];
let session = null;
let pendingRecording = null;
let playing = null;
let status = "melodyReady";
let playFailed = false;

function setStatus(key) {
  status = key;
  $("recordStatus").textContent = t(key);
}

function refreshButtons() {
  record.textContent = t(session ? "melodyStop" : "melodyStart");
  record.disabled = Boolean(pendingRecording);
  record.classList.toggle("is-recording", Boolean(session));
  play.textContent = t(playing ? "melodyStopPlay" : "melodyPlay");
  play.disabled = !notes.length;
  $("exportMidi").disabled = !notes.length;
  $("playError").hidden = !playFailed;
  $("playError").textContent = playFailed ? t("melodyPlayError") : "";
}

function updateClock(seconds) {
  const whole = Math.floor(seconds);
  $("clock").textContent = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")} / 1:00`;
  $("clock").dateTime = `PT${whole}S`;
}

function releaseAudio(context, stream) {
  stream?.getTracks().forEach(track => track.stop());
  if (context && context.state !== "closed") void context.close().catch(() => {});
}

async function startRecording() {
  if (!audioConstructor || !navigator.mediaDevices?.getUserMedia) {
    setStatus("melodyUnavailable");
    return;
  }
  stopPlayback();
  const request = {};
  pendingRecording = request;
  setStatus("melodyPermission");
  refreshButtons();
  try {
    request.context = new audioConstructor();
    const audioReady = request.context.resume().then(() => true, () => false);
    request.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (pendingRecording !== request) {
      releaseAudio(request.context, request.stream);
      return;
    }
    if (!await audioReady || pendingRecording !== request) throw new Error("Audio context unavailable");

    const analyser = request.context.createAnalyser();
    analyser.fftSize = 4096;
    request.context.createMediaStreamSource(request.stream).connect(analyser);
    const frame = new Float32Array(analyser.fftSize);
    const detect = createPitchDetector(request.context.sampleRate, frame.length);
    const active = { ...request, frames: [], startedAt: performance.now(), timer: null };
    for (const track of active.stream.getAudioTracks()) {
      track.addEventListener("ended", () => { if (session === active) stopRecording("melodyInterrupted"); }, { once: true });
    }
    if (active.stream.getAudioTracks().every(track => track.readyState === "ended")) throw new Error("Microphone closed");
    session = active;
    updateClock(0);
    $("pitch").textContent = "—";
    result.hidden = true;
    setStatus("melodyActive");
    active.timer = window.setInterval(() => {
      const time = (performance.now() - active.startedAt) / 1000;
      if (time >= RECORDING_LIMIT) { stopRecording(); return; }
      analyser.getFloatTimeDomainData(frame);
      const midi = detect(frame);
      active.frames.push({ time, midi });
      $("pitch").textContent = midi === null ? "—" : noteName(Math.round(midi));
      updateClock(time);
    }, FRAME_INTERVAL * 1000);
  } catch (error) {
    releaseAudio(request.context, request.stream);
    if (pendingRecording === request) setStatus(error.name === "NotAllowedError" ? "melodyDenied" : "melodyMicError");
  } finally {
    if (pendingRecording === request) pendingRecording = null;
    refreshButtons();
  }
}

function stopRecording(message = "melodyRecorded") {
  const active = session;
  if (!active) return;
  session = null;
  window.clearInterval(active.timer);
  const duration = Math.min(RECORDING_LIMIT, (performance.now() - active.startedAt) / 1000);
  releaseAudio(active.context, active.stream);
  updateClock(duration);
  $("pitch").textContent = "—";
  notes = segmentMelody(active.frames, duration);
  playFailed = false;
  setStatus(notes.length ? message : "melodyEmpty");
  render();
}

const tempo = () => Math.max(40, Math.min(240, Math.round(Number($("bpm").value) || 100)));
const timedNotes = () => melodyTiming(notes, tempo(), $("snap").checked);
const formatSeconds = seconds => `${seconds.toFixed(2)} s`;

function render(focus = null) {
  result.hidden = Boolean(session) || !notes.length;
  $("noteCount").textContent = t("melodyCount", { count: notes.length });
  const rows = timedNotes().map((note, index) => {
    const row = document.createElement("tr");
    for (const value of [index + 1, noteName(note.pitch), formatSeconds(note.start), formatSeconds(note.end - note.start)]) {
      row.insertCell().textContent = value;
    }
    const actions = row.insertCell();
    const group = document.createElement("div");
    group.className = "melody-note-actions";
    for (const [action, label, symbol, disabled] of [
      ["down", "melodyDown", "−", note.pitch <= NOTE_MIN],
      ["up", "melodyUp", "+", note.pitch >= NOTE_MAX],
      ["remove", "melodyRemove", "×", false],
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.dataset.index = index;
      button.setAttribute("aria-label", t(label, { index: index + 1 }));
      button.textContent = symbol;
      button.disabled = disabled;
      group.append(button);
    }
    actions.append(group);
    return row;
  });
  table.replaceChildren(...rows);
  if (focus) {
    const target = table.querySelector(`[data-index="${focus.index}"][data-action="${focus.action}"]`);
    if (target && !target.disabled) target.focus();
    else (table.querySelector(`[data-index="${focus.index}"]:enabled`) || record).focus();
  }
  refreshButtons();
  drawTimeline();
}

function drawTimeline(time = null) {
  if (result.hidden) return;
  const sequence = timedNotes();
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const { clientWidth: width, clientHeight: height } = timeline;
  if (!width || !height) return;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (timeline.width !== pixelWidth || timeline.height !== pixelHeight) {
    timeline.width = pixelWidth;
    timeline.height = pixelHeight;
  }
  const ctx = timeline.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const pad = 12;
  const duration = Math.max(1, sequence.at(-1)?.end || 0);
  const pitches = sequence.map(note => note.pitch);
  const low = Math.min(...pitches) - 1;
  const high = Math.max(low + 4, Math.max(...pitches) + 1);
  const x = seconds => pad + seconds / duration * (width - pad * 2);
  const y = pitch => pad + (high - pitch) / (high - low) * (height - pad * 2);
  const gridStep = duration > 20 ? 5 : duration > 8 ? 2 : 1;
  ctx.fillStyle = "#dce5dc";
  for (let sec = gridStep; sec < duration; sec += gridStep) ctx.fillRect(x(sec), pad, 1, height - pad * 2);
  for (const note of sequence) {
    ctx.fillStyle = time !== null && time >= note.start && time < note.end ? "#a94325" : "#235448";
    ctx.fillRect(x(note.start), y(note.pitch) - 3, Math.max(2, x(note.end) - x(note.start)), 6);
  }
  if (time !== null) {
    ctx.fillStyle = "#a94325";
    ctx.fillRect(x(time), pad, 2, height - pad * 2);
  }
}

function stopPlayback() {
  const active = playing;
  if (active) {
    playing = null;
    cancelAnimationFrame(active.animation);
    releaseAudio(active.context);
    table.querySelector("[data-playing]")?.removeAttribute("data-playing");
    drawTimeline();
  }
  refreshButtons();
}

async function startPlayback() {
  if (!notes.length || session || pendingRecording) return;
  playFailed = false;
  let active;
  try {
    const context = new audioConstructor();
    active = { context, animation: 0 };
    playing = active;
    refreshButtons();
    await context.resume();
    if (playing !== active) return;
    const sequence = timedNotes();
    const origin = context.currentTime + 0.05;
    for (const note of sequence) {
      const osc = context.createOscillator();
      const volume = context.createGain();
      const start = origin + note.start;
      const end = origin + note.end;
      osc.type = "sine";
      osc.frequency.value = midiFrequency(note.pitch);
      osc.connect(volume).connect(context.destination);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.18, start + Math.min(0.015, (end - start) / 3));
      volume.gain.setTargetAtTime(0, Math.max(start + 0.02, end - 0.03), 0.006);
      osc.start(start);
      osc.stop(end);
    }
    let highlighted = -1;
    const tick = () => {
      if (playing !== active) return;
      const time = Math.max(0, context.currentTime - origin);
      if (time >= sequence.at(-1).end) { stopPlayback(); return; }
      const index = sequence.findIndex(note => note.start <= time && time < note.end);
      if (index !== highlighted) {
        table.rows[highlighted]?.removeAttribute("data-playing");
        table.rows[index]?.setAttribute("data-playing", "");
        highlighted = index;
      }
      drawTimeline(time);
      active.animation = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    if (!active || playing === active) {
      playFailed = true;
      stopPlayback();
    }
  }
}

record.addEventListener("click", () => session ? stopRecording() : startRecording());
play.addEventListener("click", () => playing ? stopPlayback() : startPlayback());
table.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button || session) return;
  const index = Number(button.dataset.index);
  const action = button.dataset.action;
  stopPlayback();
  if (action === "remove") notes.splice(index, 1);
  else notes[index].pitch += action === "up" ? 1 : -1;
  if (!notes.length) setStatus("melodyReady");
  render({ index: Math.min(index, notes.length - 1), action });
});
for (const control of [$("snap"), $("bpm")]) control.addEventListener("change", () => {
  $("bpm").value = String(tempo());
  stopPlayback();
  render();
});
$("exportMidi").addEventListener("click", () => {
  if (!notes.length) return;
  const blob = new Blob([encodeMelodyMidi(timedNotes(), tempo())], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "chorddetective-melody.mid";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
});
window.addEventListener("chorddetective:languagechange", () => { setStatus(status); render(); });
function stopBackgroundAudio() {
  if (pendingRecording) {
    const request = pendingRecording;
    pendingRecording = null;
    releaseAudio(request.context, request.stream);
    setStatus("melodyReady");
  }
  if (session) stopRecording("melodyInterrupted");
  stopPlayback();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) stopBackgroundAudio(); });
window.addEventListener("pagehide", stopBackgroundAudio);
new ResizeObserver(() => drawTimeline()).observe(timeline);
refreshButtons();
