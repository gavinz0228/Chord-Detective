# Testing and release checks

[Documentation index](../README.md#documentation)

## Automated regression suites

From the repository root:

```sh
npm ci
npm test
```

The suites use Node, VM contexts and fake IndexedDB. They do not require a Cloudflare account, microphone, model downloads or production data.

| Suite | What it checks |
| --- | --- |
| `test-tool-flow.mjs` | Inline script syntax, preparation/retry flow, separation confirmation/busy guards, default mode and language behavior |
| `test-tool-core.mjs` | Task cancellation, chord parsing/transposition, complete-chord bulk replacement and metadata preservation, segment validation, safe exports, IndexedDB migration/history and failure cleanup |
| `test-melody-core.mjs` | Pitch detection on synthetic frames, silence, repeated notes/rests, optional quantization and MIDI timing |
| `test-chord-playback.mjs` | Voicings/slash bass, clock scheduling, gaps, seeks, independent volume/mute, timeline changes and actual page transport functions under resume races |

Run a suite individually with `node test-chord-playback.mjs` or the corresponding filename. The playback tests mock audio nodes; they verify scheduling/control behavior rather than listening quality. There is no committed end-to-end browser automation suite or real-model accuracy benchmark in `npm test`.

## Bulk editing checks

In either chord recognition tool, edit a repeated chord and verify the replacement count includes filtered-out results. Replace it, check every matching segment while related chords (such as C, C7, Cm7 and slash basses) stay distinct, and undo once. Check invalid/unchanged chord input disables bulk replacement, times and match scores stay intact, and editing becomes available when analysis finishes.

## Browser smoke tests

Start `npm run dev`. Use generated or redistributable audio rather than a personal recording when sharing a reproduction. The synthetic fixtures in `test_audio/` include `02_progression_C_Am_F_G.wav`, `06_bass_variation.wav` and `07_short_chords.wav`; production deployments exclude this directory. `python3 generate_test_audio.py` regenerates fixtures using Python's standard library.

### Recognition and playback

1. Open `index.html?mode=file` and upload a short fixture. Verify decode, model preparation, result display and playback.
2. Confirm synchronized chords start enabled. Hear both recording and synthesized chords; lower each volume independently and turn the chord toggle off/on during playback.
3. Pause midway, resume, click a later result row and seek in the waveform. Check the audible chord and highlighted segment follow the selected position. Test rapidly clicking two locations and pausing immediately after play.
4. Check gaps between segments are quiet on the chord channel. Play to the end, then replay. Look for stuck notes, doubled recording playback and console errors.
5. Change listening transposition. Check displayed and synthesized chord pitches change, the original-key warning appears, and the source recording is unchanged.
6. Edit a segment's chord and timing, then replay and export. Confirm original-key export values and that lowering the match-score filter does not remove hidden segments from export/playback.
7. Restore a song from history, replace it while analysis is running, and verify old inference cannot overwrite the new song.

### Other tools

- **Live instrument:** grant/deny microphone permission, play several chords, stop listening, switch tools and verify the microphone stops being used.
- **Separation:** check first-download confirmation/cancel, successful separation on a suitable device, changing stems, repeating separation from original audio, and rejection above five minutes. This is a separate expensive/manual check; do not download the model in every unit-test run.
- **Audio transposer:** compare original/shifted sound at positive/negative shifts, download and reopen WAV, change the shift after rendering and test replacement-file handling.
- **Humming:** test silence, a steady note, a simple melody with rests, note edits, optional quantization, MIDI export and stopping at 60 seconds. Listen to exported MIDI in another application.

### Browser and persistence checks

Test a desktop Chromium browser and a mobile browser when changing audio or layout; include Safari when targeting iPhone/iPad. Verify portrait layouts, keyboard access, labeled sliders, focus in the edit dialog, all three languages and denied/unavailable storage. Export must still work when local saving fails.

Use the browser Network panel and `window.crossOriginIsolated` to diagnose hosting/runtime problems. A local Python-server pass does not verify Cloudflare routing; run the [deployment checks](deployment.md#verify-a-preview-or-release) too.

## Reporting results

State which suites, browser/device and fixture were used. Distinguish a mocked transport test from actual Web Audio rendering, actual model inference and subjective listening. Record untested areas rather than calling the entire audio stack verified after only running Node tests.
