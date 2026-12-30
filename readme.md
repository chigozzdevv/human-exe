# Human.exe

Explore a reference body, describe an event and follow it through the anatomy. Pause on a process, ask a question, inspect a structure and return to the same moment.

[Experience and evidence](human.md) · [Build roadmap](human.md#roadmap) · [All events](human.md#events) · [Project structure](folder.md) · [Credits](human.md#credits)

## Start

Set `BOUNDLESS_API_KEY` in the root `.env` or server environment for prompt interpretation and narrated captions. The default model is `openai/gpt-6-luna`. Add a usage-only `DEEPGRAM_API_KEY` for spoken narration with [Aura-2 Athena](https://developers.deepgram.com/docs/tts-models). Each provider bills the configured account. Both keys stay on the Rust server.

For a fresh checkout, install Node.js 22.13 or later, npm and rustup. The repository pins Rust 1.93.0 and the `wasm32-unknown-unknown` target. Run these commands from the project root.

```sh
cd client
npm ci
npm run build
npm run serve
```

Open [Human.exe](http://127.0.0.1:8787/). Axum loads the app from `client/dist/` and sends chat requests to Boundless. Rebuild and restart after changing event definitions, available actions or anatomy.

## Try it

Choose **Female** or **Male**. Keep the opening prompt, edit it or replace it with your own. When voice is available, the speaker toggles narration. Press Enter or select the paper plane to start.

> I just had my morning coffee. Show me the next eight hours in 90 seconds. Slow down when the caffeine reaches my brain.

If the request contains something unsupported, click the red underline to see replacements. With the caret on the word, press Down, use the arrow keys and press Enter. Escape closes the list. Choosing a replacement edits the draft. Send it when ready.

Follow the liquid through the oesophagus and watch the stomach empty. The amber signal follows caffeine from the intestine into the portal vein. At the brain, open **Human.exe** and choose **Ask about this moment**. Try “Where is the caffeine now?”, “What changed in the last 30 minutes?” or “Replay where it entered the blood at half speed.”

- Ask “Where am I?” to identify the current view, or “What are the gold dots?” to explain the active tracer.
- Drag to orbit, scroll or Shift-drag to pan, and pinch at the cursor to zoom. The zoom buttons operate on the current view.
- The playback bar shows elapsed film time and total duration. Use the speaker to mute the voice or retry interrupted narration, and the pencil to edit the original prompt. Captions remain visible when the controls fade.
- In the **Human.exe** menu, change playback speed, choose **Explore** to inspect anatomy, open **Measurements** for the numerical timeline or **Credits** for sources. Return brings back a paused checkpoint.
- For a second example, try “Exercise in 10 seconds”, “Deep breathing”, “Losartan” or “Rice”. Select a preparation when the prompt offers a choice. Shift+Enter inserts a line break.
- Use the timeline or the arrow keys on its slider. A change of camera, playback rate or anatomical reference preserves the underlying protocol. The data table keeps missing values separate from zero.

### Inspect a reaction

Start **Alcohol** and ask “Show me alcohol dehydrogenase”. Follow it with “Show me ALDH2”, “Show me a sample of liver acetaldehyde” or “Replay the molecular sample at half speed”. Use “Go back” to return to the bookmarked time and camera.

Start **Paracetamol** and select a preparation. Try “Show me CYP2E1”, “Show me one molecule of NAPQI” and “Show me glutathione conjugation”. The [liver and kidney views](human.md#event-paracetamol) distinguish parallel metabolic pathways from the single measured or calculated signal that accompanies a scene.

In any run, ask “Show me what happens at the molecular level”. The camera follows a related site while the clock stays still. Rotate the structure and ask “Show me the closest atoms”. At a site with resolved components, “Isolate the bound ligand” keeps their deposited positions. “Show me the free molecule” switches to the linked chemical reference when available. Ask “What is the formula?” or “Where does the structure come from?” Then use “Go back” to return to the original time and camera.

## Scope

The [catalog](folder.md#index) contains 117 events and 146 runs on the female and male reference bodies. Every run includes anatomical playback, molecular inspection, replay and a return to the original moment. A selected reference changes the anatomy. The source protocol supplies the physiological measurements.

In 85 events, at least one preparation has an absolute concentration linked to a chemical structure. Regular human insulin has a separate conversion from activity units. Ask “Show me a sample here” to see an estimated count in a stated volume when a suitable reading exists. The other 31 events support inspection without counts. [Methods and limits](human.md#coverage) explain the distinction.

The coffee example uses a fixed 100 mg caffeine input. A second drink uses the same engine. The other runs combine recorded simulations, published measurements, local models and illustrative anatomy. In 134 runs a [blood signal](human.md#vessels) drives transport. Where only one blood curve is available, the model estimates its distribution through the circulation. Marker density and brightness reflect the local signal. Visible particles represent relative exposure and have no fixed molecule count. A receptor view can compare deposited structures without measuring how many receptors are occupied.

Human.exe is an educational visualization. It cannot estimate an individual's response, recommend a dose, diagnose illness or establish treatment outcomes. The [evidence and rights notes](human.md#credits) cover reuse of third-party material.

## Build and verify

Run the following commands in `client/`. The MongoDB integration suite requires a local `mongod` executable. Set `MONGOD_BIN` when it is outside PATH.

| Command in `client/` | Result |
|---|---|
| `npm run dev` | Run Vite on `http://127.0.0.1:5173` and forward API requests to Axum. Restart after changing scientific data, the Rust engine or source geometry. |
| `npm run build` | Compile the engine to WebAssembly, verify the models and create the web release in `dist/`. |
| `npm run serve` | Run Axum on `http://127.0.0.1:8787` with the site from `dist/`. |
| `npm run typecheck` | Check strict TypeScript, React components, build scripts and tests. |
| `npm run molecules -- /path/to/structures` | Regenerate the [molecular library](data/parameters/molecular/) from the pinned source cache. Add `--fetch` after the directory to fetch missing source files. The built library is included in the project. |
| `npm test` | Rebuild, type-check and test command validation, playback, numeric models, geometry and asset fallback. |
| `npm run test:sync` | Test a real Axum service against an isolated local MongoDB process. Set `MONGOD_BIN` if `mongod` is outside PATH. |
| `npm run verify` | Run Rust tests and check data, source links, anatomical geometry and Three.js animation traces. |
| `npm run test:anatomy` | Check fitted stomach and organ surfaces throughout filling. |
| `npm run catalog` | Compare both public event indexes and the project tree with the current files. Add `-- --write` to regenerate those sections. |
| `npm run check` | Build and run the client, catalog, anatomical, sync and Rust verification suites. |
| `npm run bench` | Measure initial and total JavaScript, body and event downloads, seeking and asset decoding after a build. |

On macOS, run `npm run test:browser` after building. It serves `dist/` on a temporary local port and opens an isolated WebKit window. The test supplies structured assistant responses locally, so it consumes no inference credits. Use `npm run test:browser -- --frames` for visual checks. Add `--male` and `--phone` to inspect the other reference in a narrow viewport. A resized browser covers layout only. Repeat on physical phones before setting a mobile performance claim.

Run `npm run test:browser -- --molecules` for inspection, explanation, return and replay across every preparation. Use `npm run test:browser -- --molecules --male --phone` for the male reference at a narrow width. The check waits for the camera to settle and verifies that an inspection leaves the clock unchanged. It isolates the ligand where the selected view includes resolved atoms and checks that an unavailable selection leaves the view intact.

### Adding an event

Keep each event in [data/events](data/events). Reference existing [parameters](data/parameters), [recordings](data/recordings) and [transport data](data/transport) by their matching protocol. Choose anatomical sites in the order the event reaches them. Attach the relevant [molecular scenes](data/parameters/molecular/scenes.json) and the keys for the readings each one can use. Supply a chemical identity only for a known analyte. Keep reusable calculations and rendering independent of the event name.

The [molecular tests](client/tests/player/molecular.test.ts) check time, sources, binding and restoration. The [sample tests](client/tests/player/solution.test.ts) check units, missing values, tissue identity and collisions. Exercise every preparation on both bodies. Update the [event reference](human.md#events) with `npm run catalog -- --write` and review [the release checks](human.md#journey-tests).

## Hosted configuration

See the [deployment guide](deploy/README.md) for Firebase Hosting, Docker and Caddy. Build with `VITE_HUMAN_API_URL` set to the API's HTTPS origin when it runs on a different host. Leave it unset for a same-origin build. The server needs the page's exact origin in `HUMAN_APP_ORIGIN`.

Axum reads the process environment. The root `.env.example` lists the variables. The `npm run serve` launcher also reads `BOUNDLESS_API_KEY`, `BOUNDLESS_MODEL`, `DEEPGRAM_API_KEY`, `HUMAN_AI_REQUESTS_PER_HOUR` and `HUMAN_SPEECH_CHARS_PER_HOUR` from the root `.env` when the process environment omits them. Supply other variables through the shell or process manager. Keep credentials out of the client and source control.

The assistant and narration share a rolling limit of 300 outbound Boundless attempts per hour per process. Failed attempts and rewrites count. Set `HUMAN_AI_REQUESTS_PER_HOUR` to change the limit or use zero to disable both features. Like the speech budget, this counter resets when the process restarts.

For Vite development, build once, then run `HUMAN_APP_ORIGIN=http://127.0.0.1:5173 npm run serve` in `client/`. In another terminal in `client/`, run `npm run dev`. Vite forwards `/api` to `http://127.0.0.1:8787` by default. Set `HUMAN_API` when Axum listens elsewhere.

- **Sessions.** Set `MONGODB_URI` and optionally `MONGODB_DATABASE`. Use `npm run sync -- issue` and Pair device. See [session behavior](#sessions).
- **Assistant.** The [Axum handler](server/src/assistant.rs) packages the submitted text, body, current view, scene identifiers and labels, playback time, allowed actions and up to four recent operation names. The [generated catalogue](client/scripts/intents.ts) supplies the supported events and preparations. [Boundless tool calling](https://inference.boundless.network/docs/tool-calling) proposes one action or identifies text that needs correcting. The server and player validate the result. The player supplies readings and explanations from the selected run. If chat is unavailable, the draft stays editable and camera and playback controls remain available.
- **Narration.** When a guided film plays, Boundless receives the submitted prompt and an ordered set of scene descriptions, the selected signal and the final state. The server checks a connected script against the timing of the selected run and requests a focused rewrite if needed. The [speech service](server/src/assistant/speech.rs) sends only the resulting narration in short passages to [Deepgram](https://developers.deepgram.com/reference/text-to-speech/speak-request). The server keeps up to ten scripts and their recordings in memory for reuse for up to one hour. The speaking budget defaults to 30,000 characters per rolling hour per server process. Set `HUMAN_SPEECH_CHARS_PER_HOUR=0` to disable speech. Restarts clear the cache and the process budget.
- **Geometry.** Set `R2_PUBLIC_URL` to the HTTPS origin of a [public R2 bucket](https://developers.cloudflare.com/r2/buckets/public-buckets/) with GET allowed from the app origin. The build uses `models/<name>.<sha256>.bin`. Each object is an opaque, compressed byte stream. Serve it as `application/octet-stream` without a Content-Encoding header. The app checks the digest before decompression and retries with a local copy if necessary.

Keep each release's overview, detailed anatomy and muscle packs together. The viewer restores shared geometry from the matching body and detail level. Deploy the full `dist/assets/` directory as well. It includes the decoder worker and the renderers loaded when a scene needs them.

The explicit `cargo run --locked -p human-server -- upload` command from the root publishes only the verified geometry packs in `client/dist/models` using the [R2 upload endpoint](https://developers.cloudflare.com/api/r2/objects/methods/put/). Supply `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET` and a scoped `CLOUDFLARE_API_TOKEN` only to that process. The server and browser need no upload token. A normal build stays local.

### Stage and roll back

Build first. From `client/`, choose a directory outside the distribution folder. The example stages and serves a local copy without uploading anything.

```sh
npm run build
releases="$(mktemp -d)"
id="$(npm run --silent sync -- stage "$releases")"
npm run sync -- activate "$releases" "$id"
HUMAN_DIST="$releases" npm run serve
```

The server resolves the active release at startup. Keep the directory for subsequent builds. Stage and activate a second build in the same directory, then restart the server and check both bodies. To recover the previous build, run `npm run sync -- rollback "$releases"` and restart with the same `HUMAN_DIST`. A release includes the verified asset list, event data, browser code and engine. Keep release directories private.

## Reproducibility

- [Calculation protocols](data/parameters/protocols.json) define the fixed runs and figure calibrations. From the root, `cargo run --locked --bin events` checks the 54 stored model tracks of the reviewed collection. [Source records](data/sources/studies.json) pin the input files. The separate meal model uses the [food composition table](data/parameters/foods.json).
- `cargo run --locked --bin heldt` and `cargo run --locked --bin hormones` check the independent heart reference and the two hormone cases.
- The checked-in vessel surfaces and branch connections can be rebuilt from [BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) and the [HRA vascular table](https://github.com/hubmapconsortium/hra-vccf/blob/main/Vessel.csv). From `client/`, use the [registration sequence](human.md#registration-order) after changing primary vessel guides. [Registration and limits](human.md#vessels) describe how placement and transport are checked.
- The [intestinal guides](data/parameters/intestine.json) use the [Edinburgh Gut Cell Atlas](https://github.com/Comparative-Pathology/GCA-Models). The [registration sequence](human.md#registration-order) covers the path import, fit, vessel rebuild and motion checks.
- Run `npm run cortex:scan -- /path/to/cache` in `client/` to rebuild the [H01 field](data/parameters/cortex.json). The build script verifies three input shards and combines the image, soma and vessel data in the same physical coordinates. The JPEG decoder is only used for this preparation step.
- Rebuild the cortical vessels in `client/` with `npm run build` to prepare the atlas, then `npm run pial -- /path/to/brain_modeling` using [Ii et al., version 2](https://doi.org/10.5281/zenodo.14638706). Run `npm run capillaries -- /path/to/cache` to verify and trace the [Harvard and Google H01 vessel mask](https://h01-release.storage.googleapis.com/data.html). The command downloads the required shard if it is absent. Both commands write [geometry parameters](data/parameters/). Run `npm run build` again to repack the viewer.
- The build constructs renal vessel interiors and smaller copies of the filter from the [prepared glomerulus](studio/assets/interiors/glomerulus.glb). To repeat the source conversion in `client/`, run `npm run glomerulus -- /path/to/glomerulus.glb` with the [HRA v1.0 source](https://doi.org/10.48539/HBM523.RDFD.869) and compare the printed SHA-256 digest with the [interiors manifest](studio/assets/interiors/manifest.json).
- The [kidney scan](https://doi.org/10.5281/zenodo.18433676) uses `complete_cube_2.tif` and `complete_label_2.tif` from `highres_training_16bit_cubes.zip` and `highres_training_labels.zip`. Extract those two files into the same directory. In `client/`, run `npm run kidney -- /path/to/directory` to verify both source hashes and recreate [the cortical volume](studio/assets/interiors/kidney.vol).
- The [liver sample](https://doi.org/10.5281/zenodo.17360859) uses the VAST segmentation in `mito_er_GTmask_VAST_format.zip`. Extract the archive and run `npm run liver -- /path/to/mito_er_prediction_corrected_all_yuna.vsseg` from `client/`. The importer verifies the source checksum and reads only the relevant blocks for reconstruction. The extracted source uses about 4 GB of disk space.
- From `client/`, `npm run sites -- /path/to/structures` uses the [structure list](studio/assets/bindings/sites.json), the corresponding PDB mmCIF files named by ID, the 7KI0 dictionary and the UniProt text records `P30556.txt` and `P31639.txt`. For the gastric pump, place `6JXK.cif` and `P19156.txt` in the same directory and run `npm run pump -- /path/to/structures`.
- For NKCC2, place [Q13621.txt](https://rest.uniprot.org/uniprotkb/Q13621.txt) and `AF-Q13621-F1-model_v6.cif` from the [human AlphaFold v6 release](https://ftp.ebi.ac.uk/pub/databases/alphafold/v6/UP000005640_9606_HUMAN_v6.tar) in that directory. Run `npm run cotransporter -- /path/to/structures` and then `npm run build` to package the results.
- [Anatomy bindings](human.md#studio) describe the studio clips and exports. Use `cargo run --locked --bin studio` for the export comparison.
- `cargo run --locked --bin recover -- ARCHIVE.zip` checks the optional archive of the original 115 events, 60 runs, license notices and provenance. Supply a second argument naming an empty directory to extract a separate reference set.

<a id="sessions"></a>

## Saved runs and optional sync

The [browser binding](client/src/sync/bind.ts) restores validated snapshots while paused. Store the event ID, version, reference, playback position, camera and selection. Rebuild calculated values from the run. Keep prompts, questions, credentials and arrays out of snapshots.

### Pair two devices

Core playback and local saving work independently of a server. The optional service stores one latest session per pairing code. The Rust service uses Axum and the MongoDB driver. It listens on loopback by default.

From `client/`, use a local MongoDB instance or supply the private deployment URI through the server environment.

```sh
npm run build
export MONGODB_URI="mongodb://127.0.0.1:27017"
npm run sync -- issue
npm run sync -- serve
```

Record the account fingerprint printed at issue time and keep the 43-character bearer code private. The service prints the code once. Anyone with it can read, replace or clear that checkpoint. Use a different code for each independent session. To revoke access and delete the associated row, run `npm run sync -- revoke "$ACCOUNT_ID"` with the same MongoDB settings and the account fingerprint. Device copies remain until forgotten.

For local verification open `http://127.0.0.1:8787/` in separate browser profiles. Choose Pair device on each and enter the same code in the prompt. Do not paste the code into console history. A page reload requires re-pairing. The code lives only in memory. The local save belongs to this browser profile and origin, so opening the HTML file directly uses separate storage. The service rejects opaque file origins. Use the served app for sync.

For two physical devices, run the same service with persistent MongoDB storage behind an HTTPS reverse proxy. Set `HUMAN_APP_ORIGIN` to the exact public app origin including scheme and any non-default port, without a trailing slash. Set `PORT` to change the loopback port. Forward `/` and `/api/session`, preserve Authorization and If-Match, disallow caching, limit requests at the proxy and keep credentials and bodies out of logs. For a separate service host pass its HTTPS origin to `humanSync.connect(origin)`. Use a trusted host. The service stores plaintext session inputs and a fingerprint of the code. It provides no end-to-end encryption or backup system.

### Local and remote behavior

- `humanSync.status()` reports storage health, pending edits, revision, conflict, player errors and connection state. A connection can exist while the network is down. A successful flush has no error, conflict or pending change.
- The player captures approximately every three seconds during playback, coalesces paused edits for 120 ms, and captures on hiding or leaving. The latest dirty snapshot survives reload when Web Storage works. Save size is limited to 16 KiB. If storage is unavailable, the current tab can retain changes only in memory and sync stops. If another tab changes the record, this tab reports `changed` and stops writing. Reopen to load the saved copy.
- `await humanSync.flush()` exchanges pending work with the service. Online and page visibility events trigger checks. Connected clients also poll every 15 seconds. Failures on network, timeout, 429 and server errors trigger retry with delays from 1 to 60 seconds. Authorization failures stop the connection.
- The service checks the account and revision on each conditional write. A stale edit never replaces the server copy automatically. If `status().conflict` is true, compare `humanSync.load()` and `humanSync.remote().snapshot`. The latter can be null after a deletion. Use `await humanSync.resolve('local')` to publish this device's checkpoint or `await humanSync.resolve('remote')` to apply the other device's version. A further edit can raise another conflict.
- `humanSync.disconnect()` stops network access and retains local changes. `humanSync.clear()` clears the session and stages a deletion if paired. `humanSync.forget()` disconnects and removes the local copy only. Forget before switching accounts, after saving any work you need. A different code cannot silently move an existing paired save.

### Tests

Run `npm run test:sync` from `client/` with `mongod` on PATH or `MONGOD_BIN` pointing to its executable. The tests start an isolated loopback MongoDB instance and Axum service, verify conditional writes, restarts, pairing and conflict recovery, then remove the temporary database.
