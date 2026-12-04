# Development

[Documentation index](../README.md#documentation)

## Prerequisites and commands

Use Node.js 22+, npm and Python 3. A recent browser is required for Web Audio; the stem-separation runtime can also use browser-specific acceleration capabilities.

```sh
npm ci
npm run dev
```

The server listens on port 8089 and serves the repository directory with COOP/COEP headers. It is a development server, not a production Python backend. Its current implementation binds to all interfaces; use it only on a trusted development network. Stop it with Ctrl+C.

If your system exposes Python 3 as `python` or `py` instead of `python3`, run that executable with `server.py` directly instead of `npm run dev`.

Open `http://localhost:8089/index.html?mode=file`. To test Cloudflare's asset routing, use the [Wrangler workflow](deployment.md#local-cloudflare-preview) instead. Do not use `file://`: module loading, microphone permissions and runtime isolation differ from HTTP/HTTPS hosting.

`npm ci` installs the declared packages and test dependencies. There is no bundler or application build. The HTML pages load runtime dependencies directly from external URLs, so installing/updating npm packages alone does not update every browser dependency.

## Where to make changes

| Change | Primary files |
| --- | --- |
| Song recognition, waveform, recognition-page transposition | `index.html` |
| Live microphone chord detection | `index.html` |
| Separation/selected-stem analysis | `index_demucs.html` |
| Parsing, validation, export, history schema | `tool-core.js` |
| Segment editing and undo | `result-editor.js` |
| Chord synthesis, scheduling and mixer controls | `chord-playback.js` |
| Shared language choices and product copy | `i18n.js` |
| Audio pitch shifting/WAV output | `transpose.html` |
| Humming capture/UI; pitch and MIDI algorithms | `melody.js`; `melody-core.mjs` |
| Shared appearance | `cafe-theme.css`; `melody.css` |
| Hosting headers and asset behavior | `_headers`, `_worker.js`, `wrangler.toml`, `.assetsignore` |

Most recognition/separation logic currently lives in inline HTML scripts. Keep their global initialization order intact: shared i18n/core/editor/playback scripts must load before page initialization. `melody.js` and `melody-core.mjs` use ES modules; the shared helpers expose globals.

## Languages

`i18n.js` supports `en`, `zh-CN` and `zh-TW`. Explicitly saved language wins over browser preferences. Storage errors should not prevent changing the language for the current session.

Add shared product text to all three `friendlyCopy` dictionaries. Page-specific text is registered in the corresponding HTML file. Shared friendly copy takes precedence when keys overlap. Preserve interpolation names such as `{message}` and `{pct}` in every translation. Use text content for user-facing strings; do not interpolate uploaded filenames or user input into HTML without escaping.

## Browser dependencies

| Resource | Current browser source |
| --- | --- |
| TensorFlow.js | jsDelivr, `@tensorflow/tfjs@4.21.0` in `index.html` |
| Basic Pitch model | jsDelivr URL in `BP_URL`; currently not version-pinned |
| Demucs runtime | jsDelivr, `demucs-web@1.0.2`, via the separation page import map |
| ONNX Runtime Web | jsDelivr, `onnxruntime-web@1.20.1`, via that import map |
| Demucs weights | `CONSTANTS.DEFAULT_MODEL_URL` from demucs-web; currently a Hugging Face ONNX model |
| Audio transposition | `@soundtouchjs/audio-worklet@2.1.1`, loaded from esm.sh and jsDelivr |

The npm manifest currently declares a newer ONNX range than the separation page's browser import map. Treat the two as distinct until intentionally aligned and browser-tested. Do not assume `npm update` updates the deployed import map. Check model licensing, format compatibility, cross-origin headers and download size before replacing a model URL. Pinning the Basic Pitch model URL remains a reproducibility improvement to consider.

## State, storage and async work

Use `ToolCore.createTasks()` generation tokens for analysis/loading work that can outlive a song change. Check ownership after awaits and before committing results. Do not let an old decode or inference replace a newly selected song.

IndexedDB changes belong in `ToolCore.createStorage()` and need migration tests that preserve old recordings/results. Listing history should read the lightweight metadata store, not every audio buffer. Export must remain available when persistence fails; a successful analysis is not proof that saving succeeded.

Playback uses one audio clock for recording and chord scheduling. Preserve the pause/seek cancellation tokens, cancel scheduled voices on stop and avoid creating audio contexts or downloading models just to render controls. See [architecture](architecture.md#synchronized-playback).

## Before handing off a change

Run `npm test`, then the relevant [manual browser checks](testing.md). Update affected docs and bump the query version on changed shared scripts/styles referenced by pages, following the existing `?v=...` convention. Keep generated exports, downloaded weights, personal recordings and credentials out of commits and deployed assets. Review existing local changes before staging files.
