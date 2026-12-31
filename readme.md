# Human.exe

Human.exe combines computational physiology, pharmacology and 3D anatomy in an interactive virtual human. Follow a medicine through the body, pause where it binds to a receptor and rotate a single molecule. Then return to the exact moment you left.

[Open Human.exe](https://humanexe.web.app/) · [Explore all 117 events](human.md#events) · [How it works](human.md#experience)

## Try it

Choose a female or male model and describe what you want to see in plain English. Compress hours into seconds or slow down at an organ. The camera, narration and measurements follow the same timeline.

All **117 events** include molecular views on both models. The library covers **68 medicines** as well as foods, drinks, supplements, physical activities and environmental exposures.

| Start with | What you can explore |
| --- | --- |
| [Paracetamol](human.md#event-paracetamol) | Compare 12 hours of plasma concentrations after taking a tablet with food or on an empty stomach. |
| [Losartan](human.md#event-losartan) | Watch the liver convert losartan into its active metabolite and track blood pressure over eight simulated hours. |
| [Salbutamol inhaler](human.md#event-salbutamol) | Follow the aerosol into the airways, inspect a β₂ receptor and see how airway resistance changes. |
| [Exercise and recovery](human.md#event-exercise) | Trace oxygen from the lungs to working muscle. Inspect oxygen bound to haemoglobin and watch heart rate and breathing recover. |

Pause and choose **Human.exe → Ask about this moment**. Try “What changed in the last 30 minutes?” or “Show me a single molecule.” After a close-up or replay, type “Go back” to restore the time, camera and playback speed.

## Science and sources

Each event links to its scientific sources. In the inhaler example, Human.exe animates the aerosol moving through the airways. A [Pulse](https://pulse.kitware.com/) simulation supplies the [airway resistance data](data/recordings/medicines/airways/salbutamol.json). The close-up uses [Protein Data Bank structure 7DHI](https://www.rcsb.org/structure/7DHI) to show how salbutamol fits into the β₂ receptor.

The anatomy draws on the [Human Reference Atlas](https://humanatlas.io/) and [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html). [Harvard and Google’s H01 dataset](https://h01-release.storage.googleapis.com/landing.html) supplies reconstructions of human brain tissue. The [Physiome Model Repository](https://models.physiomeproject.org/) provides a [model of the left heart and circulation](human.md#physiome-and-model-selection).

Human.exe is for education and cannot predict an individual’s response to treatment.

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
