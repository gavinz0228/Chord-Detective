# Chord Detective · 和弦侦查员

Browser-based tools for finding chords in recordings, identifying chords played into a microphone, separating vocals and accompaniment, shifting audio pitch, and turning humming into editable notes and MIDI.

[Open the app](https://detect.chord.cafe/) · [Chord.Cafe](https://chord.cafe/) · [User guide](docs/user-guide.md) · [Developer setup](docs/development.md)

Audio processing runs on the user's device. File recognition keeps song history in that browser. The app downloads runtime libraries and models from external hosts; it is **not fully offline**. Detection results are suggestions to check by listening, and match scores are not accuracy probabilities.

## Tools

| Tool | Entry point | What it does |
| --- | --- | --- |
| Song chords | `index.html?mode=file` | Reads a recording, finds chord segments, and supports editing and JSON/CSV/TXT export. This is the default tool. |
| Live instrument | `index.html?mode=mic` | Uses microphone input for live chord suggestions. |
| High precision | `index.html?mode=file&quality=high` | Separates vocals and drums, analyzes accompaniment with bass, and offers individual track playback. |
| Audio transposer | `transpose.html` | Shifts a recording by −12 to +12 semitones and exports WAV. |
| Hum to melody | `melody.html` | Records up to 60 seconds of a single melody, supports note editing and optional timing quantization, and exports MIDI. |

Song and stem playback can mix the detected chords with the recording. Synchronized chords are enabled by default, with separate recording/chord volume controls. Recognition-page transposition changes the chord display and synthesized chord playback; use the separate **audio transposer** to change the recording itself.

## Run locally

Use Node.js 22 or newer for the test tools, npm, and Python 3 for the development server.

```sh
git clone https://github.com/gavinz0228/Chord-Detective.git
cd Chord-Detective
npm ci
npm run dev
```

Open [http://localhost:8089/index.html?mode=file](http://localhost:8089/index.html?mode=file). Run the commands from the repository root. The Python server supplies the cross-origin isolation headers needed by the audio runtimes. There is no frontend build step.

For a phone or another device, use HTTPS hosting. Microphone permissions are restricted to secure contexts; accessing a development machine through a plain HTTP LAN address is not equivalent to `localhost`.

## Test

```sh
npm test
```

The Node suites cover loading and cancellation, storage migration, chord/export logic, melody detection/MIDI timing, and synchronized playback. They do not download models or prove real-device audio quality. Follow the [browser smoke tests](docs/testing.md#browser-smoke-tests) before releasing audio changes.

## Limits and storage

| Input | Current limit |
| --- | --- |
| Recording for chord recognition or audio transposition | 64 MiB, up to 15 minutes |
| Recording for stem separation | 64 MiB, up to 5 minutes |
| Humming | Up to 60 seconds; single-note melody |

Actual format support depends on the browser's audio decoder. Song recognition uses a model described in the UI as approximately 725 KB, plus TensorFlow.js and other resources. Demucs requires a much larger first download, described in the UI as approximately 172 MB. These are estimates, not a total network-transfer budget.

Song history is stored in IndexedDB on the current origin and browser profile. It is not a cloud backup. Export results you need to keep, especially before clearing browser data. Stem separation results are not automatically saved in song history. See [privacy and troubleshooting](docs/troubleshooting.md).

## Project map

```text
index.html                 Song/live recognition, waveform and transport
precision.js               On-demand Demucs separation and chord recognition
index_demucs.html          Redirect for old bookmarks (standalone fallback with ?standalone)
transpose.html             Actual audio pitch shifting and WAV export
melody.html / melody.js     Humming UI, microphone capture and note editing
melody-core.mjs             Pitch detection, segmentation, timing and MIDI
tool-core.js               Chord parsing, validation, export and IndexedDB
result-editor.js           Shared chord-segment editing controls
chord-playback.js          Shared synchronized chord synthesis and mixer
i18n.js                    Language selection and shared product copy
cafe-theme.css / melody.css Shared tool styling and melody styling
_worker.js / _headers       Cloudflare asset serving and isolation headers
wrangler.toml              Cloudflare Worker/static-assets configuration
server.py                  Local development server
test-*.mjs                 Automated Node regression suites
test_audio/                Audio fixtures; excluded from deployed assets
```

## Documentation

- [User guide](docs/user-guide.md): workflows, editing, exports and playback.
- [Development](docs/development.md): setup, code conventions and dependency updates.
- [Architecture](docs/architecture.md): processing pipelines, state and storage contracts.
- [Testing](docs/testing.md): suite coverage and browser/device verification.
- [Deployment](docs/deployment.md): Cloudflare setup, dry runs, headers and rollback.
- [Troubleshooting](docs/troubleshooting.md): model, audio, microphone and storage problems.
- [Contributing](CONTRIBUTING.md): change and bug-report expectations.

## Hosting and license

This is a separate repository from Chord.Cafe's song library and moderation backend. It does not need that site's D1 database, login service, email secrets, or an MCP server. Its Worker serves static files; recognition is performed in the browser.

The repository's license is [Apache-2.0](LICENSE). External libraries, model weights and user-supplied recordings have their own licenses and usage conditions; the repository license does not replace those terms.
