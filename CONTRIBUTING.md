# Contributing

Start with the [README](README.md), [development guide](docs/development.md) and [architecture](docs/architecture.md).

## Make a focused change

1. Inspect the working tree and preserve unrelated edits.
2. Reproduce the problem with a small synthetic/redistributable recording where possible.
3. Change the relevant page/helper without mixing display filtering, stored results and exported data.
4. Add meaningful regression coverage for timing, cancellation, data loss or parsing changes. Avoid tests that merely repeat implementation text.
5. Run `npm test` and the relevant [browser checks](docs/testing.md). Note any real-device/model checks not performed.
6. Update affected documentation and shared-asset query versions. Check translations in all three languages.
7. Review staged files for personal recordings, exports, downloaded models, credentials and generated tool state.

## Audio changes

Keep recording/chord playback on one audio clock. Test pause/resume, mid-segment seek, rapid clicks, natural completion, muting, gaps and edited/slash chords. Preserve the original recording for reprocessing. Changing chord display transposition must not silently rewrite stored/exported results or imply the source recording was shifted.

## Data and privacy changes

Add migration tests before changing IndexedDB stores. Do not load full audio history just to populate a filename menu. Surface save failures accurately and preserve export as a recovery path. Changes introducing uploads, accounts, telemetry or external processing require an explicit product/privacy decision and corresponding documentation.

## Dependency and hosting changes

Browser CDN imports and npm dependencies are not automatically synchronized. Review both, model compatibility and licensing. Validate COOP/COEP headers on direct assets and Worker responses. Check `.assetsignore` before publishing; the deployment directory is the repository root.

## Pull requests and bug reports

Describe the concrete trigger, resulting behavior, validation performed and remaining limitations. For bug reports, include reproducible steps and browser/device details. Share synthetic fixtures instead of copyrighted or private recordings. Never include API keys, cookies, local browser databases or cloud credentials.

Repository code is covered by [LICENSE](LICENSE). Preserve upstream notices and check third-party/model licenses independently when adding or redistributing assets.
