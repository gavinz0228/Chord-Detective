# Architecture and data contracts

[Documentation index](../README.md#documentation)

## Deployment boundary

This is a multi-page browser application with a thin Cloudflare Worker/static-assets host. There is no chord-recognition HTTP API, application database, account backend or MCP server in this repository. Chord.Cafe links into this app, but its library backend is a separate project.

```mermaid
flowchart LR
  Input[Local file or microphone] --> Browser[Browser processing]
  CDN[External libraries and models] --> Browser
  Browser --> Results[Chord segments or melody notes]
  Results --> Playback[Web Audio playback]
  Results --> Export[Downloaded exports]
  Browser --> History[IndexedDB song history]
  Host[Cloudflare static assets] --> Browser
```

The history branch applies to song recognition. Separation does not automatically persist its results there. Model/runtime downloads are network requests; the application does not upload the recording for inference. Hosting/CDN providers can still receive normal request metadata. Browser caching is opportunistic, so the app is not guaranteed to work offline.

## Processing paths

| Entry | Processing path |
| --- | --- |
| Song recognition | Decode with Web Audio → optional stereo vocal reduction → mono/resampling → Basic Pitch/TensorFlow note inference → pitch classes → chord templates → merged segments |
| Live instrument | Microphone → waveform frames → FFT/chroma → chord templates/stabilization → live results |
| Separation | Decode original recording → Demucs/ONNX stems → selected stem → chroma/pitch analysis → chord templates/segment merging |
| Transposition | Decode → SoundTouch offline pitch processing → playback or WAV encoding/download |
| Humming | Microphone frames → YIN-style pitch detector → note segmentation → optional timing quantization → synthesized preview/MIDI |

## Result shapes

The recognition page uses segments such as:

```js
{
  st: 0, en: 2,
  chord: { root: 0, suffix: '', confidence: 0.8 },
  pcs: [0, 4, 7]
}
```

The separation page uses `start`/`end` instead of `st`/`en`, plus analysis fields such as `chroma` and `pitch`. `root` is a pitch class, C = 0 through B = 11. The suffix describes quality/extensions and can include a slash bass. `confidence` is an algorithm/template match score, not a calibrated probability.

The editor's adapter normalizes page results to `start`/`end`. It validates recording bounds and adjacent-segment overlap before committing. Manual changes are marked `edited`; the original match score is retained. Bulk replacements match normalized complete chord names across all results, preserve timing and per-segment metadata, and commit one undo entry. Keep engine-specific fields when mapping results back to the page.

## Export contract

`ToolCore.exportData(segments, format, name)` accepts normalized `start`/`end` segments. Times are seconds, rounded to three decimals in JSON/CSV.

```json
{
  "version": 1,
  "song": "example.wav",
  "tuning": "original",
  "scoreMeaning": "Algorithm match score, not probability of correctness",
  "segments": [
    { "start": 0, "end": 2, "chord": "C", "matchScore": 0.8, "edited": false }
  ]
}
```

CSV columns are `start_seconds,end_seconds,chord,match_score,edited`. TXT contains time ranges and chord names. Exports use the stored original-key results and include segments hidden by the UI filter. Changing the JSON structure requires a deliberate version/compatibility decision.

## Local persistence

`ToolCore.createStorage()` opens IndexedDB database `chord-detective`, version 2:

| Store | Key | Contents |
| --- | --- | --- |
| `songs` | `id` | Audio bytes, filename/size, results, save/open metadata and recognition flags |
| `songMeta` | `id` | Lightweight filename/size/last-opened metadata for listing history |

The version-1 upgrade adds/backfills `songMeta` without dropping saved audio/results. Writes/removal/clear span both stores in a transaction. Language selection uses localStorage key `chord-detective-language`. Undo history, playback state, separation results and humming edits are session state rather than a shared cloud record.

## Synchronized playback

`ToolPlayback.mount(host, adapter)` supplies the shared mixer UI. Page adapters provide the audio context, current segments, optional transpose value, audio availability and a stop callback.

`ToolPlayback.createEngine(context)` exposes `connectSource`, `setTimeline`, `start`, `stop`, `setEnabled`, `setVolume` and `dispose`. The recording source and chord timeline start against the same `AudioContext.currentTime` epoch, with a small start lead. A 100 ms timer fills a 1.25-second lookahead window; oscillators/envelopes are scheduled on the audio clock. Timer timing is not used as the musical timestamp.

The engine handles both segment time shapes, gaps, slash bass and common chord qualities. It creates quiet synthesized block chords using triangle oscillators and gain envelopes, with a compressor on the mixed output. It does not infer strumming patterns or reproduce the original recording's timbre.

Pause, seek, timeline replacement and disabling chords cancel scheduled voices. Async resume generation checks prevent stale play requests or `onended` callbacks from taking control after a newer seek. Unchanged redraws do not restart the chord voices. The display/listening transpose affects generated chord pitches; the recording buffer remains unchanged.

## Important maintenance boundaries

- Do not combine two audio transports with independent clocks or restart the recording when adjusting a volume slider.
- Treat analysis, playback, persistence and UI filtering as separate operations.
- Do not turn match-score filtering into data deletion or silently change export semantics.
- Keep the original recording for repeated separation; changing stems must not reuse another stem's analysis.
- Node regression tests are not proof of browser permissions, codec support, model download success or phone memory capacity.
