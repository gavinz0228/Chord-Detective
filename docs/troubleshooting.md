# Troubleshooting, privacy and limitations

[Documentation index](../README.md#documentation)

## Models do not load or analysis stops

Check the status text, browser console and Network panel. Recognition needs access to the TensorFlow.js/Basic Pitch URLs; separation also needs the Demucs/ONNX runtime and model host. A browser extension, network filter, offline connection or cross-origin policy can prevent a required resource from loading.

Retry preparation after the underlying problem is resolved. On a phone, try a shorter recording and close memory-heavy tabs. Separation's size/time limits are upper bounds, not a promise that every device has enough memory. Do not start several separation jobs at once.

The [dependency table](development.md#browser-dependencies) identifies the URLs/versions to inspect. Package versions installed by npm and CDN imports in HTML are separate configuration surfaces.

## SharedArrayBuffer, WASM threads or cross-origin isolation errors

Serve through `npm run dev` or the configured Cloudflare host, not `file://`. Confirm both COOP/COEP headers on the final document response and check `window.crossOriginIsolated` in browser developer tools.

On Cloudflare, direct static assets require `_headers`; requests handled by `_worker.js` also receive headers there. A CDN resource must be compatible with the page's COEP/CORS policy. Do not fix a model-loading error by silently removing required isolation headers.

## No recording or chord sound

Click play from a user gesture; browsers can suspend an audio context until the user interacts. Check browser/tab/device mute, output device and both mixer volumes. Chord playback also needs recognized segments covering the current time and the synchronized-chord toggle enabled.

If a recording plays without the expected chords, seek to a visible segment and compare its start/end times. Gaps should not create chord sound. During live microphone recognition, there is no recording transport to accompany. Chord synthesis is deliberately quieter by default and does not reproduce a guitar's strumming pattern.

After recognition-page transposition, the recording remains in its original key. Return to zero when checking original-key chords, or use `transpose.html` to pitch-shift audio.

## Microphone unavailable or permission denied

Use HTTPS or a browser-trusted localhost origin. Grant microphone access for that origin and check the OS permission/input-device settings. A plain HTTP LAN address used from a phone may not qualify as a secure context. Try headphones and a quieter room if the microphone captures the app's speakers or background accompaniment.

## Unsupported or oversized recording

The file-size limit is 64 MiB; duration is capped at 15 minutes for recognition/transposition and five minutes for separation. Audio decoding support depends on browser/codec, not just the filename extension. Trim or convert a test copy to PCM WAV when isolating a decoder issue. Humming records a single melody for up to 60 seconds.

## Chords or melody are wrong

These algorithms estimate musical content. Strong vocals, noise, overlapping instruments and ambiguous chord voicings can cause mistakes. Match scores compare detected notes/chroma with templates; they do not measure the probability that the named chord is correct.

Compare against the recording, edit results and export your corrections. For humming, sing one note at a time with natural gaps and inspect repeated-note timing. The melody tool cannot identify a song title or transcribe a full polyphonic mix.

## History missing or saving failed

Song history is local IndexedDB storage, scoped to origin and browser profile. `localhost:8089`, `localhost:8787` and the production domain have separate histories. Private sessions, storage quotas, storage denial or clearing site data can make recordings unavailable.

A saving failure does not necessarily mean recognition failed. Export the current results before closing the page. History deletion/clear is destructive to local saved records; the currently loaded audio can remain open after deletion. Separation and humming results are not automatically stored in song history.

## Privacy boundaries

The application processes recordings and microphone frames locally rather than uploading them for recognition. Song-recognition history can retain the original file bytes in the browser until removed. Exporting creates files on the user's device; it does not create a cloud backup.

The hosting provider and external script/model hosts still receive normal network requests and associated connection metadata. First use is not offline, and subsequent offline availability depends on browser caching. Avoid claiming “no network traffic,” guaranteed offline operation or permanent local retention.

## Useful bug-report details

Include the tool/page, browser/version, OS/device, recording codec/sample rate/duration/size, approximate failing timestamp, visible status and relevant console/network error. State whether it reproduces with a synthetic fixture. Do not attach private recordings, browser databases, cookies or credentials to a public issue. See [contributing](../CONTRIBUTING.md).
