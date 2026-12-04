# Cloudflare deployment and operations

[Documentation index](../README.md#documentation)

The project deploys as Worker `chord-detective` with static assets from the repository root. The public app is linked at [detect.chord.cafe](https://detect.chord.cafe/). Deploying to your own account does not automatically configure that domain; use your own Workers hostname/custom domain.

No database binding, email secret or recognition API key is required. A deployment needs Cloudflare authentication with permission to deploy this Worker/assets. Browser users do not need Cloudflare credentials.

## Configuration

| File | Purpose |
| --- | --- |
| `wrangler.toml` | Worker entry point, compatibility date, asset directory and `ASSETS` binding |
| `_worker.js` | Uses `env.ASSETS.fetch()` when invoked and adds isolation headers to its response |
| `_headers` | Adds isolation headers to static responses served directly by the asset router |
| `.assetsignore` | Excludes dependencies, models, tests/audio fixtures, docs, configuration and local tool state from uploads |

Wrangler's static-assets router normally serves matching files before invoking the Worker. Consequently the Worker alone is insufficient for static-response headers. `_headers` supplies:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`[[headers]]` is not the static-assets header mechanism in Wrangler. Keep `_headers` and Worker responses consistent. `assets.binding = "ASSETS"` makes the Worker's `env.ASSETS` dependency explicit. Do not turn on `run_worker_first` just to attach headers: that changes Worker invocation behavior; static responses already receive them from `_headers`.

The current configuration uses `auto-trailing-slash` HTML handling and a single-page-application fallback. For example, Cloudflare may canonicalize an explicit `.html` URL. Missing document paths may return the main HTML instead of a true 404; that is not evidence that a nonexistent file was uploaded. This differs from the Python server's routing.

References: [static assets](https://developers.cloudflare.com/workers/static-assets/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/), [asset binding](https://developers.cloudflare.com/workers/static-assets/binding/), [Worker routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).

## Local Cloudflare preview

Use Wrangler 4. Commands below use `npx` rather than assuming a globally installed executable.

```sh
npx wrangler@4 dev --port 8787 --persist-to ../chord-detective-local-state
```

Open `http://localhost:8787/`. This exercises the asset router, `_headers` and Worker behavior locally. Keep persisted dev state outside the asset directory to avoid file-watch/reload loops. `.wrangler/` is also ignored by both Git and asset upload. The ordinary Python server at port 8089 is useful for frontend work, but does not emulate Cloudflare's redirects/fallback.

## Validate without publishing

```sh
npm ci
npm test
npx wrangler@4 deploy --dry-run --outdir ../chord-detective-dry-run
```

Keep dry-run output **outside** this repository because the asset directory is `.`. Review warnings and the asset exclusions. A dry run validates packaging; it does not publish, establish browser compatibility, or verify your production domain/settings. It may download Wrangler on first use.

The browser still loads third-party runtimes/models from external URLs after deployment. Local `models/` is excluded from assets; changing to self-hosted models requires an intentional asset/routing and licensing review.

## Publish when authorized

Check the intended Cloudflare account, Worker name and any existing custom domains first. Then:

```sh
npx wrangler@4 login
npx wrangler@4 deploy
```

The second command publishes the current working directory, including uncommitted deployable files. It is not equivalent to pushing Git commits. Do not assume GitHub pushes automatically deploy this repository; confirm the account's build/CI configuration. Save the deployed version identifier and commit/revision used for release.

## Verify a preview or release

1. Open the recognition, separation, transposition and melody entry pages, following redirects.
2. Inspect response headers. For example:

   ```sh
   curl -I -L http://localhost:8787/index.html
   ```

   For production, replace the origin with the hostname printed by your deployment. Confirm the final HTML response includes both COOP/COEP headers; in the browser, check `window.crossOriginIsolated === true`.
3. Run the relevant [browser smoke tests](testing.md#browser-smoke-tests), including model fetches under COEP/CORS and real playback. A `200` HTML response alone does not prove the models load.
4. Confirm ignored files are not present in the upload. Account for SPA fallback when testing an excluded URL: compare response content, not only status.
5. Confirm changed shared CSS/scripts have updated query versions in all affected entry pages. Preserve browser song history when diagnosing a cache issue; do not clear all site storage as the first step.

## Rollback and costs

Use Cloudflare's Worker deployment/version history to restore the previous known-good deployment, then repeat the header and playback checks. Restoring Git without redeploying does not restore production assets. Releases should retain their commit/version mapping so the intended code can be identified.

Inference runs on user devices rather than a hosted GPU. Hosting requests, Worker invocations and external model delivery still follow provider terms/limits. In particular, changing to `run_worker_first` can make asset requests invoke Worker code. Consult [Cloudflare's current asset billing rules](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) before changing that routing model.
