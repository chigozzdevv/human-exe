# Human.exe · Project structure

[Product and evidence](human.md) · [Run and verify](readme.md) · [Complete tree](#tree) · [Event files](#index)

An event has one stable ID. Its definition selects a protocol, a calculation or recording, and the anatomical mechanisms used for presentation. Organ geometry and flow belong to the shared body.

| Directory | Responsibility |
|---|---|
| `client/src/ui/` | React components, Tailwind CSS, Zustand state, input, measurements, accessible controls and credits |
| `client/src/player/` | Registration, timelines, time conversion, comparison, inspection, replay and saved checkpoints |
| `client/src/assistant/` | Scene context, structured actions, correction choices and answers from the selected run |
| `client/src/simulation/` | Typed WebAssembly bindings, physiological state, source interpolation and event adapters |
| `client/src/viewer/` | Shared Three.js anatomy, regional detail, live motion, biological views, gestures and camera transitions |
| `client/src/sync/` | Local saves, optional pairing, storage health and conflict handling |
| `client/scripts/` | Atlas registration, exports, geometry checks, WebAssembly build, packaging and browser verification |
| `client/tests/` | Model, playback, rendering, interaction and hosted integration tests |
| `data/events/` | Requests, aliases, source limits, route and selection definitions |
| `data/parameters/` | Model assumptions, site registries, landmarks, playback directions and speech pronunciation |
| `data/recordings/` | Typed timelines with units, sample times, group definitions and provenance |
| `data/transport/` | Matched movement or physiological signals that accompany a recording |
| `data/sources/` | Public source identifiers, checksums and protocol metadata |
| `deploy/` | Docker image, Compose service, Caddy routing and Firebase release instructions |
| `engine/src/` | Rust circulation, digestion, gas exchange and numerical models used natively and in WebAssembly |
| `server/src/` | Axum, inference, optional session storage, asset publishing and release selection |
| `studio/` | Blender master, source models, transformation data, exported meshes and motion clips |
| `tools/src/` | Rust verification and reconstruction tools for source studies, geometry, playback and comparisons |

### Names and imports

- Use lowercase names and short nouns for modules. Limit each filename to two hyphens. Preserve source-specific names and established tool conventions.
- Let the parent path supply the category. For example, use `data/events/foods/fruit/apple.json` and `data/events/medicines/pain/aspirin.json`.
- Keep the playback settings and presentation cues in the definition. Give each recording the same relative path under `data/recordings/`.
- Use a stable event ID to join an event, its evidence and its tests. Display names and short filenames may differ from the ID.
- Expose shared functions as named exports. Use the import aliases defined in `client/package.json` across module boundaries and relative paths for neighboring files.
- Keep source material, derived outputs and test fixtures in their respective locations. Exclude installed dependencies, caches and local machine settings from the tree.

| Import | Resolves to |
|---|---|
| `#assistant` | `client/src/assistant/index.ts` |
| `#events` | `client/src/player/events.ts` |
| `#data` | `client/src/simulation/data.ts` in Vite and `client/scripts/data.ts` in Node |
| `#player` | `client/src/player/index.ts` |
| `#simulation` | `client/src/simulation/index.ts` |
| `#viewer` | `client/src/viewer/index.ts` |
| `#sync` | `client/src/sync/index.ts` |

<a id="tree"></a>

## Implementation tree

This tree includes the source assets and prepared alignment data needed to reproduce a build. Local credentials, dependency directories and generated application bundles are excluded.

<details>
<summary>Show all maintained files</summary>

```text
Human.exe/
├── client/
│   ├── scripts/
│   │   ├── abdomen/
│   │   │   ├── archive.ts
│   │   │   ├── check.ts
│   │   │   ├── envelope.ts
│   │   │   ├── export.ts
│   │   │   ├── fit.ts
│   │   │   ├── guide.ts
│   │   │   ├── organs.ts
│   │   │   ├── shape.ts
│   │   │   └── wall.ts
│   │   ├── alignment/
│   │   │   ├── airways.ts
│   │   │   ├── build.ts
│   │   │   ├── corridor.ts
│   │   │   ├── fit.ts
│   │   │   ├── hiatus.ts
│   │   │   ├── knee.ts
│   │   │   ├── pack.ts
│   │   │   ├── part.ts
│   │   │   ├── path.ts
│   │   │   ├── register.ts
│   │   │   ├── solid.ts
│   │   │   ├── space.ts
│   │   │   ├── surface.ts
│   │   │   └── thorax.ts
│   │   ├── arbor/
│   │   │   ├── archive.ts
│   │   │   ├── build.ts
│   │   │   ├── contact.ts
│   │   │   ├── field.ts
│   │   │   ├── parts.ts
│   │   │   ├── perfusion.ts
│   │   │   ├── reference.ts
│   │   │   ├── space.ts
│   │   │   ├── territory.ts
│   │   │   └── topology.ts
│   │   ├── cortex/
│   │   │   ├── archive.ts
│   │   │   ├── axis.ts
│   │   │   ├── branches.ts
│   │   │   ├── build.ts
│   │   │   ├── capillaries.ts
│   │   │   ├── contacts.ts
│   │   │   ├── fit.ts
│   │   │   ├── mask.ts
│   │   │   ├── micrographs.ts
│   │   │   ├── passage.ts
│   │   │   ├── scan.ts
│   │   │   ├── supply.ts
│   │   │   ├── volume.ts
│   │   │   └── wall.ts
│   │   ├── liver/
│   │   │   ├── build.ts
│   │   │   └── vast.ts
│   │   ├── molecules/
│   │   │   ├── build.ts
│   │   │   ├── cleavage.ts
│   │   │   ├── compound.ts
│   │   │   ├── extension.ts
│   │   │   ├── hydroxyl.ts
│   │   │   ├── lipid.ts
│   │   │   ├── mapping.ts
│   │   │   ├── origin.ts
│   │   │   ├── residue.ts
│   │   │   ├── ring.ts
│   │   │   ├── structure.ts
│   │   │   └── water.ts
│   │   ├── neural/
│   │   │   ├── arms.ts
│   │   │   ├── build.ts
│   │   │   ├── canal.ts
│   │   │   ├── cord.ts
│   │   │   ├── legs.ts
│   │   │   ├── network.ts
│   │   │   ├── scaffold.ts
│   │   │   ├── space.ts
│   │   │   ├── spine.ts
│   │   │   └── thorax.ts
│   │   ├── pelvis/
│   │   │   ├── archive.ts
│   │   │   ├── build.ts
│   │   │   ├── config.ts
│   │   │   ├── course.ts
│   │   │   ├── drain.ts
│   │   │   ├── ducts.ts
│   │   │   ├── flow.ts
│   │   │   ├── lining.ts
│   │   │   ├── perfuse.ts
│   │   │   ├── ramify.ts
│   │   │   ├── smooth.ts
│   │   │   ├── space.ts
│   │   │   ├── supply.ts
│   │   │   ├── targets.ts
│   │   │   └── viscera.ts
│   │   ├── pial/
│   │   │   ├── branch.ts
│   │   │   ├── build.ts
│   │   │   ├── clearance.ts
│   │   │   ├── fit.ts
│   │   │   ├── pack.ts
│   │   │   └── wall.ts
│   │   ├── pleura/
│   │   │   ├── archive.ts
│   │   │   ├── bronchi.ts
│   │   │   ├── cartilage.ts
│   │   │   ├── clearance.ts
│   │   │   ├── extract.ts
│   │   │   ├── fit.ts
│   │   │   ├── integrity.ts
│   │   │   ├── larynx.ts
│   │   │   ├── lumen.ts
│   │   │   ├── perfusion.ts
│   │   │   ├── reconstruct.ts
│   │   │   ├── registry.ts
│   │   │   ├── reserve.ts
│   │   │   ├── spacing.ts
│   │   │   ├── supply.ts
│   │   │   ├── territory.ts
│   │   │   ├── tree.ts
│   │   │   └── wall.ts
│   │   ├── renal/
│   │   │   ├── corpuscle.ts
│   │   │   ├── field.ts
│   │   │   ├── loops.ts
│   │   │   ├── lumen.ts
│   │   │   ├── scan.ts
│   │   │   └── seal.ts
│   │   ├── vascular/
│   │   │   ├── bind.ts
│   │   │   ├── build.ts
│   │   │   ├── clearance.ts
│   │   │   ├── fit.ts
│   │   │   ├── junction.ts
│   │   │   ├── seeds.ts
│   │   │   ├── source.ts
│   │   │   ├── space.ts
│   │   │   ├── volumes.ts
│   │   │   └── wall.ts
│   │   ├── walls/
│   │   │   ├── archive.ts
│   │   │   ├── axial.ts
│   │   │   ├── boundary.ts
│   │   │   ├── brachial.ts
│   │   │   ├── branches.ts
│   │   │   ├── build.ts
│   │   │   ├── clearance.ts
│   │   │   ├── contact.ts
│   │   │   ├── decimate.ts
│   │   │   ├── embed.ts
│   │   │   ├── gastric.ts
│   │   │   ├── lumen.ts
│   │   │   ├── pack.ts
│   │   │   ├── portal.ts
│   │   │   ├── refine.ts
│   │   │   ├── regions.ts
│   │   │   ├── restore.ts
│   │   │   ├── sampling.ts
│   │   │   ├── shell.ts
│   │   │   ├── source.ts
│   │   │   ├── space.ts
│   │   │   └── viscera.ts
│   │   ├── airways.ts
│   │   ├── atlas.ts
│   │   ├── bench.ts
│   │   ├── browser.swift
│   │   ├── browser.ts
│   │   ├── build.ts
│   │   ├── catalog.ts
│   │   ├── channel.ts
│   │   ├── columns.ts
│   │   ├── compare.ts
│   │   ├── cotransporter.ts
│   │   ├── data.ts
│   │   ├── datasets.ts
│   │   ├── engine.ts
│   │   ├── glb.ts
│   │   ├── glomerulus.ts
│   │   ├── gltf.ts
│   │   ├── graphics.ts
│   │   ├── intents.ts
│   │   ├── lipoprotein.ts
│   │   ├── lungs.ts
│   │   ├── lymph.ts
│   │   ├── muscle.ts
│   │   ├── myocardium.ts
│   │   ├── pack.ts
│   │   ├── prepare.ts
│   │   ├── pump.ts
│   │   ├── receptor.ts
│   │   ├── reference.ts
│   │   ├── release.ts
│   │   ├── serve.ts
│   │   ├── sites.ts
│   │   ├── subdivide.ts
│   │   ├── surfaces.ts
│   │   ├── tract.ts
│   │   ├── urinary.ts
│   │   ├── verify.ts
│   │   ├── volume.ts
│   │   └── webkit.ts
│   ├── src/
│   │   ├── assistant/
│   │   │   ├── balance.ts
│   │   │   ├── boundless.ts
│   │   │   ├── corrections.ts
│   │   │   ├── execute.ts
│   │   │   ├── follow.ts
│   │   │   ├── index.ts
│   │   │   ├── intent.ts
│   │   │   ├── location.ts
│   │   │   ├── molecular.ts
│   │   │   ├── orientation.ts
│   │   │   ├── plan.ts
│   │   │   ├── recording.ts
│   │   │   ├── routes.ts
│   │   │   ├── scene.ts
│   │   │   ├── solution.ts
│   │   │   ├── tour.ts
│   │   │   └── validate.ts
│   │   ├── narration/
│   │   │   ├── audio.ts
│   │   │   ├── index.ts
│   │   │   └── score.ts
│   │   ├── player/
│   │   │   ├── catalog.ts
│   │   │   ├── clock.ts
│   │   │   ├── events.ts
│   │   │   ├── experience.ts
│   │   │   ├── index.ts
│   │   │   ├── place.ts
│   │   │   ├── replay.ts
│   │   │   ├── session.ts
│   │   │   ├── snapshot.ts
│   │   │   ├── tour.ts
│   │   │   ├── transit.ts
│   │   │   └── types.ts
│   │   ├── simulation/
│   │   │   ├── drink/
│   │   │   │   ├── journey.ts
│   │   │   │   ├── model.ts
│   │   │   │   └── transport.ts
│   │   │   ├── exposure/
│   │   │   │   ├── amounts.ts
│   │   │   │   ├── balance.ts
│   │   │   │   ├── detail.ts
│   │   │   │   ├── distribution.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── intake.ts
│   │   │   │   ├── path.ts
│   │   │   │   ├── products.ts
│   │   │   │   └── signals.ts
│   │   │   ├── food/
│   │   │   │   ├── composition.ts
│   │   │   │   ├── index.ts
│   │   │   │   └── kernel.ts
│   │   │   ├── medicine/
│   │   │   │   ├── index.ts
│   │   │   │   ├── sequence.ts
│   │   │   │   └── traces.ts
│   │   │   ├── molecular/
│   │   │   │   ├── changes.ts
│   │   │   │   ├── composition.ts
│   │   │   │   ├── contacts.ts
│   │   │   │   ├── cortex.ts
│   │   │   │   ├── library.ts
│   │   │   │   ├── partition.ts
│   │   │   │   ├── program.ts
│   │   │   │   ├── reference.ts
│   │   │   │   ├── solution.ts
│   │   │   │   └── timing.ts
│   │   │   ├── activity.ts
│   │   │   ├── archive.ts
│   │   │   ├── branches.ts
│   │   │   ├── circulation.ts
│   │   │   ├── data.ts
│   │   │   ├── delivery.ts
│   │   │   ├── engine.ts
│   │   │   ├── ibuprofen.ts
│   │   │   ├── index.ts
│   │   │   ├── itinerary.ts
│   │   │   ├── kinetics.ts
│   │   │   ├── limb.ts
│   │   │   ├── measure.ts
│   │   │   ├── movement.ts
│   │   │   ├── nerves.ts
│   │   │   ├── nutrition.ts
│   │   │   ├── oral.ts
│   │   │   ├── perfusion.ts
│   │   │   ├── physiology.ts
│   │   │   ├── recording.ts
│   │   │   ├── regional.ts
│   │   │   ├── respiration.ts
│   │   │   ├── revision.ts
│   │   │   ├── rhythm.ts
│   │   │   ├── sites.ts
│   │   │   ├── solver.ts
│   │   │   ├── stress.ts
│   │   │   ├── surface.ts
│   │   │   ├── transport.ts
│   │   │   ├── types.ts
│   │   │   ├── vitals.ts
│   │   │   └── worker.ts
│   │   ├── sync/
│   │   │   ├── bind.ts
│   │   │   ├── client.ts
│   │   │   ├── index.ts
│   │   │   └── storage.ts
│   │   ├── ui/
│   │   │   ├── app.tsx
│   │   │   ├── atlas.css
│   │   │   ├── atlas.tsx
│   │   │   ├── chart.ts
│   │   │   ├── chat.ts
│   │   │   ├── credits.tsx
│   │   │   ├── elements.ts
│   │   │   ├── evidence.ts
│   │   │   ├── icon.tsx
│   │   │   ├── marked.tsx
│   │   │   ├── orbit.ts
│   │   │   ├── playback.tsx
│   │   │   ├── prepare.ts
│   │   │   ├── prompt.tsx
│   │   │   ├── stage.tsx
│   │   │   ├── store.ts
│   │   │   └── style.css
│   │   ├── viewer/
│   │   │   ├── arbor/
│   │   │   │   ├── attachment.ts
│   │   │   │   ├── bed.ts
│   │   │   │   ├── bind.ts
│   │   │   │   ├── course.ts
│   │   │   │   ├── distance.ts
│   │   │   │   ├── epigastric.ts
│   │   │   │   └── graft.ts
│   │   │   ├── atlas/
│   │   │   │   ├── assets.ts
│   │   │   │   ├── blend.ts
│   │   │   │   ├── camera.ts
│   │   │   │   ├── catalog.ts
│   │   │   │   ├── decode.ts
│   │   │   │   ├── focus.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── journey.ts
│   │   │   │   ├── layers.ts
│   │   │   │   ├── passage.ts
│   │   │   │   ├── prime.ts
│   │   │   │   ├── registration.ts
│   │   │   │   ├── rejoin.ts
│   │   │   │   ├── relocate.ts
│   │   │   │   ├── render.ts
│   │   │   │   ├── request.ts
│   │   │   │   ├── resolution.ts
│   │   │   │   ├── restore.ts
│   │   │   │   ├── state.ts
│   │   │   │   ├── stream.ts
│   │   │   │   ├── surface.glsl
│   │   │   │   ├── tissue.ts
│   │   │   │   └── worker.ts
│   │   │   ├── chest/
│   │   │   │   ├── acini.ts
│   │   │   │   ├── aerosol.ts
│   │   │   │   ├── alveolus.ts
│   │   │   │   ├── bifurcation.ts
│   │   │   │   ├── branches.ts
│   │   │   │   ├── bronchus.ts
│   │   │   │   ├── capillaries.ts
│   │   │   │   ├── connection.ts
│   │   │   │   ├── fit.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── motion.ts
│   │   │   │   ├── parenchyma.ts
│   │   │   │   ├── passage.ts
│   │   │   │   ├── plexus.ts
│   │   │   │   ├── tissue.ts
│   │   │   │   └── ventilation.ts
│   │   │   ├── endocrine/
│   │   │   │   ├── fit.ts
│   │   │   │   ├── granules.ts
│   │   │   │   └── index.ts
│   │   │   ├── flow/
│   │   │   │   ├── arteriole.ts
│   │   │   │   ├── bed.ts
│   │   │   │   ├── capillaries.ts
│   │   │   │   ├── cells.ts
│   │   │   │   ├── cerebral.ts
│   │   │   │   ├── collar.ts
│   │   │   │   ├── column.ts
│   │   │   │   ├── cortex.ts
│   │   │   │   ├── course.ts
│   │   │   │   ├── descent.ts
│   │   │   │   ├── envelope.ts
│   │   │   │   ├── erythrocyte.ts
│   │   │   │   ├── exchange.ts
│   │   │   │   ├── fork.ts
│   │   │   │   ├── glial.ts
│   │   │   │   ├── iliac.ts
│   │   │   │   ├── lobes.ts
│   │   │   │   ├── lumen.ts
│   │   │   │   ├── markers.ts
│   │   │   │   ├── palette.ts
│   │   │   │   ├── particles.ts
│   │   │   │   ├── perforator.ts
│   │   │   │   ├── pial.ts
│   │   │   │   ├── pick.ts
│   │   │   │   ├── plexus.ts
│   │   │   │   ├── pressure.ts
│   │   │   │   ├── receptor.ts
│   │   │   │   ├── routes.ts
│   │   │   │   ├── scan.ts
│   │   │   │   ├── seam.ts
│   │   │   │   ├── socket.ts
│   │   │   │   ├── streamline.ts
│   │   │   │   ├── streams.ts
│   │   │   │   ├── taper.ts
│   │   │   │   ├── tracer.ts
│   │   │   │   ├── transit.ts
│   │   │   │   ├── tree.ts
│   │   │   │   ├── ventricles.ts
│   │   │   │   ├── volume.ts
│   │   │   │   ├── wall.glsl
│   │   │   │   ├── walls.ts
│   │   │   │   └── windows.ts
│   │   │   ├── gland/
│   │   │   │   ├── apical.ts
│   │   │   │   ├── current.ts
│   │   │   │   ├── fundus.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── join.ts
│   │   │   │   ├── passage.ts
│   │   │   │   ├── protein.ts
│   │   │   │   ├── pump.ts
│   │   │   │   ├── site.ts
│   │   │   │   ├── stroma.ts
│   │   │   │   ├── transit.ts
│   │   │   │   ├── vessels.ts
│   │   │   │   └── visit.ts
│   │   │   ├── gut/
│   │   │   │   ├── arcade.ts
│   │   │   │   ├── bends.ts
│   │   │   │   ├── bowel.ts
│   │   │   │   ├── contents.ts
│   │   │   │   ├── deform.ts
│   │   │   │   ├── dispersion.ts
│   │   │   │   ├── fit.ts
│   │   │   │   ├── fold.ts
│   │   │   │   ├── format.ts
│   │   │   │   ├── granules.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── lining.ts
│   │   │   │   ├── liquid.ts
│   │   │   │   ├── material.ts
│   │   │   │   ├── mesentery.ts
│   │   │   │   ├── mucosa.ts
│   │   │   │   ├── outlet.ts
│   │   │   │   ├── plexus.ts
│   │   │   │   ├── pour.ts
│   │   │   │   ├── return.ts
│   │   │   │   ├── ripples.ts
│   │   │   │   ├── sections.ts
│   │   │   │   ├── site.ts
│   │   │   │   ├── storage.ts
│   │   │   │   ├── swallow.ts
│   │   │   │   ├── tablet.ts
│   │   │   │   ├── trace.ts
│   │   │   │   └── villus.ts
│   │   │   ├── heart/
│   │   │   │   ├── chordae.ts
│   │   │   │   ├── conduit.ts
│   │   │   │   ├── finish.ts
│   │   │   │   ├── fit.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── leaflets.ts
│   │   │   │   ├── motion.ts
│   │   │   │   ├── ports.ts
│   │   │   │   ├── sleeve.ts
│   │   │   │   ├── surface.ts
│   │   │   │   └── trace.ts
│   │   │   ├── liver/
│   │   │   │   ├── enzyme.ts
│   │   │   │   ├── lens.ts
│   │   │   │   ├── lobule.ts
│   │   │   │   ├── perfusion.ts
│   │   │   │   ├── plates.ts
│   │   │   │   ├── reticulum.ts
│   │   │   │   ├── sinusoid.ts
│   │   │   │   └── tributaries.ts
│   │   │   ├── lymph/
│   │   │   │   ├── entry.ts
│   │   │   │   ├── fit.ts
│   │   │   │   └── index.ts
│   │   │   ├── medicine/
│   │   │   │   ├── camera.ts
│   │   │   │   └── circuit.ts
│   │   │   ├── micro/
│   │   │   │   ├── apical.ts
│   │   │   │   ├── artery.ts
│   │   │   │   ├── barrier.ts
│   │   │   │   ├── bilayer.ts
│   │   │   │   ├── brush.ts
│   │   │   │   ├── cell.ts
│   │   │   │   ├── channel.ts
│   │   │   │   ├── compartments.ts
│   │   │   │   ├── contour.ts
│   │   │   │   ├── corpuscle.ts
│   │   │   │   ├── endothelium.ts
│   │   │   │   ├── epithelium.ts
│   │   │   │   ├── glia.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── junction.ts
│   │   │   │   ├── lens.ts
│   │   │   │   ├── leukocyte.ts
│   │   │   │   ├── lining.ts
│   │   │   │   ├── lipid.ts
│   │   │   │   ├── lipoprotein.ts
│   │   │   │   ├── membrane.ts
│   │   │   │   ├── micrograph.ts
│   │   │   │   ├── mucosa.ts
│   │   │   │   ├── plasma.ts
│   │   │   │   ├── reaction.ts
│   │   │   │   ├── registration.ts
│   │   │   │   ├── sheet.ts
│   │   │   │   ├── site.ts
│   │   │   │   ├── slide.ts
│   │   │   │   ├── specimen.ts
│   │   │   │   ├── steroid.ts
│   │   │   │   ├── suspension.ts
│   │   │   │   ├── tissue.ts
│   │   │   │   ├── transmembrane.ts
│   │   │   │   └── window.ts
│   │   │   ├── molecular/
│   │   │   │   ├── aim.ts
│   │   │   │   ├── align.ts
│   │   │   │   ├── atoms.ts
│   │   │   │   ├── boundary.ts
│   │   │   │   ├── cellular.ts
│   │   │   │   ├── comparison.ts
│   │   │   │   ├── compartment.ts
│   │   │   │   ├── crowding.ts
│   │   │   │   ├── envelope.ts
│   │   │   │   ├── field.ts
│   │   │   │   ├── fold.ts
│   │   │   │   ├── hydration.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── inspection.ts
│   │   │   │   ├── isolation.ts
│   │   │   │   ├── organelle.ts
│   │   │   │   ├── ribbon.ts
│   │   │   │   ├── sampling.ts
│   │   │   │   ├── scale.ts
│   │   │   │   ├── solution.ts
│   │   │   │   ├── solvent.ts
│   │   │   │   ├── tissue.ts
│   │   │   │   └── water.ts
│   │   │   ├── muscle/
│   │   │   │   ├── arteriole.ts
│   │   │   │   ├── bed.ts
│   │   │   │   ├── bundle.ts
│   │   │   │   ├── connection.ts
│   │   │   │   ├── contraction.ts
│   │   │   │   ├── detail.ts
│   │   │   │   ├── fibre.ts
│   │   │   │   ├── fit.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── joints.ts
│   │   │   │   ├── layers.ts
│   │   │   │   ├── lens.ts
│   │   │   │   ├── lumen.ts
│   │   │   │   ├── resistance.ts
│   │   │   │   ├── sheath.ts
│   │   │   │   └── transit.ts
│   │   │   ├── neural/
│   │   │   │   ├── attachment.ts
│   │   │   │   ├── index.ts
│   │   │   │   └── paths.ts
│   │   │   ├── pelvis/
│   │   │   │   ├── axis.ts
│   │   │   │   ├── exchange.ts
│   │   │   │   ├── fit.ts
│   │   │   │   └── vessels.ts
│   │   │   ├── renal/
│   │   │   │   ├── capsule.ts
│   │   │   │   ├── carrier.ts
│   │   │   │   ├── connection.ts
│   │   │   │   ├── cotransporter.ts
│   │   │   │   ├── drainage.ts
│   │   │   │   ├── epithelium.ts
│   │   │   │   ├── fit.ts
│   │   │   │   ├── lens.ts
│   │   │   │   ├── links.ts
│   │   │   │   ├── outlet.ts
│   │   │   │   ├── passage.ts
│   │   │   │   ├── paths.ts
│   │   │   │   ├── return.ts
│   │   │   │   ├── rim.ts
│   │   │   │   ├── site.ts
│   │   │   │   ├── sites.ts
│   │   │   │   ├── tissue.ts
│   │   │   │   ├── tubule.ts
│   │   │   │   ├── tuft.ts
│   │   │   │   ├── ureter.ts
│   │   │   │   ├── urine.ts
│   │   │   │   └── visit.ts
│   │   │   ├── shaders/
│   │   │   │   ├── anatomy.frag.glsl
│   │   │   │   └── anatomy.vert.glsl
│   │   │   ├── skin/
│   │   │   │   ├── adipose.ts
│   │   │   │   ├── clearance.ts
│   │   │   │   ├── connection.ts
│   │   │   │   ├── depot.ts
│   │   │   │   ├── fit.ts
│   │   │   │   ├── gland.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── layers.ts
│   │   │   │   ├── plexus.ts
│   │   │   │   ├── section.ts
│   │   │   │   └── transport.ts
│   │   │   ├── anatomy.ts
│   │   │   ├── batches.ts
│   │   │   ├── camera.ts
│   │   │   ├── geometry.ts
│   │   │   ├── gestures.ts
│   │   │   ├── index.ts
│   │   │   ├── material.ts
│   │   │   ├── microscope.ts
│   │   │   ├── normals.ts
│   │   │   ├── queue.ts
│   │   │   ├── texture.ts
│   │   │   ├── tour.ts
│   │   │   └── visibility.ts
│   │   ├── api.ts
│   │   ├── assets.d.ts
│   │   ├── config.ts
│   │   ├── index.html
│   │   ├── main.tsx
│   │   └── mark.svg
│   ├── tests/
│   │   ├── assistant/
│   │   │   ├── api.test.ts
│   │   │   ├── intent.test.ts
│   │   │   ├── orientation.test.ts
│   │   │   └── scene.test.ts
│   │   ├── player/
│   │   │   ├── clock.test.ts
│   │   │   ├── datasets.test.ts
│   │   │   ├── events.test.ts
│   │   │   ├── exposure.test.ts
│   │   │   ├── focus.test.ts
│   │   │   ├── follow.test.ts
│   │   │   ├── library.test.ts
│   │   │   ├── medicine.test.ts
│   │   │   ├── molecular.test.ts
│   │   │   ├── narration.test.ts
│   │   │   ├── regional.test.ts
│   │   │   ├── rhythm.test.ts
│   │   │   └── solution.test.ts
│   │   ├── simulation/
│   │   │   └── drink/
│   │   │       ├── fixtures/
│   │   │       │   └── 8h.csv
│   │   │       ├── model.test.ts
│   │   │       └── transport.test.ts
│   │   ├── sync/
│   │   │   ├── cases.ts
│   │   │   ├── release.test.ts
│   │   │   └── sync.test.ts
│   │   └── viewer/
│   │       ├── acinus.test.ts
│   │       ├── airway.test.ts
│   │       ├── arbor.test.ts
│   │       ├── arcade.test.ts
│   │       ├── assets.test.ts
│   │       ├── atlas.test.ts
│   │       ├── capillaries.ts
│   │       ├── carrier.test.ts
│   │       ├── cerebral.test.ts
│   │       ├── chest.test.ts
│   │       ├── circulation.test.ts
│   │       ├── continuity.test.ts
│   │       ├── delivery.test.ts
│   │       ├── food.test.ts
│   │       ├── geometry.test.ts
│   │       ├── gland.test.ts
│   │       ├── gut.test.ts
│   │       ├── heart.test.ts
│   │       ├── inspection.test.ts
│   │       ├── intake.test.ts
│   │       ├── isolation.test.ts
│   │       ├── journey.test.ts
│   │       ├── limbs.test.ts
│   │       ├── liver.test.ts
│   │       ├── micro.test.ts
│   │       ├── molecules.test.ts
│   │       ├── muscle.test.ts
│   │       ├── navigation.test.ts
│   │       ├── nerves.test.ts
│   │       ├── nutrition.test.ts
│   │       ├── passage.test.ts
│   │       ├── pelvis.test.ts
│   │       ├── pial.ts
│   │       ├── plasma.test.ts
│   │       ├── pleura.test.ts
│   │       ├── registration.test.ts
│   │       ├── renal.test.ts
│   │       ├── rendering.test.ts
│   │       ├── resistance.test.ts
│   │       ├── rims.ts
│   │       ├── sites.test.ts
│   │       ├── skin.test.ts
│   │       ├── stream.test.ts
│   │       ├── stride.test.ts
│   │       ├── transport.test.ts
│   │       ├── vessels.test.ts
│   │       └── walls.test.ts
│   ├── package-lock.json
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── data/
│   ├── events/
│   │   ├── activities/
│   │   │   ├── breathing.json
│   │   │   └── exercise.json
│   │   ├── cannabis/
│   │   │   ├── oral.json
│   │   │   └── vaporized.json
│   │   ├── drinks/
│   │   │   ├── coffee.json
│   │   │   ├── energy.json
│   │   │   ├── ethanol.json
│   │   │   ├── sodium.json
│   │   │   └── water.json
│   │   ├── environment/
│   │   │   ├── altitude.json
│   │   │   └── cold.json
│   │   ├── foods/
│   │   │   ├── dairy/
│   │   │   │   ├── cheese.json
│   │   │   │   ├── milk.json
│   │   │   │   └── yoghurt.json
│   │   │   ├── fats/
│   │   │   │   ├── butter.json
│   │   │   │   └── olive-oil.json
│   │   │   ├── fruit/
│   │   │   │   ├── apple.json
│   │   │   │   ├── grapes.json
│   │   │   │   ├── mixed-berries.json
│   │   │   │   └── plantain.json
│   │   │   ├── legumes/
│   │   │   │   ├── beans.json
│   │   │   │   └── chickpeas.json
│   │   │   ├── meals/
│   │   │   │   ├── beans-plantain.json
│   │   │   │   ├── rice-beans.json
│   │   │   │   ├── rice-plantain.json
│   │   │   │   └── standard.json
│   │   │   ├── protein/
│   │   │   │   ├── beef.json
│   │   │   │   ├── chicken.json
│   │   │   │   ├── eggs.json
│   │   │   │   └── fish.json
│   │   │   ├── starches/
│   │   │   │   ├── bread.json
│   │   │   │   ├── pasta.json
│   │   │   │   ├── potatoes.json
│   │   │   │   ├── rice.json
│   │   │   │   └── yam.json
│   │   │   └── sugars/
│   │   │       ├── glucose.json
│   │   │       └── sucrose.json
│   │   ├── medicines/
│   │   │   ├── acid/
│   │   │   │   ├── famotidine.json
│   │   │   │   ├── lansoprazole.json
│   │   │   │   ├── omeprazole.json
│   │   │   │   └── vonoprazan.json
│   │   │   ├── airways/
│   │   │   │   ├── fexofenadine.json
│   │   │   │   ├── levocetirizine.json
│   │   │   │   ├── montelukast.json
│   │   │   │   └── salbutamol.json
│   │   │   ├── anesthetics/
│   │   │   │   ├── desflurane.json
│   │   │   │   ├── etomidate.json
│   │   │   │   ├── ketamine.json
│   │   │   │   ├── lorazepam.json
│   │   │   │   ├── midazolam.json
│   │   │   │   └── propofol.json
│   │   │   ├── antibiotics/
│   │   │   │   ├── amoxicillin.json
│   │   │   │   ├── azithromycin.json
│   │   │   │   ├── cefuroxime-axetil.json
│   │   │   │   ├── ciprofloxacin.json
│   │   │   │   ├── clarithromycin.json
│   │   │   │   ├── doxycycline.json
│   │   │   │   ├── metronidazole.json
│   │   │   │   └── rifampicin.json
│   │   │   ├── antidotes/
│   │   │   │   ├── naloxone.json
│   │   │   │   └── pralidoxime.json
│   │   │   ├── antifungals/
│   │   │   │   └── fluconazole.json
│   │   │   ├── antivirals/
│   │   │   │   └── efavirenz.json
│   │   │   ├── blockers/
│   │   │   │   ├── rocuronium.json
│   │   │   │   └── succinylcholine.json
│   │   │   ├── cholesterol/
│   │   │   │   ├── atorvastatin.json
│   │   │   │   └── simvastatin.json
│   │   │   ├── clotting/
│   │   │   │   ├── clopidogrel.json
│   │   │   │   └── warfarin.json
│   │   │   ├── diabetes/
│   │   │   │   ├── acarbose.json
│   │   │   │   ├── dapagliflozin.json
│   │   │   │   ├── empagliflozin.json
│   │   │   │   ├── glibenclamide.json
│   │   │   │   ├── glimepiride.json
│   │   │   │   ├── insulin.json
│   │   │   │   ├── liraglutide.json
│   │   │   │   ├── metformin.json
│   │   │   │   ├── semaglutide.json
│   │   │   │   └── tirzepatide.json
│   │   │   ├── diuretics/
│   │   │   │   ├── furosemide.json
│   │   │   │   ├── hydrochlorothiazide.json
│   │   │   │   └── spironolactone.json
│   │   │   ├── emergency/
│   │   │   │   ├── epinephrine.json
│   │   │   │   ├── norepinephrine.json
│   │   │   │   ├── phenylephrine.json
│   │   │   │   └── vasopressin.json
│   │   │   ├── heart/
│   │   │   │   ├── amlodipine.json
│   │   │   │   ├── digoxin.json
│   │   │   │   ├── enalapril.json
│   │   │   │   ├── lisinopril.json
│   │   │   │   ├── losartan.json
│   │   │   │   └── metoprolol.json
│   │   │   ├── malaria/
│   │   │   │   └── artemether-lumefantrine.json
│   │   │   ├── nausea/
│   │   │   │   └── ondansetron.json
│   │   │   ├── neurology/
│   │   │   │   ├── carbamazepine.json
│   │   │   │   ├── escitalopram.json
│   │   │   │   └── gabapentin.json
│   │   │   ├── opioids/
│   │   │   │   ├── fentanyl.json
│   │   │   │   └── morphine.json
│   │   │   └── pain/
│   │   │       ├── aspirin.json
│   │   │       ├── diclofenac.json
│   │   │       ├── ibuprofen.json
│   │   │       ├── naproxen.json
│   │   │       ├── paracetamol.json
│   │   │       └── prednisone.json
│   │   ├── nicotine/
│   │   │   ├── cigarette.json
│   │   │   ├── gum.json
│   │   │   └── patch.json
│   │   ├── responses/
│   │   │   ├── cough.json
│   │   │   ├── fluid-loss.json
│   │   │   ├── menstrual-cycle.json
│   │   │   ├── stress.json
│   │   │   └── testosterone.json
│   │   ├── supplements/
│   │   │   ├── creatine.json
│   │   │   └── melatonin.json
│   │   └── vitamins/
│   │       ├── c.json
│   │       └── d3.json
│   ├── parameters/
│   │   ├── molecular/
│   │   │   ├── branches.json
│   │   │   ├── compounds.json
│   │   │   ├── matches.json
│   │   │   ├── proteins.json
│   │   │   └── scenes.json
│   │   ├── vessels/
│   │   │   ├── anatomy-female.json
│   │   │   ├── anatomy-male.json
│   │   │   ├── female.json
│   │   │   ├── male.json
│   │   │   ├── overview-female.json
│   │   │   └── overview-male.json
│   │   ├── acini.json
│   │   ├── amounts.json
│   │   ├── caffeine-tour.json
│   │   ├── caffeine.json
│   │   ├── capillaries.json
│   │   ├── channel.json
│   │   ├── circulation.json
│   │   ├── cortex.json
│   │   ├── delivery.json
│   │   ├── disposition.json
│   │   ├── distribution.json
│   │   ├── endocrine.json
│   │   ├── foods.json
│   │   ├── gastric.json
│   │   ├── gland.json
│   │   ├── heldt.json
│   │   ├── hormones.json
│   │   ├── ibuprofen.json
│   │   ├── iliac.json
│   │   ├── intake.json
│   │   ├── intervals.json
│   │   ├── intestine.json
│   │   ├── lipoprotein.json
│   │   ├── lobule.json
│   │   ├── lung.json
│   │   ├── lymph.json
│   │   ├── muscle.json
│   │   ├── nephron.json
│   │   ├── nerves.json
│   │   ├── nkcc2.json
│   │   ├── pelvis.json
│   │   ├── pial.json
│   │   ├── plexus.json
│   │   ├── pronunciation.json
│   │   ├── protocols.json
│   │   ├── pump.json
│   │   ├── receptor.json
│   │   ├── sites.json
│   │   ├── tract.json
│   │   ├── turnover.json
│   │   ├── urinary.json
│   │   ├── valves.json
│   │   ├── viscera.json
│   │   └── volumes.json
│   ├── recordings/
│   │   ├── activities/
│   │   │   ├── breathing.json
│   │   │   └── exercise.json
│   │   ├── cannabis/
│   │   │   ├── oral.json
│   │   │   └── vaporized.json
│   │   ├── drinks/
│   │   │   ├── coffee.json
│   │   │   ├── energy.json
│   │   │   ├── ethanol.json
│   │   │   ├── sodium.json
│   │   │   └── water.json
│   │   ├── environment/
│   │   │   ├── altitude.json
│   │   │   └── cold.json
│   │   ├── foods/
│   │   │   ├── dairy/
│   │   │   │   ├── cheese.json
│   │   │   │   ├── milk.json
│   │   │   │   └── yoghurt.json
│   │   │   ├── fats/
│   │   │   │   ├── butter.json
│   │   │   │   └── olive-oil.json
│   │   │   ├── meals/
│   │   │   │   ├── beans-plantain.json
│   │   │   │   ├── rice-beans.json
│   │   │   │   ├── rice-plantain.json
│   │   │   │   └── standard.json
│   │   │   ├── protein/
│   │   │   │   ├── beef.json
│   │   │   │   ├── chicken.json
│   │   │   │   ├── eggs.json
│   │   │   │   └── fish.json
│   │   │   └── sugars/
│   │   │       ├── glucose.json
│   │   │       └── sucrose.json
│   │   ├── medicines/
│   │   │   ├── acid/
│   │   │   │   ├── famotidine.json
│   │   │   │   ├── lansoprazole.json
│   │   │   │   ├── omeprazole.json
│   │   │   │   └── vonoprazan.json
│   │   │   ├── airways/
│   │   │   │   ├── fexofenadine.json
│   │   │   │   ├── levocetirizine.json
│   │   │   │   ├── montelukast.json
│   │   │   │   └── salbutamol.json
│   │   │   ├── anesthetics/
│   │   │   │   ├── desflurane.json
│   │   │   │   ├── etomidate.json
│   │   │   │   ├── ketamine.json
│   │   │   │   ├── lorazepam.json
│   │   │   │   ├── midazolam.json
│   │   │   │   └── propofol.json
│   │   │   ├── antibiotics/
│   │   │   │   ├── amoxicillin.json
│   │   │   │   ├── azithromycin.json
│   │   │   │   ├── cefuroxime-axetil.json
│   │   │   │   ├── ciprofloxacin.json
│   │   │   │   ├── clarithromycin.json
│   │   │   │   ├── doxycycline.json
│   │   │   │   ├── metronidazole.json
│   │   │   │   └── rifampicin.json
│   │   │   ├── antidotes/
│   │   │   │   ├── naloxone.json
│   │   │   │   └── pralidoxime.json
│   │   │   ├── antifungals/
│   │   │   │   └── fluconazole.json
│   │   │   ├── antivirals/
│   │   │   │   └── efavirenz.json
│   │   │   ├── blockers/
│   │   │   │   ├── rocuronium.json
│   │   │   │   └── succinylcholine.json
│   │   │   ├── cholesterol/
│   │   │   │   ├── atorvastatin.json
│   │   │   │   └── simvastatin.json
│   │   │   ├── clotting/
│   │   │   │   ├── clopidogrel.json
│   │   │   │   └── warfarin.json
│   │   │   ├── diabetes/
│   │   │   │   ├── acarbose.json
│   │   │   │   ├── dapagliflozin.json
│   │   │   │   ├── empagliflozin.json
│   │   │   │   ├── glibenclamide.json
│   │   │   │   ├── glimepiride.json
│   │   │   │   ├── insulin.json
│   │   │   │   ├── liraglutide.json
│   │   │   │   ├── metformin.json
│   │   │   │   ├── semaglutide.json
│   │   │   │   └── tirzepatide.json
│   │   │   ├── diuretics/
│   │   │   │   ├── furosemide.json
│   │   │   │   ├── hydrochlorothiazide.json
│   │   │   │   └── spironolactone.json
│   │   │   ├── emergency/
│   │   │   │   ├── epinephrine.json
│   │   │   │   ├── norepinephrine.json
│   │   │   │   ├── phenylephrine.json
│   │   │   │   └── vasopressin.json
│   │   │   ├── heart/
│   │   │   │   ├── amlodipine.json
│   │   │   │   ├── digoxin.json
│   │   │   │   ├── enalapril.json
│   │   │   │   ├── lisinopril.json
│   │   │   │   ├── losartan.json
│   │   │   │   └── metoprolol.json
│   │   │   ├── malaria/
│   │   │   │   └── artemether-lumefantrine.json
│   │   │   ├── nausea/
│   │   │   │   └── ondansetron.json
│   │   │   ├── neurology/
│   │   │   │   ├── carbamazepine.json
│   │   │   │   ├── escitalopram.json
│   │   │   │   └── gabapentin.json
│   │   │   ├── opioids/
│   │   │   │   ├── fentanyl.json
│   │   │   │   └── morphine.json
│   │   │   └── pain/
│   │   │       ├── aspirin.json
│   │   │       ├── diclofenac.json
│   │   │       ├── naproxen.json
│   │   │       ├── paracetamol.json
│   │   │       └── prednisone.json
│   │   ├── nicotine/
│   │   │   ├── cigarette.json
│   │   │   ├── gum.json
│   │   │   └── patch.json
│   │   ├── responses/
│   │   │   ├── cough.json
│   │   │   ├── fluid-loss.json
│   │   │   ├── menstrual-cycle.json
│   │   │   ├── stress.json
│   │   │   └── testosterone.json
│   │   ├── supplements/
│   │   │   ├── creatine.json
│   │   │   └── melatonin.json
│   │   └── vitamins/
│   │       ├── c.json
│   │       └── d3.json
│   ├── sources/
│   │   ├── pulse/
│   │   │   ├── inputs.json
│   │   │   ├── license.txt
│   │   │   └── notice.txt
│   │   └── studies.json
│   └── transport/
│       ├── activities/
│       │   ├── breathing.json
│       │   └── exercise.json
│       ├── drinks/
│       │   ├── sodium.json
│       │   └── water.json
│       ├── environment/
│       │   ├── altitude.json
│       │   └── cold.json
│       ├── foods/
│       │   └── meals/
│       │       └── standard.json
│       ├── medicines/
│       │   ├── acid/
│       │   │   └── omeprazole.json
│       │   ├── airways/
│       │   │   └── salbutamol.json
│       │   ├── anesthetics/
│       │   │   ├── desflurane.json
│       │   │   ├── etomidate.json
│       │   │   ├── ketamine.json
│       │   │   ├── lorazepam.json
│       │   │   ├── midazolam.json
│       │   │   └── propofol.json
│       │   ├── antidotes/
│       │   │   ├── naloxone.json
│       │   │   └── pralidoxime.json
│       │   ├── blockers/
│       │   │   ├── rocuronium.json
│       │   │   └── succinylcholine.json
│       │   ├── diabetes/
│       │   │   ├── dapagliflozin.json
│       │   │   └── glimepiride.json
│       │   ├── diuretics/
│       │   │   └── furosemide.json
│       │   ├── emergency/
│       │   │   ├── epinephrine.json
│       │   │   ├── norepinephrine.json
│       │   │   ├── phenylephrine.json
│       │   │   └── vasopressin.json
│       │   ├── heart/
│       │   │   └── losartan.json
│       │   ├── opioids/
│       │   │   ├── fentanyl.json
│       │   │   └── morphine.json
│       │   └── pain/
│       │       └── prednisone.json
│       └── responses/
│           ├── cough.json
│           ├── fluid-loss.json
│           └── stress.json
├── deploy/
│   ├── Caddyfile
│   ├── Dockerfile
│   ├── README.md
│   └── compose.yaml
├── engine/
│   ├── src/
│   │   ├── breath/
│   │   │   ├── driven.rs
│   │   │   └── feedback.rs
│   │   ├── circulation/
│   │   │   ├── regional.rs
│   │   │   └── transfer.rs
│   │   ├── models/
│   │   │   ├── clinical.rs
│   │   │   ├── courses.rs
│   │   │   ├── digoxin.rs
│   │   │   ├── ethanol.rs
│   │   │   ├── kinetics.rs
│   │   │   ├── linear.rs
│   │   │   ├── mod.rs
│   │   │   ├── products.rs
│   │   │   └── response.rs
│   │   ├── breath.rs
│   │   ├── circulation.rs
│   │   ├── digestion.rs
│   │   ├── heart.rs
│   │   └── lib.rs
│   ├── Cargo.toml
│   └── build.rs
├── server/
│   ├── src/
│   │   ├── assistant/
│   │   │   ├── narration/
│   │   │   │   ├── story.rs
│   │   │   │   └── voice.rs
│   │   │   ├── budget.rs
│   │   │   ├── catalog.rs
│   │   │   ├── decision.rs
│   │   │   ├── narration.rs
│   │   │   ├── speech.rs
│   │   │   └── tests.rs
│   │   ├── assets.rs
│   │   ├── assistant.rs
│   │   ├── main.rs
│   │   ├── release.rs
│   │   └── session.rs
│   ├── Cargo.toml
│   └── build.rs
├── studio/
│   ├── assets/
│   │   ├── alignment/
│   │   │   ├── abdomen/
│   │   │   │   ├── female.bin.gz
│   │   │   │   ├── male.bin.gz
│   │   │   │   ├── organs-female.json.gz
│   │   │   │   ├── organs-male.json.gz
│   │   │   │   ├── reference-female.bin.gz
│   │   │   │   ├── reference-male.bin.gz
│   │   │   │   ├── wall-female.json.gz
│   │   │   │   └── wall-male.json.gz
│   │   │   ├── airways/
│   │   │   │   ├── female.bin.gz
│   │   │   │   └── male.bin.gz
│   │   │   ├── arbor/
│   │   │   │   ├── anatomy-female.json.gz
│   │   │   │   ├── anatomy-male.json.gz
│   │   │   │   ├── overview-female.json.gz
│   │   │   │   └── overview-male.json.gz
│   │   │   ├── pelvis/
│   │   │   │   ├── anatomy-female.json.gz
│   │   │   │   ├── anatomy-male.json.gz
│   │   │   │   ├── ducts.json.gz
│   │   │   │   ├── overview-female.json.gz
│   │   │   │   └── overview-male.json.gz
│   │   │   ├── perfusion/
│   │   │   │   ├── female.json.gz
│   │   │   │   └── male.json.gz
│   │   │   ├── pleura/
│   │   │   │   ├── female.json.gz
│   │   │   │   └── male.json.gz
│   │   │   ├── spine/
│   │   │   │   ├── anatomy-female.json.gz
│   │   │   │   ├── anatomy-male.json.gz
│   │   │   │   ├── overview-female.json.gz
│   │   │   │   └── overview-male.json.gz
│   │   │   ├── thorax/
│   │   │   │   ├── female.json.gz
│   │   │   │   └── male.json.gz
│   │   │   ├── vessels/
│   │   │   │   ├── anatomy-female.json.gz
│   │   │   │   ├── anatomy-male.json.gz
│   │   │   │   ├── overview-female.json.gz
│   │   │   │   └── overview-male.json.gz
│   │   │   ├── anatomy-female.json.gz
│   │   │   ├── anatomy-male.json.gz
│   │   │   ├── overview-female.json.gz
│   │   │   └── overview-male.json.gz
│   │   ├── atlas/
│   │   │   ├── anatomy-female.glb
│   │   │   ├── anatomy-male.glb
│   │   │   ├── brain.glb
│   │   │   ├── catalog.json
│   │   │   ├── cortical.glb
│   │   │   ├── manifest.json
│   │   │   ├── overview-female.glb
│   │   │   └── overview-male.glb
│   │   ├── bindings/
│   │   │   ├── caffeine.glb
│   │   │   ├── caffeine.json
│   │   │   ├── compounds.json
│   │   │   ├── ibuprofen.glb
│   │   │   ├── ibuprofen.json
│   │   │   ├── proteins.json
│   │   │   ├── salbutamol.glb
│   │   │   ├── salbutamol.json
│   │   │   └── sites.json
│   │   ├── bodies/
│   │   │   ├── female.glb
│   │   │   ├── female.json
│   │   │   ├── male.glb
│   │   │   └── male.json
│   │   ├── cells/
│   │   │   └── cortex/
│   │   │       ├── detail.glb
│   │   │       ├── neuron.glb
│   │   │       ├── neuron.json
│   │   │       ├── traces.bin
│   │   │       └── traces.json
│   │   ├── interiors/
│   │   │   ├── chambers.glb
│   │   │   ├── chest-female.glb
│   │   │   ├── chest-male.glb
│   │   │   ├── cortex.vol
│   │   │   ├── glomerulus.glb
│   │   │   ├── hepatocyte.glb
│   │   │   ├── kidney.vol
│   │   │   ├── lymph-female.glb
│   │   │   ├── lymph-male.glb
│   │   │   ├── manifest.json
│   │   │   ├── muscle-female.glb
│   │   │   ├── muscle-male.glb
│   │   │   ├── myocardium.glb
│   │   │   ├── neuropil.glb
│   │   │   ├── renal-female.glb
│   │   │   ├── renal-male.glb
│   │   │   └── tract.vtk
│   │   ├── references/
│   │   │   ├── digestion.glb
│   │   │   └── digestion.json
│   │   └── manifest.json
│   ├── exports/
│   │   ├── caffeine.glb
│   │   ├── caffeine.json
│   │   ├── detail.glb
│   │   ├── detail.json
│   │   ├── digestion.glb
│   │   ├── digestion.json
│   │   ├── female.glb
│   │   ├── female.json
│   │   ├── ibuprofen.glb
│   │   ├── ibuprofen.json
│   │   ├── male.glb
│   │   ├── male.json
│   │   ├── manifest.json
│   │   ├── neuron.glb
│   │   ├── neuron.json
│   │   ├── salbutamol.glb
│   │   └── salbutamol.json
│   ├── scripts/
│   │   └── check-engine.ts
│   ├── signals/
│   │   ├── breathing.json
│   │   ├── cough.json
│   │   ├── exercise.json
│   │   ├── left-heart.csv
│   │   ├── pulse-license.txt
│   │   └── pulse-notice.txt
│   ├── human.blend
│   └── recipe.json
├── tools/
│   ├── src/
│   │   ├── bin/
│   │   │   ├── abdomen/
│   │   │   │   ├── bowel.rs
│   │   │   │   ├── check.rs
│   │   │   │   ├── main.rs
│   │   │   │   ├── mesh.rs
│   │   │   │   ├── relax.rs
│   │   │   │   └── stomach.rs
│   │   │   ├── airway/
│   │   │   │   ├── field.rs
│   │   │   │   ├── growth.rs
│   │   │   │   ├── main.rs
│   │   │   │   ├── surface.rs
│   │   │   │   └── tests.rs
│   │   │   ├── exposure/
│   │   │   │   ├── main.rs
│   │   │   │   ├── model.rs
│   │   │   │   ├── profile.rs
│   │   │   │   └── step.rs
│   │   │   ├── heldt/
│   │   │   │   ├── main.rs
│   │   │   │   └── model.rs
│   │   │   ├── physiology/
│   │   │   │   └── diaphragm.rs
│   │   │   ├── pleura/
│   │   │   │   ├── grid.rs
│   │   │   │   ├── main.rs
│   │   │   │   └── perfusion.rs
│   │   │   ├── vessels/
│   │   │   │   ├── barrier.rs
│   │   │   │   ├── finish.rs
│   │   │   │   ├── interior.rs
│   │   │   │   ├── main.rs
│   │   │   │   ├── mesh.rs
│   │   │   │   ├── protect.rs
│   │   │   │   ├── repair.rs
│   │   │   │   ├── separate.rs
│   │   │   │   ├── shape.rs
│   │   │   │   ├── steer.rs
│   │   │   │   ├── tests.rs
│   │   │   │   └── volume.rs
│   │   │   ├── events.rs
│   │   │   ├── hormones.rs
│   │   │   ├── physiology.rs
│   │   │   ├── pulse.rs
│   │   │   ├── recover.rs
│   │   │   └── studio.rs
│   │   ├── studio/
│   │   │   ├── anatomy.rs
│   │   │   ├── glb.rs
│   │   │   ├── mod.rs
│   │   │   └── motion.rs
│   │   ├── archive.rs
│   │   ├── catalog.rs
│   │   ├── contact.rs
│   │   ├── lib.rs
│   │   └── math.rs
│   └── Cargo.toml
├── .dockerignore
├── .env.example
├── .firebaserc
├── .gitignore
├── Cargo.lock
├── Cargo.toml
├── firebase.json
├── folder.md
├── human.md
├── readme.md
└── rust-toolchain.toml
```

</details>

<a id="index"></a>

## Event file index

A run is a selectable protocol or preparation. The definition and input columns link to the actual source files. The name opens the corresponding [event description](human.md#events). The two additional hormone references are independent selections in physiological responses.

<a id="files-medicines"></a>

### Medicines

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Paracetamol tablet](human.md#event-paracetamol) | 2 | [medicines/pain/paracetamol.json](data/events/medicines/pain/paracetamol.json) | [recordings/medicines/pain/paracetamol.json](data/recordings/medicines/pain/paracetamol.json) |
| [Ibuprofen tablet](human.md#event-ibuprofen) | 3 | [medicines/pain/ibuprofen.json](data/events/medicines/pain/ibuprofen.json) | [parameters/ibuprofen.json](data/parameters/ibuprofen.json) |
| [Enteric-coated aspirin](human.md#event-aspirin) | 2 | [medicines/pain/aspirin.json](data/events/medicines/pain/aspirin.json) | [recordings/medicines/pain/aspirin.json](data/recordings/medicines/pain/aspirin.json) |
| [Diclofenac](human.md#event-diclofenac) | 1 | [medicines/pain/diclofenac.json](data/events/medicines/pain/diclofenac.json) | [recordings/medicines/pain/diclofenac.json](data/recordings/medicines/pain/diclofenac.json) |
| [Naproxen](human.md#event-naproxen) | 2 | [medicines/pain/naproxen.json](data/events/medicines/pain/naproxen.json) | [recordings/medicines/pain/naproxen.json](data/recordings/medicines/pain/naproxen.json) |
| [Prednisone](human.md#event-prednisone) | 1 | [medicines/pain/prednisone.json](data/events/medicines/pain/prednisone.json) | [recordings/medicines/pain/prednisone.json](data/recordings/medicines/pain/prednisone.json) · [transport/medicines/pain/prednisone.json](data/transport/medicines/pain/prednisone.json) |
| [Metformin](human.md#event-metformin) | 1 | [medicines/diabetes/metformin.json](data/events/medicines/diabetes/metformin.json) | [recordings/medicines/diabetes/metformin.json](data/recordings/medicines/diabetes/metformin.json) |
| [Regular human insulin](human.md#event-regular-human-insulin) | 1 | [medicines/diabetes/insulin.json](data/events/medicines/diabetes/insulin.json) | [recordings/medicines/diabetes/insulin.json](data/recordings/medicines/diabetes/insulin.json) |
| [Acarbose](human.md#event-acarbose) | 1 | [medicines/diabetes/acarbose.json](data/events/medicines/diabetes/acarbose.json) | [recordings/medicines/diabetes/acarbose.json](data/recordings/medicines/diabetes/acarbose.json) |
| [Dapagliflozin](human.md#event-dapagliflozin) | 1 | [medicines/diabetes/dapagliflozin.json](data/events/medicines/diabetes/dapagliflozin.json) | [recordings/medicines/diabetes/dapagliflozin.json](data/recordings/medicines/diabetes/dapagliflozin.json) · [transport/medicines/diabetes/dapagliflozin.json](data/transport/medicines/diabetes/dapagliflozin.json) |
| [Empagliflozin](human.md#event-empagliflozin) | 1 | [medicines/diabetes/empagliflozin.json](data/events/medicines/diabetes/empagliflozin.json) | [recordings/medicines/diabetes/empagliflozin.json](data/recordings/medicines/diabetes/empagliflozin.json) |
| [Glimepiride](human.md#event-glimepiride) | 1 | [medicines/diabetes/glimepiride.json](data/events/medicines/diabetes/glimepiride.json) | [recordings/medicines/diabetes/glimepiride.json](data/recordings/medicines/diabetes/glimepiride.json) · [transport/medicines/diabetes/glimepiride.json](data/transport/medicines/diabetes/glimepiride.json) |
| [Glibenclamide](human.md#event-glibenclamide) | 1 | [medicines/diabetes/glibenclamide.json](data/events/medicines/diabetes/glibenclamide.json) | [recordings/medicines/diabetes/glibenclamide.json](data/recordings/medicines/diabetes/glibenclamide.json) |
| [Liraglutide](human.md#event-liraglutide) | 1 | [medicines/diabetes/liraglutide.json](data/events/medicines/diabetes/liraglutide.json) | [recordings/medicines/diabetes/liraglutide.json](data/recordings/medicines/diabetes/liraglutide.json) |
| [Semaglutide](human.md#event-semaglutide) | 1 | [medicines/diabetes/semaglutide.json](data/events/medicines/diabetes/semaglutide.json) | [recordings/medicines/diabetes/semaglutide.json](data/recordings/medicines/diabetes/semaglutide.json) |
| [Tirzepatide](human.md#event-tirzepatide) | 1 | [medicines/diabetes/tirzepatide.json](data/events/medicines/diabetes/tirzepatide.json) | [recordings/medicines/diabetes/tirzepatide.json](data/recordings/medicines/diabetes/tirzepatide.json) |
| [Losartan](human.md#event-losartan) | 1 | [medicines/heart/losartan.json](data/events/medicines/heart/losartan.json) | [recordings/medicines/heart/losartan.json](data/recordings/medicines/heart/losartan.json) · [transport/medicines/heart/losartan.json](data/transport/medicines/heart/losartan.json) |
| [Amlodipine](human.md#event-amlodipine) | 1 | [medicines/heart/amlodipine.json](data/events/medicines/heart/amlodipine.json) | [recordings/medicines/heart/amlodipine.json](data/recordings/medicines/heart/amlodipine.json) |
| [Lisinopril](human.md#event-lisinopril) | 1 | [medicines/heart/lisinopril.json](data/events/medicines/heart/lisinopril.json) | [recordings/medicines/heart/lisinopril.json](data/recordings/medicines/heart/lisinopril.json) |
| [Enalapril](human.md#event-enalapril) | 1 | [medicines/heart/enalapril.json](data/events/medicines/heart/enalapril.json) | [recordings/medicines/heart/enalapril.json](data/recordings/medicines/heart/enalapril.json) |
| [Metoprolol](human.md#event-metoprolol) | 1 | [medicines/heart/metoprolol.json](data/events/medicines/heart/metoprolol.json) | [recordings/medicines/heart/metoprolol.json](data/recordings/medicines/heart/metoprolol.json) |
| [Digoxin](human.md#event-digoxin) | 1 | [medicines/heart/digoxin.json](data/events/medicines/heart/digoxin.json) | [recordings/medicines/heart/digoxin.json](data/recordings/medicines/heart/digoxin.json) |
| [Furosemide](human.md#event-furosemide) | 1 | [medicines/diuretics/furosemide.json](data/events/medicines/diuretics/furosemide.json) | [recordings/medicines/diuretics/furosemide.json](data/recordings/medicines/diuretics/furosemide.json) · [transport/medicines/diuretics/furosemide.json](data/transport/medicines/diuretics/furosemide.json) |
| [Hydrochlorothiazide](human.md#event-hydrochlorothiazide) | 1 | [medicines/diuretics/hydrochlorothiazide.json](data/events/medicines/diuretics/hydrochlorothiazide.json) | [recordings/medicines/diuretics/hydrochlorothiazide.json](data/recordings/medicines/diuretics/hydrochlorothiazide.json) |
| [Spironolactone](human.md#event-spironolactone) | 1 | [medicines/diuretics/spironolactone.json](data/events/medicines/diuretics/spironolactone.json) | [recordings/medicines/diuretics/spironolactone.json](data/recordings/medicines/diuretics/spironolactone.json) |
| [Atorvastatin](human.md#event-atorvastatin) | 1 | [medicines/cholesterol/atorvastatin.json](data/events/medicines/cholesterol/atorvastatin.json) | [recordings/medicines/cholesterol/atorvastatin.json](data/recordings/medicines/cholesterol/atorvastatin.json) |
| [Simvastatin](human.md#event-simvastatin) | 2 | [medicines/cholesterol/simvastatin.json](data/events/medicines/cholesterol/simvastatin.json) | [recordings/medicines/cholesterol/simvastatin.json](data/recordings/medicines/cholesterol/simvastatin.json) |
| [Warfarin](human.md#event-warfarin) | 1 | [medicines/clotting/warfarin.json](data/events/medicines/clotting/warfarin.json) | [recordings/medicines/clotting/warfarin.json](data/recordings/medicines/clotting/warfarin.json) |
| [Clopidogrel](human.md#event-clopidogrel) | 1 | [medicines/clotting/clopidogrel.json](data/events/medicines/clotting/clopidogrel.json) | [recordings/medicines/clotting/clopidogrel.json](data/recordings/medicines/clotting/clopidogrel.json) |
| [Omeprazole](human.md#event-omeprazole) | 1 | [medicines/acid/omeprazole.json](data/events/medicines/acid/omeprazole.json) | [recordings/medicines/acid/omeprazole.json](data/recordings/medicines/acid/omeprazole.json) · [transport/medicines/acid/omeprazole.json](data/transport/medicines/acid/omeprazole.json) |
| [Famotidine](human.md#event-famotidine) | 2 | [medicines/acid/famotidine.json](data/events/medicines/acid/famotidine.json) | [recordings/medicines/acid/famotidine.json](data/recordings/medicines/acid/famotidine.json) |
| [Lansoprazole](human.md#event-lansoprazole) | 2 | [medicines/acid/lansoprazole.json](data/events/medicines/acid/lansoprazole.json) | [recordings/medicines/acid/lansoprazole.json](data/recordings/medicines/acid/lansoprazole.json) |
| [Vonoprazan](human.md#event-vonoprazan) | 2 | [medicines/acid/vonoprazan.json](data/events/medicines/acid/vonoprazan.json) | [recordings/medicines/acid/vonoprazan.json](data/recordings/medicines/acid/vonoprazan.json) |
| [Ondansetron](human.md#event-ondansetron) | 1 | [medicines/nausea/ondansetron.json](data/events/medicines/nausea/ondansetron.json) | [recordings/medicines/nausea/ondansetron.json](data/recordings/medicines/nausea/ondansetron.json) |
| [Salbutamol inhaler](human.md#event-salbutamol) | 1 | [medicines/airways/salbutamol.json](data/events/medicines/airways/salbutamol.json) | [recordings/medicines/airways/salbutamol.json](data/recordings/medicines/airways/salbutamol.json) · [transport/medicines/airways/salbutamol.json](data/transport/medicines/airways/salbutamol.json) |
| [Montelukast](human.md#event-montelukast) | 1 | [medicines/airways/montelukast.json](data/events/medicines/airways/montelukast.json) | [recordings/medicines/airways/montelukast.json](data/recordings/medicines/airways/montelukast.json) |
| [Fexofenadine](human.md#event-fexofenadine) | 1 | [medicines/airways/fexofenadine.json](data/events/medicines/airways/fexofenadine.json) | [recordings/medicines/airways/fexofenadine.json](data/recordings/medicines/airways/fexofenadine.json) |
| [Levocetirizine](human.md#event-levocetirizine) | 1 | [medicines/airways/levocetirizine.json](data/events/medicines/airways/levocetirizine.json) | [recordings/medicines/airways/levocetirizine.json](data/recordings/medicines/airways/levocetirizine.json) |
| [Amoxicillin](human.md#event-amoxicillin) | 1 | [medicines/antibiotics/amoxicillin.json](data/events/medicines/antibiotics/amoxicillin.json) | [recordings/medicines/antibiotics/amoxicillin.json](data/recordings/medicines/antibiotics/amoxicillin.json) |
| [Azithromycin](human.md#event-azithromycin) | 1 | [medicines/antibiotics/azithromycin.json](data/events/medicines/antibiotics/azithromycin.json) | [recordings/medicines/antibiotics/azithromycin.json](data/recordings/medicines/antibiotics/azithromycin.json) |
| [Clarithromycin](human.md#event-clarithromycin) | 1 | [medicines/antibiotics/clarithromycin.json](data/events/medicines/antibiotics/clarithromycin.json) | [recordings/medicines/antibiotics/clarithromycin.json](data/recordings/medicines/antibiotics/clarithromycin.json) |
| [Ciprofloxacin](human.md#event-ciprofloxacin) | 1 | [medicines/antibiotics/ciprofloxacin.json](data/events/medicines/antibiotics/ciprofloxacin.json) | [recordings/medicines/antibiotics/ciprofloxacin.json](data/recordings/medicines/antibiotics/ciprofloxacin.json) |
| [Doxycycline](human.md#event-doxycycline) | 1 | [medicines/antibiotics/doxycycline.json](data/events/medicines/antibiotics/doxycycline.json) | [recordings/medicines/antibiotics/doxycycline.json](data/recordings/medicines/antibiotics/doxycycline.json) |
| [Metronidazole](human.md#event-metronidazole) | 1 | [medicines/antibiotics/metronidazole.json](data/events/medicines/antibiotics/metronidazole.json) | [recordings/medicines/antibiotics/metronidazole.json](data/recordings/medicines/antibiotics/metronidazole.json) |
| [Cefuroxime axetil](human.md#event-cefuroxime-axetil) | 1 | [medicines/antibiotics/cefuroxime-axetil.json](data/events/medicines/antibiotics/cefuroxime-axetil.json) | [recordings/medicines/antibiotics/cefuroxime-axetil.json](data/recordings/medicines/antibiotics/cefuroxime-axetil.json) |
| [Rifampicin](human.md#event-rifampicin) | 1 | [medicines/antibiotics/rifampicin.json](data/events/medicines/antibiotics/rifampicin.json) | [recordings/medicines/antibiotics/rifampicin.json](data/recordings/medicines/antibiotics/rifampicin.json) |
| [Artemether–lumefantrine](human.md#event-artemether-lumefantrine) | 1 | [medicines/malaria/artemether-lumefantrine.json](data/events/medicines/malaria/artemether-lumefantrine.json) | [recordings/medicines/malaria/artemether-lumefantrine.json](data/recordings/medicines/malaria/artemether-lumefantrine.json) |
| [Fluconazole](human.md#event-fluconazole) | 1 | [medicines/antifungals/fluconazole.json](data/events/medicines/antifungals/fluconazole.json) | [recordings/medicines/antifungals/fluconazole.json](data/recordings/medicines/antifungals/fluconazole.json) |
| [Efavirenz](human.md#event-efavirenz) | 1 | [medicines/antivirals/efavirenz.json](data/events/medicines/antivirals/efavirenz.json) | [recordings/medicines/antivirals/efavirenz.json](data/recordings/medicines/antivirals/efavirenz.json) |
| [Carbamazepine](human.md#event-carbamazepine) | 1 | [medicines/neurology/carbamazepine.json](data/events/medicines/neurology/carbamazepine.json) | [recordings/medicines/neurology/carbamazepine.json](data/recordings/medicines/neurology/carbamazepine.json) |
| [Escitalopram](human.md#event-escitalopram) | 1 | [medicines/neurology/escitalopram.json](data/events/medicines/neurology/escitalopram.json) | [recordings/medicines/neurology/escitalopram.json](data/recordings/medicines/neurology/escitalopram.json) |
| [Gabapentin](human.md#event-gabapentin) | 1 | [medicines/neurology/gabapentin.json](data/events/medicines/neurology/gabapentin.json) | [recordings/medicines/neurology/gabapentin.json](data/recordings/medicines/neurology/gabapentin.json) |
| [Epinephrine](human.md#event-epinephrine) | 1 | [medicines/emergency/epinephrine.json](data/events/medicines/emergency/epinephrine.json) | [recordings/medicines/emergency/epinephrine.json](data/recordings/medicines/emergency/epinephrine.json) · [transport/medicines/emergency/epinephrine.json](data/transport/medicines/emergency/epinephrine.json) |
| [Norepinephrine](human.md#event-norepinephrine) | 1 | [medicines/emergency/norepinephrine.json](data/events/medicines/emergency/norepinephrine.json) | [recordings/medicines/emergency/norepinephrine.json](data/recordings/medicines/emergency/norepinephrine.json) · [transport/medicines/emergency/norepinephrine.json](data/transport/medicines/emergency/norepinephrine.json) |
| [Phenylephrine](human.md#event-phenylephrine) | 1 | [medicines/emergency/phenylephrine.json](data/events/medicines/emergency/phenylephrine.json) | [recordings/medicines/emergency/phenylephrine.json](data/recordings/medicines/emergency/phenylephrine.json) · [transport/medicines/emergency/phenylephrine.json](data/transport/medicines/emergency/phenylephrine.json) |
| [Vasopressin](human.md#event-vasopressin) | 1 | [medicines/emergency/vasopressin.json](data/events/medicines/emergency/vasopressin.json) | [recordings/medicines/emergency/vasopressin.json](data/recordings/medicines/emergency/vasopressin.json) · [transport/medicines/emergency/vasopressin.json](data/transport/medicines/emergency/vasopressin.json) |
| [Naloxone](human.md#event-naloxone) | 1 | [medicines/antidotes/naloxone.json](data/events/medicines/antidotes/naloxone.json) | [recordings/medicines/antidotes/naloxone.json](data/recordings/medicines/antidotes/naloxone.json) · [transport/medicines/antidotes/naloxone.json](data/transport/medicines/antidotes/naloxone.json) |
| [Pralidoxime](human.md#event-pralidoxime) | 1 | [medicines/antidotes/pralidoxime.json](data/events/medicines/antidotes/pralidoxime.json) | [recordings/medicines/antidotes/pralidoxime.json](data/recordings/medicines/antidotes/pralidoxime.json) · [transport/medicines/antidotes/pralidoxime.json](data/transport/medicines/antidotes/pralidoxime.json) |
| [Morphine](human.md#event-morphine) | 1 | [medicines/opioids/morphine.json](data/events/medicines/opioids/morphine.json) | [recordings/medicines/opioids/morphine.json](data/recordings/medicines/opioids/morphine.json) · [transport/medicines/opioids/morphine.json](data/transport/medicines/opioids/morphine.json) |
| [Fentanyl](human.md#event-fentanyl) | 1 | [medicines/opioids/fentanyl.json](data/events/medicines/opioids/fentanyl.json) | [recordings/medicines/opioids/fentanyl.json](data/recordings/medicines/opioids/fentanyl.json) · [transport/medicines/opioids/fentanyl.json](data/transport/medicines/opioids/fentanyl.json) |
| [Midazolam](human.md#event-midazolam) | 1 | [medicines/anesthetics/midazolam.json](data/events/medicines/anesthetics/midazolam.json) | [recordings/medicines/anesthetics/midazolam.json](data/recordings/medicines/anesthetics/midazolam.json) · [transport/medicines/anesthetics/midazolam.json](data/transport/medicines/anesthetics/midazolam.json) |
| [Lorazepam](human.md#event-lorazepam) | 1 | [medicines/anesthetics/lorazepam.json](data/events/medicines/anesthetics/lorazepam.json) | [recordings/medicines/anesthetics/lorazepam.json](data/recordings/medicines/anesthetics/lorazepam.json) · [transport/medicines/anesthetics/lorazepam.json](data/transport/medicines/anesthetics/lorazepam.json) |
| [Propofol](human.md#event-propofol) | 1 | [medicines/anesthetics/propofol.json](data/events/medicines/anesthetics/propofol.json) | [recordings/medicines/anesthetics/propofol.json](data/recordings/medicines/anesthetics/propofol.json) · [transport/medicines/anesthetics/propofol.json](data/transport/medicines/anesthetics/propofol.json) |
| [Etomidate](human.md#event-etomidate) | 1 | [medicines/anesthetics/etomidate.json](data/events/medicines/anesthetics/etomidate.json) | [recordings/medicines/anesthetics/etomidate.json](data/recordings/medicines/anesthetics/etomidate.json) · [transport/medicines/anesthetics/etomidate.json](data/transport/medicines/anesthetics/etomidate.json) |
| [Ketamine](human.md#event-ketamine) | 1 | [medicines/anesthetics/ketamine.json](data/events/medicines/anesthetics/ketamine.json) | [recordings/medicines/anesthetics/ketamine.json](data/recordings/medicines/anesthetics/ketamine.json) · [transport/medicines/anesthetics/ketamine.json](data/transport/medicines/anesthetics/ketamine.json) |
| [Desflurane](human.md#event-desflurane) | 1 | [medicines/anesthetics/desflurane.json](data/events/medicines/anesthetics/desflurane.json) | [recordings/medicines/anesthetics/desflurane.json](data/recordings/medicines/anesthetics/desflurane.json) · [transport/medicines/anesthetics/desflurane.json](data/transport/medicines/anesthetics/desflurane.json) |
| [Rocuronium](human.md#event-rocuronium) | 1 | [medicines/blockers/rocuronium.json](data/events/medicines/blockers/rocuronium.json) | [recordings/medicines/blockers/rocuronium.json](data/recordings/medicines/blockers/rocuronium.json) · [transport/medicines/blockers/rocuronium.json](data/transport/medicines/blockers/rocuronium.json) |
| [Succinylcholine](human.md#event-succinylcholine) | 1 | [medicines/blockers/succinylcholine.json](data/events/medicines/blockers/succinylcholine.json) | [recordings/medicines/blockers/succinylcholine.json](data/recordings/medicines/blockers/succinylcholine.json) · [transport/medicines/blockers/succinylcholine.json](data/transport/medicines/blockers/succinylcholine.json) |

<a id="files-foods"></a>

### Foods and meals

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Rice](human.md#event-rice) | 2 | [foods/starches/rice.json](data/events/foods/starches/rice.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Bread](human.md#event-bread) | 2 | [foods/starches/bread.json](data/events/foods/starches/bread.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Pasta](human.md#event-pasta) | 2 | [foods/starches/pasta.json](data/events/foods/starches/pasta.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Potatoes](human.md#event-potatoes) | 3 | [foods/starches/potatoes.json](data/events/foods/starches/potatoes.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Yam](human.md#event-yam) | 1 | [foods/starches/yam.json](data/events/foods/starches/yam.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Beans](human.md#event-beans) | 3 | [foods/legumes/beans.json](data/events/foods/legumes/beans.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Chickpeas](human.md#event-chickpeas) | 1 | [foods/legumes/chickpeas.json](data/events/foods/legumes/chickpeas.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Apple](human.md#event-apple) | 3 | [foods/fruit/apple.json](data/events/foods/fruit/apple.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Grapes](human.md#event-grapes) | 1 | [foods/fruit/grapes.json](data/events/foods/fruit/grapes.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Plantain](human.md#event-plantain) | 3 | [foods/fruit/plantain.json](data/events/foods/fruit/plantain.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Mixed berries](human.md#event-mixed-berries) | 1 | [foods/fruit/mixed-berries.json](data/events/foods/fruit/mixed-berries.json) | [parameters/foods.json](data/parameters/foods.json) |
| [Boiled eggs after exercise](human.md#event-eggs) | 1 | [foods/protein/eggs.json](data/events/foods/protein/eggs.json) | [recordings/foods/protein/eggs.json](data/recordings/foods/protein/eggs.json) |
| [Chicken breast cooked in olive oil](human.md#event-chicken) | 1 | [foods/protein/chicken.json](data/events/foods/protein/chicken.json) | [recordings/foods/protein/chicken.json](data/recordings/foods/protein/chicken.json) |
| [Ground-beef patty](human.md#event-beef) | 1 | [foods/protein/beef.json](data/events/foods/protein/beef.json) | [recordings/foods/protein/beef.json](data/recordings/foods/protein/beef.json) |
| [Salmon burger meal](human.md#event-fish) | 1 | [foods/protein/fish.json](data/events/foods/protein/fish.json) | [recordings/foods/protein/fish.json](data/recordings/foods/protein/fish.json) |
| [Milk](human.md#event-milk) | 2 | [foods/dairy/milk.json](data/events/foods/dairy/milk.json) | [recordings/foods/dairy/milk.json](data/recordings/foods/dairy/milk.json) |
| [Full-fat yoghurt](human.md#event-yoghurt) | 1 | [foods/dairy/yoghurt.json](data/events/foods/dairy/yoghurt.json) | [recordings/foods/dairy/yoghurt.json](data/recordings/foods/dairy/yoghurt.json) |
| [Low-fat Cheddar](human.md#event-cheese) | 1 | [foods/dairy/cheese.json](data/events/foods/dairy/cheese.json) | [recordings/foods/dairy/cheese.json](data/recordings/foods/dairy/cheese.json) |
| [Butter in a semolina breakfast](human.md#event-butter) | 1 | [foods/fats/butter.json](data/events/foods/fats/butter.json) | [recordings/foods/fats/butter.json](data/recordings/foods/fats/butter.json) |
| [Olive oil in a semolina breakfast](human.md#event-olive-oil) | 1 | [foods/fats/olive-oil.json](data/events/foods/fats/olive-oil.json) | [recordings/foods/fats/olive-oil.json](data/recordings/foods/fats/olive-oil.json) |
| [Glucose in water](human.md#event-glucose) | 3 | [foods/sugars/glucose.json](data/events/foods/sugars/glucose.json) | [recordings/foods/sugars/glucose.json](data/recordings/foods/sugars/glucose.json) |
| [Table sugar in water](human.md#event-sucrose) | 1 | [foods/sugars/sucrose.json](data/events/foods/sugars/sucrose.json) | [recordings/foods/sugars/sucrose.json](data/recordings/foods/sugars/sucrose.json) |
| [Standard meal](human.md#event-standard-meal) | 1 | [foods/meals/standard.json](data/events/foods/meals/standard.json) | [recordings/foods/meals/standard.json](data/recordings/foods/meals/standard.json) · [transport/foods/meals/standard.json](data/transport/foods/meals/standard.json) |
| [Rice and beans](human.md#event-rice-beans) | 1 | [foods/meals/rice-beans.json](data/events/foods/meals/rice-beans.json) | [recordings/foods/meals/rice-beans.json](data/recordings/foods/meals/rice-beans.json) |
| [Rice and fried ripe plantain](human.md#event-rice-plantain) | 1 | [foods/meals/rice-plantain.json](data/events/foods/meals/rice-plantain.json) | [recordings/foods/meals/rice-plantain.json](data/recordings/foods/meals/rice-plantain.json) |
| [Beans and fried ripe plantain](human.md#event-beans-plantain) | 1 | [foods/meals/beans-plantain.json](data/events/foods/meals/beans-plantain.json) | [recordings/foods/meals/beans-plantain.json](data/recordings/foods/meals/beans-plantain.json) |

<a id="files-drinks"></a>

### Drinks

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Plain water](human.md#event-water) | 1 | [drinks/water.json](data/events/drinks/water.json) | [recordings/drinks/water.json](data/recordings/drinks/water.json) · [transport/drinks/water.json](data/transport/drinks/water.json) |
| [Water with added sodium](human.md#event-water-with-sodium) | 1 | [drinks/sodium.json](data/events/drinks/sodium.json) | [recordings/drinks/sodium.json](data/recordings/drinks/sodium.json) · [transport/drinks/sodium.json](data/transport/drinks/sodium.json) |
| [Coffee or espresso](human.md#event-coffee) | 1 | [drinks/coffee.json](data/events/drinks/coffee.json) | [recordings/drinks/coffee.json](data/recordings/drinks/coffee.json) · [parameters/caffeine.json](data/parameters/caffeine.json) |
| [Energy drink, caffeine only](human.md#event-energy-drink-caffeine) | 1 | [drinks/energy.json](data/events/drinks/energy.json) | [recordings/drinks/energy.json](data/recordings/drinks/energy.json) · [parameters/caffeine.json](data/parameters/caffeine.json) |
| [Alcoholic drink, ethanol only](human.md#event-ethanol) | 1 | [drinks/ethanol.json](data/events/drinks/ethanol.json) | [recordings/drinks/ethanol.json](data/recordings/drinks/ethanol.json) |

<a id="files-vitamins"></a>

### Vitamins

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Vitamin C tablet](human.md#event-vitamin-c) | 2 | [vitamins/c.json](data/events/vitamins/c.json) | [recordings/vitamins/c.json](data/recordings/vitamins/c.json) |
| [Vitamin D3](human.md#event-vitamin-d3) | 1 | [vitamins/d3.json](data/events/vitamins/d3.json) | [recordings/vitamins/d3.json](data/recordings/vitamins/d3.json) |

<a id="files-supplements"></a>

### Other supplements

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Creatine monohydrate](human.md#event-creatine-monohydrate) | 1 | [supplements/creatine.json](data/events/supplements/creatine.json) | [recordings/supplements/creatine.json](data/recordings/supplements/creatine.json) |
| [Melatonin](human.md#event-melatonin) | 1 | [supplements/melatonin.json](data/events/supplements/melatonin.json) | [recordings/supplements/melatonin.json](data/recordings/supplements/melatonin.json) |

<a id="files-nicotine"></a>

### Nicotine products

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Cigarette, nicotine only](human.md#event-cigarette-nicotine) | 2 | [nicotine/cigarette.json](data/events/nicotine/cigarette.json) | [recordings/nicotine/cigarette.json](data/recordings/nicotine/cigarette.json) |
| [Nicotine gum](human.md#event-nicotine-gum) | 3 | [nicotine/gum.json](data/events/nicotine/gum.json) | [recordings/nicotine/gum.json](data/recordings/nicotine/gum.json) |
| [Nicotine patch](human.md#event-nicotine-patch) | 1 | [nicotine/patch.json](data/events/nicotine/patch.json) | [recordings/nicotine/patch.json](data/recordings/nicotine/patch.json) |

<a id="files-cannabis"></a>

### Cannabis

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Oral THC](human.md#event-thc-oral) | 1 | [cannabis/oral.json](data/events/cannabis/oral.json) | [recordings/cannabis/oral.json](data/recordings/cannabis/oral.json) |
| [Vaporized cannabis (track THC)](human.md#event-thc-vaporized) | 1 | [cannabis/vaporized.json](data/events/cannabis/vaporized.json) | [recordings/cannabis/vaporized.json](data/recordings/cannabis/vaporized.json) |

<a id="files-activities"></a>

### Physical activities

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Exercise and recovery](human.md#event-exercise) | 2 | [activities/exercise.json](data/events/activities/exercise.json) | [recordings/activities/exercise.json](data/recordings/activities/exercise.json) · [transport/activities/exercise.json](data/transport/activities/exercise.json) |
| [Deep breathing](human.md#event-breath) | 2 | [activities/breathing.json](data/events/activities/breathing.json) | [recordings/activities/breathing.json](data/recordings/activities/breathing.json) · [transport/activities/breathing.json](data/transport/activities/breathing.json) |

<a id="files-environment"></a>

### Environmental exposures

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [High altitude](human.md#event-altitude) | 1 | [environment/altitude.json](data/events/environment/altitude.json) | [recordings/environment/altitude.json](data/recordings/environment/altitude.json) · [transport/environment/altitude.json](data/transport/environment/altitude.json) |
| [Cold-water immersion](human.md#event-cold-water) | 1 | [environment/cold.json](data/events/environment/cold.json) | [recordings/environment/cold.json](data/recordings/environment/cold.json) · [transport/environment/cold.json](data/transport/environment/cold.json) |

<a id="files-responses"></a>

### Physiological responses

| Event | Runs | Definition in `data/events/` | Inputs in `data/` |
|---|---:|---|---|
| [Coughing](human.md#event-cough) | 1 | [responses/cough.json](data/events/responses/cough.json) | [recordings/responses/cough.json](data/recordings/responses/cough.json) · [transport/responses/cough.json](data/transport/responses/cough.json) |
| [Acute stress](human.md#event-stress) | 1 | [responses/stress.json](data/events/responses/stress.json) | [recordings/responses/stress.json](data/recordings/responses/stress.json) · [transport/responses/stress.json](data/transport/responses/stress.json) |
| [Fluid loss through sweating](human.md#event-fluid-loss) | 1 | [responses/fluid-loss.json](data/events/responses/fluid-loss.json) | [recordings/responses/fluid-loss.json](data/recordings/responses/fluid-loss.json) · [transport/responses/fluid-loss.json](data/transport/responses/fluid-loss.json) |
| [Menstrual cycle](human.md#event-menstrual-cycle) | 1 | [responses/menstrual-cycle.json](data/events/responses/menstrual-cycle.json) | [recordings/responses/menstrual-cycle.json](data/recordings/responses/menstrual-cycle.json) · [parameters/hormones.json](data/parameters/hormones.json) |
| [Daytime testosterone](human.md#event-testosterone) | 1 | [responses/testosterone.json](data/events/responses/testosterone.json) | [recordings/responses/testosterone.json](data/recordings/responses/testosterone.json) · [parameters/hormones.json](data/parameters/hormones.json) |

## Locating shared files

- [Molecular scenes](data/parameters/molecular/scenes.json) identify references, compounds, cellular environments and evidence. Each [event](data/events/) chooses its own locations and signal keys.
- [Source manifests](studio/assets/bindings/) feed the [structure importer](client/scripts/molecules/). The [dataset builder](client/scripts/datasets.ts) packages the [molecular library](data/parameters/molecular/) with the measurements and structures used by each event. The [loader](client/src/simulation/archive.ts) shares files across selections.
- [Molecular playback](client/src/simulation/molecular/) applies the selected event clock. The [viewer](client/src/viewer/molecular/) renders the structural comparison, membrane, reaction, solvent or individual structure.
- [Question handling](client/src/assistant/molecular.ts) identifies structures and contacts. [Sample requests](client/src/assistant/solution.ts) use the active preparation's concentrations.

- The client registers event IDs and validates playback choices in [catalog.ts](client/src/player/catalog.ts). The [event resolver](client/src/player/events.ts) selects a run. The [intent catalogue](client/scripts/intents.ts) exports available actions and per-body routes to `dist/intents.json`. The [server](server/src/assistant/catalog.rs) checks its event IDs against the [server build](server/build.rs).
- [Body landmarks](client/src/viewer/atlas/assets.ts) and the [vessel graph](client/src/viewer/flow/routes.ts) apply to every event on the selected reference. [The Rust engine](engine/src/lib.rs) computes state independently of the camera.
- The [asset preparation script](client/scripts/prepare.ts) creates manifests, WebAssembly and compressed geometry in `client/assets/`. It writes versioned geometry to `client/public/models/` and data files to `client/public/assets/`. The [production build](client/scripts/build.ts) writes the web app and release manifest to `client/dist/`. Cargo uses `target/`. These paths are reproducible outputs.
- [Regenerate the project tree and event indexes](client/scripts/catalog.ts) from `client/` with `npm run catalog -- --write`. Run `npm run catalog` to check them without writing.
