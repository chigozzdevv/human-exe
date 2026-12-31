# Human.exe

Human.exe is an interactive 3D model of the human body. Explore how it responds to medicines, food, exercise and changes in the environment, from the whole body down to a single molecule.

[Open Human.exe](https://humanexe.web.app/) · [All 117 events](human.md#events) · [How it works](human.md#architecture) · [Research and credits](human.md#credits)

## Try it

Choose the female or male reference body and send the opening prompt.

> I just had my morning coffee. Show me the next eight hours in 90 seconds. Slow down when the caffeine reaches my brain.

Follow caffeine from the intestine into the bloodstream. Zoom in to see how it fits into an adenosine receptor in the brain, then return to the whole body to see how much remains after eight hours.

Drag to rotate, scroll to pan and pinch to zoom. Pause and open **Human.exe → Ask about this moment**. Try “Where is the caffeine now?” or “Show me the closest atoms” at a binding site. Open **Measurements** for the values behind the scene.

| Explore | What to look for |
| --- | --- |
| [Paracetamol](human.md#event-paracetamol) | Choose the fed or fasted run and follow the change in plasma concentration. |
| [Exercise](human.md#event-exercise) | Watch the heart and lungs respond to exertion and recovery. |
| [Rice](human.md#event-rice) | Compare the modelled nutrient transfer for cooked white and brown rice. |
| [Altitude](human.md#event-altitude) | Follow changes in breathing, heart rate and oxygen saturation. |

## What the model shows

Human.exe combines 3D anatomy with physiological calculations, recorded simulations and published observations. The library covers **117 events across 10 categories**, including 68 medicines, with 146 runs across the available preparations and conditions.

Both bodies support molecular exploration. The selected body determines the anatomy. The protocol supplies the data. A receptor close-up can show where a molecule binds without telling us how many receptors are occupied.

This is an educational model. It cannot predict your response to a medicine, recommend a dose or diagnose a condition. See [what the evidence supports](human.md#validation).

## Run locally

Install Node.js 22.13 or later, npm and [rustup](https://rustup.rs/). The [toolchain file](rust-toolchain.toml) selects Rust 1.93.0 and the WebAssembly target. The repository includes the prepared models and data.

For prompt input and generated narration, set `BOUNDLESS_API_KEY` in a `.env` file at the repository root. Add `DEEPGRAM_API_KEY` for spoken narration. Keep both keys on the server. Building the app and checking the catalogue require neither key.

Start in the repository root.

```sh
cd client
npm ci
npm run build
npm run serve
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). For live client updates, start the server with `HUMAN_APP_ORIGIN=http://127.0.0.1:5173 npm run serve` and run `npm run dev` in a second terminal in `client/`.

## Project structure

| Directory | Purpose |
| --- | --- |
| [client/](client/) | React, TypeScript, Zustand, Tailwind CSS and Three.js for interaction and playback. Vite builds the web app. |
| [engine/](engine/) | Rust calculations compiled to WebAssembly for the browser. |
| [data/](data/) | Event definitions, parameters, recordings, transport data and sources. |
| [server/](server/) | Axum service for the app, prompt interpretation, narration and optional session sync. |
| [studio/](studio/) | Blender scenes, anatomical models, motion recordings and exports. |
| [tools/](tools/) | Rust tools for rebuilding models and checking results against their sources. |
| [deploy/](deploy/) | Docker and Caddy configuration. |

## Verification

Run these commands from `client/`.

| Command | What it checks |
| --- | --- |
| `npm run catalog` | Event definitions, runs, molecular references and the published [event index](human.md#events). |
| `npm test` | Production build, TypeScript, playback, calculations and rendering tests. |
| `npm run verify` | Rust tests, source records, geometry and Three.js animation traces. |
| `npm run check` | Full suite including anatomy and sync. Requires `mongod` on PATH or `MONGOD_BIN` set to its executable. |

See [how to add an event](human.md#rollout) and [how to reproduce the models](human.md#reproduce).

## Hosted configuration

The server provides the geometry. The browser saves your place locally. MongoDB enables optional [device pairing](human.md#sessions). Cloudflare R2 can serve the geometry packs.

Boundless receives the prompt, scene context and available actions. If voice is enabled, Deepgram receives the narration text. Avoid including personal medical information in prompts.

See [environment variables](.env.example) and [hosting and data flow](human.md#hosting) for separate origins, provider limits and storage settings.

## Credits and licence

Human.exe draws on the [Physiome Model Repository](https://models.physiomeproject.org/), [Human Reference Atlas](https://humanatlas.io/), [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html), [Harvard and Google H01](https://h01-release.storage.googleapis.com/landing.html), [Pulse](https://pulse.kitware.com/) and the [Protein Data Bank](https://www.rcsb.org/).

All rights reserved for the original Human.exe code, documentation and artwork. Third-party materials retain their own licences.

[Full credits and source terms](human.md#credits) · [Copyright notice](LICENSE)
