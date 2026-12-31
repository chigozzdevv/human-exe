# Human.exe

Human.exe combines computational physiology, pharmacology and 3D anatomy in a virtual human you can explore down to a single molecule.

[Open Human.exe](https://humanexe.web.app/) · [Explore all 117 events](human.md#events) · [How it works](human.md#architecture)

## Try it

Choose a female or male model and describe what you want to see in plain English. Compress hours into seconds, slow down at an organ or pause to ask what changed. The camera, narration and measurements follow the same timeline.

| Start with | What you can explore |
| --- | --- |
| [Losartan](human.md#event-losartan) | Watch the liver convert losartan into its active metabolite. Inspect where losartan binds to its receptor and track blood pressure over eight simulated hours. |
| [Salbutamol inhaler](human.md#event-salbutamol) | Follow the aerosol into the airways. Zoom in on a β₂ receptor, then return to the lungs to see how airway resistance changes. |
| [Exercise and recovery](human.md#event-exercise) | Trace oxygen from the lungs to working muscle. Inspect oxygen bound to haemoglobin and watch heart rate and breathing recover. |

The library covers **68 medicines** alongside foods, drinks, supplements, physical activities and environmental exposures. Every event supports molecular exploration on both bodies.

## Science and sources

Each event identifies its sources and distinguishes calculations, recorded simulations and published observations. Some microscopic views are illustrative. Human.exe is for education and cannot predict an individual’s response to treatment.

The project draws on the [Physiome Model Repository](https://models.physiomeproject.org/), [Human Reference Atlas](https://humanatlas.io/), [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html), [Harvard and Google H01](https://h01-release.storage.googleapis.com/landing.html), [Pulse](https://pulse.kitware.com/) and the [Protein Data Bank](https://www.rcsb.org/).

[Methods and limitations](human.md#validation) · [Full credits and source terms](human.md#credits)

## Run locally

Install Node.js 22.13 or later, npm and [rustup](https://rustup.rs/). The repository includes the prepared anatomy, datasets and [Rust toolchain configuration](rust-toolchain.toml).

To start simulations from a prompt, set `BOUNDLESS_API_KEY` in a `.env` file at the repository root. Add `DEEPGRAM_API_KEY` for voice narration. Both keys stay on the server.

```sh
cd client
npm ci
npm run build
npm run serve
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787).

<details>
<summary>Development and testing</summary>

The [React client](client/) uses TypeScript, Zustand, Tailwind CSS and Three.js. The [Rust engine](engine/) runs in the browser through WebAssembly. [Axum](server/) serves the app and handles prompts, narration and optional session sync.

For live updates, start the server with `HUMAN_APP_ORIGIN=http://127.0.0.1:5173 npm run serve` and run `npm run dev` in a second terminal. Run both commands from `client/`.

| Command in `client/` | Checks |
| --- | --- |
| `npm run catalog` | Event definitions, molecular references and the published catalogue |
| `npm test` | Production build, TypeScript, playback, calculations and rendering |
| `npm run verify` | Rust tests, source records, geometry and animation |
| `npm run check` | Full suite, including anatomy and sync. Requires `mongod` on PATH or `MONGOD_BIN` set to its executable. |

[Project structure](human.md#architecture) · [Add an event](human.md#rollout) · [Reproduce the models](human.md#reproduce) · [Hosting and data flow](human.md#hosting) · [Environment variables](.env.example)

</details>

## Licence

[All rights reserved](LICENSE) for the original Human.exe code, documentation and artwork. Third-party materials retain [their own licences](human.md#credits), including [Apache 2.0 for Pulse](data/sources/pulse/license.txt).
