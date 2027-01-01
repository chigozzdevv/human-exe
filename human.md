# Human.exe

Human.exe is an interactive model of the human body. Choose a reference body and describe an event. You can follow the process through organs, vessels, cells and molecules, then return to the same moment in the simulation.

[Open the app](https://humanexe.web.app/) · [All 117 events](#events) · [Sources and credits](#credits) · [Run locally](readme.md#run-locally)

| Guide | Sections |
| --- | --- |
| Using Human.exe | [Walkthrough](#experience) · [Coverage](#coverage) · [Questions and controls](#interaction) · [Playback](#time) |
| Understanding a result | [Types of evidence](#decisions) · [Research](#research) · [Quantitative examples and limits](#validation) |
| Exploring the body | [Anatomy and motion](#visuals) · [Circulation](#vessels) · [Body systems](#systems-plan) |
| Building and running the app | [Architecture](#architecture) · [Adding an event](#rollout) · [Studio](#studio) · [Reproducing results](#reproduce) · [Hosting](#hosting) |

<a id="experience"></a>

## 1. Follow an event

1. Select **Female** or **Male**. You can switch bodies without losing your prompt.
2. Describe one [supported event](#events). You can specify the playback duration and where to slow down. If the event has several preparations, choose one to start the run.
3. Drag to rotate, scroll to pan and pinch to zoom. Open **Human.exe → Measurements** to see the values at the current time.
4. Pause and choose **Human.exe → Ask about this moment**. Ask what changed, inspect a molecule or replay a stage at half speed.
5. After a close-up or replay, ask “Go back” to restore the previous time, camera and playback speed.

**What changes when you switch bodies?** The routes and organ shapes follow the selected reference. The study population and physiological parameters come from the chosen protocol. Selecting a body does not determine weight, clearance, health or hormone levels.

**What can a run tell you?** You can examine the sequence of events, read a value at a particular time and inspect the structures involved. The results describe the chosen example. Human.exe cannot diagnose illness, establish a safe dose or predict an individual response.

<a id="coverage"></a>

## 2. Coverage

An **event** is a supported request, such as paracetamol. A **run** fixes the preparation and conditions, such as taking the tablet after a meal. A **measurement** is a quantity you can follow during a run. The last column counts each available quantity once per run.

| Category | Events | Runs | Measurement choices |
|---|---:|---:|---:|
| [Medicines](#events-medicines) | 68 | 77 | 202 |
| [Foods and meals](#events-foods) | 26 | 40 | 474 |
| [Drinks](#events-drinks) | 5 | 5 | 147 |
| [Vitamins](#events-vitamins) | 2 | 3 | 8 |
| [Other supplements](#events-supplements) | 2 | 2 | 3 |
| [Nicotine products](#events-nicotine) | 3 | 6 | 12 |
| [Cannabis](#events-cannabis) | 2 | 2 | 6 |
| [Physical activities](#events-activities) | 2 | 4 | 17 |
| [Environmental exposures](#events-environment) | 2 | 2 | 7 |
| [Physiological responses](#events-responses) | 5 | 5 | 16 |
| **Total** | **117** | **146** | **892** |

### Depth of the experience

| Mechanism | Events | Runs | What drives the picture |
|---|---:|---:|---|
| Oral caffeine | 2 | 2 | Versioned transport, a directed journey, digestive motion, simultaneous regional balances, cellular and molecular detail. Coffee and the caffeine component of an energy drink use the same solute. |
| Medicine transport | 23 | 23 | A registered administration route, a named transport record and linked compartments or actions. The available fields depend on the particular compound and protocol. |
| Exposure and response | 69 | 85 | Prepared time series linked to named locations. Route, intake, release, distribution and effect cues are enabled separately. Some runs begin with a measured response and have no supported intake curve. |
| Individual foods | 11 | 22 | A shared meal model with preparation-specific composition and explicit assumptions for digestive contents, nutrient handling and disposal. |
| Digestive examples | 3 | 3 | Standard meal, water and water with sodium use their own digestive records. |
| Chest, activity and fluid responses | 7 | 9 | Recorded responses and local motion models for exercise, deep breathing, altitude, cold water, cough, stress and fluid loss. |
| Hormone rhythms | 2 | 2 | A menstrual cycle and testosterone example with distinct source clocks and feedback illustrations. |

Each [event](#events) pairs a recording or calculation with its sources and anatomical views. Their levels of detail can differ. For example, a chart may show how much medicine is in plasma while a close-up shows the enzyme involved in metabolism. The plasma curve alone cannot establish the concentration inside an organ or the effect on symptoms.

**Molecular coverage.** Every event has a molecular view on both bodies. The 146 runs give 292 combinations of preparation and reference anatomy. Each includes at least two distinct structural references and an individual structure that can be rotated, inspected and revisited. The [event reference](#events) identifies the available structures and concentration samples for each event.

- **Two directed journeys** use the [drink model](client/src/simulation/drink/model.ts). Their event definitions select the same active ingredient and breakdown product. The [journey](client/src/simulation/drink/journey.ts) supplies the player and assistant with the matching transport calculation, anatomical locations, molecular views and saved-run revisions. An unregistered ingredient or mismatched product cannot start a drink simulation.
- **115 events** use a [shared sequence of molecular views](client/src/simulation/molecular/program.ts) at named points in the body. A preparation may select different reactions or measurements. Within this group, 53 events include a dedicated binding step. The others use combinations of transporters, enzymes, channels, signaling structures and chemical comparisons.
- **Every preparation** includes at least one comparison between a deposited component and a separate chemical structure. The [library](data/parameters/molecular/) contains 205 chemical structures and 201 reusable scenes. The 137 selections from experimental coordinates include drugs, reaction partners, cofactors, fragments, ions and water. Of these, 135 have a matching reference for comparison. An acarbose-derived oligosaccharide and the first five residues of β-endorphin remain isolated selections.
- **86 events** across 89 preparations support [small-volume estimates](client/src/simulation/molecular/solution.ts). In 85 events an absolute concentration is available for a known chemical. The regular human insulin run uses [an activity conversion](https://pmc.ncbi.nlm.nih.gov/articles/PMC6501531/) of 6 pmol/L per mU/L. The other 31 events support inspection and replay without counts. A percentage, clinical score or amount without a volume cannot establish molecular density.

The same controls work across the library. Scientific resolution varies by mechanism. An experimental reference can establish a bound pose. A predicted fold, tissue measurement or concentration alone cannot. The chemical structure in a sample can illustrate one form of a compound measured as a mixture. For example, the ketamine trace combines enantiomers and the structural example uses S-ketamine. The trace cannot establish the concentration of that enantiomer alone.

An [event entry](#events) links the definition to the recordings, parameters and transport files that drive it. The [catalogue check](client/scripts/catalog.ts) builds these links from the same definitions the player uses.

<a id="decisions"></a>

## 3. Design and evidence

The body supplies the anatomy. Each event supplies an input and a protocol. For example, coffee and a tablet use the same swallowing passage, but each has its own timing and transport model.

- **Location.** Organ landmarks connect the body view to local tissue and molecular structures. The viewer saves the location and camera before a close-up.
- **Time.** Changing focus redistributes screen time. A pause holds the model state. Seeking reconstructs the selected moment from the same inputs.
- **Quantities.** The model or recording supplies values and units. Tracers and motion make a process visible. Counting dots on screen cannot measure a concentration.
- **Comparisons.** A controlled comparison varies a specified parameter at the same elapsed time. Results from separate study populations retain their original conditions.
- **Questions.** The assistant selects a supported action. Values come from the active run. An unsupported input stays editable, and a failed request leaves the run available.

### Types of evidence

| Term | Interpretation |
|---|---|
| Model calculation | Equations and a parameter set determine the result. Its meaning depends on the assumptions and reference population. |
| Fixed simulation | A named external or local model was run in advance. Replaying the result preserves its original settings. |
| Study record | Values reported for a defined population and procedure. Group averages, variability and single observations must keep their original meanings. |
| Figure estimate | Approximate values taken from a plot. Calibration, resolution and omitted uncertainty limit precision. |
| Fitted anatomy | A named surface or structure placed using landmarks on a reference body. The registration is an adaptation. |
| Reconstruction | Geometry or connectivity inferred to complete a route, fill a gap or explain a mechanism. A plausible fit still requires independent anatomical review. |
| Illustration | Authored motion, material response or local detail that helps explain a process. It supplies no additional measured endpoint. |

A single experience can combine all of these. For example, a deposited receptor structure establishes the arrangement of its resolved atoms in the experiment. The animated approach of a molecule, its timing and the number of molecules visible remain presentation choices.

<a id="interaction"></a>

## 4. Requests and interaction

### Starting a run

The opening prompt is an editable example. Switch reference bodies without losing a draft. When speech is available, the speaker controls narration before and during playback. Moving the camera reveals the body at full contrast and moves the prompt to the bottom. A saved session reopens at its checkpoint.

The [assistant service](server/src/assistant.rs) sends the prompt to Boundless. The configured model receives the selected body, the [available events, preparations and signals](client/scripts/intents.ts) and the operations available in the current view. It proposes one structured action or identifies the text that needs changing. The [event definition](data/events/) owns the route and permitted preparations. The [planner](client/src/assistant/plan.ts) validates the chosen settings before playback.

Click a red underline to choose a [supported replacement](client/src/assistant/corrections.ts). The arrow keys move through the list, Enter inserts a choice and Escape closes the list. A correction changes only that fragment. Review and send the updated draft to continue. If the event has several preparations and the request leaves the choice open, select a preparation and confirm it.

| Example | Expected outcome |
|---|---|
| “Coffee” | Begin the fixed oral caffeine example at the first sip. |
| “Exercise in 30s, focus on the working muscle” | Spend more of the 30 seconds on the muscle response. |
| “Follow paracetamol from the stomach to the kidneys at half speed” | Start in the stomach and stop on arrival at the kidneys. |
| “Follow alcohol in 24 seconds, slow down when it reaches the brain” | Extend the brain view within the 24-second run. |
| “Rice” | Resolve the rice event and offer its available preparations. |
| “Fasted paracetamol” | Use the fasted record. The fed record is a separate selection. |
| “Brain” | Focus on the structure without inventing an event. |
| “Coffee and exercise”, “coffee IV” or “two cups of coffee” | Keep the request editable. The combination, route or amount exceeds the supported input. |

The caffeine model accepts 60–1,440 whole minutes of model time and 10–120 whole seconds of playback. A request for “Coffee” alone defaults to eight hours in 30 seconds. The [timing example](#timing-the-coffee-journey) shows how a longer playback duration changes the camera sequence. A recording keeps its own time origin and range. Choosing another signal in the same run preserves the timestamp. Changing preparation selects a different run.

A [focus request](client/src/player/events.ts) redistributes screen time across the views available for the selected body and preparation. “Slow down at the molecular level” works across the catalog. A named destination must be on that route. For a request with both a duration and a pair of locations, the duration applies to the full run and the selected passage plays within it. The [replay ranges](client/src/player/replay.ts) move with the edit so each view still opens at its original source time.

### Asking about the scene

The playback control fades after a few seconds of inactivity. Pointer movement, a tap, scrolling, keyboard activity or focus restores it. Opening the question field gives the viewer a stable time to inspect. The player can read the available signal, explain a structure, move to a supported view or start a bounded replay.

| Question | Answer or action |
|---|---|
| “Where am I?” | Identify the current view. During guided playback the response includes the source time or study progress. |
| “Where does it go next?” | Name the next view without moving the camera. |
| “Show me what happens next” | Continue into the next view and stop there. |
| “Follow it from here at half speed” | Rejoin the guided route from the current position and continue at 0.5×. |
| “What are the gold dots?” | Explain the tracer in the active run. In a molecular close-up, explain the atoms or structural colours instead. |
| “Where is the caffeine now?” | Read the tracked amounts at the current model time. Several regions may contain it at once. |
| “What changed in the last 30 minutes?” | Compare the selected measurement at two source times. If the caffeine run started more recently, report the interval since intake. |
| “Replay where it entered the blood at half speed.” | Play the relevant chapter at 0.5× with a return point. |
| “Replay the blood sample at half speed.” | During the paracetamol run, follow the arm supply into the microscopic field. |
| “How does nicotine reach my brain?” | During the patch run, explain the route. The clock and selected view stay in place. |
| “How does caffeine reach my brain?” | Explain the route without moving the camera. The oral caffeine journeys connect [portal circulation](https://www.ncbi.nlm.nih.gov/books/NBK554589/), [heart and lung circulation](https://www.nhlbi.nih.gov/health/heart/blood-flow) and [transfer across the blood–brain barrier](https://www.ahajournals.org/doi/full/10.1161/CIR.0000000000001454). |
| “Replay how it reaches the brain at half speed.” | Coffee and the caffeine in an energy drink start this replay in the small intestine. A nicotine patch starts it at the arm sample. “Go back” restores the original moment, camera and rate. |
| “Replay the lungs” | Follow a pulmonary route from the right heart toward the left heart. The right heart, left heart and carotid passage can also be replayed separately. |
| “Replay how it gets from the liver to the kidneys at half speed” | Follow hepatic venous return through the heart and lungs, then follow the aorta, left renal artery and a representative kidney filter. “Replay recirculation” selects the same passage. |
| “Replay the brain capillary at half speed” | Follow the branching vessels toward the tissue window. “Replay the arteriole” and “Replay venous return from the brain” cover the approach and the return. |
| “What if caffeine cleared faster?” | Compare the caffeine model at a three-hour half-life against the selected run. The slower comparison uses eight hours. |
| “How many receptors are occupied?” | Explain the limit of the structural view. The experiment supplies no individual occupancy measurement. |

The [follow command](client/src/assistant/follow.ts) uses the route of the active run. “To” pauses at the organ before its molecular close-up. “Through” includes the rest of that visit. If the route passes through the same organ twice, the player can follow the next visit from the current position. Changing the speed or slowing down a region preserves the arrival point. “Go back” restores the saved time, speed and view. A missing destination or an unsupported order leaves the current view in place. For exercise and other responses the camera follows the physiological process.

The [scene context](client/src/assistant/scene.ts) includes the current body, event, preparation, measurement, time, view, structures, available samples and replay chapters. The [server](server/src/assistant/decision.rs) accepts one tool call and checks its arguments. The [client](client/src/assistant/validate.ts) verifies the action against the submitted scene. Editing the text cancels the request. Changing the scene invalidates a pending action. The [player](client/src/assistant/execute.ts) uses local values, structural references and the saved camera state to carry out the command.

### Exploring a reaction

| Request | What opens |
|---|---|
| “Show me what happens at the molecular level” | Prefer a molecular step in the current organ or pathway when the run has one. Otherwise move to an available site in that run. Bookmark the original time and camera. |
| “Show me the closest atoms” | A close-up of a measured separation in the reference, or a named residue if a ligand was omitted. |
| “Where does the structure come from?” | The active reference and its limitations. Where available, ask about species, resolution and experimental method. |
| “Show me a single molecule” | A rotatable reference structure. A chemical name can select another structure present in this event. |
| “Isolate the bound ligand” | At a site with deposited atoms, remove the surrounding protein and preserve the selected coordinates. An enzyme can contain a cofactor, an analogue or a fragment. |
| “Show me the free molecule” | Open a separate chemical reference for the resolved component. Its protonation, conformation and completeness can differ from the protein-bound form. |
| “What is the chemical formula?” | Composition and molar mass of a complete chemical reference. Selected deposited atoms can be incomplete, so no formula is inferred from them. |
| “Show me a sample here” | Look up a concentration tied to the selected substance and site at the current instant. An unsupported product stays unquantified. |
| “Show a sample of liver acetaldehyde” | In the alcohol run, an estimated number in a small volume using the current liver reading. |
| “Replay the molecular sample at half speed” | Changes in the selected sample over the run, with the volume held fixed. |
| “Go back” | The bookmarked time, rate, camera and body. |

A request for a **blood sample** follows the anatomical route when available. A **molecular sample** shows a small volume at the selected concentration. Missing readings remain missing, and a small positive mean can round to zero at the displayed volume.

When the selected site has a matching concentration and a populated sample, the camera can move from tissue into that volume and magnify one of its molecules. From a populated sample, “Show me a single molecule” can magnify the central instance in place. Its orientation is preserved on the way in and back out. If the selected volume is empty or the chemical changes, the viewer opens the reference independently. No individual molecule is traced across the body.

To compare two locations, pause the azithromycin run and ask “Show me a sample in adipose interstitial fluid”. Follow with “Show me a sample in white-cell cytosol”. The camera leaves the fluid between fat cells, moves to the vessel and enters the white cell. Both samples use the same point in the recording. The camera is comparing sites. The movement between them does not measure the travel time of the drug.

### Moving around the body

Drag to orbit. Scroll or Shift-drag to pan above or below the current focus. Pinch towards the cursor, use the zoom buttons or double-click to move closer to a target. The viewer can move from head to feet at high magnification. A menu opens exploration, measurements, prompt editing and credits. The scene keeps the prompt and player together so a question never requires leaving the event.

<a id="time"></a>

## 5. Time, playback and evidence

Four time coordinates have separate jobs.

| Coordinate | Meaning | On pause or seek |
|---|---|---|
| Source time | Elapsed time in the model or the timestamp of a recording, with the original unit and origin. | Sample the chosen instant. Preserve nonzero starts, holds and gaps. |
| Film time | The viewer's position in the directed edit. | A seek may move to an earlier process. More than one view can correspond to the same source time. |
| Motion phase | A repeatable position in a heartbeat, breath, swallow, stride or transport cycle. | Reconstruct from the same source time and applicable motion record. A fast edit can use an illustrative cadence so motion remains visible. |
| Wall time | The browser's elapsed frame time. | Account for speed, loading, visibility and interruptions. A loading stall cannot advance the model past the missing scene. |

The [timeline](client/src/player/clock.ts) validates forward source intervals and positive shot weights. Each shot receives its share of the requested film duration. Within a moving shot, source time interpolates between its endpoints. A hold has a positive film duration and a fixed source time. Camera easing can continue through that hold. The last film frame is pinned to the final source time. A focused edit uses different weights on the same run.

**Reversibility.** The [session](client/src/player/session.ts) keeps a bookmark before inspection or chapter replay. Return restores it. Timeline seeking pauses at a selected position. A late reply or download belongs to the request that started it. The player defers guided playback while a required scene loads, caps catch-up after a stall and pauses when the document becomes hidden. Slow hardware and loading can extend the actual viewing time.

### Timing the coffee journey

The opening example follows eight hours in 90 seconds. Requesting the same brain focus in 30 seconds keeps the same model timeline. The table shows [camera timings](data/parameters/caffeine-tour.json) in seconds, rounded to two decimal places. The reference half-life is five hours. The brain peak anchors the hold. Changing the focus, duration, horizon or model parameters can change the boundaries. Saved runs carry the edit identifier so an earlier bookmark still maps to its original source time.

| 90-second film | 30-second film | Model time | Camera subject |
|---|---|---|---|
| 0–8.73 | 0–2.91 | 0–6 s | Approach the first swallow, follow the liquid through a moving oesophagus. |
| 8.73–15.11 | 2.91–5.04 | 6–60 s | Follow repeated sips into the stomach and see the liquid mix. |
| 15.11–24.51 | 5.04–8.17 | 1–8 min | Trace gastric outflow, intestinal folds and passage through a representative villus. |
| 24.51–33.25 | 8.17–11.08 | 8–18 min | Follow portal delivery, hepatic return, the heart and pulmonary circulation. |
| 33.25–47.01 | 11.08–15.67 | 18–27.25 min | Move along the cerebral supply towards a smaller vessel and the blood–brain interface. |
| 47.01–53.40 | 15.67–17.80 | 27.25 min, held | Inspect cortical tissue and the cellular context. |
| 53.40–61.46 | 17.80–20.49 | 27.25 min, held | Inspect a receptor and its binding pocket. |
| 61.46–70.19 | 20.49–23.40 | 27.25–120 min | Pull back from the sample and re-establish the whole body. |
| 70.19–83.28 | 23.40–27.76 | 120–420 min | Follow metabolism and venous return through the heart and lungs, then enter the renal supply. |
| 83.28–90 | 27.76–30 | 420–480 min | Follow filtration, tubular return and drainage, then pull back to the whole body. |

The camera order is editorial. Caffeine can enter circulation before the camera visits a vessel. Processing in the liver continues long before the liver close-up. Holding the brain frame makes the structural explanation legible without assigning the animation a measured binding time.

### Reading a recording

Keep the original population, units, sample times and endpoint definitions. The measurement view selects a valid stored reading at the cursor. The visualization can interpolate supported motion between samples. A missing reading stays unavailable and breaks the plotted line. A zero is a numerical result.

| Example | Last valid time | First missing time |
|---|---:|---:|
| Water, stomach contents | 2,517.98 s | 2,518 s |
| Water with sodium, stomach contents | 2,517.98 s | 2,518 s |
| Standard meal, stomach carbohydrate | 720 s | 721 s |
| Standard meal, stomach protein | 1,690 s | 1,691 s |

The remaining readings continue on their own grids. A quantity reported in g/L and a quantity reported in g/dL must retain their respective units. The [library tests](client/tests/player/library.test.ts) exercise missing readings, different units and nonzero time origins.

<a id="visuals"></a>

## 6. Anatomy, motion and visual design

The camera moves between registered landmarks, keeping nearby tissue in view. A close-up uses the position and orientation of the structure that led to it.

### Spatial registration

- **Body.** Each reference has its own coordinate system. Three.js uses metres. Geometry preparation converts source measurements to the same units.
- **Organ.** Transparency and sections expose the interior while preserving the outer shape.
- **Vessel.** The wall, cells and tracer share the same motion so they stay aligned as the vessel moves.
- **Tissue and cell.** A position, orientation and scale connect each specimen to the surrounding anatomy.
- **Molecule.** The viewer preserves resolved coordinates. An animated binding sequence illustrates a possible interaction. It cannot identify a specific molecule from an earlier shot.

The [atlas](client/src/viewer/atlas/) streams overview and detailed anatomy. The [camera](client/src/viewer/atlas/camera.ts), [guided passage](client/src/viewer/atlas/passage.ts) and [transport landmarks](client/src/player/transit.ts) share anatomical references. Zooming closer increases available detail. The selected organ stays in focus as the detail changes.

**Following the camera.** During playback the [molecular timeline](client/src/simulation/molecular/program.ts) fits an approach and a return into the host scene. A user can also pause, ask to inspect a different site and come back. The [camera route](client/src/viewer/atlas/relocate.ts) uses the selected body's organ bounds, vessel locations, breathing and limb pose. A move between organs pulls out far enough to place both regions in context. The surrounding tissue becomes translucent around the new focus. In the brain, the camera can continue from the cortex into a local sample.

**Following a moving target.** On oral routes the [intake camera](client/src/viewer/medicine/camera.ts) uses the same position as the visible swallow or tablet. The [vascular camera](client/src/viewer/flow/course.ts) reads the selected body's vessel geometry. It widens the view around bends. In the lung, the [capillary passage](client/src/viewer/chest/passage.ts) supplies a moving red cell, its neighbours and the wall orientation to the [molecular view](client/src/viewer/molecular/compartment.ts). These shared landmarks keep the subject in view when magnification changes.

**Rejoining a route.** After manual exploration the [camera transition](client/src/viewer/atlas/rejoin.ts) reconnects the visible pose to the guided view. The player holds the source time during this move so the viewer can see the action resume at the requested point.

**Inspection and time.** An [inspection](client/src/viewer/molecular/inspection.ts) moves the camera while the source time stays fixed. Travelling from the stomach to a receptor this way makes no claim that the dose has reached it. “Go back” reverses the approach and restores the saved view. Scrubbing, orbiting, resuming playback or switching runs interrupts an active camera move. Reduced motion skips the flight.

<a id="vessels"></a>

### Blood supply and return

The [circulation](client/src/simulation/circulation.ts) defines directed edges, tissue exchange and return paths. Major routes share junctions. The [lumen builder](client/src/viewer/flow/walls.ts) joins cross-sections into a continuous surface. A station records position and radius. Its cross-section can be bound to source triangles or reconstructed between named landmarks.

**Reading a moving tracer.** A blood signal drives 134 of the 146 preparations, covering 111 of 117 events. Eight runs show exercise, breathing, altitude, cold water, coughing or fluid loss without introducing a substance. Four runs show the original pain or gastric acidity study for naproxen, famotidine, lansoprazole or vonoprazan. Each of those medicines has a separate plasma study for transport. The [playback checks](client/tests/player/regional.test.ts) cover every preparation on both reference bodies. Switching bodies changes the vessel geometry and the fitted transit volumes for regional estimates. The same study or reference protocol retains its original population and units.

| Available information | How material reaches an organ |
|---|---|
| A coupled amount model | The [transport solver](engine/src/circulation/transfer.rs) moves the parent compound and its product through blood and tissue compartments. This is the path used by the caffeine drinks. |
| Blood values at several locations | The [recorded profiles](client/src/simulation/medicine/traces.ts) and [event definitions](client/src/simulation/exposure/distribution.ts) assign samples to named sites. Between them, the model delays transport by the intervening transit times and mixes inflows in proportion to flow. A known venous outlet constrains the far end of its exchange bed. |
| A single circulating signal | The [regional model](client/src/simulation/regional.ts) treats the signal as a constraint on the volume-weighted mean of a **relative** tracer. A recorded input or a rise in the signal supplies the entry site. Unresolved losses are distributed across exchange beds by flow. Missing samples break the history. |

The regional [Rust calculation](engine/src/circulation/regional.rs) divides each of 98 branches into two volumes in series. At a junction it sums incoming mass per second and divides it among outgoing branches by blood flow. A 0.25 s integration step resolves the spread of a unit input until it has mixed. Integrating the difference from equilibrium lets a seek recover the same distribution as a replay. A common scaling of the deviations prevents a negative concentration during a rapid decline while preserving the mean. An early intestinal input can produce a stronger signal in the portal vein than in the arm. After mixing, levels can converge.

An arterial sample, venous sample and tissue amount answer different questions. The [digoxin](engine/src/models/digoxin.rs) and [ethanol](engine/src/models/ethanol.rs) models derive their organ return concentrations from returning solute flux divided by blood flow. Each substance has its own display scale across its blood samples. The [ethanol reference](https://doi.org/10.1371/journal.pcbi.1009110) uses separate units for ethanol and acetaldehyde. Colors cannot establish their molar ratio. For the [vitamin C crossover study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3847741/), the [recording adapter](client/src/simulation/recording.ts) pairs tablet or kiwifruit results at matching timestamps. The urinary change per creatinine remains separate from blood concentration, filtrate production and bladder volume.

The [principles of physiological pharmacokinetic modeling](https://docs.open-systems-pharmacology.org/v12/mechanistic-modeling-of-pharmacokinetics-and-dynamics/modeling-concepts/principles-of-pbpk-modeling) distinguish circulation from tissue partition and clearance. A single blood curve cannot identify local tissue exposure or the source of every loss. These regional estimates illustrate transport. They cannot predict a particular person's organ concentrations, effects or safe dose.

**Containment and visibility.** The [lumen builder](client/src/viewer/flow/walls.ts) sizes branch openings from their fitted radii, angles and available length. Intersecting tubes share an open junction. [Moving samples](client/src/viewer/flow/column.ts) follow the same deformed geometry as the flowing blood. An [offscreen field](client/src/viewer/flow/volume.ts) records the nearest sample, its depth, strength, compound, local reach and channel. A matching vessel or liquid surface admits the sample within a depth interval based on the local radius. Overlying tissue attenuates the result. The camera can make tissue more translucent around its focus while preserving the position of the vessel. Local signal strength sets the fraction of visible samples and their opacity. A stable sampling order preserves their appearance during a rewind. Magnification and optical depth also affect the result. A [depth-of-field pass](client/src/viewer/atlas/focus.ts) softens tissue in front of a guided close-up while leaving the original depth buffer available for tracer containment. The moving marks have no units of dose, molecule count or flow speed.

**Independent plasma studies.** The default runs for [naproxen](https://www.accessdata.fda.gov/drugsatfda_docs/anda/2001/75-390_Naproxen_bioeqr.pdf#page=25), [famotidine](https://www.accessdata.fda.gov/drugsatfda_docs/anda/2001/75-311_Famotidine_Bioeqr.pdf#page=15) and [lansoprazole](https://www.accessdata.fda.gov/drugsatfda_docs/anda/2010/078730Orig1s000.pdf#page=154) use published plasma means. The [vonoprazan study](https://doi.org/10.1002/cpdd.1009) provides a plotted mean. The digitized fed series uses Figure 1A on page 281, rendered at 2,441 × 3,158 pixels. The vertical scale spans rows 1,191 to 360 for 0 to 20 ng/mL. The [extraction parameters](data/parameters/protocols.json) retain the marker positions. The original pain and acidity runs remain separate because the experiments differ in treatment, sampling or population. Choosing a plasma run gives no corresponding pain or pH prediction.

**Following a blood sample.** The [route checks](client/tests/player/library.test.ts) cover 59 events and 67 runs that lead from systemic circulation into the blood close-up. The camera follows the [left subclavian supply](https://www.ncbi.nlm.nih.gov/books/NBK539736/), the hand exchange bed and an [upper limb vein](https://www.ncbi.nlm.nih.gov/books/NBK546676/). It uses the same branches and coordinates as the flowing markers. The viewing axis follows the local vein. The [microscopic field](client/src/viewer/micro/suspension.ts) illustrates a small region of blood with red cells, platelets and, when relevant, a white cell. Its cell count, apparent velocity, sampling location and transit time are illustrative. The sample clock and measured value come from the selected record. The close-up takes its tracer color from the modeled position in the vein. A subsequent molecular structure illustrates the binding site independently of the sampling location.

**Following blood back to an organ.** In 29 events spanning 34 preparations, a sample leads to a subsequent tissue view. The [camera](client/src/viewer/medicine/circuit.ts) follows the vein into the superior vena cava and [right heart](https://www.nhlbi.nih.gov/health/heart/blood-flow). The pulmonary route can end at the lungs or continue to the left heart. The selected arterial branch then leads to the [brain](https://www.ncbi.nlm.nih.gov/books/NBK532297/), [heart muscle](https://www.ncbi.nlm.nih.gov/books/NBK482413/), liver, kidney, [pancreas](https://www.ncbi.nlm.nih.gov/books/NBK532912/) or [thigh](https://www.ncbi.nlm.nih.gov/books/NBK27342/). The camera can also join directly from the heart or aorta. This sequence follows a possible recirculation path. Other organs receive blood in parallel. The sample does not establish a compulsory route through the arm or measure the time of first arrival at a target.

**Geometric time.** For a tapered segment of length `L` with end radii `r` and `s`, its volume is `πL(r² + rs + s²)/3`. The [column sampler](client/src/viewer/flow/routes.ts) uses cumulative volume when placing a parcel. That avoids treating equal distances through a narrow and a wide vessel as equal transit times. The modeled volume of a physiological compartment can include smaller vessels and unresolved tissue. A mesh volume alone is insufficient to determine it.

**Regional connections.** The [wall build](client/scripts/walls/) recovers BodyParts3D surfaces and fits them to each reference. It preserves source identifiers and uses regional labels when a side or location contradicts the source label. The [branch build](client/scripts/arbor/) considers wall contact, vessel type, territory, radius and the named parent chains in the [HRA vascular table](https://github.com/hubmapconsortium/hra-vccf/blob/main/Vessel.csv). It uses the same parent assignment in both detail levels. A fitted sleeve can close a short missing segment. Crossing surfaces alone cannot authorize a transfer between an artery and a vein.

The fitter checks the entire proposed parent chain for a known descendant of the branch. Equal contacts use a stable ordering, so a distant change cannot reshuffle tied connections. Portal veins inside the liver follow a separate direction rule. Each [anterior choroidal artery](https://pubmed.ncbi.nlm.nih.gov/16425152/) follows the internal carotid on its own side. The [lateral circumflex femoral artery](https://www.ncbi.nlm.nih.gov/books/NBK546684/) cannot take its supply from a nearby perforating branch. These choices describe the reference anatomy. Individual branching patterns can vary.

The two vertebral arteries meet at the [basilar artery](https://www.ncbi.nlm.nih.gov/sites/books/NBK459137/). A surface has one parent for timing. Its tracer and product values at this junction combine both incoming flows by their relative supply. The [posterior cerebral](https://pmc.ncbi.nlm.nih.gov/articles/PMC9179054/), pontine and superior cerebellar branches inherit that mixture. The fitted [thalamic branches](https://pubmed.ncbi.nlm.nih.gov/14504815/) follow same-side posterior cerebral contacts. The model represents a shared basilar concentration and does not resolve separate streams within that artery.

The registered [ascending lumbar veins](https://www.elsevier.com/resources/anatomy/cardiovascular-system/veins/left-ascending-lumbar-vein/19206) retain their original identifiers. The source labels for FJ3493 and FJ3589 are reversed relative to the fitted anatomy. The build labels them right and left respectively and uses their same-side common iliac connections for the lower return. The [hemiazygos vein](https://www.ncbi.nlm.nih.gov/books/NBK554430/) returns through the azygos vein to the superior vena cava. Flow reversals in lumbar collateral vessels are outside this model.

The female reference has 1,098 regional surfaces and the male reference has 1,090. The number of fitted sleeves can differ between resolutions because a coarser surface can lose a contact. The [reduction step](client/scripts/walls/decimate.ts) protects open rims, narrow branches and junctions. [Tests](client/tests/viewer/arbor.test.ts) compare each surface's Euler characteristic, open edges, edges shared by more than two faces and orientation conflicts between resolutions. Some source meshes contain such defects. The connected flow graph does not certify a watertight wall for every source surface.

The [fitting tool](tools/src/bin/vessels/) keeps the main flow sections fixed while adjusting the surrounding vessel walls. It distinguishes arterial, portal and systemic venous surfaces. At the upper arm it compares the centers of successive wall sections with the registered flow. Near a bend it subdivides long edges so a local correction can follow the limb. The fit checks the skin, surrounding skeletal surfaces, eight leg poses and the moving digestive lumen. The final contact check uses the coordinates at export precision. If a fitted region changes surface area by 10% or more, the builder refines it and, where necessary, its neighbors. Tests reject intersections between different circuits and check for a branch enclosed by a vessel of another circuit.

The solver estimates volume only on closed, consistently oriented surfaces. Its tolerance is the larger of 1.1% of the starting volume and 0.00275 mm³ per surface. This controls distortion in the reconstruction. It does not assign blood volume to that surface. The numerical circuit keeps its own volumes, flows and transit times.

The [source atlas](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html) names `FJ1858` “Hepatovenous segment IX”. [Segment IX](https://pubmed.ncbi.nlm.nih.gov/9210240/) describes a region of liver tissue. Its shape also appears in the abdominal vein group. The importer retains the liver surface and excludes that duplicate from the vascular graph. [Segmental arterial supply](https://pmc.ncbi.nlm.nih.gov/articles/PMC11127201/) and [hepatic venous anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC4038911/) constrain the parent choices. The left and middle veins may share a short outlet. The model routes the right hepatic vein separately. [Anatomical variations](https://pmc.ncbi.nlm.nih.gov/articles/PMC6774606/) limit generalization to an individual.

Both reference bodies route the left and right gastric veins to the [main portal vein](https://pmc.ncbi.nlm.nih.gov/articles/PMC12916557/). The builder uses the vessel names to preserve that choice at both resolutions. Close contact between the two gastric veins cannot change their parent. [Angiographic observations](https://pmc.ncbi.nlm.nih.gov/articles/PMC3253403/) show that other drainage patterns also occur.

The [right gastroepiploic artery](https://www.ncbi.nlm.nih.gov/books/NBK545306/) branches from the gastroduodenal trunk. A [reconstructed vascular bed](client/src/viewer/gut/arcade.ts) extends the atlas endpoints onto the moving gastric wall. Nine small pathways represent [local exchange](https://pubmed.ncbi.nlm.nih.gov/3504083/). Blood returns via the [gastroepiploic veins](https://pmc.ncbi.nlm.nih.gov/articles/PMC12651528/) to the superior mesenteric vein on the right and the splenic vein on the left, following [documented portal anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC4062237/). The fine branches and their contact points are reconstructions. Their relative flow follows a [resistance calculation](client/src/viewer/flow/pressure.ts) using resting lengths and radii. The network carries the arterial mixture without adding a second dose or inferring absorption from the stomach.

The [rectus sheath](https://www.ncbi.nlm.nih.gov/sites/books/NBK537153/) contains connections between the superior and inferior epigastric systems. Their [branching patterns vary](https://pubmed.ncbi.nlm.nih.gov/2971981/). On each side the [abdominal wall model](client/src/viewer/arbor/epigastric.ts) uses two superior branches, an inferior branch and one deep venous return. Its fine connections represent one possible arrangement. They do not describe an individual’s measured collateral circulation. This blood supply remains separate from the gastric wall.

The two [inferior phrenic arteries](https://pubmed.ncbi.nlm.nih.gov/32710792/) arise from the abdominal aorta in this reconstruction. Each supplies its own diaphragm branches, including the portions that extend into the thorax. The atlas shows a left inferior phrenic vein, which follows a [left renal drainage pattern](https://pubmed.ncbi.nlm.nih.gov/24737134/). Both origins and drainage can vary between people.

At a [tissue junction](client/src/viewer/arbor/attachment.ts), a cross-section of the existing vessel determines the center and available radius of the new opening. In the two reconstructed networks the [solver](client/src/viewer/arbor/bed.ts) apportions a shared inflow by hydraulic resistance, mixes parent and product separately at a confluence, and keeps each supply’s share of the return. Static resistance estimates use the reference shape. Moving tissue carries the vessel and the samples together. The [geometric checks](client/tests/viewer/arcade.test.ts) cover rim placement, conservation, channel isolation, gastric contraction and containment at both detail levels.

**What flows through a smaller branch.** A connected region receives its parent signal. The projection divides relative weight among daughters in proportion to the cube of fitted radius, normalized at each junction. This is a geometric approximation informed by [Murray's branching rule and its limitations](https://pmc.ncbi.nlm.nih.gov/articles/PMC3000688/). The projection maps travel along the wall triangles to a sampled position in the parent flow. A pulse has a separate direction and distance along each tree, including side branches attached at the final station of a larger vessel. The shader reads blood, tracer and product signals from the same texture used by the principal lumen. Weights subdivide a region and create no additional blood or solute.

The [vessel readout](client/src/viewer/flow/pick.ts) interpolates the parent substance at the selected point before the renderer applies color and opacity. Where flows meet it uses the mixed value. Flow in mL/min refers to the parent region. Local pressures, individual capillary transit times and unobserved collateral flows remain unresolved.

**Moving liquid.** The [stomach](client/src/viewer/gut/storage.ts) solves for the fluid height that encloses the requested volume inside the moving wall. The [pyloric outlet](client/src/viewer/gut/outlet.ts) uses the changing opening to shape the flow into the duodenum. A meniscus, ripples and local mixing help show the direction of travel. These details illustrate movement. The intake and emptying model determines how much liquid transfers between compartments.

**Portal circulation.** Absorbed material reaches the liver through portal supply. The liver also receives arterial blood. The inputs mix in a modeled exchange region and return through the hepatic veins. A portal branch within the liver conducts blood towards that exchange, even though its anatomical name includes “vein”. The [lobule](client/src/viewer/liver/lobule.ts) checks that inflows sum to outflow. The [fitted branches](client/src/viewer/liver/tributaries.ts) connect a portal branch (`FJ3126`) and an arterial branch (`FJ3091`) through five parallel sinusoids to a hepatic vein (`FJ2415`). Each reconstructed opening shares a rim with the surrounding wall. The [perfusion view](client/src/viewer/liver/perfusion.ts) uses the relative volumes and flow shares of those paths and compresses travel along distant branches. The location and number of sinusoids are illustrative. The [pulmonary branches](client/src/viewer/flow/lobes.ts) likewise separate delivery, exchange and return.

**Intestinal exchange.** The terminal digestive bed divides into seven groups, each with three parallel routes. The [mesenteric network](client/src/viewer/gut/mesentery.ts) assigns relative flow using the resistance of tapered segments in series and parallel. The associated villous bed has separate supply and drainage openings. The [lymphatic collector](client/src/viewer/lymph/entry.ts) starts at a blind end and empties towards a fitted lymph node. This represents the [branching organization of intestinal mucosa](https://pubmed.ncbi.nlm.nih.gov/6764345/) and the distinction between [blood and lymphatic transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC7000543/). Counts, dimensions and local flow shares describe a reconstruction.

The [intestinal lining](client/src/viewer/gut/lining.ts) places each villus on a triangle of the folded surface. It stores the weights of the three corners so the root follows the same patch of wall through a contraction. The central villus connects to the exchange bed. The surrounding shapes vary in height, spacing and orientation to illustrate [mucosal architecture](https://pmc.ncbi.nlm.nih.gov/articles/PMC1860495/). Their distribution is procedural.

The [portal fit](client/scripts/walls/portal.ts) smooths changes in caliber while preserving endpoint joins, local clearance and the integrated volume assigned to the branch. Diameters in the visualization can be smaller than [sonographic reference diameters](https://pmc.ncbi.nlm.nih.gov/articles/PMC4579749/). The fitted radius cannot be used for clinical velocity or pressure estimates. The [vascular checks](client/tests/viewer/vessels.test.ts) require a connected lumen without open or folded walls, contained tracer paths, positive branch shares and stable registration across resolutions.

<a id="registration-order"></a>

#### Rebuilding the connected anatomy

Start with the checked-in anatomy and an initial build in `client/`. Set `BP3D` to the uncompressed BodyParts3D 4.0 `isa_BP3D_4.0_obj_99` directory, `HRA_VESSELS` to the HRA `Vessel.csv` file and `HRA_NERVES` to the original SPARC 307 v8 `nervesWithVagus.exf` file. Run the sequence in a working copy. Each step replaces derived files used by later steps.

```sh
npm run vessels -- --renal
npm run volumes
npm run lumen
npm run nerves -- "$HRA_NERVES"
npm run organs -- "$BP3D"
npm run arms -- "$BP3D"
npm run pleura -- "$BP3D"
npm run walls -- "$BP3D"
npm run pulmonary
npm run arbor -- "$HRA_VESSELS" "$BP3D"
npm run build
npm run check
```

The [chest fit](client/scripts/pleura/cartilage.ts) separates the larynx from the costal cartilage in the starting atlas. It verifies 14 [BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) parts against a [source digest](client/scripts/pleura/archive.ts), transfers them to each body through corresponding landmarks and joins touching surfaces. The result has 13 closed pieces per body. The fit preserves contact with the ribs and sternum while allowing room for the nerves. Both detail levels share the fitted surfaces. The [chest tests](client/tests/viewer/pleura.test.ts) check the attachments, closed edges and clearance around the lungs.

The [upper limb fit](client/scripts/alignment/arms.ts) registers the BodyParts3D humerus, radius and ulna to the female shoulder, elbow and wrist. Both resolutions use the same six bone surfaces. The [collarbone fit](client/src/viewer/atlas/clavicle.ts) reconstructs each female clavicle between its two joint surfaces. The [registration step](client/src/viewer/atlas/registration.ts) adjusts the male sternoclavicular joints and left elbow, and positions the female chest tissue.

The [vessel builder](client/scripts/walls/pack.ts) retains fine branches near the fitted upper arms. If an artery and vein still cross in the overview, it restores detail for the affected branches and repeats the fit. The build fails if the crossing persists at full detail.

The [regional fit](client/scripts/vascular/build.ts) preserves branches outside the kidney junctions. It fits the two resolutions together, then transfers the fit to the playback reference. The [volume pass](client/scripts/vascular/volumes.ts) measures the resulting vessel segments after the pelvic and visceral insertions. A topology change requires rebuilding those insertions before measuring them. The lung fit reads the registered organs before vessel replacement. Pulmonary territories and secondary branches then use the new vessel walls.

To rebuild the digestive path, start with a built atlas. Run `npm run intestine -- /path/to/GCA-Models` in `client/` using the [Edinburgh sources](https://github.com/Comparative-Pathology/GCA-Models). The [importer](client/scripts/abdomen/guide.ts) checks both original path files. Run `npm run abdomen` to fit the tract against the existing organs and vessels and verify both references. Repeat the sequence from `npm run walls` through `npm run build` above. Run `npm run test:anatomy -- 128` to check the rebuilt vessels against the moving tract across 129 fill levels.

### From tissue to molecules

The [local environment](client/src/viewer/molecular/compartment.ts) provides landmarks between an organ and a protein. The same molecular structure can appear in different contexts. The scene specifies the surrounding tissue and which side of a membrane is in view. [Magnification](client/src/viewer/molecular/scale.ts) moves from a field measured in micrometres to a protein and selected atomic contacts. Where the specimen changes, overlapping views carry the focus across scales.

| Location | Visible landmark | Interpretation |
|---|---|---|
| Blood | A plasma gap beside passing cells, or a red cell and the mesh beneath its membrane | The [red cell skeleton](https://pubmed.ncbi.nlm.nih.gov/26537302/) and surrounding proteins provide spatial context. Background density is illustrative. |
| Intestinal and renal epithelium | Projections on the luminal face of the cell | [Human transporter localization](https://pubmed.ncbi.nlm.nih.gov/25304002/) informs which surface to visit. The shape and spacing of the projections are procedural. |
| Muscle and nerve | A nerve ending, vesicles and the folded receiving surface | The [neuromuscular junction](https://pubmed.ncbi.nlm.nih.gov/29655446/) distinguishes the two sides. Local geometry illustrates their arrangement. |
| Secretory cell | Granules around the selected structure | [Insulin granule research](https://pubmed.ncbi.nlm.nih.gov/36541100/) provides structural context. The images cannot establish secretion rates. |

A [sample location](client/src/viewer/molecular/sampling.ts) comes from the concentration field, its role in the simulation and the vessel connections. Of 502 linked fields across 89 preparations, 448 lead to a blood sample and 54 lead to other locations. Both references use the same lookup. “Show me a sample of ethanol in the liver” leads to liver tissue. “Show me a sample of ethanol in the hepatic vein” follows the blood leaving the liver. A pooled plasma or organ measurement can describe a region larger than the selected site. In those cases, the site illustrates where to look. A regional mean cannot establish the exact concentration at a particular point along a vessel.

The [sampling camera](client/src/viewer/micro/plasma.ts) follows the selected branch and moves into a gap between blood cells. The [fluid view](client/src/viewer/molecular/solvent.ts) places faint water shapes outside the counted field. These are visual context and contribute nothing to the solute estimate. Airborne samples omit the water layer.

The [tissue views](client/src/viewer/micro/compartments.ts) use different landmarks for the fluid around a cell and the fluid inside it. A left or right kidney sample uses the selected kidney’s own tubule and adjacent capillary. The [renal interstitium](https://pmc.ncbi.nlm.nih.gov/articles/PMC4594057/) lies outside the tubule. The viewer distinguishes that space from the tubular lumen. Other local views show liver tissue, muscle, fat, a white cell and the spaces around nerve fibres. A cerebrospinal fluid sample approaches the [ventricular lining](https://pmc.ncbi.nlm.nih.gov/articles/PMC8897154/). Inhaled samples use the oral surface, [ciliated conducting airway](https://www.ncbi.nlm.nih.gov/books/NBK541061/) or the interior of an alveolus. These tissue arrangements are representative. Their dimensions, spacing and movement do not establish a measured cellular concentration.

**Shared landmarks.** At the blood–brain barrier the [camera](client/src/viewer/micro/barrier.ts) can follow a path in the same cortical reconstruction towards the [space outside a neuron](https://pmc.ncbi.nlm.nih.gov/articles/PMC7591815/). Within a white cell the [sample point](client/src/viewer/micro/leukocyte.ts) moves with the cell and stays clear of its nucleus. When an inspection starts in the appropriate tissue the camera can move straight to the sample. When the site changes it first withdraws through the source fluid.

**Comparing tissues.** The [azithromycin study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3623349/) sampled skeletal muscle and subcutaneous fat in the same thigh. The [recording](data/events/medicines/antibiotics/azithromycin.json) uses a [population model](https://doi.org/10.1128/AAC.02904-14). For display, both bodies use the left thigh. The [muscle view](client/src/viewer/muscle/index.ts) locates fluid between fibres. The [fat view](client/src/viewer/skin/adipose.ts) uses one of eight branches in the local skin circulation. A single lipid droplet and a peripheral nucleus illustrate the [structure of a white adipocyte](https://pmc.ncbi.nlm.nih.gov/articles/PMC4624461/). The [spacing calculation](client/src/viewer/skin/clearance.ts) keeps the cells clear of the vessel walls, the sampled fluid and the subcutaneous injection site. A whole-body change in fat mass cannot supply a local drug concentration.

**Isolating a bound component.** When a selected ligand or cofactor has a resolved pose, the [renderer](client/src/viewer/molecular/isolation.ts) records its orientation and position in the protein view. The isolated structure begins at those screen coordinates. The experimental pose and a complete free molecule can contain different atoms. The viewer keeps them as separate references and does not infer missing atoms in the bound pose.

In a pulmonary close-up, a [local cell position](client/src/viewer/chest/passage.ts) guides the approach to the cell interior. These views use representative microscopic geometry. Anatomical registration does not identify an individual blood cell in a study.

Every [molecular scene](data/parameters/molecular/scenes.json) names its host environment, molecular reference, explanatory text, evidence limits and source. The event definition selects the host organ, the places that lead to it, the time window and the signals that can be read there. The [player](client/src/player/session.ts) stores the time and camera independently. Replaying an organ or a molecular step never submits a second input.

| Layer | How it is built | What is established |
|---|---|---|
| Tissue | Cortical scenes register a local neuron and selected [H01](https://h01-release.storage.googleapis.com/landing.html) electron microscopy sections. Liver scenes enter representative reticulum or mitochondrial cutaways. | The microscopy identifies structure in a specimen. Animated traffic is illustrative. |
| Protein | The [coordinate importer](client/scripts/molecules/structure.ts) extracts selected chains, ligands, nearby residues, backbone traces and reported metal coordination. Membrane orientation uses annotated spans. | Deposited structures retain their species, construct and experimental context. Predicted folds and omitted ligands are identified in the explanation. |
| Atomic contacts | The [contact calculation](client/src/simulation/molecular/contacts.ts) distinguishes deposited coordination, candidate polar contacts and nearest heavy atoms. | A separation in ångströms describes the selected coordinates. Proximity does not determine bond strength, affinity or occupancy. |
| Deposited atoms | The [selection](client/src/simulation/molecular/solution.ts) preserves the selected atom order and geometry. A separate reference can include modeled hydrogens, [peptide extensions](client/scripts/molecules/extension.ts) and [lipid conformations](client/scripts/molecules/lipid.ts). | A structural comparison cannot determine the proportion of molecules bound in a living organ. Missing coordinates remain absent from the deposited view. |
| Chemical change | The [correspondence builder](client/scripts/molecules/mapping.ts) matches atoms across a transformation. The [rigid alignment](client/src/viewer/molecular/align.ts) preserves handedness. Hydrolysis can separate two products. | The comparison highlights chemical differences. Intermediates, proton transfers and cofactors appear only where documented. |
| Water | [Pore tracing](client/scripts/molecules/water.ts) fits a path through the selected aquaporin using channel landmarks and distances to its walls. | Water molecules move through the pore as a geometric illustration. Their speed and spacing do not measure single-channel flux. |

**Alcohol.** The [ethanol definition](data/events/drinks/ethanol.json) links gut uptake and circulation to distinct ethanol and acetaldehyde signals. Alcohol dehydrogenase and mitochondrial aldehyde dehydrogenase show successive transformations. A separate neuronal view illustrates the NMDA receptor. The film gives no specific ethanol docking pose there. Both bodies use the same published reference protocol, including its subject assumptions.

**Paracetamol.** The [tablet definition](data/events/medicines/pain/paracetamol.json) supports fasted and fed runs. The liver sequence shows glucuronidation, sulfation, oxidation and glutathione conjugation. The kidney sequence follows processing and transport. The first two pathways and oxidation compete for the parent input. They are parallel branches, even when the camera visits them in succession. [Product accounting](data/parameters/molecular/branches.json) apportions parent equivalents using pooled parameters. It cannot give a measured NAPQI concentration or predict tissue injury.

**Counting a solute.** Convert a mass concentration to mol/L using the mass of the reference chemical, including hydrogens where appropriate. Multiply mol/L by the [Avogadro constant](https://www.bipm.org/en/si-base-units/mole) and the sample volume in litres. Atomic weights use the [CIAAW abridged values](https://ciaaw.org/abridged-atomic-weights.htm). One cubic micrometre is one femtolitre. At 1 mmol/L, the mean is about 602,214 molecules per cubic micrometre. Smaller volumes keep the illustration readable. Samples can use different volumes, so compare densities using the reported unit. Each trace keeps its own volume while seeking and replaying. The displayed positions, spacing and motion are illustrative. A representative stereoisomer or hydrated ion does not establish the proportions of species in a sample.

### Rendering and interaction

Transparency reveals movement inside a vessel or organ while its outline stays visible. When transport data are available, gold marks the parent substance and violet distinguishes the tracked product. A route with only a local response can show the affected tissue without adding a tracer. Marker count and apparent diameter are chosen for visibility. Quantitative readings belong in Measurements.

The [render passes](client/src/viewer/atlas/render.ts) combine surface properties, depth, section planes and selected overlays. The [focus calculation](client/src/viewer/atlas/focus.ts) uses depth to separate the active tissue from vessels in other planes. [Flow markers](client/src/viewer/flow/streams.ts) follow vascular paths and fade behind intervening tissue. The renderer allows for movement when deciding which objects are visible. Distant objects can use fewer triangles, while close-ups retain fine folds, red-cell shape and cellular or molecular detail. Both levels of detail share anatomical connections and landmarks.

<a id="architecture"></a>

## 7. System design

An event describes what enters or changes. The anatomy describes where it can happen. A calculation or recording supplies values over time. The player combines these inputs into a frame. The camera, measurements and assistant all read that frame.

### Data and code

| Source | Contents and use |
|---|---|
| [Events](data/events/) | One JSON definition per event. Each names the route, input, aliases, references, limits, supported selections and presentation. |
| [Recordings](data/recordings/) | Time axes, associated signals, units, gaps and source descriptions for particular preparations or conditions. |
| [Transport](data/transport/) | Supplementary profiles including flow, transfer rates, delivery and timing for supported recordings. Each profile belongs to a specific source protocol. |
| [Parameters](data/parameters/) | Model constants, reference cases, organ relationships, physiological protocols, anatomical guides and motion settings. |
| [Molecular data](data/parameters/molecular/) | Chemical structures, protein coordinates, reaction correspondences, source descriptions and product accounting. The [binding manifests](studio/assets/bindings/) identify the pinned inputs. |
| [Sources](data/sources/) | Reference data, study metadata, integrity checks and Pulse attribution. |
| [Studio](studio/) | Editable art, reference geometry, motion captures, fitted anatomy and the processing record for the 3D assets. |
| [Engine](engine/src/) | Shared Rust calculations compiled for the browser and native checks. |
| [Tools](tools/src/) | Reproducible conversions and independent comparisons that can run without a browser. |
| [Client](client/src/) | React and TypeScript, Zustand, Tailwind CSS, Three.js, the player and structured command handling. Vite builds the web client served by Axum. |
| [Server](server/src/) | Rust and Axum for hosting, releases, storage, optional pairing and constrained inference. |

The [event registry](client/src/player/catalog.ts) links each definition to the [run resolver](client/src/player/events.ts). The [server build](server/build.rs) reads event identifiers and names from the same definitions. The [server catalogue](server/src/assistant/catalog.rs) checks which events and actions the assistant may select.

The [structure importer](client/scripts/molecules/) reads the binding manifests. The [dataset builder](client/scripts/datasets.ts) packages the [molecular scenes](data/parameters/molecular/scenes.json) and measurements for the [loader](client/src/simulation/archive.ts). Questions about [structures](client/src/assistant/molecular.ts) and [samples](client/src/assistant/solution.ts) use the active preparation.

The [Rust engine](engine/src/lib.rs) calculates state independently of camera position. The [atlas](client/src/viewer/atlas/assets.ts) supplies landmarks, the [molecular player](client/src/simulation/molecular/) applies the event clock, and the [viewer](client/src/viewer/molecular/) renders the selected site.

### From a request to a frame

1. **Resolve the input.** The [catalogue](client/scripts/intents.ts) is generated from the registered events for each body. Boundless Inference interprets the submitted request. The server and client check the operation, identifiers and settings. A question about the current event keeps its selected preparation unless the viewer starts a new run.
2. **Create the run.** The [session](client/src/player/session.ts) checks the event, reference, route, selection and time interval. A calculated run accepts only the settings its model defines. A recording retains the original measurements and protocol. A comparison has its own result and shares the source clock.
3. **Resolve time.** The player maps the position in the presentation to elapsed source time. At that time it reads the run, computes the current chapter and selects a view. The same inputs reconstruct the frame after a seek. The source time and sampled time may differ on sparse records.
4. **Apply physiology.** The [simulation](client/src/simulation/) maps values to body functions. Each mechanism accepts the quantities it can use. A regional blood-flow fraction can distribute an existing cardiac output. A recorded plasma value alone cannot determine local tissue exposure. The renderer receives a description of the change, its location and any representative motion.
5. **Draw and explain.** The [viewer](client/src/viewer/) uses the reference atlas, active channels, motion, scale and camera. The assistant can find a named structure, select a measurement or invoke a replay. It reads values from the run and identifies unsupported quantities.
6. **Return.** The [checkpoint](client/src/player/snapshot.ts) records the run and source revision, selection, signal, pose, position, comparison and inspection state. A bookmark protects the original moment while the viewer examines a detail. Replaying an older compatible result preserves its original calculation and timing.

### Spoken narration

The [narration sampler](client/src/narration/score.ts) reads the guided camera path without moving the viewer. It groups nearby frames into short speaking windows, giving close-ups time to explain a molecular interaction. Each window draws evidence from a single anatomical site and carries the selected signal, unit and source time. It also passes along the camera stops between windows, so a quick trip through the heart and lungs can inform the next sentence. A film second can represent minutes or hours in the underlying run.

The [server](server/src/assistant/narration.rs) asks Boundless to tell one story across the timed scenes. It checks the run, preserves the order of the shots and includes the final state. The [narration rules](server/src/assistant/narration/story.rs) flag repeated phrases and overused names. The server checks molecular identifiers and vessel names from the circulation network against the current scene. A single editing pass can rewrite missing, invalid or repetitive lines in the context of their neighbors. The server keeps valid lines if a style edit fails. Generated explanations can contain errors. Use the model or recording for measurements.

The [speech service](server/src/assistant/speech.rs) applies a shared [pronunciation dictionary](data/parameters/pronunciation.json). It records up to four adjacent sentences together so the voice can carry a thought across a scene change. The [audio alignment](server/src/assistant/narration/voice.rs) matches sentence lengths to pauses in the recording. If those boundaries are unclear, the service requests individual lines. The [player](client/src/narration/index.ts) prepares upcoming audio, pauses when the camera waits for anatomy, seeks with the film and reuses recordings on replay.

The film clock controls each sentence. Before either of two neighboring lines starts, the player can move their boundary by up to 350 milliseconds to fit a longer phrase into a nearby pause. Words appear progressively using timings estimated from the recording and its pauses. Reduced motion displays the full sentence. If speech fails, captions remain visible. If script generation fails, the film continues without captions. The speaker button retries narration at the current position. The viewer can ask about the current moment from the Human.exe menu.

### Extending the body

The same reference can swallow a liquid, inhale an aerosol or begin exercise. These inputs enter through different mechanisms. A new beverage can reuse the liquid transit and blood-flow model when its parameters meet that model's assumptions. A new inhaler needs evidence about its delivery route and affected sites. Exercise can change perfusion without introducing a substance. Adding an event must preserve the resting state and every unrelated run.

Use the same anatomical identifiers for a site, the structure to inspect and its connections. Validate the mapping on both bodies and at both detail levels. Keep material identity, location, amount, concentration, rate and visual emphasis separate. A camera hold or a color change cannot create a transfer. Where several signals coexist, the quantity shown in Measurements must name the selected signal and unit.

### Execution and failure handling

The browser can display the anatomy without an account. Starting a new run from a prompt requires the configured assistant service. The body opens with the event catalogue and the selected reference anatomy. The [dataset builder](client/scripts/datasets.ts) groups recordings, transport tables, molecules and binding sites by the events that use them. The [loader](client/src/simulation/archive.ts) verifies each file against its SHA-256 digest and publishes a complete set before opening or restoring a run. Shared structures stay available for subsequent selections. Cancelling a request leaves the active run intact.

The [intake solver](client/src/simulation/kinetics.ts) reads WebAssembly results into a separate array before the next call can overwrite them. An optional [worker](client/src/simulation/worker.ts) receives the compiled module and prepares common inputs in its own memory. Misses use the same solver synchronously. Fixed recordings retain their time grid. Malformed inputs, incomplete tables, unsupported routes and incompatible saved states must fail explicitly.

The [stage](client/src/ui/stage.tsx) can prepare a validated plan while the viewer chooses a preparation. The submitted run can reuse that work when the plan matches. The [anatomy loader](client/src/viewer/atlas/stream.ts) uses the selected body's chapter times, playback speed, clip boundaries, compressed file sizes and measured transfer speed to decide what to prepare before playback. It requests later scenes in camera order and recalculates after a seek. Pausing stops new predictions. Data saver and detected 2G connections disable advance loading.

The [atlas builder](client/scripts/surfaces.ts) separates muscle surfaces that are hidden in the opening view. The diaphragm, abdominal wall and pelvic floor stay in the body for registration. Muscle and nerve views load the matching surfaces at the current level of detail and attach them to the existing model. The [packer](client/scripts/columns.ts) reuses byte-identical geometry across related files. A [worker](client/src/viewer/atlas/decode.ts) expands large packs and restores shared geometry in the background. Browsers without worker support run the same decoder on the main thread.

[Downloads](client/src/config.ts) share a bounded queue and time out on inactivity. Switching bodies cancels transfers specific to the previous selection. If a requested scene is still loading, the simulation clock holds its place until the scene can render. A failed background request gets another chance when the viewer reaches that scene.

The client loads versioned geometry from Axum or Cloudflare R2. It verifies the expected digest before decoding each pack. If a remote download fails, it retries the same version through Axum. Measurements remain useful when 3D is unavailable.

Pairing is optional. The browser keeps a local checkpoint. Paired devices read and conditionally update a MongoDB record through Axum. A revision conflict requires an explicit choice of which copy to keep. Credentials stay out of the checkpoint. Chat requires the server and a configured Boundless account. The browser handles navigation and time controls even if chat loses its connection. See [hosting and data flow](#hosting) for provider settings, storage and release management.

<a id="research"></a>

## 8. Research foundations

Every scene needs an anatomical reference and a reason to show it. Geometry establishes which structures are available. A model or study establishes which quantities can change over time. The scene must identify how a quantity relates to the highlighted structure, including whether the relationship is illustrative.

### Anatomical references

The bodies used for exploration and playback come from [open-anatomy-3d 0.1.0](https://github.com/MervinR07/open-anatomy-3d/blob/main/ATTRIBUTION.md). They combine [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) © The Database Center for Life Science, HuBMAP Human Reference Atlas female organs and a MakeHuman female surface. The surface is CC0. BodyParts3D, the HuBMAP assets and the adapted models are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Human.exe fits additional organs, reconstructs missing junctions and adds interior surfaces, motion, local detail and section controls. [Mesh checksums](studio/assets/atlas/manifest.json) identify the exact files.

The studio also retains a separate reference from the [HuBMAP Human Reference Atlas](https://humanatlas.io/3d-reference-library) united organ sets, version 1.10. The studio models each have 28 anatomical groups. The original sets differ in mesh count, dimensions and organ positions. Their corresponding landmarks must be resolved independently.

| Anatomical reference | [Male v1.10](https://cdn.humanatlas.io/digital-objects/ref-organ/united-male/v1.10/metadata.json) | [Female v1.10](https://cdn.humanatlas.io/digital-objects/ref-organ/united-female/v1.10/metadata.json) |
|---|---:|---:|
| Source download | [GLB, 241.6 MB](https://cdn.humanatlas.io/digital-objects/ref-organ/united-male/v1.10/assets/3d-vh-m-united.glb) | [GLB, 374.5 MB](https://cdn.humanatlas.io/digital-objects/ref-organ/united-female/v1.10/assets/3d-vh-f-united.glb) |
| Geometry nodes / total nodes | 918 / 1,129 | 956 / 1,160 |
| Original triangles | 6,881,494 | 7,756,626 |
| Geometry nodes with exact names in the anatomy dictionary | 709 in [male crosswalk](https://cdn.humanatlas.io/digital-objects/ref-organ/united-male/v1.10/assets/crosswalk.csv) | 742 in [female crosswalk](https://cdn.humanatlas.io/digital-objects/ref-organ/united-female/v1.10/assets/crosswalk.csv) |
| Display geometry, 28 groups | 347,298 triangles, 8.46 MB | 355,417 triangles, 8.68 MB |

The source counts describe the united reference sets. The browser uses the [anatomy and overview packs](studio/assets/atlas/) with separate [interior models](studio/assets/interiors/) and [registration data](studio/assets/alignment/). Their counts differ from the source downloads.

An organ can span several meshes. An ontology ID identifies the concept. The source crosswalk, component membership, laterality and parent transforms determine which meshes represent the structure. For example, the jejunum has different source spellings in the two references.

| Concept | Stable key | Male node | Female node |
|---|---|---|---|
| Brain group | `UBERON:0000955` | `Allen_brain` | `Allen_brain` |
| Left ventricle | `UBERON:0002084` | `VH_M_heart_left_ventricle` | `VH_F_left_ventricle` |
| Hepatic portal vein | `UBERON:0001639` | `VH_M_hepatic_portal_vein` | `VH_F_hepatic_portal_vein` |
| Jejunum | `UBERON:0002115` | `VH_M_jejunum` | `VH_F_jejenum` |
| Trachea | `UBERON:0003126` | `VH_M_trachea` | `VH_F_trachea` |

A bounding-box center can fall outside a concave structure. Surface intersections, centerlines, internal coordinates and attachment points locate the camera and the paths. Preserving these anchors during motion matters as much as fitting the resting pose.

**Digestive anatomy.** The [BodyParts3D collection](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html) includes the esophagus, stomach and duodenum as FJ2563, FJ2564 and FJ2573 in the [part-of archive](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_BP3D_4.0_obj_99.zip). The working tract uses the inner and outer walls of the [SPARC gastrointestinal scaffold](https://doi.org/10.26275/w7su-jcsw) by Lin, Christie and Hunter. The [Edinburgh Gut Cell Atlas models](https://github.com/Comparative-Pathology/GCA-Models) guide the course of the small intestine in each body. The [fitter](tools/src/bin/abdomen/) preserves the outlet, portal attachment and ileocaecal junction while resolving space around the two walls, nearby muscles, vessels, nerves and organs. It follows the same path back from the fullest state to reduce abrupt jumps between poses. [Partial circular folds](https://webpath.med.utah.edu/HISTHTML/NORMAL/NORMAL09.html) and [colonic bands and pouches](https://openstax.org/books/anatomy-and-physiology-2e/pages/23-5-the-small-and-large-intestines) are reconstructed. The resulting lengths, widths and fill patterns are specific to the fitted geometry.

At playback, the [bowel](client/src/viewer/gut/bowel.ts) integrates the enclosed volume of 960 consecutive intervals at the current stomach fill. The [free surface](client/src/viewer/gut/liquid.ts) converts the occupied fraction into a depth for a circular cross section. Its orientation follows gravity with smoothing at vertical bends. The folds, ripple and moving wall make the rendered level approximate. A liquid marker advances by the volume that has left the stomach since its entry. The marker retires when it reaches the last section. A [solid carrier](client/src/viewer/gut/tablet.ts) turns with the path at both shoulders. The [outlet](client/src/viewer/gut/deform.ts) relaxes on the inside as the carrier passes. The passage and dissolution cues illustrate a reference preparation and do not predict when a tablet will leave a particular person’s stomach. This is a visual approximation of displacement in the moving lumen. The transport model separately tracks the amount in the lumen, wall and blood. The intestinal close-up follows a patch on the moving lining. Its [villous capillaries](https://eurjanat.com/v1/journal/paper.php?id=140028cc), [epithelium](https://pmc.ncbi.nlm.nih.gov/articles/PMC10246847/) and [lacteal](https://histologyguide.com/EM-view/EM-313-lacteals/10-photo-1.html) are representative reconstructions.

A preliminary alignment used the trachea, kidneys, gallbladder and pancreas as five landmarks. The root mean square error was 22.1 mm for the male reference and 20.2 mm for the female reference. The held-out duodenum center differed by 32.2 mm and 26.2 mm, respectively. The shapes and landmark definitions come from different specimens. These errors motivated local fitting. They describe the preliminary registration only.

**Vascular anatomy.** The [HRA Vasculature Common Coordinate Framework](https://pmc.ncbi.nlm.nih.gov/articles/PMC10356915/) supplies named relationships. The [table](https://github.com/hubmapconsortium/hra-vccf/blob/main/Vessel.csv) used by the build has SHA-256 `98083124c28c093bfc345d4b9726461dbe13721913d8e713b26cab12cfe48931`. Parent selection also requires compatible spatial evidence. Where that table lacks a match, topology is inferred. A [radius-based approximation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3000688/) gives relative branch weights. Neither these weights nor the bridge geometry is a measured local velocity. Variations in the [suprascapular vessels](https://pmc.ncbi.nlm.nih.gov/articles/PMC4555201/) illustrate why a single arrangement cannot represent everyone.

**Cardiopulmonary passage.** The [chamber surfaces](client/src/viewer/heart/) retain twelve open rims from the ventricular and atrial reference meshes. The [connectors](client/src/viewer/heart/conduit.ts) follow the moving rim vertices at ten junctions. Each paired pulmonary return uses two openings at a common lung outlet. The [valve leaflets](client/src/viewer/heart/leaflets.ts) follow the fitted rings and chamber cycle. Forty [chordae](client/src/viewer/heart/chordae.ts) join atrioventricular margins to five [fitted papillary anchors](data/parameters/valves.json) on moving wall vertices. The ring shape, leaflet motion and cords illustrate [valve anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC2440405/) and [chordal attachments](https://pmc.ncbi.nlm.nih.gov/articles/PMC7148526/). They supply no tissue stress or valve disease estimate. The lung model extends the registered conducting airways using [branching geometry](https://pubmed.ncbi.nlm.nih.gov/11016416/) and pairs terminal regions with arterial delivery and venous return.

**Conducting airways.** The [airway builder](tools/src/bin/airway/) reconstructs a continuous airway through the registered trachea and bronchi. The female reference has 65 outlets into 4,077 smaller branches with 2,071 terminal ends. The male reference has 80 outlets into 7,662 branches with 3,869 terminal ends. These counts reflect the sampling and reconstruction of the two source meshes. They do not establish a difference between populations. The [airway checks](client/tests/viewer/airway.test.ts) follow the model from the mouth, compare shared rims and check particle clearance.

**Respiratory units.** [Inhaled volume](client/src/viewer/chest/ventilation.ts) advances through the airway tree during inspiration and reverses during expiration. A [150 mL dead space](engine/src/breath.rs) and the fitted volume of each lung set the scale. One detailed acinus per lung uses a weight of 1 in 30,000 across both lungs, drawn from [estimates of acinar number](https://pmc.ncbi.nlm.nih.gov/articles/PMC5026132/). Other terminal paths divide the remaining allocation on each side. The detailed [alveolar duct](client/src/viewer/chest/) uses dimensions informed by [human acinar casts](https://doi.org/10.1002/ar.1092200410). A capillary network links a pulmonary artery to a pulmonary vein around the duct. The markers describe the timing of ventilation, local perfusion and gas exchange. Predicting particle deposition or individual alveolar flow would require other models.

**Skin.** The [dermal network](client/src/viewer/skin/transport.ts) uses the same artery, vein and 30 routes at limb and microscopic scales. A pressure calculation divides flow between 17 superficial loops, five vessels around the sweat gland and eight deeper paths. The [delivery model](client/src/viewer/skin/depot.ts) passes material from a patch or subcutaneous depot into the corresponding capillaries and follows their venous return. The [sweat duct](client/src/viewer/skin/gland.ts) carries fluid separately. Recorded whole-body sweat loss drives its motion. The local geometry and division of blood flow illustrate a representative site. No local measurements are inferred from skin temperature.

**Working muscle.** In both forearms and both thighs, a [side branch](client/src/viewer/muscle/connection.ts) connects the arterial lumen to 39 capillary routes and a venous outlet. A [pressure calculation](client/src/viewer/muscle/bed.ts) divides relative flow across 169 segments at 132 points. The [muscle model](client/src/simulation/limb.ts) allocates 64% of leg inflow and 47% of arm inflow to working tissue. These assumed shares subdivide existing flows. The small field of view represents many such units. Each red cell marker advances with cumulative perfusion, slows for inspection and deforms in the narrower passages. The [cell and vessel checks](client/tests/viewer/muscle.test.ts) compare flow at junctions, both wall resolutions, red cell volume and clearance. [Red cell deformation](https://pubmed.ncbi.nlm.nih.gov/5778020/) and [human mitochondrial organization](https://pubmed.ncbi.nlm.nih.gov/30655224/) inform the illustration. Individual cell trajectories and intracellular oxygen gradients are illustrative.

**Resistance vessels.** The [losartan view](client/src/viewer/muscle/resistance.ts) follows arterial blood to the left forearm. A 672 µm section of the feeding arteriole opens along its length. Its two rims remain on the vessel as the lumen expands and contracts. The reference diameter of 64 µm and its response to pressure illustrate [resistance artery function](https://pubmed.ncbi.nlm.nih.gov/28095233/). The recording supplies systolic and diastolic pressure. It gives no local vessel diameter.

The gold marker approaches an AT₁ receptor on a smooth muscle cell. The [deposited structure](https://www.rcsb.org/structure/9ZXC) is an engineered complex with a nanobody. The viewer selects the receptor region and parent losartan, aligns seven helices using [UniProt P30556](https://www.uniprot.org/uniprotkb/P30556/entry) and adds a representative membrane. [Losartan and E3174](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9949448f-c3b9-44ee-94ed-c1aca8c90f39) both act at this receptor. Only the parent pose is shown. Crossing time, occupancy and the location of any individual molecule are unknown. The [registration tests](client/tests/viewer/resistance.test.ts) compare the two rims, moving wall, cells and binding site during forward and reverse playback.

**Cortical vessels.** The [pial reconstruction](client/scripts/pial/) registers 129 arterial and 121 venous endpoints from [Ii et al.](https://doi.org/10.5281/zenodo.14638706) to the cortical surface. Each hemisphere has 512 local territories with inflow and outflow. The [tree geometry](https://doi.org/10.1371/journal.pcbi.1007943) between landmarks is approximate. The [cerebral connections](client/src/viewer/flow/cerebral.ts) link four openings in the regional supply and return to these networks. A [penetrating branch and a draining branch](client/src/viewer/flow/perforator.ts) connect a detailed exchange window. The [registration checks](client/tests/viewer/cerebral.test.ts) exercise both bodies and both levels of detail. They check seam continuity, clearance, flow direction and the forward and return views. The landmarks, cortical surface and microscopic sample come from different people.

**Gastric glands.** In the omeprazole run, the enteric formulation passes through the stomach before intestinal release. Absorbed medicine returns through the arterial circulation to the stomach. The [gland model](client/src/viewer/gland/) splits a small arterial supply into six ascending capillary paths. They connect near the surface and drain through a venule toward portal blood. [Human gastric microvascular casts](https://pubmed.ncbi.nlm.nih.gov/6706070/) guide the arrangement. The [interface tests](client/tests/viewer/gland.test.ts) check perfusion, wall clearance and alignment to the secretory cell.

The close-up follows a parietal cell to its proton pump. [PDB 6JXK](https://www.rcsb.org/structure/6JXK) supplies the two porcine subunits in a rubidium-bound state. Ten transmembrane regions of [ATP4A](https://www.uniprot.org/uniprotkb/P19156/entry) orient the complex. Gold locates the sulfur of [Cys813](https://pmc.ncbi.nlm.nih.gov/articles/PMC1637016/). The deposited structure contains no omeprazole. Active pump fraction, secretion and stomach pH come from the selected simulation.

**Liver.** The [liver reconstruction](client/scripts/liver/) uses 21 consecutive sections, 299–319, from [Xing and Bader's human liver electron microscopy masks](https://doi.org/10.5281/zenodo.17360859). Each pair of labels stays in the original field at 16 nm in the image plane and 50 nm between sections. The [3D view](client/src/viewer/liver/reticulum.ts) uses teal for endoplasmic reticulum and copper for mitochondria. The surrounding plates follow the [organization of a hepatic lobule](https://www.aasld.org/liver-fellow-network/core-series/pathology-pearls/normal-liver-histology-101). Their shapes, the surface detail below the image resolution, solute markers and the selected enzyme location are illustrative. The enzyme view uses [CYP1A2 structure 2HI4](https://www.rcsb.org/structure/2HI4) with heme retained and the deposited inhibitor omitted. The sequence that compares caffeine with [paraxanthine](https://pubchem.ncbi.nlm.nih.gov/compound/4687) illustrates the reaction. The two structures cannot establish a binding pose, the path of an atom during the reaction or the rate of conversion. The time course comes from the selected run.

**Kidneys.** The [renal model](client/src/viewer/renal/) places a representative nephron in the outer cortex of each kidney. The afferent arteriole branches from the renal blood supply. Blood passes through the filter's capillaries, exits through the efferent arteriole and flows around the proximal tubule before returning to the venous side. Fluid crosses into Bowman's space and passes through the opening into the tubule. The animation distinguishes reabsorption from onward flow through the collecting system, ureter and bladder. [Columbia's kidney histology](https://histologylab.ctl.columbia.edu/lab12/kidney/) describes these relationships.

The [blood vessel reconstruction](client/src/viewer/renal/connection.ts) cuts separate supply and return openings into each kidney's circulation. A [continuous inner surface](client/scripts/renal/lumen.ts) encloses the same 14 capillary routes and two return branches that carry the close-up markers. Each of the 28 combinations uses a relative share based on the lengths of the modeled routes. A separate, lighter [outer surface](client/scripts/renal/corpuscle.ts) follows the same openings at intermediate magnification. The [circulation tests](client/tests/viewer/vessels.test.ts) check that the surface closes, that it belongs to the main circulation and that material stays inside the vessel along each route. The kidney concentration and flow still describe a region. These branches add no extra blood volume, clearance or measured concentration.

Both bodies use the [HRA glomerulus](https://cdn.humanatlas.io/digital-objects/3d-ftu/glomerulus/v1.0/metadata.json). The [placement and scale](data/parameters/nephron.json) put the outer capsule near 200 µm across and the proximal segment near 49 µm. [Human glomerular measurements](https://doi.org/10.1111/j.1469-7580.2007.00715.x) and [reported tubule dimensions](https://doi.org/10.1208/s12248-016-9942-x) guide the scale. The surrounding capsule, neck, brush border, exchange sites and connecting branches are reconstructions. The independent tissue reference cannot identify individual cells in either body. The route after the proximal segment compresses many branches and the collecting duct system into one visible passage per side. The [camera and geometry checks](client/tests/viewer/renal.test.ts) test registration and continuity. Marker counts illustrate the simulated quantities. Each visible marker continues through the tubule, calyces and ureter on one path. The collector uses the same curve and moving wall as the registered ureter. The oral transport model distinguishes the parent compound from its products. Pale blue denotes fluid or a combined urinary signal where a split is unavailable. Medicine recordings use a measured or modeled rate when available, or the interval change in total excretion. Cumulative excretion cannot establish an absolute bladder volume.

The surrounding renal tissue comes from [Zhou and colleagues, cube 2 of S-20-28](https://doi.org/10.5281/zenodo.18433676), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [importer](client/scripts/renal/scan.ts) centers a 1.6 mm crop on the rounded centroid of an annotated glomerulus. It reduces each block of eight 5 µm voxels to one intensity and one label. The [viewer](client/src/viewer/renal/tissue.ts) samples the volume along the viewing direction. Beyond the central crop, a warped texture derived from the scan gives the surrounding tissue a consistent appearance. The labels fade before the boundary. Stain colors, lighting and placement against the independent HRA filter are illustrative. The scan supplies surrounding structure only. It cannot determine which vessels supply the illustrated nephron. See [Zhou et al.](https://doi.org/10.1371/journal.pcbi.1013923) for the segmentation and [Walsh et al.](https://doi.org/10.1038/s41592-021-01317-x) for the imaging technique. The source data acknowledge ESRF beamtimes md1252, md1290 and md1389.

Furosemide brings the camera to the thick ascending limb, where [loop diuretics inhibit salt recovery](https://pmc.ncbi.nlm.nih.gov/articles/PMC6682831/). The tubular sodium concentration, whole-body excretion rate and integrated amount of sodium passed into urine have different units and different meanings. The membrane view uses the [predicted human NKCC2 subunit](https://www.rcsb.org/structure/AF_AFQ13621F1). Groups of one cyan sodium ion, one violet potassium ion and two green chloride ions illustrate the [transport ratio](https://journals.physiology.org/doi/10.1152/physrev.00055.2017). Their positions and movement are illustrative. The model supplies no bound pose for furosemide, molecular rate or measurement of carrier occupancy.

The [proximal tubule](client/src/viewer/micro/epithelium.ts) has a [brush border](https://peir.path.uab.edu/wiki/Histologic%3AChapter_15) with microvilli about 1.2 µm long. A membrane frame at one tip anchors the human SGLT2 complex. The viewer retains resolved atoms from chain A and the recorded inhibitor, omitting MAP17 and other components. The dapagliflozin run pairs its structure with a urine glucose series and a matched control. The empagliflozin record supplies plasma exposure only. The camera can visit its binding site without assigning a local concentration or a urine glucose response.

Other spatial references include the [Visible Human Project](https://www.nlm.nih.gov/research/visible/index.html), [Open Anatomy abdomen atlas](https://www.openanatomy.org/atlas-pages/atlas-spl-abdomen.html) and [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy). [3D Slicer](https://slicer.readthedocs.io/en/latest/user_guide/modules/segmentations.html) and [TotalSegmentator](https://github.com/wasserth/TotalSegmentator) offer a possible reconstruction workflow for suitable scans. Each source needs its own anatomical and rights review.

The [HRA release notes](https://humanatlas.io/release-notes/v2.6) describe the wider collection. The per-organ version, mesh names and crosswalks above identify the two reference bodies. [OpenTwin XR](https://github.com/Opening-Science/open-twin-xr) and [Ana3D](https://ana3d.app/en/about/) provide useful examples of layer selection and picking. Hosted products such as [BioDigital Human](https://www.biodigital.com/product/developer-toolkits) and [Zygote](https://www.zygote.com/help) require separate evaluation of integration terms, including the [BioDigital terms](https://www.biodigital.com/terms).

### Human cortical reconstruction

The [Harvard and Google H01 study](https://doi.org/10.1126/science.adk4858) reconstructs approximately one cubic millimeter of human cortex. The [H01 release](https://h01-release.storage.googleapis.com/data.html) includes individually addressable reconstructions. A small selection can illustrate a cortical branch without transferring the full imaging dataset.

- The [SWC archive](https://h01-release.storage.googleapis.com/data/20210601/proofread_104/skeletons/104_proofread_neurons_swc.zip) contains 3,327 files for 104 segment IDs. Multiple disconnected portions can belong to one segment. An isolated endpoint may simply be a crop boundary.
- The four source partitions contain 3,845,914 positions and 3,842,587 edges. For this export, multiplying SWC positions by 32, 32 and 33 along the three axes reproduced the shard positions in nanometers. This position conversion must stay specific to the export.
- Segment **751294744** has 43,927 skeleton points. Its reconstructed surface spans approximately 378.5 × 391.8 × 174.6 µm. Its extent differed from the skeleton by less than 0.26 µm on each axis.
- The overview and the 18 µm detail crop share an origin and axes. One display unit corresponds to 100 µm. The crop has open edges. The crop boundaries mark the limits of the sample.

The [neuropil export](client/scripts/cortex/) includes a capillary, surrounding tissue and the inhibitory contact 50564751. The [H01 data](https://h01-release.storage.googleapis.com/data.html) establish geometry and annotations. A path through 81 capillary sections anchors [representative barrier layers](https://pmc.ncbi.nlm.nih.gov/articles/PMC7849738/), pericytes and astrocyte endfeet. The six tracer paths use spaces in the segmentation. Permeability, local caffeine concentration and receptor locations are outside the measurements in this specimen.

The [microvascular reconstruction](client/scripts/cortex/capillaries.ts) uses the connected portion of segment 688 in the H01 vessel mask at 0.512 × 0.512 × 1.056 µm spacing. The crop extends from (−360, −190, −40) to (420, 440, 145) µm relative to (2447328, 502944, 34122) nm. It contains 739,611 connected voxels. The extraction follows 23 centerline traces and preserves the 81 sections across the barrier window. [The packed network](data/parameters/capillaries.json) records 2,476 stations including fitted supply and return. The [reconstruction script](client/scripts/cortex/fit.ts) adjusts smoothed centers by at most 1.3 µm for clearance. This is an adjustment limit within the fit. The tissue can change shape during [specimen preparation](https://doi.org/10.3389/fcell.2022.849469).

The [relative flow calculation](client/src/viewer/flow/pressure.ts) balances 64 channels at 42 internal junctions between an assigned inlet and outlet. It integrates inverse fourth powers of local radii to weight resistance. Twenty-two weighted paths carry the existing regional signal without adding circulating volume. Fitted connections, the 72 µm arteriolar lumen, cell motion and the path taken in the [camera descent](client/src/viewer/flow/descent.ts) are representative. The scan does not establish branch direction, live caliber, speed or pressure.

The surrounding [cortical field](data/parameters/cortex.json) combines registered H01 electron micrographs, cell bodies and vessel labels in 4,608,000 samples. Its 491.52 × 491.52 × 168.96 µm volume shares an origin with the finer reconstruction. All 81 capillary centers lie in labeled vessel voxels. The texture repeats outside this measurement window for context. The repeated region supplies no additional anatomical or flow data.

An [individual particle](client/src/viewer/flow/transit.ts) keeps the same release time and identity through the feeder, branch and return. The model uses the finished lumen mesh to limit lateral motion through tight curves. At the measured segment, the moving red cell takes its shape from the local sections. The 49 circulating tracer positions share the microscope clock. [Checks](client/tests/viewer/capillaries.ts) compare their positions, direction, enclosure, branch shares and replay across magnifications. Gold and violet dots illustrate parent compound and products. Each dot represents a visual sample of a concentration.

The [Neuroglancer skeleton](https://github.com/google/neuroglancer/blob/master/src/datasource/precomputed/skeletons.md), [sharding](https://github.com/google/neuroglancer/blob/master/src/datasource/precomputed/sharded.md) and [multiresolution mesh](https://github.com/google/neuroglancer/blob/master/src/datasource/precomputed/meshes.md) specifications describe the representation. The reconstruction supplies static anatomy. It provides no evidence of a caffeine response in this cell or of a particular receptor at the highlighted location.

### Molecular views and chemical identity

A familiar name can resolve to several chemical forms, routes or products. [PubChem](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest) identifies compounds. [IUPHAR/BPS](https://www.guidetopharmacology.org/) and [ChEMBL](https://www.ebi.ac.uk/chembl/) provide target and assay context. A ligand record alone cannot establish the physiological effect of a formulated product.

| Compound | Structural reference | What can be shown |
|---|---|---|
| [Caffeine, CID 2519](https://pubchem.ncbi.nlm.nih.gov/compound/2519) | [5MZP](https://www.rcsb.org/structure/5MZP) · [Cheng et al.](https://doi.org/10.1016/j.str.2017.06.012) | An engineered human adenosine A₂A receptor with caffeine. The display uses the receptor portion of chain A and the 14 ligand atoms of conformer A. |
| [Salbutamol, CID 2083](https://pubchem.ncbi.nlm.nih.gov/compound/2083) | [7DHI](https://www.rcsb.org/structure/7DHI) · [Yang et al.](https://doi.org/10.1093/nsr/nwaa284) | Human β₂ receptor chain R with its selected 17-atom ligand. The molecular structure and the airway illustration are distinct views. |
| [Ibuprofen, CID 3672](https://pubchem.ncbi.nlm.nih.gov/compound/3672) | [4PH9](https://www.rcsb.org/structure/4PH9) · [Orlando, Lucido and Malkowski](https://doi.org/10.1016/j.jsb.2014.11.005) | Mouse COX-2 chain A with the selected 15-atom ligand. The species label must remain visible. |

The binding GLB uses 1 nm per display unit. The guided comparison uses ångströms. [2YDO](https://www.rcsb.org/structure/2YDO) supplies the adenosine-bound human A₂A construct. [5MZP](https://www.rcsb.org/structure/5MZP) supplies the caffeine-bound construct. The [registration script](client/scripts/receptor.ts) checks both source hashes, selects chain A and aligns 45 corresponding Cα positions within 12 Å of the caffeine center. The root mean square separation after rigid alignment is 0.845 Å. It preserves breaks in the backbone and the ligand coordinates within each complex. To reproduce, place the two archived PDB files in a directory and run `node --experimental-strip-types scripts/receptor.ts /path/to/directory` from `client/`. The output is [receptor.json](data/parameters/receptor.json). A static structure can show the ligand already in its pocket. It supplies no trajectory for binding. The two deposited 5MZP conformer occupancies, 0.55 and 0.45, describe alternative configurations in the experiment. They cannot estimate the fraction of receptors occupied in the viewer’s brain.

A [human PET experiment with intravenous caffeine](https://pubmed.ncbi.nlm.nih.gov/22966134/) studied [A₁ receptors](https://jnm.snmjournals.org/content/53/11/1723). The [coffee and A₂A PET study](https://pubmed.ncbi.nlm.nih.gov/35001424/) measured striatal binding in five people with Parkinson’s disease. Neither study supports a universal A₂A occupancy percentage for a cup of coffee.

**Chemical identity.** The PubChem property records for [caffeine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/caffeine/property/Title,MolecularFormula,InChIKey/JSON) (C₈H₁₀N₄O₂), [ibuprofen](https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/ibuprofen/property/Title,MolecularFormula,InChIKey/JSON) (C₁₃H₁₈O₂) and [salbutamol](https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/salbutamol/property/Title,MolecularFormula,InChIKey/JSON) (C₁₃H₂₁NO₃) provide a check on molecular identity. Preserve the bound ligand’s stereochemistry and distinguish a base compound from a formulated salt. An [IUPHAR/BPS ligand record](https://www.guidetopharmacology.org/GRAC/LigandDisplayForward?ligandId=407) can support a target lookup. The primary experiment determines the interpreted endpoint.

### Physiome and model selection

The [IUPS Physiome Project](https://www.iups.org/activities/physiome-project) uses mathematical models to describe how the body works across biological scales. Human.exe draws on three parts of that ecosystem.

1. **Executable equations.** The [Physiome Model Repository](https://models.physiomeproject.org/) preserves model versions and their dependencies. [CellML](https://www.cellml.org/) represents equations and units. A protocol such as [SED-ML](https://sed-ml.org/) defines simulation conditions. A working import alone establishes little about a new experiment.
2. **Spatial scaffolds.** The [whole-body scaffold](https://models.physiomeproject.org/e/d6a/view), [gastrointestinal tract](https://models.physiomeproject.org/e/bc2) and [stomach](https://models.physiomeproject.org/e/8f0) offer spatial regions and landmarks. Their coordinates must be registered to the intended display anatomy.
3. **Reproducible experiments.** [Physiome Journal](https://journal.physiomeproject.org/about) publishes reproducibility work, including [SBML](https://sbml.org/) examples. A quantitative result remains tied to a particular protocol, parameter set, solver and version. The [curation guidance](https://aucklandphysiomerepository.readthedocs.io/en/latest/cellmlcuration.html) distinguishes transcription, reproducibility and physical checks.

**Spatial integration.** The [whole-body workflow provenance](https://models.physiomeproject.org/workspace/add/rawfile/3e9561c182f1dfb932b7ea898bfd37c6ad4a4d33/human_body_provenance.json) specifies MAP Client 0.25.0 and scaffoldmaker 0.19.1. The [associated workspace](https://models.physiomeproject.org/workspace/add/@@file/3e9561c182f1dfb932b7ea898bfd37c6ad4a4d33/) describes a workflow for generating a scaffold. The [SPARC whole-body scaffold by Soltani et al.](https://doi.org/10.26275/bbvg-gj86) supplies nerve paths for the [registered nervous system](client/scripts/neural/). [SPARC scaffolds](https://docs.sparc.science/docs/organ-scaffolds), [scaffoldmaker](https://github.com/ABI-Software/scaffoldmaker) and [ZincJS](https://github.com/alan-wu/ZincJS) are candidates for retaining anatomical coordinates across scales. Related efforts include [PMR2](https://www.auckland.ac.nz/en/abi/our-research/research-groups-themes/12-labours-project/tools-and-resources/physiome-model-repository.html), [12 Labours](https://www.auckland.ac.nz/en/abi/our-research/research-groups-themes/12-labours-project/projects/framework-for-personalised-physiome-modelling.html) and the [European Virtual Human Twins initiative](https://digital-strategy.ec.europa.eu/en/policies/virtual-human-twins).

**Left-heart component.** [Shi and Hose’s Windkessel model](https://models.physiomeproject.org/e/43) describes a left-heart pump and simplified systemic circuit. The [pinned model](https://models.physiomeproject.org/workspace/cardiovascular_circulation_windkessel/rawfile/a47dc58c5d9bfff363de6a4ab2528d4513640d76/MainWindKessel.cellml) and its imports form an eleven-file experiment. Eight invalid MathML identifiers required normalization for parsing. The equations were retained.

The [libOpenCOR](https://github.com/opencor/libopencor) reference run used [version 2.20261211.0](https://pypi.org/project/libopencor/2.20261211.0/) and CVODE over 32 seconds, with 6,401 samples at 5 ms intervals. The final second contains 201 samples including both endpoints. Tighter integration settings changed the last-cycle ventricular volume by at most 0.000270 mL. Agreement between the native and [WebAssembly](https://www.npmjs.com/package/@opencor/libopencor) runs was within 0.00000407 mL for the checked channel. These are numerical consistency checks. The experiment supplies no right-heart dynamics, ECG or effect of caffeine.

**Closed circulation.** The [Heldt et al. reference](https://models.physiomeproject.org/exposure/ff8be5f140e68612284488cf9879eb5f/lpc.cellml/license_citation) supplies a second numerical comparison. The [native implementation](tools/src/bin/heldt/) is run separately from the [interactive heart](engine/src/heart.rs). Their volumes, rate settings and states must be reported independently.

**Compartment models.** The [dapagliflozin v0.10.0 model](https://zenodo.org/records/23618447) contains 24 compartments, 41 species and 57 reactions in its flattened form. A fixed run and control in [libRoadRunner](https://libroadrunner.readthedocs.io/en/latest/) produced 481 finite samples over 480 minutes. The peak-normalized difference between solver settings was below 2 × 10⁻⁷ for the selected signals. A concentration in liver plasma cannot be converted to the amount in an entire liver without additional spaces and volumes. Related examples include [glimepiride](https://journal.physiomeproject.org/articles/S000033) and [losartan](https://journal.physiomeproject.org/articles/S000035).

**Coupled physiology.** [Pulse](https://pulse.kitware.com/_about_pulse.html) provides cardiovascular, respiratory, energy and environmental outputs under specified scenarios. The reference replays use saved Pulse 4.3.2 results for the StandardMale preset linked from [release 4.4.1](https://gitlab.kitware.com/physiology/engine/-/tree/REL_4_4_1). The release holding the references and the engine that generated the results have separate version identities. The [BioGears](https://github.com/BioGearsEngine/core) and Pulse projects share historical assumptions, as described in the [Pulse notice](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/NOTICE).

The Pulse [workbook](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/Data.xlsx), [scenario directory](https://gitlab.kitware.com/physiology/engine/-/tree/REL_4_4_1/data/human/adult/scenarios) and [baseline pointers](https://gitlab.kitware.com/physiology/engine/-/tree/REL_4_4_1/data/human/adult/baselines/scenarios) distinguish an available substance from an executable case with retrievable outputs. The substance table in that release includes albuterol, oxygen, glucose and insulin. Caffeine and ibuprofen require separate sources. The [energy model](https://pulse.kitware.com/_energy_methodology.html) and [gastrointestinal model](https://pulse.kitware.com/_gastrointestinal_methodology.html) describe the assumptions behind exercise and meal outputs.

**Organ-level pharmacokinetics.** [PK-Sim and MoBi](https://www.open-systems-pharmacology.org/OSP-PBPK-Model-Library/) support investigation of explicit tissue spaces. The [caffeine project](https://github.com/Open-Systems-Pharmacology/Example_Caffeine) contains six protocols and six simulations. Its stored outputs covered a mucosal absorption fraction and venous plasma variables. No stored brain concentration was identified. Human.exe computes a separate brain compartment from explicit assumptions. The [model comparison](client/scripts/compare.ts) checks the selected protocol and its available outputs independently.

<a id="validation"></a>

## 9. Quantitative examples and limitations

### Caffeine transport

The reference drink contains 100 mg of caffeine in 240 mL. Twelve sips start four seconds apart. A bolus takes five seconds to traverse the esophagus. The [intake parameters](data/parameters/intake.json) specify an initial gastric volume of 35 mL, a 13-minute emptying parameter and simplified uptake and mixing. A [water experiment](https://doi.org/10.1021/mp500210c) informs the emptying assumption. A cup with milk, sugar or different solids can behave differently.

The [transport engine](engine/src/circulation/transfer.rs) advances dissolved material through the gut, portal blood, liver, heart, pulmonary circuit, systemic supply, exchanging tissues and return. The model uses a [reference distribution space](https://www.accessdata.fda.gov/drugsatfda_docs/nda/99/020793_000_Cafcit_lbl.pdf#page=3) of 0.6 L/kg, or 42 L for 70 kg. This is an effective volume. The circulation itself contains 5 L. The brain transfer coefficient of 1,620 mL/min extrapolates a [preclinical estimate](https://pmc.ncbi.nlm.nih.gov/articles/PMC3044085/) to 1,350 g with a unit partition assumption. It is not a human measurement of receptor occupancy.

Track the input across mutually exclusive destinations. Blood and tissue amounts are already included in systemic caffeine. Excretion into the collecting system precedes release from the body. A void at six hours is an example event. The named primary product and the remaining products are subdivisions of converted material.

```text
input = unswallowed + esophagus + stomach + lumen + gut wall
      + systemic parent + converted parent + urinary parent

converted parent = circulating and tissue products + urinary products
urinary material = renal pelvis + ureters + bladder contents + voided material
```

For the combined ledger, express products as the mass of caffeine that produced them. The [primary pathway](https://pubmed.ncbi.nlm.nih.gov/2913277/) assigns 80% of conversion to paraxanthine. To report the mass of paraxanthine itself, multiply its caffeine equivalent by 180.16/194.19. The [reference half-life](https://doi.org/10.1111/j.1365-2125.1986.tb05246.x) is 3.1 hours. The parent and primary product share a distribution model. Other products remain pooled. The system does not simulate all atoms or every secondary enzyme reaction.

| Caffeine half-life | Arterial peak in mg/L | Time of arterial peak | Time of peak brain amount | Systemic parent at 8 h | Converted by 8 h | Urinary parent by 8 h |
|---|---:|---:|---:|---:|---:|---:|
| 3 h | 2.522 | 22.50 min | 25.92 min | 16.871 mg | 82.607 mg | 0.522 mg |
| 5 h | 2.731 | 23.83 min | 27.25 min | 33.155 mg | 66.414 mg | 0.432 mg |
| 8 h | 2.859 | 24.75 min | 28.17 min | 49.504 mg | 50.165 mg | 0.331 mg |

These are outputs of `oral.4`, rounded after calculation. The [earlier registrations](data/parameters/volumes.json) retain their original lumen volumes for saved `oral.2` and `oral.3` calculations. The current registration follows the revised kidney branches. The saved source identifier checks both sets of body volumes for new runs. In the five-hour run the remaining modeled paraxanthine at eight hours is 17.219 mg. Of the unchanged caffeine routed to urine, 0.362 mg has left the body. The rest remains in the collecting system or bladder. Changing the half-life scales both elimination routes. The model does not estimate individual organ concentrations, drug interactions, sleep loss or a person's tolerance.

### Comparison with human studies

The [comparison script](client/scripts/compare.ts) takes the peripheral venous signal, adjusts the effective volume to a reference weight, spreads the intake over the reported interval and samples on each study's grid. This differs from taking the maximum of a continuously sampled arterial curve. The peak of an average curve and a mean of individual peaks can differ even for the same cohort.

| Study condition | Mean peak in mg/L | Calculated peak in mg/L | Mean peak time in minutes | Calculated peak time in minutes |
|---|---:|---:|---:|---:|
| [Teekachunhatean et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC3603218/), oral coffee, 1 min | 2.47 | 2.22 | 26.4 | 60 |
| [White et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC4898153/), hot coffee, 20 min | 3.74 | 2.96 | 59 | 60 |
| Cold coffee, 2 min | 3.64 | 3.00 | 62 | 40 |
| Cold coffee, 20 min | 3.56 | 2.96 | 64 | 60 |
| Sugar-free energy drink, 2 min | 3.36 | 3.00 | 70 | 40 |
| Sugar-free energy drink, 20 min | 3.14 | 2.96 | 82 | 60 |

The first study used 96.34 mg in 180 mL in 11 participants. The 12-hour area under the curve was 13.05 mg·h/L in the report and 15.10 mg·h/L in the calculation. White et al. studied 160 mg in 450 mL in 24 participants. Calculated peak concentrations are lower across these conditions. The shared water-based model gives identical predictions for equal doses and durations. It has no separate term for temperature, a milk or sugar mixture, a water chase or different beverage ingredients.

The optional [Open Systems Pharmacology model input](https://github.com/Open-Systems-Pharmacology/Caffeine-Model/tree/834013accafac0b92527ad4b1e89e99f9da03023) supplies observations and reference parameters. The comparison uses the Kaplan observations and a fixed linear calculation. It does not execute PK-Sim. These comparisons identify discrepancies. They do not establish predictive accuracy in a new population.

### Circulation

At 77 beats per minute the [Heldt comparison](tools/src/bin/heldt/) gives a left ventricular output of 85.059 mL per beat with 5,329.577 mL in circulation. The interactive model gives 77.704 mL with 5,000 mL in circulation, an 8.65% lower output per beat. Unshifted left ventricular volume and pressure have root mean square differences of 32.138 mL and 56.373 mmHg. Phase, filling and pressure behavior differ. A closed mass balance cannot by itself validate a pressure waveform.

### Exercise and recovery

The [exercise stages scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/energyenvironment/ExerciseStages.json) illustrates why a shared clock matters. External work falls to zero while several simulated internal signals remain elevated. The following values use the original recording at full resolution.

| Model time | Work level | Heart rate, min⁻¹ | Breaths, min⁻¹ | Metabolic power, W |
|---|---:|---:|---:|---:|
| Start | 0 | 72.05 | 11.90 | 84.13 |
| Just before final stop, 1,830.00 s | 0.20 | 177.20 | 18.87 | 323.97 |
| First zero-work sample, 1,830.02 s | 0 | 177.20 | 18.87 | 323.95 |
| One minute later | 0 | 177.20 | 17.86 | 261.79 |
| Last sample, 2,130 s | 0 | 105.83 | 14.42 | 137.64 |

The reduced chart keeps the 1,830.02 s transition. Its preceding sample is at 1,829.86 s. The precise 1,830.00 s comparison requires the full recording. The heart-rate plateau belongs to this particular simulation. The final frame must preserve its remaining elevation without inventing a recovery trajectory beyond the last sample.

### Ibuprofen illustration

The normalized oral model starts at 100% of its example input. With a half-life of 1.9 hours, absorption rates of 2.0, 1.4 and 0.9 h⁻¹ produce peak times of approximately 62, 78 and 101 minutes. The [tablet label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=b19b8c34-e0c1-4982-92fc-34dbe7384935) provides a broad timing comparison. These curves do not establish enzyme inhibition, relief of pain, organ injury or the mass of drug in a particular organ. The structural reference is a separate illustration of mouse COX-2.

### Inhaler recording and airway illustration

The [Pulse inhaler scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Albuterol.json) begins before the recorded intervention. Actuation is logged at 32.98 s. The first positive deposited-mass readings occur at 33.02 s. This timing describes the simulation, without establishing clinical onset. The [methodology](https://pulse.kitware.com/_inhaler_methodology.html) provides the model context.

Inspiratory resistance changes from 1.5000 to 1.2755 cmH₂O·s/L during the 330-second run. The separate bronchodilation variable stays at zero. The app can plot resistance and tracheal deposition. It cannot infer airway diameter or percentage relief from these outputs. The [albuterol aerosol label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e31d8d13-ac19-4738-97d4-d7790ce2e8e3) reports a threshold for a change in forced expiratory volume. It cannot determine airway radius.

### Food studies

The ingredient calculations use [food composition](data/parameters/foods.json) and common reference transfer rates. They separate carbohydrate, protein and fat where the input supports them. Their curves illustrate digestion and availability. They cannot predict blood glucose, insulin or the effects of a mixed meal from its ingredient names alone.

Prepared dishes retain the protocol of the original comparison. Milk and Cheddar share one study. Milk and yoghurt share another. The butter and olive oil entries describe separate arms of one semolina breakfast comparison. Boiled eggs follow exercise. A salmon burger represents a meal. The data cannot isolate every ingredient.

The [mixed-meal study in Okada](https://doi.org/10.1002/fsn3.550) reports three groups of 80 participants. Each group had one meal and its own glucose reference day. The charts retain 0, 30, 60, 90 and 120 minutes, with means and standard errors. The three meals cannot be ranked as if every participant tried all three. For group A, Table 3 and the Figure 1 caption disagree at 30 minutes. The reference chart follows the table and exposes the discrepancy.

The [rice and acarbose study](https://doi.org/10.2196/98441) contributes summary results from two arms. A mean and standard deviation for the two-hour area cannot reconstruct the shape of the original time course. The sugar comparison likewise preserves the 15-minute first plotted reading and the pre-drink baseline. It supplies no observation at the instant of drinking.

<a id="systems-plan"></a>

## 10. Connections between body systems

Some connections carry calculated quantities, such as the amount of a solute in circulation. Others link a recording to a movement or use a representative structure to explain a process. The selected event determines which connections are active.

| System | Shared connection | Scope |
|---|---|---|
| Cardiovascular | Chamber flow, valve motion, systemic and pulmonary delivery and venous return | Regional flow and transport, with estimated subdivisions in secondary branches. |
| Respiratory | Ventilation, lung motion, local gas exchange and vascular return | Supported breathing and environmental cases, with representative alveolar tissue. |
| Muscular | Limb movement, task demand, oxygen use and recovery | Selected task and source clocks. Local fibers explain movement. |
| Skeletal | Rib movement, joint transforms and attached structures | Geometry and movement constraints. Bone remodeling and fracture mechanics are outside this model. |
| Digestive and hepatic | Intake, mixing, absorption, portal transport, conversion and return | Meal composition, drug release and solute balances depend on the selected input. |
| Urinary | Renal perfusion, filtration, reabsorption, drainage and bladder storage | Separate rates from cumulative amounts. Each record specifies which transfers it supports. |
| Nervous | Central and peripheral pathways, nerve impulses, local motor targets and brain exposure | Selected recordings, reconstructed paths and representative cellular mechanisms. |
| Endocrine | Pancreatic signals, glucose handling, stress and hormone trajectories | Named responses or reference profiles. Endocrine actions cannot be combined arbitrarily. |
| Integumentary | External contact, skin perfusion, thermal response and water loss | Selected exposures and recordings. Skin delivery has its own input and timing. |
| Lymphatic and immune | Intestinal collector, lipid transport, lymph return and local immune-cell detail | Representative routing and microscopic context. There is no whole-body immune-response prediction. |
| Reproductive | Reference-specific pelvic anatomy, regional perfusion, venous return and hormone signals | Anatomical reference and endocrine protocol remain separate choices. |

<a id="events"></a>

## 11. Event reference

Choose an event to see its protocols, time range, measurements, molecular structures and source studies. The **Definition** link opens its JSON file. **Recording**, **Transport** and **Parameters** link directly to the inputs used by the player.

Sample counts in a timeline refer to time points. A molecular view can show a related protein, a reaction partner or a predicted structure. The available views may differ by preparation.

[Coverage](#coverage) · [Types of evidence](#decisions) · [Methods and limits](#validation) · [Credits](#credits)

| Category | Events |
|---|---|
| [Medicines](#events-medicines) | [Paracetamol tablet](#event-paracetamol) · [Ibuprofen tablet](#event-ibuprofen) · [Enteric-coated aspirin](#event-aspirin) · [Diclofenac](#event-diclofenac) · [Naproxen](#event-naproxen) · [Prednisone](#event-prednisone)<br>[Metformin](#event-metformin) · [Regular human insulin](#event-regular-human-insulin) · [Acarbose](#event-acarbose) · [Dapagliflozin](#event-dapagliflozin) · [Empagliflozin](#event-empagliflozin) · [Glimepiride](#event-glimepiride) · [Glibenclamide](#event-glibenclamide) · [Liraglutide](#event-liraglutide) · [Semaglutide](#event-semaglutide) · [Tirzepatide](#event-tirzepatide)<br>[Losartan](#event-losartan) · [Amlodipine](#event-amlodipine) · [Lisinopril](#event-lisinopril) · [Enalapril](#event-enalapril) · [Metoprolol](#event-metoprolol) · [Digoxin](#event-digoxin)<br>[Furosemide](#event-furosemide) · [Hydrochlorothiazide](#event-hydrochlorothiazide) · [Spironolactone](#event-spironolactone)<br>[Atorvastatin](#event-atorvastatin) · [Simvastatin](#event-simvastatin)<br>[Warfarin](#event-warfarin) · [Clopidogrel](#event-clopidogrel)<br>[Omeprazole](#event-omeprazole) · [Famotidine](#event-famotidine) · [Lansoprazole](#event-lansoprazole) · [Vonoprazan](#event-vonoprazan)<br>[Ondansetron](#event-ondansetron)<br>[Salbutamol inhaler](#event-salbutamol) · [Montelukast](#event-montelukast) · [Fexofenadine](#event-fexofenadine) · [Levocetirizine](#event-levocetirizine)<br>[Amoxicillin](#event-amoxicillin) · [Azithromycin](#event-azithromycin) · [Clarithromycin](#event-clarithromycin) · [Ciprofloxacin](#event-ciprofloxacin) · [Doxycycline](#event-doxycycline) · [Metronidazole](#event-metronidazole) · [Cefuroxime axetil](#event-cefuroxime-axetil) · [Rifampicin](#event-rifampicin)<br>[Artemether–lumefantrine](#event-artemether-lumefantrine)<br>[Fluconazole](#event-fluconazole)<br>[Efavirenz](#event-efavirenz)<br>[Carbamazepine](#event-carbamazepine) · [Escitalopram](#event-escitalopram) · [Gabapentin](#event-gabapentin)<br>[Epinephrine](#event-epinephrine) · [Norepinephrine](#event-norepinephrine) · [Phenylephrine](#event-phenylephrine) · [Vasopressin](#event-vasopressin)<br>[Naloxone](#event-naloxone) · [Pralidoxime](#event-pralidoxime)<br>[Morphine](#event-morphine) · [Fentanyl](#event-fentanyl)<br>[Midazolam](#event-midazolam) · [Lorazepam](#event-lorazepam) · [Propofol](#event-propofol) · [Etomidate](#event-etomidate) · [Ketamine](#event-ketamine) · [Desflurane](#event-desflurane)<br>[Rocuronium](#event-rocuronium) · [Succinylcholine](#event-succinylcholine) |
| [Foods and meals](#events-foods) | [Rice](#event-rice) · [Bread](#event-bread) · [Pasta](#event-pasta) · [Potatoes](#event-potatoes) · [Yam](#event-yam)<br>[Beans](#event-beans) · [Chickpeas](#event-chickpeas)<br>[Apple](#event-apple) · [Grapes](#event-grapes) · [Plantain](#event-plantain) · [Mixed berries](#event-mixed-berries)<br>[Boiled eggs after exercise](#event-eggs) · [Chicken breast cooked in olive oil](#event-chicken) · [Ground-beef patty](#event-beef) · [Salmon burger meal](#event-fish)<br>[Milk](#event-milk) · [Full-fat yoghurt](#event-yoghurt) · [Low-fat Cheddar](#event-cheese)<br>[Butter in a semolina breakfast](#event-butter) · [Olive oil in a semolina breakfast](#event-olive-oil)<br>[Glucose in water](#event-glucose) · [Table sugar in water](#event-sucrose)<br>[Standard meal](#event-standard-meal)<br>[Rice and beans](#event-rice-beans) · [Rice and fried ripe plantain](#event-rice-plantain) · [Beans and fried ripe plantain](#event-beans-plantain) |
| [Drinks](#events-drinks) | [Plain water](#event-water) · [Water with added sodium](#event-water-with-sodium)<br>[Coffee or espresso](#event-coffee) · [Energy drink, caffeine only](#event-energy-drink-caffeine)<br>[Alcoholic drink, ethanol only](#event-ethanol) |
| [Vitamins](#events-vitamins) | [Vitamin C tablet](#event-vitamin-c) · [Vitamin D3](#event-vitamin-d3) |
| [Other supplements](#events-supplements) | [Creatine monohydrate](#event-creatine-monohydrate)<br>[Melatonin](#event-melatonin) |
| [Nicotine products](#events-nicotine) | [Cigarette, nicotine only](#event-cigarette-nicotine)<br>[Nicotine gum](#event-nicotine-gum)<br>[Nicotine patch](#event-nicotine-patch) |
| [Cannabis](#events-cannabis) | [Oral THC](#event-thc-oral)<br>[Vaporized cannabis (track THC)](#event-thc-vaporized) |
| [Physical activities](#events-activities) | [Exercise and recovery](#event-exercise)<br>[Deep breathing](#event-breath) |
| [Environmental exposures](#events-environment) | [High altitude](#event-altitude)<br>[Cold-water immersion](#event-cold-water) |
| [Physiological responses](#events-responses) | [Coughing](#event-cough)<br>[Acute stress](#event-stress)<br>[Fluid loss through sweating](#event-fluid-loss)<br>[Menstrual cycle](#event-menstrual-cycle) · [Daytime testosterone](#event-testosterone) |

<a id="events-medicines"></a>

### Medicines

#### Pain and inflammation

<a id="event-paracetamol"></a>

##### 001 · Paracetamol tablet

Exposure and tissue context · Oral tablet · [Definition](data/events/medicines/pain/paracetamol.json) · [Recording](data/recordings/medicines/pain/paracetamol.json)

- **Paracetamol · Fasted** · Fixed model run · 0–12 hours · 721 samples · Plasma concentration (mg/L)
- **Paracetamol · Fed** · Fixed model run · 0–12 hours · 721 samples · Plasma concentration (mg/L)

**Also accepts** · apap, paracetamol, acetaminophen

The product model combines separate studies and extrapolates beyond eight hours. It does not estimate urine recovery, individual concentrations, pain relief or injury.

**Molecular views** · [UGT2B15 cofactor domain (6IPB)](https://www.rcsb.org/structure/6IPB) · [Sulfotransferase 1A1 (1LS6)](https://www.rcsb.org/structure/1LS6) · [Cytochrome P450 2E1 (3E4E)](https://www.rcsb.org/structure/3E4E) · [Glutathione conjugation (6ATO)](https://www.rcsb.org/structure/6ATO) · [Mercapturic acid pathway (6XPC)](https://www.rcsb.org/structure/6XPC) · [MRP4 transporter (8BJF)](https://www.rcsb.org/structure/8BJF)

**Deposited components** · 3′-Phosphoadenosine 5′-phosphate · Heme · Glutathione

**Reference structures for concentration samples** · Paracetamol

Tablet exposure cannot predict pain relief or injury.

[PK-Sim](https://github.com/Open-Systems-Pharmacology/Paracetamol-Model) · [Food comparison](https://pmc.ncbi.nlm.nih.gov/articles/PMC9232434/) · [Snapshot](https://github.com/Open-Systems-Pharmacology/Paracetamol-Model/blob/25c711511186ca64432a52320afa06f4a152f05e/Paracetamol-Model.json) · [Product turnover](https://doi.org/10.1007/s40262-015-0357-0) · [Urinary pathways](https://pmc.ncbi.nlm.nih.gov/articles/PMC4498995/) · [Cysteine conjugate acetylation](https://pmc.ncbi.nlm.nih.gov/articles/PMC2881811/) · [Renal transport](https://pubmed.ncbi.nlm.nih.gov/6491906/) · [Tubule localization](https://pubmed.ncbi.nlm.nih.gov/11856762/) · [UGT2B15 cofactor domain](https://pmc.ncbi.nlm.nih.gov/articles/PMC5562097/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Paracetamol](https://pubchem.ncbi.nlm.nih.gov/compound/1983) · [PubChem · Paracetamol glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/83944) · [Sulfotransferase 1A1](https://pmc.ncbi.nlm.nih.gov/articles/PMC4819960/) · [3′-Phosphoadenosine 5′-phosphate · A3P](https://www.rcsb.org/ligand/A3P) · [PubChem · Paracetamol sulfate](https://pubchem.ncbi.nlm.nih.gov/compound/83939) · [Cytochrome P450 2E1](https://pmc.ncbi.nlm.nih.gov/articles/PMC5489132/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · NAPQI](https://pubchem.ncbi.nlm.nih.gov/compound/39763) · [Glutathione conjugation](https://pmc.ncbi.nlm.nih.gov/articles/PMC5765191/) · [Glutathione · GSH](https://www.rcsb.org/ligand/GSH) · [PubChem · Paracetamol–glutathione](https://pubchem.ncbi.nlm.nih.gov/compound/83998) · [Mercapturic acid pathway](https://pmc.ncbi.nlm.nih.gov/articles/PMC7173497/) · [PubChem · Paracetamol–cysteine](https://pubchem.ncbi.nlm.nih.gov/compound/171264) · [PubChem · Paracetamol mercapturate](https://pubchem.ncbi.nlm.nih.gov/compound/83967) · [MRP4 transporter](https://pmc.ncbi.nlm.nih.gov/articles/PMC7415487/) · [UniProt · O15439](https://www.uniprot.org/uniprotkb/O15439)

<a id="event-ibuprofen"></a>

##### 002 · Ibuprofen tablet

Exposure and tissue context · Oral tablet · [Definition](data/events/medicines/pain/ibuprofen.json) · [Parameters](data/parameters/ibuprofen.json)

- **Ibuprofen · absorption 2 h⁻¹** · Normalized illustration · 0–480 minutes · 481 samples · Example input (%)
- **Ibuprofen · absorption 1.4 h⁻¹** · Normalized illustration · 0–480 minutes · 481 samples · Example input (%)
- **Ibuprofen · absorption 0.9 h⁻¹** · Normalized illustration · 0–480 minutes · 481 samples · Example input (%)

**Also accepts** · ibuprofen

**Molecular views** · [Ibuprofen hydroxylation (1R9O)](https://www.rcsb.org/structure/1R9O) · [Ibuprofen on albumin (2BXG)](https://www.rcsb.org/structure/2BXG) · [Prostaglandin synthesis (4AL0)](https://www.rcsb.org/structure/4AL0) · [Ibuprofen · murine cyclooxygenase-2 (4PH9)](https://www.rcsb.org/structure/4PH9)

**Deposited components** · Ibuprofen · Glutathione

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

No pain relief or individual dose prediction.

[Food comparison](https://pubmed.ncbi.nlm.nih.gov/25784216/) · [Paper](https://doi.org/10.1007/s13318-022-00766-9) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Morse_2022_ibuprofen.R) · [Ibuprofen hydroxylation](https://pubmed.ncbi.nlm.nih.gov/18787056/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · S-ibuprofen](https://pubchem.ncbi.nlm.nih.gov/compound/39912) · [PubChem · S-2-hydroxyibuprofen](https://pubchem.ncbi.nlm.nih.gov/compound/12617415) · [Conformer · S-2-hydroxyibuprofen](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/00C086C700000003/SDF) · [Prostaglandin synthesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC1174970/) · [UniProt · O14684](https://www.uniprot.org/uniprotkb/O14684) · [Glutathione · GSH](https://www.rcsb.org/ligand/GSH) · [PubChem · Prostaglandin H₂](https://pubchem.ncbi.nlm.nih.gov/compound/445049) · [Conformer · Prostaglandin H₂](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0006CA790000001B/SDF) · [PubChem · Prostaglandin E₂](https://pubchem.ncbi.nlm.nih.gov/compound/5280360) · [Conformer · Prostaglandin E₂](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0050926800000014/SDF)

<a id="event-aspirin"></a>

##### 003 · Enteric-coated aspirin

Exposure and tissue context · Enteric-coated tablet or capsule · [Definition](data/events/medicines/pain/aspirin.json) · [Recording](data/recordings/medicines/pain/aspirin.json)

- **Enteric-coated aspirin · Tablet** · Fixed model run · 0–120 hours · 1441 samples · Plasma aspirin (µmol/L), Plasma salicylate (µmol/L)
- **Enteric-coated aspirin · Capsule** · Fixed model run · 0–120 hours · 1441 samples · Plasma aspirin (µmol/L), Plasma salicylate (µmol/L)

**Also accepts** · aspirin, acetylsalicylic acid, enteric-coated acetylsalicylic acid, enteric-coated tablet, enteric-coated capsule

**Molecular views** · [Aspirin hydrolysis (prediction)](https://alphafold.ebi.ac.uk/entry/O00748) · [Cyclooxygenase acetylation (5F19)](https://www.rcsb.org/structure/5F19) · [Salicylate · human cyclooxygenase-2 (5F1A)](https://www.rcsb.org/structure/5F1A)

**Deposited components** · Salicylate

**Reference structures for concentration samples** · Aspirin, Salicylate

Five-day study protocol. No generic single-tablet or platelet prediction.

[Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC12433208/) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Koh_2025_aspirin.R) · [Aspirin hydrolysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11495669/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Aspirin](https://pubchem.ncbi.nlm.nih.gov/compound/2244) · [PubChem · Salicylate](https://pubchem.ncbi.nlm.nih.gov/compound/54675850) · [Cyclooxygenase acetylation](https://pubmed.ncbi.nlm.nih.gov/26859324/)

<a id="event-diclofenac"></a>

##### 004 · Diclofenac

Exposure and tissue context · Oral · [Definition](data/events/medicines/pain/diclofenac.json) · [Recording](data/recordings/medicines/pain/diclofenac.json)

- **Diclofenac** · Fixed model run · 0–12 hours · 721 samples · Plasma concentration (ng/mL), Absorption depot (mg), Peripheral amount (mg), Cleared amount (mg), Unavailable fraction (mg)

**Molecular views** · [Diclofenac hydroxylation (1R9O)](https://www.rcsb.org/structure/1R9O) · [Diclofenac on albumin (4Z69)](https://www.rcsb.org/structure/4Z69) · [Prostaglandin synthesis (4AL0)](https://www.rcsb.org/structure/4AL0) · [Diclofenac · murine cyclooxygenase-2 (1PXX)](https://www.rcsb.org/structure/1PXX)

**Deposited components** · Diclofenac · Glutathione

**Reference structures for concentration samples** · Diclofenac

Actual residence varies. The model does not measure pain relief.

[Playback reference](https://doi.org/10.1208/s12248-012-9324-y) · [diclofenac model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Henin_2012_diclofenac.R) · [Paper](https://doi.org/10.1038/s41540-018-0062-3) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Thiel_2018_diclofenac_painrelief.R) · [Diclofenac hydroxylation](https://pubmed.ncbi.nlm.nih.gov/11829203/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Diclofenac](https://pubchem.ncbi.nlm.nih.gov/compound/3033) · [PubChem · 4′-Hydroxydiclofenac](https://pubchem.ncbi.nlm.nih.gov/compound/116545) · [Prostaglandin synthesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC1174970/) · [UniProt · O14684](https://www.uniprot.org/uniprotkb/O14684) · [Glutathione · GSH](https://www.rcsb.org/ligand/GSH) · [PubChem · Prostaglandin H₂](https://pubchem.ncbi.nlm.nih.gov/compound/445049) · [Conformer · Prostaglandin H₂](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0006CA790000001B/SDF) · [PubChem · Prostaglandin E₂](https://pubchem.ncbi.nlm.nih.gov/compound/5280360) · [Conformer · Prostaglandin E₂](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0050926800000014/SDF)

<a id="event-naproxen"></a>

##### 005 · Naproxen

Exposure and tissue context · Oral · [Definition](data/events/medicines/pain/naproxen.json) · [Recording](data/recordings/medicines/pain/naproxen.json)

- **Osteoarthritis · study arms** · Fixed model run · 0–2016 hours · 13 samples · WOMAC pain (points (0–10))
- **Naproxen · plasma · 500 mg** · Table mean · 0–72 hours · 22 samples · Plasma concentration (µg/mL)

**Molecular views** · [Naproxen on albumin (2VDB)](https://www.rcsb.org/structure/2VDB) · [Prostaglandin synthesis (4AL0)](https://www.rcsb.org/structure/4AL0) · [Naproxen · murine cyclooxygenase-2 (3NT1)](https://www.rcsb.org/structure/3NT1) · [Naproxen demethylation (1R9O)](https://www.rcsb.org/structure/1R9O)

**Deposited components** · Naproxen · Glutathione

**Reference structures for concentration samples** · Naproxen

The plasma and pain studies are independent. Summary-level evidence only. No acute or individual pain trajectory.

[Paper](https://doi.org/10.1002/psp4.12299) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Boucher_2018_naproxen_mbma.R) · [Plasma · Table 3, MEAN2](https://www.accessdata.fda.gov/drugsatfda_docs/anda/2001/75-390_Naproxen_bioeqr.pdf#page=25) · [PubChem · Naproxen](https://pubchem.ncbi.nlm.nih.gov/compound/156391) · [Prostaglandin synthesis](https://pmc.ncbi.nlm.nih.gov/articles/PMC1174970/) · [UniProt · O14684](https://www.uniprot.org/uniprotkb/O14684) · [Glutathione · GSH](https://www.rcsb.org/ligand/GSH) · [PubChem · Prostaglandin H₂](https://pubchem.ncbi.nlm.nih.gov/compound/445049) · [Conformer · Prostaglandin H₂](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0006CA790000001B/SDF) · [PubChem · Prostaglandin E₂](https://pubchem.ncbi.nlm.nih.gov/compound/5280360) · [Conformer · Prostaglandin E₂](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0050926800000014/SDF) · [Naproxen demethylation](https://pubmed.ncbi.nlm.nih.gov/8825200/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · 6-O-Desmethylnaproxen](https://pubchem.ncbi.nlm.nih.gov/compound/13393711)

<a id="event-prednisone"></a>

##### 006 · Prednisone

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/pain/prednisone.json) · [Recording](data/recordings/medicines/pain/prednisone.json) · [Transport](data/transport/medicines/pain/prednisone.json)

- **Prednisone** · Pulse recording · 0–530 seconds · 297 samples · Plasma prednisone (µg/L)

**Molecular views** · [11β-hydroxysteroid dehydrogenase 1 (3PDJ)](https://www.rcsb.org/structure/3PDJ) · [Prednisolone at an ancestral receptor (6W9K)](https://www.rcsb.org/structure/6W9K)

**Deposited components** · NADP (oxidized) · Prednisolone

**Reference structures for concentration samples** · Prednisone

Research injection scenario only. No inflammation signal or oral treatment outcome.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Prednisone.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [11β-hydroxysteroid dehydrogenase 1](https://pubmed.ncbi.nlm.nih.gov/17200165/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [NADP (oxidized) · NAP](https://www.rcsb.org/ligand/NAP) · [PubChem · Prednisone](https://pubchem.ncbi.nlm.nih.gov/compound/5865) · [PubChem · Prednisolone](https://pubchem.ncbi.nlm.nih.gov/compound/5755)

#### Diabetes and metabolism

<a id="event-metformin"></a>

##### 007 · Metformin

Exposure and tissue context · Oral · [Definition](data/events/medicines/diabetes/metformin.json) · [Recording](data/recordings/medicines/diabetes/metformin.json)

- **Metformin** · Fixed model run · 0–12 hours · 49 samples · Plasma concentration (µg/mL)

**Molecular views** · [OCT1 open towards the cell (8SC4)](https://www.rcsb.org/structure/8SC4) · [Metformin secretion (9R1F)](https://www.rcsb.org/structure/9R1F) · [Metformin · human OCT1 transporter (8JTS)](https://www.rcsb.org/structure/8JTS)

**Deposited components** · Metformin

**Reference structures for concentration samples** · Metformin

Tissue distribution and glucose response come from separate implementations. Validate any link.

[Paper 1](https://doi.org/10.1371/journal.pone.0249594) · [Model 1](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Zake_2021_metformin_human_pbpk.R) · [Paper 2](https://doi.org/10.1111/j.1365-2125.2012.04260.x) · [Model 2](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Chae_2012_metformin.R) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Metformin-Model/blob/master/Metformin-Model.json) · [UniProt · O15245](https://www.uniprot.org/uniprotkb/O15245) · [PubChem · Metformin](https://pubchem.ncbi.nlm.nih.gov/compound/4091) · [Metformin secretion](https://pmc.ncbi.nlm.nih.gov/articles/pmid/19483665/) · [UniProt · Q96FL8](https://www.uniprot.org/uniprotkb/Q96FL8)

<a id="event-regular-human-insulin"></a>

##### 008 · Regular human insulin

Exposure and tissue context · Subcutaneous · [Definition](data/events/medicines/diabetes/insulin.json) · [Recording](data/recordings/medicines/diabetes/insulin.json)

- **Regular human insulin · clamp** · Fixed model run · 0–10 hours · 121 samples · Insulin (mU/L), Glucose infusion rate (mg/kg/min)

**Also accepts** · human insulin, insulin

**Molecular views** · [GLUT4 in muscle (7WSM)](https://www.rcsb.org/structure/7WSM) · [Muscle hexokinase (2NZT)](https://www.rcsb.org/structure/2NZT) · [Insulin · human insulin receptor ectodomain (6SOF)](https://www.rcsb.org/structure/6SOF)

**Deposited components** · Insulin · α-D-Glucose

**Reference structures for concentration samples** · Human insulin (activity equivalent)

A clamp holds glucose near a target during research. An ordinary meal needs a separate model.

[Glucose model](https://github.com/Open-Systems-Pharmacology/Glucose-Insulin-Model) · [Paper](https://doi.org/10.1002/psp4.12189) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Ruppel_2017_insulin.R) · [GLUT4 in muscle](https://pmc.ncbi.nlm.nih.gov/articles/PMC8977147/) · [UniProt · P14672](https://www.uniprot.org/uniprotkb/P14672) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427) · [Human insulin · Activity units](https://pmc.ncbi.nlm.nih.gov/articles/PMC6501531/)

<a id="event-acarbose"></a>

##### 009 · Acarbose

Exposure and tissue context · Oral · [Definition](data/events/medicines/diabetes/acarbose.json) · [Recording](data/recordings/medicines/diabetes/acarbose.json)

- **Rice challenge · placebo and swallowed acarbose** · Figure estimate · 0–120 minutes · 5 samples · Blood glucose change (mg/dL)

**Molecular views** · [Acarbose in the brush border (2QMJ)](https://www.rcsb.org/structure/2QMJ) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Acarbose-derived oligosaccharide · human pancreatic α-amylase (1B2Y)](https://www.rcsb.org/structure/1B2Y)

**Deposited components** · Acarbose-derived oligosaccharide · α-Acarbose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The findings apply to the rice protocol. Other meals require independent evidence.

[Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC13742775/) · [Acarbose in the brush border](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689)

<a id="event-dapagliflozin"></a>

##### 010 · Dapagliflozin

Drug delivery and response · Oral · [Definition](data/events/medicines/diabetes/dapagliflozin.json) · [Recording](data/recordings/medicines/diabetes/dapagliflozin.json) · [Transport](data/transport/medicines/diabetes/dapagliflozin.json)

- **Dapagliflozin** · Fixed model run · 0–28800 seconds · 481 samples · Drug in venous plasma (µmol/L), Glucose passed into urine (mmol)

**Molecular views** · [Dapagliflozin glucuronidation (prediction)](https://alphafold.ebi.ac.uk/entry/O60656) · [Transport pocket closed (9KKQ)](https://www.rcsb.org/structure/9KKQ) · [Transport pocket facing inward (9KMN)](https://www.rcsb.org/structure/9KMN) · [Dapagliflozin · SGLT2 (8HEZ)](https://www.rcsb.org/structure/8HEZ)

**Deposited components** · Dapagliflozin · Fluorinated glucose analogue

**Reference structures for concentration samples** · Dapagliflozin, Dapagliflozin 3-O-glucuronide

The urine trace shows a cumulative amount. Blood glucose and urinary concentration are separate quantities.

[Physiome](https://journal.physiomeproject.org/articles/S000034) · [Archive](https://zenodo.org/records/23618447) · [Model XML](https://github.com/matthiaskoenig/dapagliflozin-model/blob/0.10.0/models/dapagliflozin_body_flat.xml) · [Dapagliflozin glucuronidation](https://pubmed.ncbi.nlm.nih.gov/24105299/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Dapagliflozin](https://pubchem.ncbi.nlm.nih.gov/compound/9887712) · [PubChem · Dapagliflozin 3-O-glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/91617971) · [Transport pocket closed](https://www.nature.com/articles/s41467-025-62421-6) · [UniProt · P31639](https://www.uniprot.org/uniprotkb/P31639) · [Fluorinated glucose analogue · A1EFW](https://www.rcsb.org/ligand/A1EFW) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689)

<a id="event-empagliflozin"></a>

##### 011 · Empagliflozin

Exposure and tissue context · Oral · [Definition](data/events/medicines/diabetes/empagliflozin.json) · [Recording](data/recordings/medicines/diabetes/empagliflozin.json)

- **Empagliflozin** · Fixed model run · 0–24 hours · 97 samples · Plasma concentration (nmol/L)

**Molecular views** · [Transport pocket closed (9KKQ)](https://www.rcsb.org/structure/9KKQ) · [Transport pocket facing inward (9KMN)](https://www.rcsb.org/structure/9KMN) · [Empagliflozin · human sodium-glucose cotransporter SGLT2 (7VSI)](https://www.rcsb.org/structure/7VSI)

**Deposited components** · Empagliflozin · Fluorinated glucose analogue

**Reference structures for concentration samples** · Empagliflozin

The selected model covers exposure. Do not substitute a different kidney drug’s results.

[Paper](https://doi.org/10.1007/s13300-016-0174-y) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Baron_2016_empagliflozin.R) · [Transport pocket closed](https://www.nature.com/articles/s41467-025-62421-6) · [UniProt · P31639](https://www.uniprot.org/uniprotkb/P31639) · [Fluorinated glucose analogue · A1EFW](https://www.rcsb.org/ligand/A1EFW) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [PubChem · Empagliflozin](https://pubchem.ncbi.nlm.nih.gov/compound/11949646)

<a id="event-glimepiride"></a>

##### 012 · Glimepiride

Drug delivery and response · Oral · [Definition](data/events/medicines/diabetes/glimepiride.json) · [Recording](data/recordings/medicines/diabetes/glimepiride.json) · [Transport](data/transport/medicines/diabetes/glimepiride.json)

- **Glimepiride** · Fixed model run · 0–28800 seconds · 481 samples · Parent drug in plasma (µmol/L), Metabolite M1 in plasma (µmol/L), Metabolite M2 in plasma (µmol/L)

**Molecular views** · [Glimepiride oxidation (5W0C)](https://www.rcsb.org/structure/5W0C) · [ATP-sensitive potassium channel (5YKF)](https://www.rcsb.org/structure/5YKF) · [ATP-sensitive potassium pore (6C3O)](https://www.rcsb.org/structure/6C3O)

**Deposited components** · Heme · ATP

**Reference structures for concentration samples** · Glimepiride, Hydroxyglimepiride, Carboxyglimepiride

The model output covers drug disposition only. No glucose response is shown.

[Physiome](https://journal.physiomeproject.org/articles/S000033) · [Study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12540372/) · [Model XML](https://github.com/matthiaskoenig/glimepiride-model/blob/0.6.2/models/glimepiride_body_flat.xml) · [Glimepiride oxidation](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=8b309577-5461-43eb-bb0b-0a5293ee9392&type=display) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Glimepiride](https://pubchem.ncbi.nlm.nih.gov/compound/3476) · [PubChem · Hydroxyglimepiride](https://pubchem.ncbi.nlm.nih.gov/compound/130939) · [PubChem · Carboxyglimepiride](https://pubchem.ncbi.nlm.nih.gov/compound/10075365) · [ATP-sensitive potassium channel](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=744a5cca-7863-491a-b43a-1b649791702c) · [UniProt · Q61743](https://www.uniprot.org/uniprotkb/Q61743) · [ATP-sensitive potassium pore](https://pubmed.ncbi.nlm.nih.gov/24134160/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

<a id="event-glibenclamide"></a>

##### 013 · Glibenclamide

Exposure and tissue context · Oral · [Definition](data/events/medicines/diabetes/glibenclamide.json) · [Recording](data/recordings/medicines/diabetes/glibenclamide.json)

- **Glibenclamide · study day** · Fixed model run · 0–8 hours · 97 samples · Blood glucose (mmol/L)

**Also accepts** · glyburide

**Molecular views** · [Glucose phosphorylation (3FGU)](https://www.rcsb.org/structure/3FGU) · [Beta cell potassium gate (6C3O)](https://www.rcsb.org/structure/6C3O) · [Glibenclamide · hamster SUR1 subunit of a pancreatic potassium channel (5YKF)](https://www.rcsb.org/structure/5YKF)

**Deposited components** · Glibenclamide · β-D-Glucose · ATP

**Reference structures for concentration samples** · β-D-Glucose

Fixed study population with type 2 diabetes. No personalized response.

[Paper](https://doi.org/10.2147/CPAA.S102674) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Rambiritch_2016_glibenclamide_dose_glucoseprofile.R) · [Glucose phosphorylation](https://pubmed.ncbi.nlm.nih.gov/17956314/) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427) · [Beta cell potassium gate](https://pubmed.ncbi.nlm.nih.gov/15041461/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [PubChem · Glibenclamide](https://pubchem.ncbi.nlm.nih.gov/compound/3488) · [UniProt · A0A1U7R319](https://www.uniprot.org/uniprotkb/A0A1U7R319)

<a id="event-liraglutide"></a>

##### 014 · Liraglutide

Exposure and tissue context · Subcutaneous · [Definition](data/events/medicines/diabetes/liraglutide.json) · [Recording](data/recordings/medicines/diabetes/liraglutide.json)

- **Liraglutide** · Fixed model run · 0–24 hours · 97 samples · Total liraglutide (mg/L)

Exposure only. The glucose, insulin and glucagon meal interaction requires matched baseline and meal inputs.

**Molecular views** · [GLP-1 receptor (7KI0)](https://www.rcsb.org/structure/7KI0) · [Cyclic AMP signaling (5KJX)](https://www.rcsb.org/structure/5KJX)

**Deposited components** · Cyclic AMP

**Reference structures for concentration samples** · Liraglutide

Reproduce the specific meal and hormone model before showing this interaction.

[Paper](https://doi.org/10.1002/psp4.12752) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Bosch_2022_liraglutide_qsp.R) · [GLP-1 receptor](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=0450d8a2-a88e-4849-9788-ed4f5246f223&type=display) · [UniProt · P43220](https://www.uniprot.org/uniprotkb/P43220) · [Liraglutide · 9Z2G](https://www.rcsb.org/structure/9Z2G) · [Cyclic AMP signaling](https://pmc.ncbi.nlm.nih.gov/articles/PMC3556522/) · [PubChem · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/compound/6076) · [Conformer · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000017BC00000007/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

<a id="event-semaglutide"></a>

##### 015 · Semaglutide

Exposure and tissue context · Subcutaneous · [Definition](data/events/medicines/diabetes/semaglutide.json) · [Recording](data/recordings/medicines/diabetes/semaglutide.json)

- **Semaglutide** · Fixed model run · 0–168 hours · 169 samples · Plasma concentration (nmol/L)

Weekly exposure only. Hjerpsted meal curves are separate, noncommercial study material.

**Molecular views** · [Cyclic AMP signaling (5KJX)](https://www.rcsb.org/structure/5KJX) · [Semaglutide (resolved segment) · human GLP-1 receptor (7KI0)](https://www.rcsb.org/structure/7KI0)

**Deposited components** · Semaglutide (resolved segment) · Cyclic AMP

**Reference structures for concentration samples** · Semaglutide

The meal study followed 12 weeks of treatment. It cannot show instant weight loss or a first-injection meal response.

[Meal study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5836914/) · [Paper](https://doi.org/10.1007/s13300-018-0458-5) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/CarlssonPetri_2018_semaglutide.R) · [Cyclic AMP signaling](https://pmc.ncbi.nlm.nih.gov/articles/PMC3556522/) · [PubChem · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/compound/6076) · [Conformer · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000017BC00000007/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [Terminal template · 9Z2G](https://www.rcsb.org/structure/9Z2G) · [Semaglutide · Composition](https://cdn.who.int/media/docs/default-source/international-nonproprietary-names-%28inn%29/pl101.pdf#page=36) · [Semaglutide · Chemical structure](https://pubchem.ncbi.nlm.nih.gov/compound/155557169) · [UniProt · P43220](https://www.uniprot.org/uniprotkb/P43220)

<a id="event-tirzepatide"></a>

##### 016 · Tirzepatide

Exposure and tissue context · Subcutaneous · [Definition](data/events/medicines/diabetes/tirzepatide.json) · [Recording](data/recordings/medicines/diabetes/tirzepatide.json)

- **Tirzepatide · fixed weekly model** · Fixed model run · 0–12096 hours · 4033 samples · Fat mass (kg), Fat-free mass (kg), Plasma concentration (ng/mL)

Exposure is computed internally. The fixed weekly scenario does not reproduce trial escalation.

**Molecular views** · [GIP receptor activation (7RBT)](https://www.rcsb.org/structure/7RBT) · [Cyclic AMP signaling (5KJX)](https://www.rcsb.org/structure/5KJX) · [Tirzepatide (resolved segment) · human GLP-1 receptor (7FIM)](https://www.rcsb.org/structure/7FIM)

**Deposited components** · Tirzepatide (resolved segment) · Tirzepatide residues 1–10 · Cyclic AMP

**Reference structures for concentration samples** · Tirzepatide

The body composition model needs an exposure input. Use a long study clock.

[Paper](https://doi.org/10.1002/cpt.3750) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Chigutsa_2025_tirzepatide.R) · [UniProt · P48546](https://www.uniprot.org/uniprotkb/P48546) · [Terminal template · 1JRJ](https://www.rcsb.org/structure/1JRJ) · [Tirzepatide · Composition](https://www.ema.europa.eu/en/documents/assessment-report/mounjaro-epar-public-assessment-report_en.pdf#page=12) · [Tirzepatide · Chemical structure](https://pubchem.ncbi.nlm.nih.gov/compound/166567236) · [Cyclic AMP signaling](https://pmc.ncbi.nlm.nih.gov/articles/PMC3556522/) · [PubChem · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/compound/6076) · [Conformer · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000017BC00000007/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [UniProt · P43220](https://www.uniprot.org/uniprotkb/P43220)

#### Heart and blood pressure

<a id="event-losartan"></a>

##### 017 · Losartan

Drug delivery and response · Oral · [Definition](data/events/medicines/heart/losartan.json) · [Recording](data/recordings/medicines/heart/losartan.json) · [Transport](data/transport/medicines/heart/losartan.json)

- **Losartan** · Fixed model run · 0–28800 seconds · 481 samples · Active metabolite E3174 (µmol/L), Systolic pressure (mmHg), Diastolic pressure (mmHg)

**Molecular views** · [Losartan oxidation (5XXI)](https://www.rcsb.org/structure/5XXI) · [Losartan · AT₁ receptor (9ZXC)](https://www.rcsb.org/structure/9ZXC)

**Deposited components** · Losartan

**Reference structures for concentration samples** · Losartan, E3174

One virtual reference. Personal blood pressure responses can differ.

[Physiome](https://journal.physiomeproject.org/articles/S000035) · [Study](https://doi.org/10.3390/pharmaceutics18020262) · [Model XML](https://github.com/matthiaskoenig/losartan-model/blob/0.8.0/models/losartan_body_flat.xml) · [Losartan oxidation](https://pubmed.ncbi.nlm.nih.gov/7736913/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Losartan](https://pubchem.ncbi.nlm.nih.gov/compound/3961) · [Conformer · Losartan](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/00000F7900000015/SDF) · [PubChem · E3179](https://pubchem.ncbi.nlm.nih.gov/compound/9802264) · [PubChem · E3174](https://pubchem.ncbi.nlm.nih.gov/compound/108185) · [UniProt · P30556](https://www.uniprot.org/uniprotkb/P30556)

<a id="event-amlodipine"></a>

##### 018 · Amlodipine

Exposure and tissue context · Oral · [Definition](data/events/medicines/heart/amlodipine.json) · [Recording](data/recordings/medicines/heart/amlodipine.json)

- **Amlodipine** · Fixed model run · 0–24 hours · 97 samples · Plasma concentration (ng/mL)

**Molecular views** · [Amlodipine oxidation (1TQN)](https://www.rcsb.org/structure/1TQN) · [Arterial calcium channel (8WE8)](https://www.rcsb.org/structure/8WE8) · [Amlodipine · rabbit CaV1.1 channel (7JPX)](https://www.rcsb.org/structure/7JPX)

**Deposited components** · Amlodipine · Heme · S-amlodipine

**Reference structures for concentration samples** · S-amlodipine

This component comes from combination studies. Avoid assigning the full blood pressure response to one drug.

[Paper](https://doi.org/10.1002/cpdd.17) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Song_2013_amlodipine.R) · [Amlodipine oxidation](https://pubmed.ncbi.nlm.nih.gov/24301608) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · S-amlodipine](https://pubchem.ncbi.nlm.nih.gov/compound/9822750) · [Conformer · S-amlodipine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0095E21E00000017/SDF) · [PubChem · Dehydroamlodipine](https://pubchem.ncbi.nlm.nih.gov/compound/14271877) · [Conformer · Dehydroamlodipine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/00D9C58500000028/SDF) · [UniProt · Q13936](https://www.uniprot.org/uniprotkb/Q13936) · [Calcium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/11456545/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Calcium ion · CA](https://www.rcsb.org/ligand/CA) · [UniProt · P07293](https://www.uniprot.org/uniprotkb/P07293)

<a id="event-lisinopril"></a>

##### 019 · Lisinopril

Exposure and tissue context · Oral · [Definition](data/events/medicines/heart/lisinopril.json) · [Recording](data/recordings/medicines/heart/lisinopril.json)

- **Lisinopril** · Fixed model run · 0–12 hours · 49 samples · Plasma concentration (ng/mL)

**Molecular views** · [Angiotensin cleavage (4APH)](https://www.rcsb.org/structure/4APH) · [Lisinopril · human angiotensin-converting enzyme (1O86)](https://www.rcsb.org/structure/1O86)

**Deposited components** · Lisinopril · Angiotensin II residues 1–6

**Reference structures for concentration samples** · Lisinopril

Use only the studied hypertension cohorts. A first tablet is a different scenario.

[Paper](https://doi.org/10.1111/j.1365-2125.1989.tb05335.x) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Thomson_1989_lisinopril.R) · [Angiotensin cleavage](https://pmc.ncbi.nlm.nih.gov/articles/PMC7102827/) · [Angiotensin II · 6I3F](https://www.rcsb.org/structure/6I3F) · [PubChem · Lisinopril](https://pubchem.ncbi.nlm.nih.gov/compound/5362119)

<a id="event-enalapril"></a>

##### 020 · Enalapril

Exposure and tissue context · Oral tablet · [Definition](data/events/medicines/heart/enalapril.json) · [Recording](data/recordings/medicines/heart/enalapril.json)

- **Enalapril and enalaprilat** · Fixed model run · 0–24 hours · 241 samples · Enalapril (µg/L), Enalaprilat (µg/L)

**Molecular views** · [Enalapril activation (5A7F)](https://www.rcsb.org/structure/5A7F) · [Angiotensin cleavage (4APH)](https://www.rcsb.org/structure/4APH) · [Enalaprilat · N-domain of human angiotensin-converting enzyme (9QAV)](https://www.rcsb.org/structure/9QAV)

**Deposited components** · Enalaprilat · Angiotensin II residues 1–6

**Reference structures for concentration samples** · Enalapril, Enalaprilat

No blood pressure curve from this model alone.

[Paper](https://doi.org/10.3389/fped.2019.00281) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Faisal_2019_enalapril_reference.R) · [Enalapril activation](https://pubmed.ncbi.nlm.nih.gov/26076923/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Enalapril](https://pubchem.ncbi.nlm.nih.gov/compound/5388962) · [PubChem · Enalaprilat](https://pubchem.ncbi.nlm.nih.gov/compound/5462501) · [Angiotensin cleavage](https://pmc.ncbi.nlm.nih.gov/articles/PMC7102827/) · [Angiotensin II · 6I3F](https://www.rcsb.org/structure/6I3F)

<a id="event-metoprolol"></a>

##### 021 · Metoprolol

Exposure and tissue context · Oral, immediate-release tartrate · [Definition](data/events/medicines/heart/metoprolol.json) · [Recording](data/recordings/medicines/heart/metoprolol.json)

- **Metoprolol** · Fixed model run · 0–12 hours · 49 samples · Plasma concentration (ng/mL)

**Molecular views** · [Metoprolol demethylation (3QM4)](https://www.rcsb.org/structure/3QM4) · [Norepinephrine at a cardiac receptor (7BU6) · Cardiac β1 receptor (7BU6)](https://www.rcsb.org/structure/7BU6)

**Deposited components** · Heme · Norepinephrine

**Reference structures for concentration samples** · Metoprolol

Older adults in the source study. Heart rate requires separate data.

[Paper](https://doi.org/10.1111/cts.70677) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Chai_2026_metoprolol.R) · [Metoprolol demethylation](https://pmc.ncbi.nlm.nih.gov/articles/PMC6066528/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Metoprolol](https://pubchem.ncbi.nlm.nih.gov/compound/4171) · [PubChem · O-Demethylmetoprolol](https://pubchem.ncbi.nlm.nih.gov/compound/162181) · [UniProt · P08588](https://www.uniprot.org/uniprotkb/P08588) · [PubChem · Norepinephrine](https://pubchem.ncbi.nlm.nih.gov/compound/439260) · [Cardiac β1 receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=b5f4fed2-369c-4808-a682-8a5b8cfdbb4f)

<a id="event-digoxin"></a>

##### 022 · Digoxin

Exposure and tissue context · Oral · [Definition](data/events/medicines/heart/digoxin.json) · [Recording](data/recordings/medicines/heart/digoxin.json)

- **Digoxin** · Fixed model run · 0–24 hours · 1441 samples · Venous plasma (ng/mL), Arterial blood (ng/mL), Portal blood (ng/mL), Stomach contents (µg), Duodenum contents (µg), Jejunum contents (µg), Ileum contents (µg), Large bowel contents (µg), Gut walls (µg), Liver (µg), Kidneys (µg), Lungs (µg), Heart (µg), Brain (µg), Muscle (µg), Skin (µg), Adipose (µg), Spleen (µg), Other tissues (µg), Renal loss (µg), Hepatic loss (µg), Unabsorbed loss (µg), Gastrointestinal venous digoxin (ng/mL), Splenic venous digoxin (ng/mL), Hepatic venous digoxin (ng/mL), Cerebral venous digoxin (ng/mL), Renal venous digoxin (ng/mL), Coronary sinus digoxin (ng/mL), Pulmonary venous digoxin (ng/mL)

**Molecular views** · [Sodium in the pump (7E21)](https://www.rcsb.org/structure/7E21) · [Potassium in the pump (7E20)](https://www.rcsb.org/structure/7E20) · [Cardiac calcium exchange (8SGT)](https://www.rcsb.org/structure/8SGT) · [Digoxin · porcine sodium-potassium pump (4RET)](https://www.rcsb.org/structure/4RET)

**Deposited components** · Digoxin · Three sodium ions · Two potassium ions · Four calcium ions

**Reference structures for concentration samples** · Digoxin

These are model estimates. Intracellular pump binding, heart rate and individual treatment response are outside this run.

[Playback reference](https://doi.org/10.3390/pharmaceutics17111394) · [digoxin pbpk model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Gu_2025_digoxin_pbpk.R) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Digoxin-Model/blob/master/Digoxin-Model.json) · [UniProt · P05023](https://www.uniprot.org/uniprotkb/P05023) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [Potassium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/35895329/) · [Potassium ion · K](https://www.rcsb.org/ligand/K) · [Cardiac calcium exchange](https://pmc.ncbi.nlm.nih.gov/articles/PMC12710698/) · [UniProt · P32418](https://www.uniprot.org/uniprotkb/P32418) · [Calcium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/11456545/) · [Calcium ion · CA](https://www.rcsb.org/ligand/CA) · [Digoxin · DGX](https://www.rcsb.org/ligand/DGX) · [UniProt · P05024](https://www.uniprot.org/uniprotkb/P05024)

#### Diuretics

<a id="event-furosemide"></a>

##### 023 · Furosemide

Drug delivery and response · Intravenous injection · [Definition](data/events/medicines/diuretics/furosemide.json) · [Recording](data/recordings/medicines/diuretics/furosemide.json) · [Transport](data/transport/medicines/diuretics/furosemide.json)

- **Furosemide** · Archived simulation · 0–1830 seconds · 611 samples · Urine production (mL/min), Sodium excretion rate (g/day)

**Molecular views** · [Sodium–potassium–chloride cotransporter (prediction)](https://alphafold.ebi.ac.uk/entry/Q13621) · [Furosemide on a related transporter (9C0E)](https://www.rcsb.org/structure/9C0E)

**Deposited components** · Furosemide

**Reference structures for concentration samples** · Furosemide, Sodium ion

An injection recording with a reference patient. Keep it separate from a tablet.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Furosemide.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Sodium–potassium–chloride cotransporter](https://pubmed.ncbi.nlm.nih.gov/33356004/) · [UniProt · Q13621](https://www.uniprot.org/uniprotkb/Q13621) · [PubChem · Furosemide](https://pubchem.ncbi.nlm.nih.gov/compound/3440) · [Furosemide on a related transporter](https://pmc.ncbi.nlm.nih.gov/articles/PMC11876703/) · [UniProt · P55011](https://www.uniprot.org/uniprotkb/P55011) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA)

<a id="event-hydrochlorothiazide"></a>

##### 024 · Hydrochlorothiazide

Exposure and tissue context · Oral · [Definition](data/events/medicines/diuretics/hydrochlorothiazide.json) · [Recording](data/recordings/medicines/diuretics/hydrochlorothiazide.json)

- **Hydrochlorothiazide** · Fixed model run · 0–24 hours · 97 samples · Plasma concentration (ng/mL)

**Molecular views** · [Salt recovery in the distal tubule (7Y6I)](https://www.rcsb.org/structure/7Y6I) · [Hydrochlorothiazide · human sodium-chloride cotransporter S344E (9BWT)](https://www.rcsb.org/structure/9BWT)

**Deposited components** · Hydrochlorothiazide · Sodium and chloride ions

**Reference structures for concentration samples** · Hydrochlorothiazide

The exposure model comes from combination studies. No direct urine volume estimate.

[Paper](https://doi.org/10.1002/cpdd.17) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Song_2013_hydrochlorothiazide.R) · [Salt recovery in the distal tubule](https://pmc.ncbi.nlm.nih.gov/articles/PMC9645730/) · [UniProt · P55017](https://www.uniprot.org/uniprotkb/P55017) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [PubChem · Hydrochlorothiazide](https://pubchem.ncbi.nlm.nih.gov/compound/3639) · [UniProt · J3QSS1](https://www.uniprot.org/uniprotkb/J3QSS1)

<a id="event-spironolactone"></a>

##### 025 · Spironolactone

Exposure and tissue context · Oral · [Definition](data/events/medicines/diuretics/spironolactone.json) · [Recording](data/recordings/medicines/diuretics/spironolactone.json)

- **Spironolactone** · Fixed model run · 0–24 hours · 721 samples · Spironolactone (ng/mL), Canrenone (ng/mL), Modeled receptor inhibition (%), Absorption depot (mg), Peripheral canrenone (mg equivalent), Other removal (mg equivalent), Canrenone removal (mg equivalent)

**Molecular views** · [Sulfur-retaining pathway (prediction)](https://alphafold.ebi.ac.uk/entry/Q6UX53) · [Circulating parent and canrenone (1AO6)](https://www.rcsb.org/structure/1AO6) · [Spironolactone · engineered human mineralocorticoid receptor C808S/S810L (3VHU)](https://www.rcsb.org/structure/3VHU)

**Deposited components** · Spironolactone

**Reference structures for concentration samples** · Spironolactone, Canrenone

This isolated subsystem does not estimate potassium, kidney function or urine output.

[Sulfur-containing and sulfur-free metabolites](https://pmc.ncbi.nlm.nih.gov/articles/PMC5488394/) · [Playback reference](https://doi.org/10.3390/ph17081041) · [spironolactone qsp model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Meid_2024_spironolactone_qsp.R) · [Sulfur-retaining pathway](https://pmc.ncbi.nlm.nih.gov/articles/PMC7921093/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Spironolactone](https://pubchem.ncbi.nlm.nih.gov/compound/5833) · [PubChem · 7α-Thiospironolactone](https://pubchem.ncbi.nlm.nih.gov/compound/119472) · [PubChem · 7α-Thiomethylspironolactone](https://pubchem.ncbi.nlm.nih.gov/compound/162325) · [Circulating parent and canrenone](https://pubmed.ncbi.nlm.nih.gov/9144743/) · [PubChem · Canrenone](https://pubchem.ncbi.nlm.nih.gov/compound/13789)

#### Cholesterol

<a id="event-atorvastatin"></a>

##### 026 · Atorvastatin

Exposure and tissue context · Oral, repeated study schedule · [Definition](data/events/medicines/cholesterol/atorvastatin.json) · [Recording](data/recordings/medicines/cholesterol/atorvastatin.json)

- **Atorvastatin · 28 days** · Fixed model run · 0–672 hours · 29 samples · LDL cholesterol (mg/dL)

**Molecular views** · [Mevalonate formation (1DQ9)](https://www.rcsb.org/structure/1DQ9) · [Atorvastatin · human HMG-CoA reductase (8PKN)](https://www.rcsb.org/structure/8PKN)

**Deposited components** · Atorvastatin · HMG-CoA

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The response model has no anatomical plaque removal signal.

[Paper](https://doi.org/10.1111/bcp.12405) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Kakara_2014_atorvastatin.R) · [ApoB100 · human LDL](https://www.rcsb.org/structure/9EA7) · [LDL composition](https://www.ncbi.nlm.nih.gov/books/NBK305896/) · [Mevalonate formation](https://pmc.ncbi.nlm.nih.gov/articles/PMC545772/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [HMG-CoA · HMG](https://www.rcsb.org/ligand/HMG) · [PubChem · R-mevalonate](https://pubchem.ncbi.nlm.nih.gov/compound/5288798) · [PubChem · Atorvastatin](https://pubchem.ncbi.nlm.nih.gov/compound/60823)

<a id="event-simvastatin"></a>

##### 027 · Simvastatin

Exposure and tissue context · Oral, repeated study schedule · [Definition](data/events/medicines/cholesterol/simvastatin.json) · [Recording](data/recordings/medicines/cholesterol/simvastatin.json)

- **Simvastatin · first day** · Fixed model run · 0–24 hours · 97 samples · Simvastatin (ng/mL), Simvastatin acid (ng/mL)
- **Simvastatin · two weeks** · Fixed model run · 0–336 hours · 57 samples · Circulating LDL (nmol/L)

**Molecular views** · [Lactone ring opening (prediction)](https://alphafold.ebi.ac.uk/entry/Q15166) · [Mevalonate formation (1DQ9)](https://www.rcsb.org/structure/1DQ9) · [Simvastatin acid · human HMG-CoA reductase (1HW9)](https://www.rcsb.org/structure/1HW9)

**Deposited components** · Simvastatin acid · HMG-CoA

**Reference structures for concentration samples** · Simvastatin, Simvastatin acid

Use separate clocks for exposure and response.

[Paper](https://doi.org/10.3389/fphar.2017.00635) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/PichardoAlmarza_2017_simvastatin_qsp.R) · [ApoB100 · human LDL](https://www.rcsb.org/structure/9EA7) · [LDL composition](https://www.ncbi.nlm.nih.gov/books/NBK305896/) · [Lactone ring opening](https://pmc.ncbi.nlm.nih.gov/articles/PMC3270057/) · [PubChem · Simvastatin](https://pubchem.ncbi.nlm.nih.gov/compound/54454) · [Conformer · Simvastatin](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000D4B600000030/SDF) · [PubChem · Simvastatin acid](https://pubchem.ncbi.nlm.nih.gov/compound/64718) · [Conformer · Simvastatin acid](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000FCCE00000018/SDF) · [Mevalonate formation](https://pmc.ncbi.nlm.nih.gov/articles/PMC545772/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [HMG-CoA · HMG](https://www.rcsb.org/ligand/HMG) · [PubChem · R-mevalonate](https://pubchem.ncbi.nlm.nih.gov/compound/5288798)

#### Blood clotting

<a id="event-warfarin"></a>

##### 028 · Warfarin

Exposure and tissue context · Oral · [Definition](data/events/medicines/clotting/warfarin.json) · [Recording](data/recordings/medicines/clotting/warfarin.json)

- **S-warfarin · delayed response** · Fixed model run · 0–168 hours · 169 samples · S-warfarin (mg/L), Change in INR (ratio change)

**Molecular views** · [Warfarin hydroxylation (1OG5)](https://www.rcsb.org/structure/1OG5) · [S-warfarin · human vitamin K epoxide reductase (6WV3)](https://www.rcsb.org/structure/6WV3)

**Deposited components** · S-warfarin

**Reference structures for concentration samples** · S-warfarin

The model tracks the S form and INR. No personal bleeding risk or dosing tool.

[Paper](https://doi.org/10.1038/sj.clpt.6100084) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Hamberg_2007_warfarin_s.R) · [Warfarin hydroxylation](https://pubmed.ncbi.nlm.nih.gov/19408964/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · S-warfarin](https://pubchem.ncbi.nlm.nih.gov/compound/54688261) · [PubChem · S-7-hydroxywarfarin](https://pubchem.ncbi.nlm.nih.gov/compound/54692246) · [UniProt · Q9BQB6](https://www.uniprot.org/uniprotkb/Q9BQB6)

<a id="event-clopidogrel"></a>

##### 029 · Clopidogrel

Exposure and tissue context · Oral · [Definition](data/events/medicines/clotting/clopidogrel.json) · [Recording](data/recordings/medicines/clotting/clopidogrel.json)

- **Clopidogrel and H4** · Fixed model run · 0–4 hours · 49 samples · Clopidogrel (ng/mL), H4 (ng/mL)

**Molecular views** · [Clopidogrel bioactivation (4GQS)](https://www.rcsb.org/structure/4GQS) · [ADP signaling on platelets (4PXZ)](https://www.rcsb.org/structure/4PXZ) · [Platelet P2Y12 receptor (4NTJ)](https://www.rcsb.org/structure/4NTJ)

**Deposited components** · Heme · 2-Methylthio-ADP

**Reference structures for concentration samples** · Clopidogrel, Clopidogrel thiol metabolite H4

An active metabolite curve cannot establish an individual’s platelet response.

[Paper](https://doi.org/10.1007/s00228-017-2334-z) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Danielak_2017_clopidogrel.R) · [Clopidogrel bioactivation](https://pubmed.ncbi.nlm.nih.gov/26220948/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Clopidogrel](https://pubchem.ncbi.nlm.nih.gov/compound/60606) · [Conformer · Clopidogrel](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000ECBE00000005/SDF) · [PubChem · 2-Oxoclopidogrel](https://pubchem.ncbi.nlm.nih.gov/compound/56848893) · [Conformer · 2-Oxoclopidogrel](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/036371FD0000000A/SDF) · [PubChem · Clopidogrel thiol metabolite H4](https://pubchem.ncbi.nlm.nih.gov/compound/71712269) · [Conformer · Clopidogrel thiol metabolite H4](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/04463E0D00000017/SDF) · [UniProt · Q9H244](https://www.uniprot.org/uniprotkb/Q9H244) · [2-Methylthio-ADP · 6AD](https://www.rcsb.org/ligand/6AD) · [PubChem · ADP](https://pubchem.ncbi.nlm.nih.gov/compound/6022) · [Conformer · ADP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000178600000111/SDF) · [Platelet P2Y12 receptor](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=edae8df1-caf9-ff72-1304-5ae8b355f8e7&type=display)

#### Stomach acid

<a id="event-omeprazole"></a>

##### 030 · Omeprazole

Drug delivery and response · Oral, enteric-coated · [Definition](data/events/medicines/acid/omeprazole.json) · [Recording](data/recordings/medicines/acid/omeprazole.json) · [Transport](data/transport/medicines/acid/omeprazole.json)

- **Omeprazole** · Fixed model run · 0–28800 seconds · 481 samples · Active proton pumps (model units), Stomach acidity (pH)

**Molecular views** · [Omeprazole hydroxylation (4GQS)](https://www.rcsb.org/structure/4GQS) · [Gastric potassium exchange (6JXH)](https://www.rcsb.org/structure/6JXH) · [Gastric proton pump (6JXK)](https://www.rcsb.org/structure/6JXK)

**Deposited components** · Heme · Potassium ion

**Reference structures for concentration samples** · Omeprazole, 5-Hydroxyomeprazole

Acidity cannot tell us how much discomfort a person feels.

[Archive](https://zenodo.org/records/23622747) · [Project](https://github.com/matthiaskoenig/omeprazole-model) · [Model XML](https://github.com/matthiaskoenig/omeprazole-model/blob/0.9.0/models/omeprazole_body_flat.xml) · [Omeprazole hydroxylation](https://pubmed.ncbi.nlm.nih.gov/10901708/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Omeprazole](https://pubchem.ncbi.nlm.nih.gov/compound/4594) · [Conformer · Omeprazole](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000011F200000035/SDF) · [PubChem · 5-Hydroxyomeprazole](https://pubchem.ncbi.nlm.nih.gov/compound/119560) · [Conformer · 5-Hydroxyomeprazole](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0001D3080000002A/SDF) · [Gastric potassium exchange](https://pmc.ncbi.nlm.nih.gov/articles/PMC6706254/) · [UniProt · P19156](https://www.uniprot.org/uniprotkb/P19156) · [Potassium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/35895329/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Potassium ion · K](https://www.rcsb.org/ligand/K) · [Gastric proton pump](https://pmc.ncbi.nlm.nih.gov/articles/PMC1637016/)

<a id="event-famotidine"></a>

##### 031 · Famotidine

Exposure and tissue context · Oral · [Definition](data/events/medicines/acid/famotidine.json) · [Recording](data/recordings/medicines/acid/famotidine.json)

- **Famotidine · hourly gastric pH** · Figure estimate · 60–360 minutes · 6 samples · Previous hour · mean gastric pH (pH)
- **Famotidine · plasma · 40 mg** · Table mean · 0–16 hours · 18 samples · Plasma concentration (ng/mL)

**Molecular views** · [Histamine at the H₂ receptor (8POK)](https://www.rcsb.org/structure/8POK) · [Potassium in the gastric pump (6JXH)](https://www.rcsb.org/structure/6JXH) · [Famotidine · human histamine H₂ receptor (7UL3)](https://www.rcsb.org/structure/7UL3)

**Deposited components** · Famotidine · Histamine · Potassium ion

**Reference structures for concentration samples** · Famotidine

The plasma and gastric pH studies are independent. The published hourly summaries cannot reconstruct continuous readings.

[Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC6064815/) · [Plasma · Table 2, MEAN2](https://www.accessdata.fda.gov/drugsatfda_docs/anda/2001/75-311_Famotidine_Bioeqr.pdf#page=15) · [Histamine at the H₂ receptor](https://pmc.ncbi.nlm.nih.gov/articles/PMC7327232/) · [UniProt · P25021](https://www.uniprot.org/uniprotkb/P25021) · [Histamine · HSM](https://www.rcsb.org/ligand/HSM) · [Potassium in the gastric pump](https://pmc.ncbi.nlm.nih.gov/articles/PMC6706254/) · [UniProt · P19156](https://www.uniprot.org/uniprotkb/P19156) · [Potassium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/35895329/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Potassium ion · K](https://www.rcsb.org/ligand/K) · [PubChem · Famotidine](https://pubchem.ncbi.nlm.nih.gov/compound/5702160)

<a id="event-lansoprazole"></a>

##### 032 · Lansoprazole

Exposure and tissue context · Oral · [Definition](data/events/medicines/acid/lansoprazole.json) · [Recording](data/recordings/medicines/acid/lansoprazole.json)

- **Lansoprazole · hourly gastric pH** · Figure estimate · 60–360 minutes · 6 samples · Previous hour · mean gastric pH (pH)
- **Lansoprazole · plasma · 30 mg** · Table mean · 0–24 hours · 22 samples · Plasma concentration (ng/mL)

**Molecular views** · [Gastric potassium exchange (6JXH)](https://www.rcsb.org/structure/6JXH) · [Gastric proton pump (6JXK)](https://www.rcsb.org/structure/6JXK) · [Lansoprazole hydroxylation (4GQS)](https://www.rcsb.org/structure/4GQS)

**Deposited components** · Potassium ion · Heme

**Reference structures for concentration samples** · Lansoprazole

The plasma and gastric pH studies are independent. The published hourly summaries cannot reconstruct continuous readings.

[Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC6064815/) · [Plasma · Table 33, MEAN3](https://www.accessdata.fda.gov/drugsatfda_docs/anda/2010/078730Orig1s000.pdf#page=154) · [Dosage form](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c9a43df0-efab-4486-860f-92afdb258c8b) · [Gastric potassium exchange](https://pmc.ncbi.nlm.nih.gov/articles/PMC6706254/) · [UniProt · P19156](https://www.uniprot.org/uniprotkb/P19156) · [Potassium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/35895329/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Potassium ion · K](https://www.rcsb.org/ligand/K) · [Gastric proton pump](https://pmc.ncbi.nlm.nih.gov/articles/PMC1637016/) · [PubChem · Lansoprazole](https://pubchem.ncbi.nlm.nih.gov/compound/3883) · [Lansoprazole hydroxylation](https://pubmed.ncbi.nlm.nih.gov/15448955/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · 5-Hydroxylansoprazole](https://pubchem.ncbi.nlm.nih.gov/compound/9800271)

<a id="event-vonoprazan"></a>

##### 033 · Vonoprazan

Exposure and tissue context · Oral · [Definition](data/events/medicines/acid/vonoprazan.json) · [Recording](data/recordings/medicines/acid/vonoprazan.json)

- **Vonoprazan · hourly gastric pH** · Figure estimate · 60–360 minutes · 6 samples · Previous hour · mean gastric pH (pH)
- **Vonoprazan · plasma · 20 mg** · Figure estimate · 0–48 hours · 15 samples · Plasma concentration (ng/mL)

**Molecular views** · [Histamine at the H₂ receptor (8POK)](https://www.rcsb.org/structure/8POK) · [Potassium in the gastric pump (6JXH)](https://www.rcsb.org/structure/6JXH) · [Vonoprazan · porcine gastric proton pump (5YLU)](https://www.rcsb.org/structure/5YLU)

**Deposited components** · Vonoprazan · Histamine · Potassium ion

**Reference structures for concentration samples** · Vonoprazan

The plasma and gastric pH studies are independent. The published hourly summaries cannot reconstruct continuous readings.

[Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC6064815/) · [Plasma · Figure 1](https://doi.org/10.1002/cpdd.1009) · [Histamine at the H₂ receptor](https://pmc.ncbi.nlm.nih.gov/articles/PMC7327232/) · [UniProt · P25021](https://www.uniprot.org/uniprotkb/P25021) · [Histamine · HSM](https://www.rcsb.org/ligand/HSM) · [Potassium in the gastric pump](https://pmc.ncbi.nlm.nih.gov/articles/PMC6706254/) · [UniProt · P19156](https://www.uniprot.org/uniprotkb/P19156) · [Potassium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/35895329/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Potassium ion · K](https://www.rcsb.org/ligand/K) · [PubChem · Vonoprazan](https://pubchem.ncbi.nlm.nih.gov/compound/15981397)

#### Nausea

<a id="event-ondansetron"></a>

##### 034 · Ondansetron

Exposure and tissue context · Intravenous · [Definition](data/events/medicines/nausea/ondansetron.json) · [Recording](data/recordings/medicines/nausea/ondansetron.json)

- **Ondansetron** · Fixed model run · 0–12 hours · 241 samples · Plasma concentration (ng/mL)

**Molecular views** · [Resting serotonin channel (8AXD)](https://www.rcsb.org/structure/8AXD) · [Serotonin in the 5-HT₃ channel (6DG7)](https://www.rcsb.org/structure/6DG7) · [Ondansetron hydroxylation (1TQN)](https://www.rcsb.org/structure/1TQN) · [Ondansetron · murine 5-HT₃A receptor (6W1M)](https://www.rcsb.org/structure/6W1M)

**Deposited components** · Ondansetron · Serotonin · Heme

**Reference structures for concentration samples** · S-ondansetron

Use the adult subset. No nausea score.

[Paper](https://doi.org/10.1046/j.1365-2125.1998.00756.x) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/deAlwis_1998_ondansetron.R) · [UniProt · P46098](https://www.uniprot.org/uniprotkb/P46098) · [PubChem · Serotonin](https://pubchem.ncbi.nlm.nih.gov/compound/5202) · [UniProt · E9QLC0](https://www.uniprot.org/uniprotkb/E9QLC0) · [Ondansetron hydroxylation](https://pubmed.ncbi.nlm.nih.gov/8013282/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · S-ondansetron](https://pubchem.ncbi.nlm.nih.gov/compound/698135) · [Conformer · S-ondansetron](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000AA71700000004/SDF) · [PubChem · 8-Hydroxyondansetron](https://pubchem.ncbi.nlm.nih.gov/compound/19734439) · [Conformer · 8-Hydroxyondansetron](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/012D1FA70000000F/SDF) · [UniProt · Q8K1F4](https://www.uniprot.org/uniprotkb/Q8K1F4)

#### Airways and allergy

<a id="event-salbutamol"></a>

##### 035 · Salbutamol inhaler

Drug delivery and response · Inhaled aerosol · [Definition](data/events/medicines/airways/salbutamol.json) · [Recording](data/recordings/medicines/airways/salbutamol.json) · [Transport](data/transport/medicines/airways/salbutamol.json)

- **Albuterol** · Pulse recording · 0–330 seconds · 297 samples · Inspiratory resistance (cmH₂O s/L), Deposited in trachea (µg)

**Also accepts** · salbutamol, albuterol, albuterol inhaler

**Molecular views** · [Cyclic AMP in the airway (5KJX)](https://www.rcsb.org/structure/5KJX) · [Salbutamol · β₂ receptor (7DHI)](https://www.rcsb.org/structure/7DHI)

**Deposited components** · Salbutamol · Cyclic AMP

**Reference structures for concentration samples** · Salbutamol

Aerosol measurements describe six regions. Local particle paths are illustrative. The resistance trace does not measure individual airway diameters.

[Pulse](https://pulse.kitware.com/_drugs_methodology.html) · [Archive](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Albuterol.json) · [Cyclic AMP in the airway](https://pmc.ncbi.nlm.nih.gov/articles/PMC4132805/) · [PubChem · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/compound/6076) · [Conformer · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000017BC00000007/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [PubChem · Salbutamol](https://pubchem.ncbi.nlm.nih.gov/compound/2083) · [UniProt · P07550](https://www.uniprot.org/uniprotkb/P07550)

<a id="event-montelukast"></a>

##### 036 · Montelukast

Exposure and tissue context · Oral · [Definition](data/events/medicines/airways/montelukast.json) · [Recording](data/recordings/medicines/airways/montelukast.json)

- **Montelukast** · Fixed model run · 0–24 hours · 481 samples · Plasma concentration (ng/mL), Pending input (mg), Cleared amount (mg)

**Molecular views** · [Leukotriene in an airway receptor (45DG)](https://www.rcsb.org/structure/45DG) · [Cysteinyl leukotriene receptor 1 (6RZ5)](https://www.rcsb.org/structure/6RZ5)

**Deposited components** · Leukotriene E₄

**Reference structures for concentration samples** · Montelukast

The fit is non-unique and does not measure airway response. The chewable study is separate.

[Playback reference](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2002/21-409_Singulair_BioPharmr.pdf#page=55) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Montelukast-Model/blob/master/Montelukast.json) · [UniProt · Q9Y271](https://www.uniprot.org/uniprotkb/Q9Y271) · [Leukotriene E₄ · A1D7P](https://www.rcsb.org/ligand/A1D7P) · [Cysteinyl leukotriene receptor 1](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=ecaa9b4b-5941-4af5-930c-35e9f3b2b4ba) · [PubChem · Montelukast](https://pubchem.ncbi.nlm.nih.gov/compound/5281040)

<a id="event-fexofenadine"></a>

##### 037 · Fexofenadine

Exposure and tissue context · Oral · [Definition](data/events/medicines/airways/fexofenadine.json) · [Recording](data/recordings/medicines/airways/fexofenadine.json)

- **Fexofenadine** · Fixed model run · 0–6 hours · 361 samples · Whole blood concentration (ng/mL), Absorption depot (mg), Cumulative model input (mg), Peripheral amount (mg), Cleared amount (mg)

**Molecular views** · [Histamine in the H₁ receptor (7DFL)](https://www.rcsb.org/structure/7DFL) · [Histamine H1 receptor (8X63)](https://www.rcsb.org/structure/8X63)

**Deposited components** · Histamine

**Reference structures for concentration samples** · Fexofenadine

The apple juice comparison is outside this protocol.

[Playback reference](https://doi.org/10.1007/s40262-024-01470-4) · [fexofenadine model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Gaspar_2025_fexofenadine.R) · [Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC5351340/) · [UniProt · P35367](https://www.uniprot.org/uniprotkb/P35367) · [Histamine · HSM](https://www.rcsb.org/ligand/HSM) · [Histamine H1 receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=a3d17e8d-a8ce-4e1a-9ec2-13736af1d7b5) · [PubChem · Fexofenadine](https://pubchem.ncbi.nlm.nih.gov/compound/3348)

<a id="event-levocetirizine"></a>

##### 038 · Levocetirizine

Exposure and tissue context · Oral tablet · [Definition](data/events/medicines/airways/levocetirizine.json) · [Recording](data/recordings/medicines/airways/levocetirizine.json)

- **Levocetirizine** · Fixed model run · 0–36 hours · 361 samples · Plasma concentration (ng/mL)

**Molecular views** · [Histamine in the H₁ receptor (7DFL)](https://www.rcsb.org/structure/7DFL) · [Histamine H1 receptor (8X63)](https://www.rcsb.org/structure/8X63)

**Deposited components** · Histamine

**Reference structures for concentration samples** · Levocetirizine

Adult concentration data and pediatric skin-response data came from different cohorts. Keep them separate.

[Skin study](https://doi.org/10.1016/j.jaci.2005.04.010) · [Paper](https://doi.org/10.3390/pharmaceutics16010146) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Jeong_2024_levocetirizine.R) · [UniProt · P35367](https://www.uniprot.org/uniprotkb/P35367) · [Histamine · HSM](https://www.rcsb.org/ligand/HSM) · [Histamine H1 receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=50ccc700-72cf-4d1e-92f6-6dc98c20928a) · [PubChem · Levocetirizine](https://pubchem.ncbi.nlm.nih.gov/compound/1549000)

#### Antibiotics

<a id="event-amoxicillin"></a>

##### 039 · Amoxicillin

Exposure and tissue context · Oral · [Definition](data/events/medicines/antibiotics/amoxicillin.json) · [Recording](data/recordings/medicines/antibiotics/amoxicillin.json)

- **Amoxicillin** · Fixed model run · 0–8 hours · 161 samples · Central concentration (mg/L)

**Molecular views** · [Peptide recognition (7PMW) · Intestinal peptide transporter (7PMW)](https://www.rcsb.org/structure/7PMW) · [Renal peptide recovery (9BIS)](https://www.rcsb.org/structure/9BIS)

**Deposited components** · Alanylphenylalanine · Bound amoxicillin component (AXL)

**Reference structures for concentration samples** · Amoxicillin

This is a model-based scenario. No infection treatment prediction.

[Paper](https://doi.org/10.3390/antibiotics12050838) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Carral_2023_amoxicillin.R) · [UniProt · P46059](https://www.uniprot.org/uniprotkb/P46059) · [PubChem · L-Alanyl-L-phenylalanine](https://pubchem.ncbi.nlm.nih.gov/compound/96814) · [Intestinal peptide transporter](https://pmc.ncbi.nlm.nih.gov/articles/PMC1817799/) · [PubChem · Amoxicillin](https://pubchem.ncbi.nlm.nih.gov/compound/33613) · [Renal peptide recovery](https://pubmed.ncbi.nlm.nih.gov/16434549/) · [UniProt · Q63424](https://www.uniprot.org/uniprotkb/Q63424)

<a id="event-azithromycin"></a>

##### 040 · Azithromycin

Exposure and tissue context · Oral · [Definition](data/events/medicines/antibiotics/azithromycin.json) · [Recording](data/recordings/medicines/antibiotics/azithromycin.json)

- **Azithromycin · tissue distribution** · Fixed model run · 0–73.45 hours · 290 samples · Unbound plasma (mg/L), Muscle interstitial fluid (mg/L), Adipose interstitial fluid (mg/L), White-cell cytosol (mg/L)

**Molecular views** · [Transport back toward the gut (7A65)](https://www.rcsb.org/structure/7A65) · [Energy for acidification (6WM3) · Lysosomal proton pump (6WM3) · Lysosomal ion trapping (6WM3)](https://www.rcsb.org/structure/6WM3)

**Deposited components** · ADP

**Reference structures for concentration samples** · Azithromycin

Display drug distribution only. Tissue concentration does not measure infection clearance.

[Paper](https://doi.org/10.1128/AAC.02904-14) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Zheng_2014_azithromycin.R) · [White blood cell morphology](https://histology.leeds.ac.uk/home/blood/blood_wbc/) · [Transport back toward the gut](https://pmc.ncbi.nlm.nih.gov/articles/PMC353093/) · [UniProt · P08183](https://www.uniprot.org/uniprotkb/P08183) · [Azithromycin · ZIT](https://www.rcsb.org/ligand/ZIT) · [Energy for acidification](https://pmc.ncbi.nlm.nih.gov/articles/PMC4338836/) · [UniProt · P27449](https://www.uniprot.org/uniprotkb/P27449) · [PubChem · ADP](https://pubchem.ncbi.nlm.nih.gov/compound/6022) · [Conformer · ADP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000178600000111/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [Lysosomal proton pump](https://pubmed.ncbi.nlm.nih.gov/7558665/) · [Lysosomal ion trapping](https://pmc.ncbi.nlm.nih.gov/articles/PMC4061966/) · [PubChem · Doubly protonated azithromycin](https://pubchem.ncbi.nlm.nih.gov/compound/90657842)

<a id="event-clarithromycin"></a>

##### 041 · Clarithromycin

Exposure and tissue context · Oral · [Definition](data/events/medicines/antibiotics/clarithromycin.json) · [Recording](data/recordings/medicines/antibiotics/clarithromycin.json)

- **Clarithromycin** · Fixed model run · 0–96 hours · 769 samples · Plasma concentration (mg/L), 14-hydroxyclarithromycin (mg/L), Cumulative model input (mg), Model removal (mg equivalent)

**Molecular views** · [Macrolide recognition (2J0D)](https://www.rcsb.org/structure/2J0D) · [Clarithromycin oxidation (1TQN)](https://www.rcsb.org/structure/1TQN)

**Deposited components** · Erythromycin A · Heme

**Reference structures for concentration samples** · Clarithromycin, (14R)-14-Hydroxyclarithromycin

Apparent metabolite parameters absorb the unknown formation fraction. Cumulative removal uses parent equivalents.

[Playback reference](https://doi.org/10.1128/AAC.01193-08) · [clarithromycin model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Abduljalil_2009_clarithromycin.R) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Clarithromycin-Model/blob/master/Clarithromycin-Model.json) · [Macrolide recognition](https://pubmed.ncbi.nlm.nih.gov/16954191/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Erythromycin A · ERY](https://www.rcsb.org/ligand/ERY) · [Clarithromycin oxidation](https://pubmed.ncbi.nlm.nih.gov/9152603/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [Clarithromycin · CTY](https://www.rcsb.org/ligand/CTY) · [PubChem · (14R)-14-Hydroxyclarithromycin](https://pubchem.ncbi.nlm.nih.gov/compound/13921565)

<a id="event-ciprofloxacin"></a>

##### 042 · Ciprofloxacin

Exposure and tissue context · Intravenous · [Definition](data/events/medicines/antibiotics/ciprofloxacin.json) · [Recording](data/recordings/medicines/antibiotics/ciprofloxacin.json)

- **Ciprofloxacin** · Fixed model run · 0–12 hours · 49 samples · Unbound plasma concentration (mg/L)

**Molecular views** · [Free drug in the glomerulus (1AO6)](https://www.rcsb.org/structure/1AO6) · [Renal organic anion transporter (prediction)](https://alphafold.ebi.ac.uk/entry/Q8TCC7) · [The gradient behind tubular secretion (8UVC)](https://www.rcsb.org/structure/8UVC)

**Deposited components** · α-Ketoglutarate, orientation A

**Reference structures for concentration samples** · Ciprofloxacin

This case cannot represent an oral tablet.

[Paper](https://doi.org/10.1007/s00228-020-02873-5) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Abdulla_2020_ciprofloxacin.R) · [Free drug in the glomerulus](https://pubmed.ncbi.nlm.nih.gov/16497464/) · [PubChem · Ciprofloxacin](https://pubchem.ncbi.nlm.nih.gov/compound/2764) · [Renal organic anion transporter](https://pubmed.ncbi.nlm.nih.gov/18381565/) · [UniProt · Q8TCC7](https://www.uniprot.org/uniprotkb/Q8TCC7) · [The gradient behind tubular secretion](https://www.nature.com/articles/s41594-024-01433-0) · [UniProt · Q8WWT9](https://www.uniprot.org/uniprotkb/Q8WWT9) · [2-Oxoglutaric acid · AKG](https://www.rcsb.org/ligand/AKG)

<a id="event-doxycycline"></a>

##### 043 · Doxycycline

Exposure and tissue context · Oral · [Definition](data/events/medicines/antibiotics/doxycycline.json) · [Recording](data/recordings/medicines/antibiotics/doxycycline.json)

- **Doxycycline** · Fixed model run · 0–48 hours · 193 samples · Plasma concentration (µg/L)

**Molecular views** · [Albumin carrying a fatty acid (1E7H)](https://www.rcsb.org/structure/1E7H) · [Plasma albumin (1AO6)](https://www.rcsb.org/structure/1AO6)

**Deposited components** · Palmitic acid

**Reference structures for concentration samples** · Doxycycline

Match the original formulation and meal conditions.

[Paper](https://doi.org/10.1128/AAC.02401-16) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Hopkins_2017_doxycycline.R) · [PubChem · Palmitic acid](https://pubchem.ncbi.nlm.nih.gov/compound/985) · [Plasma albumin](https://pubmed.ncbi.nlm.nih.gov/25095435/) · [PubChem · Doxycycline](https://pubchem.ncbi.nlm.nih.gov/compound/54671203)

<a id="event-metronidazole"></a>

##### 044 · Metronidazole

Exposure and tissue context · Intravenous · [Definition](data/events/medicines/antibiotics/metronidazole.json) · [Recording](data/recordings/medicines/antibiotics/metronidazole.json)

- **Metronidazole · unbound concentrations** · Fixed model run · 0–8 hours · 161 samples · Free plasma (mg/L), Brain extracellular fluid (mg/L), Cerebrospinal fluid (mg/L)

**Molecular views** · [Endothelial tight junction (prediction)](https://alphafold.ebi.ac.uk/entry/O00501) · [Oxidation at the methyl group (1Z10)](https://www.rcsb.org/structure/1Z10)

**Deposited components** · Heme

**Reference structures for concentration samples** · Metronidazole

The study involved neurocritical care patients. Keep this as a specialist view.

[Paper](https://doi.org/10.3390/antibiotics11101293) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Chauzy_2022_metronidazole_pbpk.R) · [Endothelial tight junction](https://pubmed.ncbi.nlm.nih.gov/24277041/) · [UniProt · O00501](https://www.uniprot.org/uniprotkb/O00501) · [PubChem · Metronidazole](https://pubchem.ncbi.nlm.nih.gov/compound/4173) · [Oxidation at the methyl group](https://pubmed.ncbi.nlm.nih.gov/23813797/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · 2-Hydroxymetronidazole](https://pubchem.ncbi.nlm.nih.gov/compound/121858)

<a id="event-cefuroxime-axetil"></a>

##### 045 · Cefuroxime axetil

Exposure and tissue context · Oral · [Definition](data/events/medicines/antibiotics/cefuroxime-axetil.json) · [Recording](data/recordings/medicines/antibiotics/cefuroxime-axetil.json)

- **Cefuroxime axetil suspension** · Fixed model run · 0–12 hours · 145 samples · Cefuroxime (mg/L)

**Molecular views** · [Intestinal ester hydrolysis (prediction)](https://alphafold.ebi.ac.uk/entry/O00748) · [Cefuroxime at the filter (1AO6)](https://www.rcsb.org/structure/1AO6) · [The gradient behind tubular secretion (8UVC)](https://www.rcsb.org/structure/8UVC)

**Deposited components** · α-Ketoglutarate, orientation A

**Reference structures for concentration samples** · Cefuroxime

Keep the studied oral formulation and reference population.

[Cefuroxime axetil stereoisomers](https://pubmed.ncbi.nlm.nih.gov/9512942/) · [Paper](https://doi.org/10.1128/AAC.00054-09) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Bulitta_2009_cefuroxime_axetil.R) · [Intestinal ester hydrolysis](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=8dce5b09-9b27-457b-994e-0f7cad674a3c&type=display) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Cefuroxime axetil](https://pubchem.ncbi.nlm.nih.gov/compound/6321416) · [PubChem · Cefuroxime](https://pubchem.ncbi.nlm.nih.gov/compound/5479529) · [Cefuroxime at the filter](https://pubmed.ncbi.nlm.nih.gov/9212783/) · [The gradient behind tubular secretion](https://www.nature.com/articles/s41594-024-01433-0) · [UniProt · Q8WWT9](https://www.uniprot.org/uniprotkb/Q8WWT9) · [2-Oxoglutaric acid · AKG](https://www.rcsb.org/ligand/AKG)

<a id="event-rifampicin"></a>

##### 046 · Rifampicin

Exposure and tissue context · Oral · [Definition](data/events/medicines/antibiotics/rifampicin.json) · [Recording](data/recordings/medicines/antibiotics/rifampicin.json)

- **Rifampicin** · Fixed model run · 0–7 hours · 71 samples · Plasma concentration (mg/L)

**Also accepts** · rifampin

**Molecular views** · [Hepatic uptake transporter (8PHW)](https://www.rcsb.org/structure/8PHW) · [Nuclear recognition of rifampicin (1SKX)](https://www.rcsb.org/structure/1SKX)

**Deposited components** · Rifampicin

**Reference structures for concentration samples** · Rifampicin

Patient cohort. Drug levels alone cannot establish treatment outcome.

[Paper](https://doi.org/10.1128/AAC.01833-10) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Chigutsa_2011_rifampicin.R) · [Hepatic uptake transporter](https://pubmed.ncbi.nlm.nih.gov/16847425/) · [UniProt · Q9Y6L6](https://www.uniprot.org/uniprotkb/Q9Y6L6) · [Rifampicin · RFP](https://www.rcsb.org/ligand/RFP) · [Nuclear recognition of rifampicin](https://pubmed.ncbi.nlm.nih.gov/15705662/)

#### Malaria

<a id="event-artemether-lumefantrine"></a>

##### 047 · Artemether–lumefantrine

Exposure and tissue context · Oral combination · [Definition](data/events/medicines/malaria/artemether-lumefantrine.json) · [Recording](data/recordings/medicines/malaria/artemether-lumefantrine.json)

- **Artemether–lumefantrine** · Fixed model run · 0–168 hours · 1345 samples · Artemether (ng/mL), Dihydroartemisinin (ng/mL), Lumefantrine (ng/mL), Desbutyl-lumefantrine (ng/mL), Artemether input (mg), Lumefantrine input (mg), Artemether removal (mg equivalent), Lumefantrine removal (mg equivalent)

**Also accepts** · artemether, lumefantrine

**Molecular views** · [Artemether demethylation (5WBG)](https://www.rcsb.org/structure/5WBG) · [Lumefantrine dealkylation (1TQN)](https://www.rcsb.org/structure/1TQN) · [Circulating parent drugs (1AO6)](https://www.rcsb.org/structure/1AO6)

**Deposited components** · Heme

**Reference structures for concentration samples** · Artemether, Dihydroartemisinin, Lumefantrine, Desbutyl-lumefantrine

The curves are paired population estimates. They do not predict parasite clearance or clinical benefit.

[Playback reference](https://doi.org/10.1002/bcp.70301) · [artemether model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Ding_2026_artemether.R) · [lumefantrine model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Ding_2026_lumefantrine.R) · [Paper 2](https://doi.org/10.1371/journal.pmed.1002579) · [Model 2](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Kloprogge_2018_lumefantrine.R) · [Artemether demethylation](https://pubmed.ncbi.nlm.nih.gov/21746968/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Artemether](https://pubchem.ncbi.nlm.nih.gov/compound/68911) · [PubChem · Dihydroartemisinin](https://pubchem.ncbi.nlm.nih.gov/compound/3000518) · [Lumefantrine dealkylation](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=7866ec19-dfac-47d4-a53f-511a12643cbf) · [PubChem · Lumefantrine](https://pubchem.ncbi.nlm.nih.gov/compound/6437380) · [PubChem · Desbutyl-lumefantrine](https://pubchem.ncbi.nlm.nih.gov/compound/9934522)

#### Antifungal

<a id="event-fluconazole"></a>

##### 048 · Fluconazole

Exposure and tissue context · Oral · [Definition](data/events/medicines/antifungals/fluconazole.json) · [Recording](data/recordings/medicines/antifungals/fluconazole.json)

- **Fluconazole** · Fixed model run · 0–24 hours · 721 samples · Plasma concentration (mg/L), Cerebrospinal fluid (mg/L), Absorption depot (mg), Peripheral amount (mg), Cleared amount (mg)

**Molecular views** · [Triazole nitrogen meets heme iron (6MA7)](https://www.rcsb.org/structure/6MA7) · [Choroid plexus water channel (4CSK)](https://www.rcsb.org/structure/4CSK)

**Deposited components** · Fluconazole and heme

**Reference structures for concentration samples** · Fluconazole

The fluid compartment cannot resolve concentrations within individual brain regions or predict treatment response.

[Playback reference](https://doi.org/10.1128/AAC.00885-18) · [fluconazole model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Stott_2018_fluconazole.R) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Fluconazole-Model/blob/main/Fluconazole-Model.json) · [Triazole nitrogen meets heme iron](https://pubmed.ncbi.nlm.nih.gov/30676743/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Fluconazole](https://pubchem.ncbi.nlm.nih.gov/compound/3365) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [Choroid plexus water channel](https://pmc.ncbi.nlm.nih.gov/articles/PMC9821203/) · [UniProt · P29972](https://www.uniprot.org/uniprotkb/P29972)

#### Antiviral

<a id="event-efavirenz"></a>

##### 049 · Efavirenz

Exposure and tissue context · Oral · [Definition](data/events/medicines/antivirals/efavirenz.json) · [Recording](data/recordings/medicines/antivirals/efavirenz.json)

- **Efavirenz** · Fixed model run · 0–144 hours · 865 samples · Plasma concentration (mg/L), Pending input (mg), Peripheral amount (mg), Cleared amount (mg)

**Molecular views** · [Hepatic CYP2B6 (5WBG)](https://www.rcsb.org/structure/5WBG) · [Efavirenz in plasma (1AO6)](https://www.rcsb.org/structure/1AO6)

**Deposited components** · Heme

**Reference structures for concentration samples** · Efavirenz

The short study does not establish individual effects or long-term exposure.

[Playback reference](https://doi.org/10.1128/AAC.01813-16) · [efavirenz model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Robarge_2017_efavirenz.R) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Efavirenz-Model/blob/master/Efavirenz-Model.json) · [Hepatic CYP2B6](https://pubmed.ncbi.nlm.nih.gov/12676886/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Efavirenz](https://pubchem.ncbi.nlm.nih.gov/compound/64139) · [PubChem · 8-Hydroxyefavirenz](https://pubchem.ncbi.nlm.nih.gov/compound/487643) · [Efavirenz in plasma](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c5eedb5d-4cab-4056-a14a-ffdf67701355)

#### Nervous system

<a id="event-carbamazepine"></a>

##### 050 · Carbamazepine

Exposure and tissue context · Oral · [Definition](data/events/medicines/neurology/carbamazepine.json) · [Recording](data/recordings/medicines/neurology/carbamazepine.json)

- **Carbamazepine** · Fixed model run · 0–72 hours · 433 samples · Carbamazepine (µmol/L), 10,11-epoxide (µmol/L), 2-hydroxycarbamazepine (µmol/L), 3-hydroxycarbamazepine (µmol/L), Absorption depot (µmol), Cleared metabolites (µmol)

**Molecular views** · [Bridging carbons 10 and 11 (1TQN)](https://www.rcsb.org/structure/1TQN) · [Hydroxyl group at carbon 2 (3E4E)](https://www.rcsb.org/structure/3E4E) · [Hydroxyl group at carbon 3 (5WBG)](https://www.rcsb.org/structure/5WBG) · [Carbamazepine at NaV1.7 (8S9C)](https://www.rcsb.org/structure/8S9C)

**Deposited components** · Heme · Carbamazepine

**Reference structures for concentration samples** · Carbamazepine, Carbamazepine 10,11-epoxide, 2-Hydroxycarbamazepine, 3-Hydroxycarbamazepine

Repeated exposure and individual genetic effects are outside this run.

[Playback reference](https://doi.org/10.1111/bcp.14667) · [carbamazepine model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Yip_2021_carbamazepine.R) · [PK-Sim file](https://github.com/Open-Systems-Pharmacology/Carbamazepine-Model/blob/main/Carbamazepine-Model.json) · [Bridging carbons 10 and 11](https://pubmed.ncbi.nlm.nih.gov/25545162/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Carbamazepine](https://pubchem.ncbi.nlm.nih.gov/compound/2554) · [PubChem · Carbamazepine 10,11-epoxide](https://pubchem.ncbi.nlm.nih.gov/compound/2555) · [Hydroxyl group at carbon 2](https://pubmed.ncbi.nlm.nih.gov/12386121/) · [PubChem · 2-Hydroxycarbamazepine](https://pubchem.ncbi.nlm.nih.gov/compound/129274) · [PubChem · 3-Hydroxycarbamazepine](https://pubchem.ncbi.nlm.nih.gov/compound/135290) · [UniProt · Q15858](https://www.uniprot.org/uniprotkb/Q15858)

<a id="event-escitalopram"></a>

##### 051 · Escitalopram

Exposure and tissue context · Oral · [Definition](data/events/medicines/neurology/escitalopram.json) · [Recording](data/recordings/medicines/neurology/escitalopram.json)

- **Escitalopram** · Fixed model run · 0–72 hours · 289 samples · Plasma concentration (µg/mL)

**Molecular views** · [Escitalopram demethylation (4GQS)](https://www.rcsb.org/structure/4GQS) · [Serotonin capture by SERT (7LIA)](https://www.rcsb.org/structure/7LIA) · [Serotonin enclosed by SERT (7MGW)](https://www.rcsb.org/structure/7MGW) · [Escitalopram · stabilized human serotonin transporter (5I71)](https://www.rcsb.org/structure/5I71)

**Deposited components** · Escitalopram · Heme · Serotonin

**Reference structures for concentration samples** · Escitalopram

No mood or symptom forecasts.

[Paper](https://doi.org/10.1208/aapsj080102) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Areberg_2006_escitalopram.R) · [Escitalopram demethylation](https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/219130s000lbl.pdf#page=21) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Escitalopram](https://pubchem.ncbi.nlm.nih.gov/compound/146570) · [Conformer · Escitalopram](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/00023C8A00000007/SDF) · [PubChem · Desmethylescitalopram](https://pubchem.ncbi.nlm.nih.gov/compound/11255350) · [Conformer · Desmethylescitalopram](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/00ABBE3600000005/SDF) · [Serotonin capture by SERT](https://pubmed.ncbi.nlm.nih.gov/34851672/) · [UniProt · P31645](https://www.uniprot.org/uniprotkb/P31645) · [PubChem · Serotonin](https://pubchem.ncbi.nlm.nih.gov/compound/5202)

<a id="event-gabapentin"></a>

##### 052 · Gabapentin

Exposure and tissue context · Oral · [Definition](data/events/medicines/neurology/gabapentin.json) · [Recording](data/recordings/medicines/neurology/gabapentin.json)

- **Gabapentin** · Fixed model run · 0–8 hours · 33 samples · Central concentration (µg/mL)

**Molecular views** · [Leucine bound to LAT1 (8X0W)](https://www.rcsb.org/structure/8X0W) · [Gabapentin and the LAT1 carrier (8KDJ)](https://www.rcsb.org/structure/8KDJ) · [Gabapentin · rabbit α₂δ-1 subunit of a CaV1.2 complex with a human pore (8FD7)](https://www.rcsb.org/structure/8FD7)

**Deposited components** · Gabapentin · L-Leucine

**Reference structures for concentration samples** · Gabapentin

Hospital cohort. No subjective pain or sedation forecast.

[Paper](https://doi.org/10.3390/pharmaceutics16121514) · [Model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/AlZubaydi_2024_gabapentin.R) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650) · [PubChem · L-Leucine](https://pubchem.ncbi.nlm.nih.gov/compound/6106) · [Gabapentin and the LAT1 carrier](https://pubmed.ncbi.nlm.nih.gov/23567998/) · [PubChem · Gabapentin](https://pubchem.ncbi.nlm.nih.gov/compound/3446) · [UniProt · Q13936](https://www.uniprot.org/uniprotkb/Q13936)

#### Emergency circulation support

<a id="event-epinephrine"></a>

##### 053 · Epinephrine

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/emergency/epinephrine.json) · [Recording](data/recordings/medicines/emergency/epinephrine.json) · [Transport](data/transport/medicines/emergency/epinephrine.json)

- **Epinephrine** · Archived simulation · 0–530 seconds · 531 samples · Heart rate (beats/min), Mean arterial pressure (mmHg)

**Also accepts** · adrenaline

**Molecular views** · [Epinephrine in an α₁A receptor (8THL)](https://www.rcsb.org/structure/8THL) · [Cyclic AMP in the heart (5KJX)](https://www.rcsb.org/structure/5KJX) · [Epinephrine · β₁ receptor (7BTS)](https://www.rcsb.org/structure/7BTS)

**Deposited components** · Epinephrine · Cyclic AMP

**Reference structures for concentration samples** · Epinephrine

The simulation used a standard patient. It does not model anaphylaxis recovery.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Epinephrine.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Epinephrine in an α₁A receptor](https://pubmed.ncbi.nlm.nih.gov/32473788/) · [UniProt · P35348](https://www.uniprot.org/uniprotkb/P35348) · [PubChem · Epinephrine](https://pubchem.ncbi.nlm.nih.gov/compound/5816) · [Cyclic AMP in the heart](https://pmc.ncbi.nlm.nih.gov/articles/PMC3522494/) · [PubChem · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/compound/6076) · [Conformer · Cyclic AMP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/000017BC00000007/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [UniProt · P08588](https://www.uniprot.org/uniprotkb/P08588)

<a id="event-norepinephrine"></a>

##### 054 · Norepinephrine

Drug delivery and response · Infusion · [Definition](data/events/medicines/emergency/norepinephrine.json) · [Recording](data/recordings/medicines/emergency/norepinephrine.json) · [Transport](data/transport/medicines/emergency/norepinephrine.json)

- **Norepinephrine** · Pulse recording · 0–9630 seconds · 325 samples · Mean arterial pressure (mmHg), Heart rate (beats/min)

**Also accepts** · noradrenaline

**Molecular views** · [Noradrenaline at α1A (7YMH)](https://www.rcsb.org/structure/7YMH) · [Calcium release from the muscle cell store (6DQS)](https://www.rcsb.org/structure/6DQS) · [Calcium recognition by calmodulin (1CLL)](https://www.rcsb.org/structure/1CLL) · [Norepinephrine at a cardiac receptor (7BU6)](https://www.rcsb.org/structure/7BU6)

**Deposited components** · Norepinephrine · Inositol 1,4,5-trisphosphate · Calcium ion

**Reference structures for concentration samples** · Norepinephrine

Use the recorded reference only. No treatment target.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Norepinephrine.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Noradrenaline at α1A](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=759807dd-61a8-4f6f-8bf5-f6ee773c81bc&type=display) · [UniProt · P35348](https://www.uniprot.org/uniprotkb/P35348) · [PubChem · Norepinephrine](https://pubchem.ncbi.nlm.nih.gov/compound/439260) · [Calcium release from the muscle cell store](https://pmc.ncbi.nlm.nih.gov/articles/PMC3378287/) · [UniProt · Q14573](https://www.uniprot.org/uniprotkb/Q14573) · [Inositol 1,4,5-trisphosphate · I3P](https://www.rcsb.org/ligand/I3P) · [Calcium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/11456545/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Calcium ion · CA](https://www.rcsb.org/ligand/CA) · [Calcium recognition by calmodulin](https://pmc.ncbi.nlm.nih.gov/articles/PMC2836766/) · [UniProt · P08588](https://www.uniprot.org/uniprotkb/P08588)

<a id="event-phenylephrine"></a>

##### 055 · Phenylephrine

Drug delivery and response · Infusion · [Definition](data/events/medicines/emergency/phenylephrine.json) · [Recording](data/recordings/medicines/emergency/phenylephrine.json) · [Transport](data/transport/medicines/emergency/phenylephrine.json)

- **Phenylephrine** · Pulse recording · 0–2070 seconds · 347 samples · Heart rate (beats/min), Mean arterial pressure (mmHg)

**Molecular views** · [Vascular α1A receptor (7YMH)](https://www.rcsb.org/structure/7YMH) · [Calcium release from the muscle cell store (6DQS)](https://www.rcsb.org/structure/6DQS) · [Calcium recognition by calmodulin (1CLL)](https://www.rcsb.org/structure/1CLL)

**Deposited components** · Inositol 1,4,5-trisphosphate · Calcium ion

**Reference structures for concentration samples** · Phenylephrine

The infusion cannot represent a nasal product.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Phenylephrine.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Vascular α1A receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?audience=professional&setid=6d59ee85-08e5-452d-a09a-35fcc2a82b75) · [UniProt · P35348](https://www.uniprot.org/uniprotkb/P35348) · [PubChem · Phenylephrine](https://pubchem.ncbi.nlm.nih.gov/compound/6041) · [Calcium release from the muscle cell store](https://pmc.ncbi.nlm.nih.gov/articles/PMC3378287/) · [UniProt · Q14573](https://www.uniprot.org/uniprotkb/Q14573) · [Inositol 1,4,5-trisphosphate · I3P](https://www.rcsb.org/ligand/I3P) · [Calcium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/11456545/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Calcium ion · CA](https://www.rcsb.org/ligand/CA) · [Calcium recognition by calmodulin](https://pmc.ncbi.nlm.nih.gov/articles/PMC2836766/)

<a id="event-vasopressin"></a>

##### 056 · Vasopressin

Drug delivery and response · Infusion · [Definition](data/events/medicines/emergency/vasopressin.json) · [Recording](data/recordings/medicines/emergency/vasopressin.json) · [Transport](data/transport/medicines/emergency/vasopressin.json)

- **Vasopressin** · Pulse recording · 0–7230 seconds · 341 samples · Mean arterial pressure (mmHg), Heart rate (beats/min)

**Molecular views** · [Vasopressin V1a receptor (9XB1)](https://www.rcsb.org/structure/9XB1) · [Calcium release from the muscle cell store (6DQS)](https://www.rcsb.org/structure/6DQS) · [Calcium recognition by calmodulin (1CLL)](https://www.rcsb.org/structure/1CLL) · [Water conservation signal (7R0C)](https://www.rcsb.org/structure/7R0C)

**Deposited components** · Inositol 1,4,5-trisphosphate · Calcium ion · Vasopressin

**Reference structures for concentration samples** · Vasopressin

No extrapolation to a patient in shock.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Vasopressin.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Vasopressin V1a receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=52324969-4536-2b7c-e063-6394a90a9b4d) · [UniProt · P37288](https://www.uniprot.org/uniprotkb/P37288) · [Calcium release from the muscle cell store](https://pmc.ncbi.nlm.nih.gov/articles/PMC3378287/) · [UniProt · Q14573](https://www.uniprot.org/uniprotkb/Q14573) · [Inositol 1,4,5-trisphosphate · I3P](https://www.rcsb.org/ligand/I3P) · [Calcium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/11456545/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Calcium ion · CA](https://www.rcsb.org/ligand/CA) · [Calcium recognition by calmodulin](https://pmc.ncbi.nlm.nih.gov/articles/PMC2836766/) · [Water conservation signal](https://pubmed.ncbi.nlm.nih.gov/24598801/) · [UniProt · P30518](https://www.uniprot.org/uniprotkb/P30518)

#### Antidotes

<a id="event-naloxone"></a>

##### 057 · Naloxone

Drug delivery and response · Combined injection scenario · [Definition](data/events/medicines/antidotes/naloxone.json) · [Recording](data/recordings/medicines/antidotes/naloxone.json) · [Transport](data/transport/medicines/antidotes/naloxone.json)

- **Naloxone** · Pulse recording · 0–830 seconds · 318 samples · Breathing rate (breaths/min), Tidal volume (mL)

**Molecular views** · [Natural opioid binding site (8F7Q)](https://www.rcsb.org/structure/8F7Q) · [Naloxone glucuronidation (prediction)](https://alphafold.ebi.ac.uk/entry/P16662) · [Naloxone · μ-opioid receptor (9PXU)](https://www.rcsb.org/structure/9PXU)

**Deposited components** · Naloxone · β-Endorphin residues 1–5

**Reference structures for concentration samples** · Naloxone

Two substances are present. The scenario cannot establish an individual rescue response.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Naloxone.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Natural opioid binding site](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=5b13a13f-6ec8-41eb-b216-e43ffd68f01e&type=display) · [UniProt · P35372](https://www.uniprot.org/uniprotkb/P35372) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Naloxone](https://pubchem.ncbi.nlm.nih.gov/compound/5284596) · [PubChem · Naloxone 3-glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/71311610)

<a id="event-pralidoxime"></a>

##### 058 · Pralidoxime

Drug delivery and response · Intramuscular injection · [Definition](data/events/medicines/antidotes/pralidoxime.json) · [Recording](data/recordings/medicines/antidotes/pralidoxime.json) · [Transport](data/transport/medicines/antidotes/pralidoxime.json)

- **Pralidoxime** · Pulse recording · 0–530 seconds · 298 samples · Plasma pralidoxime (µg/L)

**Molecular views** · [Acetylcholine recognition (9DMH)](https://www.rcsb.org/structure/9DMH) · [Clearing acetylcholine (4EY4) · Acetylcholinesterase (4EY4)](https://www.rcsb.org/structure/4EY4)

**Deposited components** · Acetylcholine

**Reference structures for concentration samples** · Pralidoxime

This case has no poisoning challenge. It cannot show reversal.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Pralidoxime.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [UniProt · P02708](https://www.uniprot.org/uniprotkb/P02708) · [PubChem · Acetylcholine](https://pubchem.ncbi.nlm.nih.gov/compound/187) · [Clearing acetylcholine](https://pmc.ncbi.nlm.nih.gov/articles/PMC8733319/) · [PubChem · Acetate](https://pubchem.ncbi.nlm.nih.gov/compound/175) · [PubChem · Choline](https://pubchem.ncbi.nlm.nih.gov/compound/305) · [Acetylcholinesterase](https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?setid=2741d8fd-51c2-46be-880b-99f2b20a6137&type=pdf#page=1) · [PubChem · Pralidoxime](https://pubchem.ncbi.nlm.nih.gov/compound/135398747)

#### Opioid analgesics

<a id="event-morphine"></a>

##### 059 · Morphine

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/opioids/morphine.json) · [Recording](data/recordings/medicines/opioids/morphine.json) · [Transport](data/transport/medicines/opioids/morphine.json)

- **Morphine** · Pulse recording · 0–530 seconds · 278 samples · Model sedation level (fraction), Breathing rate (breaths/min)

**Molecular views** · [β-Endorphin in the μ receptor (8F7Q)](https://www.rcsb.org/structure/8F7Q) · [Morphine at position 3 (prediction) · Morphine at position 6 (prediction)](https://alphafold.ebi.ac.uk/entry/P16662) · [Morphine · μ-opioid receptor (8EF6)](https://www.rcsb.org/structure/8EF6)

**Deposited components** · Morphine · β-Endorphin residues 1–5

**Reference structures for concentration samples** · Morphine

No pain or safety inference.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Morphine.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [β-Endorphin in the μ receptor](https://pmc.ncbi.nlm.nih.gov/articles/PMC8424565/) · [UniProt · P35372](https://www.uniprot.org/uniprotkb/P35372) · [Morphine at position 3](https://pubmed.ncbi.nlm.nih.gov/9010622/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Morphine](https://pubchem.ncbi.nlm.nih.gov/compound/5288826) · [PubChem · Morphine 3-glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/5484731) · [PubChem · Morphine 6-glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/5360621)

<a id="event-fentanyl"></a>

##### 060 · Fentanyl

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/opioids/fentanyl.json) · [Recording](data/recordings/medicines/opioids/fentanyl.json) · [Transport](data/transport/medicines/opioids/fentanyl.json)

- **Fentanyl** · Pulse recording · 0–530 seconds · 336 samples · Change in breathing rate (breaths/min), Plasma fentanyl (µg/L)

**Molecular views** · [β-Endorphin in the μ receptor (8F7Q)](https://www.rcsb.org/structure/8F7Q) · [Norfentanyl formation (1TQN)](https://www.rcsb.org/structure/1TQN) · [Fentanyl · μ-opioid receptor (8EF5)](https://www.rcsb.org/structure/8EF5)

**Deposited components** · Fentanyl · β-Endorphin residues 1–5 · Heme

**Reference structures for concentration samples** · Fentanyl

No pain or safety inference.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Fentanyl.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [β-Endorphin in the μ receptor](https://pmc.ncbi.nlm.nih.gov/articles/PMC8424565/) · [UniProt · P35372](https://www.uniprot.org/uniprotkb/P35372) · [Norfentanyl formation](https://pubmed.ncbi.nlm.nih.gov/9311623/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Fentanyl](https://pubchem.ncbi.nlm.nih.gov/compound/3345) · [PubChem · Norfentanyl](https://pubchem.ncbi.nlm.nih.gov/compound/259381)

#### Sedatives and anesthetics

<a id="event-midazolam"></a>

##### 061 · Midazolam

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/anesthetics/midazolam.json) · [Recording](data/recordings/medicines/anesthetics/midazolam.json) · [Transport](data/transport/medicines/anesthetics/midazolam.json)

- **Midazolam** · Pulse recording · 0–330 seconds · 296 samples · Model sedation level (fraction), Breathing rate (breaths/min)

**Molecular views** · [GABA-A receptor (6D6U)](https://www.rcsb.org/structure/6D6U) · [Midazolam at CYP3A4 (5TE8)](https://www.rcsb.org/structure/5TE8)

**Deposited components** · Midazolam

**Reference structures for concentration samples** · Midazolam

An engine variable cannot establish consciousness.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Midazolam.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [GABA-A receptor](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=3c2fd6ee-4ede-4ee4-8c05-34c93598f381&type=display) · [UniProt · P47870](https://www.uniprot.org/uniprotkb/P47870) · [PubChem · Midazolam](https://pubchem.ncbi.nlm.nih.gov/compound/4192) · [Midazolam at CYP3A4](https://pubmed.ncbi.nlm.nih.gov/28031486/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · 1′-Hydroxymidazolam](https://pubchem.ncbi.nlm.nih.gov/compound/107917)

<a id="event-lorazepam"></a>

##### 062 · Lorazepam

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/anesthetics/lorazepam.json) · [Recording](data/recordings/medicines/anesthetics/lorazepam.json) · [Transport](data/transport/medicines/anesthetics/lorazepam.json)

- **Lorazepam** · Pulse recording · 0–530 seconds · 318 samples · Plasma lorazepam (µg/L), Model sedation level (fraction)

**Molecular views** · [Benzodiazepine site (6D6U)](https://www.rcsb.org/structure/6D6U) · [GABA at an inhibitory channel (6X3Z)](https://www.rcsb.org/structure/6X3Z) · [Lorazepam glucuronidation (6IPB)](https://www.rcsb.org/structure/6IPB)

**Deposited components** · GABA

**Reference structures for concentration samples** · Lorazepam

This recording cannot represent an oral medicine or an anxiety score.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Lorazepam.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Benzodiazepine site](https://pmc.ncbi.nlm.nih.gov/articles/PMC3504738/) · [UniProt · P47870](https://www.uniprot.org/uniprotkb/P47870) · [PubChem · Lorazepam](https://pubchem.ncbi.nlm.nih.gov/compound/3958) · [GABA at an inhibitory channel](https://pmc.ncbi.nlm.nih.gov/articles/PMC280653/) · [UniProt · P14867](https://www.uniprot.org/uniprotkb/P14867) · [PubChem · GABA](https://pubchem.ncbi.nlm.nih.gov/compound/119) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [Lorazepam glucuronidation](https://pubmed.ncbi.nlm.nih.gov/23554428/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Lorazepam glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/62966)

<a id="event-propofol"></a>

##### 063 · Propofol

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/anesthetics/propofol.json) · [Recording](data/recordings/medicines/anesthetics/propofol.json) · [Transport](data/transport/medicines/anesthetics/propofol.json)

- **Propofol** · Pulse recording · 0–330 seconds · 314 samples · Model sedation level (fraction), Tidal volume (mL)

**Molecular views** · [GABA at an inhibitory channel (6X3Z)](https://www.rcsb.org/structure/6X3Z) · [Propofol glucuronidation (prediction)](https://alphafold.ebi.ac.uk/entry/O60656) · [Propofol · GABAᴀ receptor (6X3T)](https://www.rcsb.org/structure/6X3T)

**Deposited components** · Propofol · GABA

**Reference structures for concentration samples** · Propofol

Use as an anesthesia illustration only.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Propofol.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [GABA at an inhibitory channel](https://pmc.ncbi.nlm.nih.gov/articles/PMC280653/) · [UniProt · P14867](https://www.uniprot.org/uniprotkb/P14867) · [PubChem · GABA](https://pubchem.ncbi.nlm.nih.gov/compound/119) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [Propofol glucuronidation](https://pubmed.ncbi.nlm.nih.gov/19356023/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Propofol](https://pubchem.ncbi.nlm.nih.gov/compound/4943) · [PubChem · Propofol glucuronide](https://pubchem.ncbi.nlm.nih.gov/compound/71751823) · [UniProt · P47870](https://www.uniprot.org/uniprotkb/P47870)

<a id="event-etomidate"></a>

##### 064 · Etomidate

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/anesthetics/etomidate.json) · [Recording](data/recordings/medicines/anesthetics/etomidate.json) · [Transport](data/transport/medicines/anesthetics/etomidate.json)

- **Etomidate** · Pulse recording · 0–530 seconds · 301 samples · Plasma etomidate (µg/L), Model sedation level (fraction)

**Molecular views** · [GABA at an inhibitory channel (6X3Z)](https://www.rcsb.org/structure/6X3Z) · [Etomidate ester hydrolysis (5A7F)](https://www.rcsb.org/structure/5A7F) · [Etomidate · GABAᴀ receptor (9FG9)](https://www.rcsb.org/structure/9FG9)

**Deposited components** · Etomidate · GABA

**Reference structures for concentration samples** · Etomidate

No individual level of consciousness can be inferred.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Etomidate.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [GABA at an inhibitory channel](https://pmc.ncbi.nlm.nih.gov/articles/PMC280653/) · [UniProt · P14867](https://www.uniprot.org/uniprotkb/P14867) · [PubChem · GABA](https://pubchem.ncbi.nlm.nih.gov/compound/119) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [Etomidate ester hydrolysis](https://pubmed.ncbi.nlm.nih.gov/2363548/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Etomidate](https://pubchem.ncbi.nlm.nih.gov/compound/667484) · [PubChem · Etomidate acid](https://pubchem.ncbi.nlm.nih.gov/compound/759856)

<a id="event-ketamine"></a>

##### 065 · Ketamine

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/anesthetics/ketamine.json) · [Recording](data/recordings/medicines/anesthetics/ketamine.json) · [Transport](data/transport/medicines/anesthetics/ketamine.json)

- **Ketamine** · Pulse recording · 0–530 seconds · 295 samples · Mean arterial pressure (mmHg), Model sedation level (fraction)

**Molecular views** · [Glutamate recognition (7EU7) · S-ketamine in the NMDA channel (7EU7)](https://www.rcsb.org/structure/7EU7) · [Removal of a methyl group (5WBG)](https://www.rcsb.org/structure/5WBG)

**Deposited components** · Glutamate · S-Ketamine · Heme

**Reference structures for concentration samples** · S-Ketamine

No depiction of a subjective state.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Ketamine.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [Glutamate recognition](https://pubmed.ncbi.nlm.nih.gov/34321660/) · [UniProt · Q05586](https://www.uniprot.org/uniprotkb/Q05586) · [L-Glutamic acid · GLU](https://www.rcsb.org/ligand/GLU) · [PubChem · S-Ketamine](https://pubchem.ncbi.nlm.nih.gov/compound/182137) · [Removal of a methyl group](https://pubmed.ncbi.nlm.nih.gov/20609441/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · S-Norketamine](https://pubchem.ncbi.nlm.nih.gov/compound/11775775) · [Conformer · S-Norketamine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/00B3AF1F00000001/SDF)

<a id="event-desflurane"></a>

##### 066 · Desflurane

Drug delivery and response · Inhaled anesthetic · [Definition](data/events/medicines/anesthetics/desflurane.json) · [Recording](data/recordings/medicines/anesthetics/desflurane.json) · [Transport](data/transport/medicines/anesthetics/desflurane.json)

- **Desflurane** · Pulse recording · 0–1080 seconds · 310 samples · Plasma desflurane (µg/L), Model sedation level (fraction)

**Molecular views** · [GABA-A transmembrane helix (6D6U)](https://www.rcsb.org/structure/6D6U) · [GABA at an inhibitory channel (6X3Z)](https://www.rcsb.org/structure/6X3Z)

**Deposited components** · GABA

**Reference structures for concentration samples** · Desflurane

Specific to the recorded equipment and gas protocol.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Desflurane.json) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [GABA-A transmembrane helix](https://pubmed.ncbi.nlm.nih.gov/12960553/) · [UniProt · P47870](https://www.uniprot.org/uniprotkb/P47870) · [PubChem · Desflurane](https://pubchem.ncbi.nlm.nih.gov/compound/42113) · [GABA at an inhibitory channel](https://pmc.ncbi.nlm.nih.gov/articles/PMC280653/) · [UniProt · P14867](https://www.uniprot.org/uniprotkb/P14867) · [PubChem · GABA](https://pubchem.ncbi.nlm.nih.gov/compound/119) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL)

#### Neuromuscular blockers

<a id="event-rocuronium"></a>

##### 067 · Rocuronium

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/blockers/rocuronium.json) · [Recording](data/recordings/medicines/blockers/rocuronium.json) · [Transport](data/transport/medicines/blockers/rocuronium.json)

- **Rocuronium** · Pulse recording · 0–330 seconds · 267 samples · Model neuromuscular block (fraction)

**Molecular views** · [Empty transmitter pocket (9DMG)](https://www.rcsb.org/structure/9DMG) · [Acetylcholine recognition (9DMH)](https://www.rcsb.org/structure/9DMH) · [Rocuronium at a muscle receptor (8ESK)](https://www.rcsb.org/structure/8ESK)

**Deposited components** · Acetylcholine · Rocuronium

**Reference structures for concentration samples** · Rocuronium

The muscle block signal cannot indicate sedation or consciousness.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Rocuronium.json) · [Blockade](https://www.ncbi.nlm.nih.gov/books/NBK538301/) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [UniProt · P02708](https://www.uniprot.org/uniprotkb/P02708) · [PubChem · Acetylcholine](https://pubchem.ncbi.nlm.nih.gov/compound/187) · [Rocuronium at a muscle receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=ad34ecc7-ff1f-4ee5-a235-e453873d0313) · [UniProt · P02710](https://www.uniprot.org/uniprotkb/P02710) · [PubChem · Rocuronium](https://pubchem.ncbi.nlm.nih.gov/compound/441290)

<a id="event-succinylcholine"></a>

##### 068 · Succinylcholine

Drug delivery and response · Injection scenario · [Definition](data/events/medicines/blockers/succinylcholine.json) · [Recording](data/recordings/medicines/blockers/succinylcholine.json) · [Transport](data/transport/medicines/blockers/succinylcholine.json)

- **Succinylcholine** · Pulse recording · 0–330 seconds · 291 samples · Model neuromuscular block (fraction)

**Also accepts** · suxamethonium

**Molecular views** · [First ester cleavage in plasma (1P0M) · Second ester cleavage in plasma (1P0M)](https://www.rcsb.org/structure/1P0M) · [Acetylcholine recognition (9DMH)](https://www.rcsb.org/structure/9DMH) · [Succinylcholine at a muscle receptor (8F6Z)](https://www.rcsb.org/structure/8F6Z)

**Deposited components** · Choline · Acetylcholine · Succinylcholine

**Reference structures for concentration samples** · Succinylcholine

The recorded exposure differs from the rocuronium example. These two cases are unsuitable for a direct comparison.

[Scenario](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/drug/Succinylcholine.json) · [Blockade](https://www.ncbi.nlm.nih.gov/books/NBK538301/) · [Engine](https://pulse.kitware.com/_drugs_methodology.html) · [First ester cleavage in plasma](https://pmc.ncbi.nlm.nih.gov/articles/PMC4631707/) · [PubChem · Choline](https://pubchem.ncbi.nlm.nih.gov/compound/305) · [PubChem · Succinylcholine](https://pubchem.ncbi.nlm.nih.gov/compound/5314) · [PubChem · Succinylmonocholine](https://pubchem.ncbi.nlm.nih.gov/compound/160784) · [PubChem · Succinic acid](https://pubchem.ncbi.nlm.nih.gov/compound/1110) · [UniProt · P02708](https://www.uniprot.org/uniprotkb/P02708) · [PubChem · Acetylcholine](https://pubchem.ncbi.nlm.nih.gov/compound/187) · [Succinylcholine at a muscle receptor](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=7d0f0431-e616-49c2-80d8-0752a45428db) · [UniProt · P02710](https://www.uniprot.org/uniprotkb/P02710)

[All events](#events) · [Sources and credits](#credits)

<a id="events-foods"></a>

### Foods and meals

#### Grains and starches

<a id="event-rice"></a>

##### 069 · Rice

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/starches/rice.json) · [Parameters](data/parameters/foods.json)

- **Cooked white rice · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Cooked brown rice · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · boiled polished rice, white rice, boiled rice

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 169757](https://fdc.nal.usda.gov/food-details/169757/nutrients) · [USDA FDC 169704](https://fdc.nal.usda.gov/food-details/169704/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Nigerian foods study](https://pubmed.ncbi.nlm.nih.gov/7168000/) · [Rice and chickpeas study](https://pmc.ncbi.nlm.nih.gov/articles/PMC9596526/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

<a id="event-bread"></a>

##### 070 · Bread

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/starches/bread.json) · [Parameters](data/parameters/foods.json)

- **White bread · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Whole wheat bread · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 174924](https://fdc.nal.usda.gov/food-details/174924/nutrients) · [USDA FDC 172688](https://fdc.nal.usda.gov/food-details/172688/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

<a id="event-pasta"></a>

##### 071 · Pasta

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/starches/pasta.json) · [Parameters](data/parameters/foods.json)

- **Plain cooked pasta · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Whole wheat pasta · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · macaroni, spaghetti

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 168928](https://fdc.nal.usda.gov/food-details/168928/nutrients) · [USDA FDC 168910](https://fdc.nal.usda.gov/food-details/168910/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

<a id="event-potatoes"></a>

##### 072 · Potatoes

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/starches/potatoes.json) · [Parameters](data/parameters/foods.json)

- **Boiled potatoes · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Baked potatoes with skin · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Pan-fried hash browns · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · boiled potato, potato

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 170438](https://fdc.nal.usda.gov/food-details/170438/nutrients) · [USDA FDC 170093](https://fdc.nal.usda.gov/food-details/170093/nutrients) · [USDA FDC 167605](https://fdc.nal.usda.gov/food-details/167605/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

<a id="event-yam"></a>

##### 073 · Yam

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/starches/yam.json) · [Parameters](data/parameters/foods.json)

- **Cooked yam · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · boiled yam

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response. The USDA record combines boiled and baked yam.

[USDA FDC 170072](https://fdc.nal.usda.gov/food-details/170072/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Nigerian foods study](https://pubmed.ncbi.nlm.nih.gov/7168000/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

#### Legumes

<a id="event-beans"></a>

##### 074 · Beans

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/legumes/beans.json) · [Parameters](data/parameters/foods.json)

- **Boiled cowpeas · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Boiled black beans · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Boiled kidney beans · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · cowpeas, black eyed peas, cooked beans, boiled beans

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Neutral amino acid uptake (9KXX)](https://www.rcsb.org/structure/9KXX)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 173759](https://fdc.nal.usda.gov/food-details/173759/nutrients) · [USDA FDC 173735](https://fdc.nal.usda.gov/food-details/173735/nutrients) · [USDA FDC 175194](https://fdc.nal.usda.gov/food-details/175194/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Nigerian foods study](https://pubmed.ncbi.nlm.nih.gov/7168000/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Neutral amino acid uptake](https://pmc.ncbi.nlm.nih.gov/articles/PMC7619124/) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [PubChem · L-Isoleucine](https://pubchem.ncbi.nlm.nih.gov/compound/6306) · [PubChem · L-Valine](https://pubchem.ncbi.nlm.nih.gov/compound/6287)

<a id="event-chickpeas"></a>

##### 075 · Chickpeas

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/legumes/chickpeas.json) · [Parameters](data/parameters/foods.json)

- **Boiled chickpeas · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · chickpea, garbanzo beans

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Neutral amino acid uptake (9KXX)](https://www.rcsb.org/structure/9KXX)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 173757](https://fdc.nal.usda.gov/food-details/173757/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Rice and chickpeas study](https://pmc.ncbi.nlm.nih.gov/articles/PMC9596526/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Neutral amino acid uptake](https://pmc.ncbi.nlm.nih.gov/articles/PMC7619124/) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [PubChem · L-Isoleucine](https://pubchem.ncbi.nlm.nih.gov/compound/6306) · [PubChem · L-Valine](https://pubchem.ncbi.nlm.nih.gov/compound/6287)

#### Fruit

<a id="event-apple"></a>

##### 076 · Apple

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/fruit/apple.json) · [Parameters](data/parameters/foods.json)

- **Raw apple with skin · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Unsweetened applesauce · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Unsweetened apple juice · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · whole apple, raw apple, apples

**Molecular views** · [Fructose transporter GLUT5 (prediction)](https://alphafold.ebi.ac.uk/entry/P22732) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response. The preparations differ in composition only.

[USDA FDC 171688](https://fdc.nal.usda.gov/food-details/171688/nutrients) · [USDA FDC 171695](https://fdc.nal.usda.gov/food-details/171695/nutrients) · [USDA FDC 173933](https://fdc.nal.usda.gov/food-details/173933/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Apple MRI study](https://pubmed.ncbi.nlm.nih.gov/32805050/) · [Fructose transporter GLUT5](https://www.uniprot.org/uniprotkb/P22732/entry) · [UniProt · P22732](https://www.uniprot.org/uniprotkb/P22732) · [PubChem · β-D-Fructofuranose](https://pubchem.ncbi.nlm.nih.gov/compound/439709) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

<a id="event-grapes"></a>

##### 077 · Grapes

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/fruit/grapes.json) · [Parameters](data/parameters/foods.json)

- **Raw grapes · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · red grapes, green grapes

**Molecular views** · [Fructose transporter GLUT5 (prediction)](https://alphafold.ebi.ac.uk/entry/P22732) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 174683](https://fdc.nal.usda.gov/food-details/174683/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Fructose transporter GLUT5](https://www.uniprot.org/uniprotkb/P22732/entry) · [UniProt · P22732](https://www.uniprot.org/uniprotkb/P22732) · [PubChem · β-D-Fructofuranose](https://pubchem.ncbi.nlm.nih.gov/compound/439709) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

<a id="event-plantain"></a>

##### 078 · Plantain

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/fruit/plantain.json) · [Parameters](data/parameters/foods.json)

- **Boiled green plantain · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Baked yellow plantain · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)
- **Fried green plantain · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · boiled plantain, boiled unripe plantain, green plantain

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Fructose transporter GLUT5 (prediction)](https://alphafold.ebi.ac.uk/entry/P22732)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response.

[USDA FDC 168216](https://fdc.nal.usda.gov/food-details/168216/nutrients) · [USDA FDC 169131](https://fdc.nal.usda.gov/food-details/169131/nutrients) · [USDA FDC 168199](https://fdc.nal.usda.gov/food-details/168199/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Nigerian foods study](https://pubmed.ncbi.nlm.nih.gov/7168000/) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Fructose transporter GLUT5](https://www.uniprot.org/uniprotkb/P22732/entry) · [UniProt · P22732](https://www.uniprot.org/uniprotkb/P22732) · [PubChem · β-D-Fructofuranose](https://pubchem.ncbi.nlm.nih.gov/compound/439709)

<a id="event-mixed-berries"></a>

##### 079 · Mixed berries

Digestion and nutrient transfer · Oral · [Definition](data/events/foods/fruit/mixed-berries.json) · [Parameters](data/parameters/foods.json)

- **Strawberries, raspberries and blackberries · 100 g** · Nutrient model · 0–480 minutes · 559 samples · Carbohydrate (g), Protein equivalents (g), Fat equivalents (g), Transfer (mg/min)

**Also accepts** · berries

**Molecular views** · [Fructose transporter GLUT5 (prediction)](https://alphafold.ebi.ac.uk/entry/P22732) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The model uses reference transfer rates across foods. It does not predict blood sugar, insulin or a personal response. The mixture uses equal masses of three raw fruits.

[USDA FDC 167762](https://fdc.nal.usda.gov/food-details/167762/nutrients) · [USDA FDC 167755](https://fdc.nal.usda.gov/food-details/167755/nutrients) · [USDA FDC 173946](https://fdc.nal.usda.gov/food-details/173946/nutrients) · [Reference absorption equation](https://doi.org/10.1038/s41540-020-00159-1) · [Carbohydrate appearance](https://www.stat.yale.edu/~jtc5/diabetes/NonlinearModelPredictiveControl_Hovorka_04.pdf) · [Lipid transfer](https://doi.org/10.1016/j.metop.2026.100522) · [Stanford study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12283382/) · [Fructose transporter GLUT5](https://www.uniprot.org/uniprotkb/P22732/entry) · [UniProt · P22732](https://www.uniprot.org/uniprotkb/P22732) · [PubChem · β-D-Fructofuranose](https://pubchem.ncbi.nlm.nih.gov/compound/439709) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC)

#### Eggs, meat and fish

<a id="event-eggs"></a>

##### 080 · Boiled eggs after exercise

Exposure and tissue context · Oral · [Definition](data/events/foods/protein/eggs.json) · [Recording](data/recordings/foods/protein/eggs.json)

- **Boiled eggs** · Figure estimate · 0–300 minutes · 12 samples · Plasma leucine (µmol/L), Branched-chain amino acids (µmol/L)

**Also accepts** · boiled eggs, eggs, five hard-boiled eggs after cycling and strength training

**Molecular views** · [Leucine uptake (9KXX)](https://www.rcsb.org/structure/9KXX) · [Leucine at LAT1 (8X0W)](https://www.rcsb.org/structure/8X0W) · [Leucine · human Sestrin2 (5DJ4)](https://www.rcsb.org/structure/5DJ4)

**Deposited components** · Leucine · L-Leucine

**Reference structures for concentration samples** · L-Leucine

The participants completed an hour of exercise before eating. Keep the exercise and the five-egg portion together.

[Fuchs et al. (2022) · Figure 3A and B](https://pmc.ncbi.nlm.nih.gov/articles/PMC9644172/#fig3) · [Leucine uptake](https://www.cambridge.org/core/journals/proceedings-of-the-nutrition-society/article/nutrient-sensing-and-signalling-by-the-gut/EC7715600405C5816D5F996C6217FAC7) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [PubChem · L-Leucine](https://pubchem.ncbi.nlm.nih.gov/compound/6106) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Leucine at LAT1](https://pmc.ncbi.nlm.nih.gov/articles/PMC2867366/) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650)

<a id="event-chicken"></a>

##### 081 · Chicken breast cooked in olive oil

Exposure and tissue context · Oral · [Definition](data/events/foods/protein/chicken.json) · [Recording](data/recordings/foods/protein/chicken.json)

- **Chicken** · Figure estimate · 0–300 minutes · 10 samples · Plasma leucine (µmol/L), Plasma lysine (µmol/L)

**Also accepts** · chicken, 174 g of diced chicken breast prepared with 7 g of olive oil

**Molecular views** · [Leucine uptake (9KXX)](https://www.rcsb.org/structure/9KXX) · [Leucine at LAT1 (8X0W)](https://www.rcsb.org/structure/8X0W) · [Leucine · human Sestrin2 (5DJ4)](https://www.rcsb.org/structure/5DJ4)

**Deposited components** · Leucine · L-Leucine

**Reference structures for concentration samples** · L-Leucine

The preparation includes 7 g of olive oil. The two chart series cover only times shared by the article text and the figure.

[Kouw et al. (2022) · Figure 2a and b](https://doi.org/10.1017/S0007114521004906) · [Leucine uptake](https://www.cambridge.org/core/journals/proceedings-of-the-nutrition-society/article/nutrient-sensing-and-signalling-by-the-gut/EC7715600405C5816D5F996C6217FAC7) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [PubChem · L-Leucine](https://pubchem.ncbi.nlm.nih.gov/compound/6106) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Leucine at LAT1](https://pmc.ncbi.nlm.nih.gov/articles/PMC2867366/) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650)

<a id="event-beef"></a>

##### 082 · Ground-beef patty

Exposure and tissue context · Oral · [Definition](data/events/foods/protein/beef.json) · [Recording](data/recordings/foods/protein/beef.json)

- **Beef** · Figure estimate · 0–360 minutes · 11 samples · Total essential amino acids (µmol/L)

**Also accepts** · beef, one cooked 4 oz beef patty, about 113 g

**Molecular views** · [Breaking a peptide bond (4FYQ)](https://www.rcsb.org/structure/4FYQ) · [Leucine uptake (9KXX)](https://www.rcsb.org/structure/9KXX) · [Leucine at LAT1 (8X0W)](https://www.rcsb.org/structure/8X0W)

**Deposited components** · Zinc ion · L-Leucine

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Use the fixed patty. A steak, sandwich or different portion needs a separate study. The plotted points are unevenly spaced.

[Church et al. (2024) · Figure 3A](https://pmc.ncbi.nlm.nih.gov/articles/PMC11600063/#fig3) · [Breaking a peptide bond](https://pmc.ncbi.nlm.nih.gov/articles/PMC4956471/) · [Zinc ion · Hydration](https://www.mdpi.com/2673-8015/2/3/14) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Zinc ion · ZN](https://www.rcsb.org/ligand/ZN) · [PubChem · Leucyl-leucine](https://pubchem.ncbi.nlm.nih.gov/compound/76807) · [PubChem · L-Leucine](https://pubchem.ncbi.nlm.nih.gov/compound/6106) · [Leucine uptake](https://www.cambridge.org/core/journals/proceedings-of-the-nutrition-society/article/nutrient-sensing-and-signalling-by-the-gut/EC7715600405C5816D5F996C6217FAC7) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Leucine at LAT1](https://pmc.ncbi.nlm.nih.gov/articles/PMC2867366/) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650)

<a id="event-fish"></a>

##### 083 · Salmon burger meal

Exposure and tissue context · Oral · [Definition](data/events/foods/protein/fish.json) · [Recording](data/recordings/foods/protein/fish.json)

- **Salmon meal** · Figure estimate · 0–300 minutes · 6 samples · Serum isoleucine (baseline = 100), Serum valine (baseline = 100)

**Also accepts** · fish, salmon, salmon burger with toast, vegetables and dressing

**Molecular views** · [Separating two branched-chain amino acids (4FYQ)](https://www.rcsb.org/structure/4FYQ) · [Intestinal B⁰AT1 (9KXX)](https://www.rcsb.org/structure/9KXX) · [Exchange at the muscle cell surface (8X0W)](https://www.rcsb.org/structure/8X0W)

**Deposited components** · Zinc ion

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

A mixed meal with toast, vegetables and dressing in women with rheumatoid arthritis. The results cannot be generalized to plain fish or a typical healthy adult.

[Lindqvist et al. (2025) · Figure 3C and D](https://pmc.ncbi.nlm.nih.gov/articles/PMC12106552/#Fig3) · [Separating two branched-chain amino acids](https://pmc.ncbi.nlm.nih.gov/articles/PMC4956471/) · [Zinc ion · Hydration](https://www.mdpi.com/2673-8015/2/3/14) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Zinc ion · ZN](https://www.rcsb.org/ligand/ZN) · [PubChem · Isoleucyl-valine](https://pubchem.ncbi.nlm.nih.gov/compound/449407) · [PubChem · L-Isoleucine](https://pubchem.ncbi.nlm.nih.gov/compound/6306) · [PubChem · L-Valine](https://pubchem.ncbi.nlm.nih.gov/compound/6287) · [Intestinal B⁰AT1](https://pmc.ncbi.nlm.nih.gov/articles/PMC7619124/) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [Exchange at the muscle cell surface](https://pmc.ncbi.nlm.nih.gov/articles/PMC3290995/) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650)

#### Dairy

<a id="event-milk"></a>

##### 084 · Milk

Exposure and tissue context · Oral · [Definition](data/events/foods/dairy/milk.json) · [Recording](data/recordings/foods/dairy/milk.json)

- **Milk & Cheddar** · Figure estimate · 0–300 minutes · 14 samples · Plasma leucine (µmol/L)
- **Milk & yoghurt** · Figure estimate · 0–360 minutes · 10 samples · Change in serum glucose (mmol/L), Change in serum insulin (pmol/L)

**Also accepts** · 370 ml of 2% fairlife milk, 600 ml of full-fat uht milk

**Molecular views** · [Leucine uptake (9KXX)](https://www.rcsb.org/structure/9KXX) · [Leucine at LAT1 (8X0W)](https://www.rcsb.org/structure/8X0W) · [Leucine · human Sestrin2 (5DJ4)](https://www.rcsb.org/structure/5DJ4) · [Lactase (prediction)](https://alphafold.ebi.ac.uk/entry/P09848) · [ATP-sensitive potassium pore (6C3O)](https://www.rcsb.org/structure/6C3O) · [Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU)

**Deposited components** · Leucine · L-Leucine · Glucose · ATP

**Reference structures for concentration samples** · L-Leucine

These are two studies with different milk products, participants and portions. Keep the curves separate.

[de Hart et al. (2021) · Figure 3B](https://pmc.ncbi.nlm.nih.gov/articles/PMC7917914/#nutrients-13-00614-f003) · [Hillesheim et al. (2025) · Figure 2A and D](https://pmc.ncbi.nlm.nih.gov/articles/PMC12519632/#Fig2) · [Leucine uptake](https://www.cambridge.org/core/journals/proceedings-of-the-nutrition-society/article/nutrient-sensing-and-signalling-by-the-gut/EC7715600405C5816D5F996C6217FAC7) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [PubChem · L-Leucine](https://pubchem.ncbi.nlm.nih.gov/compound/6106) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Leucine at LAT1](https://pmc.ncbi.nlm.nih.gov/articles/PMC2867366/) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650) · [Lactase](https://www.uniprot.org/uniprotkb/P09848/entry) · [PubChem · β-Lactose](https://pubchem.ncbi.nlm.nih.gov/compound/6134) · [PubChem · β-D-Galactose](https://pubchem.ncbi.nlm.nih.gov/compound/439353) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [ATP-sensitive potassium pore](https://pubmed.ncbi.nlm.nih.gov/24134160/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

<a id="event-yoghurt"></a>

##### 085 · Full-fat yoghurt

Exposure and tissue context · Oral · [Definition](data/events/foods/dairy/yoghurt.json) · [Recording](data/recordings/foods/dairy/yoghurt.json)

- **Milk & yoghurt** · Figure estimate · 0–360 minutes · 10 samples · Change in serum glucose (mmol/L), Change in serum insulin (pmol/L)

**Also accepts** · yoghurt, yogurt, 600 ml of full-fat yoghurt

**Molecular views** · [Lactase (prediction)](https://alphafold.ebi.ac.uk/entry/P09848) · [ATP-sensitive potassium pore (6C3O)](https://www.rcsb.org/structure/6C3O) · [Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU)

**Deposited components** · Glucose · ATP

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The trial used a specific full-fat yoghurt made with the same milk as its comparator. Keep the 600 mL study portion.

[Hillesheim et al. (2025) · Figure 2A and D](https://pmc.ncbi.nlm.nih.gov/articles/PMC12519632/#Fig2) · [Lactase](https://www.uniprot.org/uniprotkb/P09848/entry) · [PubChem · β-Lactose](https://pubchem.ncbi.nlm.nih.gov/compound/6134) · [PubChem · β-D-Galactose](https://pubchem.ncbi.nlm.nih.gov/compound/439353) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [ATP-sensitive potassium pore](https://pubmed.ncbi.nlm.nih.gov/24134160/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

<a id="event-cheese"></a>

##### 086 · Low-fat Cheddar

Exposure and tissue context · Oral · [Definition](data/events/foods/dairy/cheese.json) · [Recording](data/recordings/foods/dairy/cheese.json)

- **Milk & Cheddar** · Figure estimate · 0–300 minutes · 14 samples · Plasma leucine (µmol/L)

**Also accepts** · cheddar, cheese, 65 g of low-fat cheddar aged for one month

**Molecular views** · [Leucine uptake (9KXX)](https://www.rcsb.org/structure/9KXX) · [Leucine at LAT1 (8X0W)](https://www.rcsb.org/structure/8X0W) · [Leucine · human Sestrin2 (5DJ4)](https://www.rcsb.org/structure/5DJ4)

**Deposited components** · Leucine · L-Leucine

**Reference structures for concentration samples** · L-Leucine

This young Cheddar does not represent all cheeses.

[de Hart et al. (2021) · Figure 3B](https://pmc.ncbi.nlm.nih.gov/articles/PMC7917914/#nutrients-13-00614-f003) · [Leucine uptake](https://www.cambridge.org/core/journals/proceedings-of-the-nutrition-society/article/nutrient-sensing-and-signalling-by-the-gut/EC7715600405C5816D5F996C6217FAC7) · [UniProt · Q695T7](https://www.uniprot.org/uniprotkb/Q695T7) · [PubChem · L-Leucine](https://pubchem.ncbi.nlm.nih.gov/compound/6106) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Leucine at LAT1](https://pmc.ncbi.nlm.nih.gov/articles/PMC2867366/) · [UniProt · Q01650](https://www.uniprot.org/uniprotkb/Q01650)

#### Fats and oils

<a id="event-butter"></a>

##### 087 · Butter in a semolina breakfast

Exposure and tissue context · Oral · [Definition](data/events/foods/fats/butter.json) · [Recording](data/recordings/foods/fats/butter.json)

- **Butter & olive oil** · Figure estimate · 0–420 minutes · 5 samples · Change in plasma triglycerides (mmol/L), Free fatty acids in plasma (mmol/L)

**Also accepts** · butter, breakfast with 42 g butter

**Molecular views** · [Pancreatic lipase (1N8S) · Release of the second fatty acid (1N8S)](https://www.rcsb.org/structure/1N8S) · [Triglyceride assembly in the intestinal cell (6VP0)](https://www.rcsb.org/structure/6VP0) · [Lipoprotein lipase (6E7K)](https://www.rcsb.org/structure/6E7K) · [Palmitate in albumin (1E7H)](https://www.rcsb.org/structure/1E7H)

**Deposited components** · Oleoyl-CoA · Palmitic acid

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The study measured the complete breakfast. The butter provided 35 g of added fat.

[Svensson, Rosenquist and Ohlsson (2011) · Figure 1A and B](https://pmc.ncbi.nlm.nih.gov/articles/PMC3141546/#F1) · [Intestinal lipid transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC7000543/) · [Pancreatic lipase](https://pmc.ncbi.nlm.nih.gov/articles/PMC2692399/) · [PubChem · Tripalmitin](https://pubchem.ncbi.nlm.nih.gov/compound/11147) · [PubChem · Glycerol](https://pubchem.ncbi.nlm.nih.gov/compound/753) · [PubChem · Palmitic acid](https://pubchem.ncbi.nlm.nih.gov/compound/985) · [PubChem · 1,2-Dipalmitoyl-sn-glycerol](https://pubchem.ncbi.nlm.nih.gov/compound/644078) · [PubChem · 2-Palmitoylglycerol](https://pubchem.ncbi.nlm.nih.gov/compound/123409) · [Triglyceride assembly in the intestinal cell](https://www.nature.com/articles/s41586-020-2280-2) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [UniProt · O75907](https://www.uniprot.org/uniprotkb/O75907) · [Oleoyl-CoA · 3VV](https://www.rcsb.org/ligand/3VV) · [Palmitate in albumin](https://pubmed.ncbi.nlm.nih.gov/29099975/)

<a id="event-olive-oil"></a>

##### 088 · Olive oil in a semolina breakfast

Exposure and tissue context · Oral · [Definition](data/events/foods/fats/olive-oil.json) · [Recording](data/recordings/foods/fats/olive-oil.json)

- **Butter & olive oil** · Figure estimate · 0–420 minutes · 5 samples · Change in plasma triglycerides (mmol/L), Free fatty acids in plasma (mmol/L)

**Also accepts** · extra-virgin olive oil, olive oil, breakfast with 35 g extra-virgin olive oil

**Molecular views** · [Pancreatic lipase (1N8S) · Release of the second fatty acid (1N8S)](https://www.rcsb.org/structure/1N8S) · [Triglyceride assembly in the intestinal cell (6VP0)](https://www.rcsb.org/structure/6VP0) · [Lipoprotein lipase (6E7K)](https://www.rcsb.org/structure/6E7K) · [Oleate in albumin (1GNI)](https://www.rcsb.org/structure/1GNI)

**Deposited components** · Oleoyl-CoA · Oleic acid

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The fixed breakfast is shared with the butter comparison. This curve cannot be used for olive oil taken alone.

[Svensson, Rosenquist and Ohlsson (2011) · Figure 1A and B](https://pmc.ncbi.nlm.nih.gov/articles/PMC3141546/#F1) · [Intestinal lipid transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC7000543/) · [Pancreatic lipase](https://pmc.ncbi.nlm.nih.gov/articles/PMC2692399/) · [PubChem · Triolein](https://pubchem.ncbi.nlm.nih.gov/compound/5497163) · [PubChem · Glycerol](https://pubchem.ncbi.nlm.nih.gov/compound/753) · [PubChem · Oleic acid](https://pubchem.ncbi.nlm.nih.gov/compound/445639) · [PubChem · 1,2-Dioleoyl-sn-glycerol](https://pubchem.ncbi.nlm.nih.gov/compound/9543716) · [PubChem · 2-Oleoylglycerol](https://pubchem.ncbi.nlm.nih.gov/compound/5319879) · [Triglyceride assembly in the intestinal cell](https://www.nature.com/articles/s41586-020-2280-2) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [UniProt · O75907](https://www.uniprot.org/uniprotkb/O75907) · [Oleoyl-CoA · 3VV](https://www.rcsb.org/ligand/3VV) · [Oleate in albumin](https://pubmed.ncbi.nlm.nih.gov/29099975/)

#### Isolated sugars

<a id="event-glucose"></a>

##### 089 · Glucose in water

Exposure and tissue context · oral · [Definition](data/events/foods/sugars/glucose.json) · [Recording](data/recordings/foods/sugars/glucose.json)

- **Glucose model** · Model run · 0–240 minutes · 241 samples · Plasma glucose (mmol/L), Plasma insulin (µIU/mL), Gut glucose (mg)
- **Two sugars** · Study means · 15–120 minutes · 5 samples · Blood glucose (% change), Blood insulin (% change)
- **Four groups** · Study means · 0–120 minutes · 4 samples · Plasma glucose (mg/dL), Insulin (µU/mL)

**Also accepts** · dextrose, oral glucose, pure glucose

**Molecular views** · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Glucose phosphorylation (3FGU) · Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU) · [ATP-sensitive potassium pore (6C3O)](https://www.rcsb.org/structure/6C3O) · [Glucose · human GLUT3 transporter (4ZW9)](https://www.rcsb.org/structure/4ZW9)

**Deposited components** · Glucose · 4-Deoxy-4-fluoro-β-D-glucose · β-D-Glucose · ATP

**Reference structures for concentration samples** · β-D-Glucose

Keep study arms and virtual model distinct. Body appearance cannot choose a response group.

[Maas et al.](https://doi.org/10.1177/1932296814562607) · [E-DES teaching notebook](https://github.com/shauna-odonovan/Parameter_Indentifiability_EDES/blob/bb4548da15227da5b9ed67337070cc3e19f7766e/EDES_Model_Identifiability.ipynb) · [BioModels record via Eindhoven University of Technology](https://research.tue.nl/en/datasets/edes10/) · [Alkhudaydi and Spencer, Tables 3 and 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC12430597/) · [Publisher](https://www.mdpi.com/2072-6643/17/17/2849) · [Takahashi et al., Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC5831567/#tab2) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Glucose phosphorylation](https://pubmed.ncbi.nlm.nih.gov/17956314/) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427) · [ATP-sensitive potassium pore](https://pubmed.ncbi.nlm.nih.gov/24134160/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [UniProt · P11169](https://www.uniprot.org/uniprotkb/P11169)

<a id="event-sucrose"></a>

##### 090 · Table sugar in water

Exposure and tissue context · oral · [Definition](data/events/foods/sugars/sucrose.json) · [Recording](data/recordings/foods/sugars/sucrose.json)

- **Two sugars** · Study means · 15–120 minutes · 5 samples · Blood glucose (% change), Blood insulin (% change)

**Also accepts** · sucrose, sugar water, table sugar

**Molecular views** · [Sucrase (prediction)](https://alphafold.ebi.ac.uk/entry/P14410) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Fructose transporter GLUT5 (prediction)](https://alphafold.ebi.ac.uk/entry/P22732) · [ATP-sensitive potassium pore (6C3O)](https://www.rcsb.org/structure/6C3O) · [Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU)

**Deposited components** · Glucose · 4-Deoxy-4-fluoro-β-D-glucose · ATP

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The sucrose arm is a group-average replay. No simulated fructose path or individual responses.

[Alkhudaydi and Spencer, Tables 3 and 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC12430597/) · [Publisher](https://www.mdpi.com/2072-6643/17/17/2849) · [Sucrase](https://pmc.ncbi.nlm.nih.gov/articles/PMC5491789/) · [PubChem · Sucrose](https://pubchem.ncbi.nlm.nih.gov/compound/5988) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Fructofuranose](https://pubchem.ncbi.nlm.nih.gov/compound/439709) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Fructose transporter GLUT5](https://www.uniprot.org/uniprotkb/P22732/entry) · [UniProt · P22732](https://www.uniprot.org/uniprotkb/P22732) · [ATP-sensitive potassium pore](https://pubmed.ncbi.nlm.nih.gov/24134160/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

#### Reference meal

<a id="event-standard-meal"></a>

##### 091 · Standard meal

Fluid and nutrient balance · [Definition](data/events/foods/meals/standard.json) · [Recording](data/recordings/foods/meals/standard.json) · [Transport](data/transport/foods/meals/standard.json)

- **Nutrition** · Pulse recording · 0–21600 seconds · 335 samples · Carbohydrate in stomach (g), Protein in stomach (g), Blood glucose (mg/dL), Insulin synthesis (pmol/min)

**Molecular views** · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Glucose at glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU) · [ATP-sensitive potassium pore (6C3O)](https://www.rcsb.org/structure/6C3O)

**Deposited components** · 4-Deoxy-4-fluoro-β-D-glucose · β-D-Glucose · ATP

**Reference structures for concentration samples** · β-D-Glucose

The run begins with the default meal already present. It cannot identify individual foods or compute a custom meal.

[Nutrition](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/nutrition/Nutrition.json) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Glucose at glucokinase](https://pubmed.ncbi.nlm.nih.gov/3510141/) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427) · [ATP-sensitive potassium pore](https://pubmed.ncbi.nlm.nih.gov/24134160/) · [UniProt · Q14654](https://www.uniprot.org/uniprotkb/Q14654) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

#### Mixed meals

<a id="event-rice-beans"></a>

##### 092 · Rice and beans

Exposure and tissue context · Oral · [Definition](data/events/foods/meals/rice-beans.json) · [Recording](data/recordings/foods/meals/rice-beans.json)

- **Rice and beans** · Study means · 0–120 minutes · 5 samples · Blood glucose (mg/dL)

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Glucose phosphorylation (3FGU) · Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU)

**Deposited components** · Glucose · 4-Deoxy-4-fluoro-β-D-glucose · β-D-Glucose

**Reference structures for concentration samples** · β-D-Glucose

Compare each meal to its own group reference. Preserve baseline and sampling times. Do not rank meals as if each person tried all three. Table 3 and the Figure 1 caption disagree at 30 minutes for group A. This extraction follows Table 3. Check the discrepancy before public release.

[Study](https://doi.org/10.1002/fsn3.550) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Glucose phosphorylation](https://pubmed.ncbi.nlm.nih.gov/17956314/) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427)

<a id="event-rice-plantain"></a>

##### 093 · Rice and fried ripe plantain

Exposure and tissue context · Oral · [Definition](data/events/foods/meals/rice-plantain.json) · [Recording](data/recordings/foods/meals/rice-plantain.json)

- **Rice and fried ripe plantain** · Study means · 0–120 minutes · 5 samples · Blood glucose (mg/dL)

**Also accepts** · rice and plantain

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Glucose phosphorylation (3FGU) · Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU)

**Deposited components** · Glucose · 4-Deoxy-4-fluoro-β-D-glucose · β-D-Glucose

**Reference structures for concentration samples** · β-D-Glucose

Compare each meal to its own group reference. Preserve baseline and sampling times. Do not rank meals as if each person tried all three. Table 3 and the Figure 1 caption disagree at 30 minutes for group A. This extraction follows Table 3. Check the discrepancy before public release.

[Study](https://doi.org/10.1002/fsn3.550) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Glucose phosphorylation](https://pubmed.ncbi.nlm.nih.gov/17956314/) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427)

<a id="event-beans-plantain"></a>

##### 094 · Beans and fried ripe plantain

Exposure and tissue context · Oral · [Definition](data/events/foods/meals/beans-plantain.json) · [Recording](data/recordings/foods/meals/beans-plantain.json)

- **Beans and fried ripe plantain** · Study means · 0–120 minutes · 5 samples · Blood glucose (mg/dL)

**Also accepts** · beans and plantain

**Molecular views** · [Pancreatic α-amylase (1HNY)](https://www.rcsb.org/structure/1HNY) · [Brush-border maltase (2QLY)](https://www.rcsb.org/structure/2QLY) · [Sodium–glucose cotransporter (7SLA)](https://www.rcsb.org/structure/7SLA) · [Sugar enclosed by the intestinal transporter (7YNI)](https://www.rcsb.org/structure/7YNI) · [Glucose phosphorylation (3FGU) · Glucose · human glucokinase (3FGU)](https://www.rcsb.org/structure/3FGU)

**Deposited components** · Glucose · 4-Deoxy-4-fluoro-β-D-glucose · β-D-Glucose

**Reference structures for concentration samples** · β-D-Glucose

Compare each meal to its own group reference. Preserve baseline and sampling times. Do not rank meals as if each person tried all three. Table 3 and the Figure 1 caption disagree at 30 minutes for group A. This extraction follows Table 3. Check the discrepancy before public release.

[Study](https://doi.org/10.1002/fsn3.550) · [Pancreatic α-amylase](https://www1.rcsb.org/structure/1HNY) · [PubChem · Maltotriose](https://pubchem.ncbi.nlm.nih.gov/compound/92146) · [PubChem · Maltose](https://pubchem.ncbi.nlm.nih.gov/compound/6255) · [Brush-border maltase](https://pubmed.ncbi.nlm.nih.gov/18036614/) · [PubChem · α-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/79025) · [PubChem · β-D-Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/64689) · [Sodium–glucose cotransporter](https://pubmed.ncbi.nlm.nih.gov/8599647/) · [UniProt · P13866](https://www.uniprot.org/uniprotkb/P13866) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Sugar enclosed by the intestinal transporter](https://www.nature.com/articles/s41467-023-38720-1) · [4-Deoxy-4-fluoro-β-D-glucose · KQC](https://www.rcsb.org/ligand/KQC) · [Glucose phosphorylation](https://pubmed.ncbi.nlm.nih.gov/17956314/) · [PubChem · β-D-Glucose 6-phosphate](https://pubchem.ncbi.nlm.nih.gov/compound/439427)

[All events](#events) · [Sources and credits](#credits)

<a id="events-drinks"></a>

### Drinks

#### Water

<a id="event-water"></a>

##### 095 · Plain water

Fluid and nutrient balance · [Definition](data/events/drinks/water.json) · [Recording](data/recordings/drinks/water.json) · [Transport](data/transport/drinks/water.json)

- **Water Ingestion** · Pulse recording · 0–3600 seconds · 295 samples · Water in stomach (mL), Blood volume (L), Blood sodium (g/L)

**Molecular views** · [Control of water reabsorption (7R0C)](https://www.rcsb.org/structure/7R0C) · [Water through aquaporin-2 (4NEF)](https://www.rcsb.org/structure/4NEF) · [Aquaporin-1 (7UZE)](https://www.rcsb.org/structure/7UZE)

**Deposited components** · Vasopressin · Water oxygen

**Reference structures for concentration samples** · Sodium ion

The stomach measurement stops at 41 min 57.98 s. Leave the gap blank.

[WaterIngestion](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/nutrition/WaterIngestion.json) · [Control of water reabsorption](https://pubmed.ncbi.nlm.nih.gov/2529782/) · [UniProt · P30518](https://www.uniprot.org/uniprotkb/P30518) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Water through aquaporin-2](https://pmc.ncbi.nlm.nih.gov/articles/PMC4035913/) · [UniProt · P41181](https://www.uniprot.org/uniprotkb/P41181) · [Aquaporin-1](https://pubmed.ncbi.nlm.nih.gov/14514735/) · [UniProt · P29972](https://www.uniprot.org/uniprotkb/P29972) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA)

<a id="event-water-with-sodium"></a>

##### 096 · Water with added sodium

Fluid and nutrient balance · [Definition](data/events/drinks/sodium.json) · [Recording](data/recordings/drinks/sodium.json) · [Transport](data/transport/drinks/sodium.json)

- **Sodium Ingestion** · Pulse recording · 0–3600 seconds · 336 samples · Water in stomach (mL), Blood volume (L), Blood sodium (g/L)

**Also accepts** · salt water, sodium water

**Molecular views** · [Sodium-bound pump (7E21)](https://www.rcsb.org/structure/7E21) · [Potassium-bound pump (7E20)](https://www.rcsb.org/structure/7E20)

**Deposited components** · Three sodium ions · Two potassium ions

**Reference structures for concentration samples** · Sodium ion

Only the tested pair. No arbitrary salt levels, named sports drinks or hydration recommendations.

[SodiumIngestion](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/nutrition/SodiumIngestion.json) · [UniProt · P05023](https://www.uniprot.org/uniprotkb/P05023) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Potassium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/35895329/) · [Potassium ion · K](https://www.rcsb.org/ligand/K) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

#### Caffeinated drinks

<a id="event-coffee"></a>

##### 097 · Coffee or espresso

Caffeine and metabolites · oral · [Definition](data/events/drinks/coffee.json) · [Recording](data/recordings/drinks/coffee.json) · [Parameters](data/parameters/caffeine.json)

- **Coffee** · 55 model outputs · [Reference time course](data/parameters/caffeine-tour.json)

**Also accepts** · caffeine, coffee, espresso

**Molecular views** · [Caffeine · A₂A receptor (5MZP)](https://www.rcsb.org/structure/5MZP) · [Adenosine · A₂A receptor (2YDO)](https://www.rcsb.org/structure/2YDO) · [Heme · human CYP1A2 (2HI4)](https://www.rcsb.org/structure/2HI4)

**Deposited components** · Caffeine · Adenosine · Heme

**Reference structures for concentration samples** · Caffeine, Paraxanthine

Coffee, espresso and caffeine share one fixed example. No brew-specific, alertness or sleep prediction.

[PubChem · Caffeine](https://pubchem.ncbi.nlm.nih.gov/compound/2519) · [PubChem · Paraxanthine](https://pubchem.ncbi.nlm.nih.gov/compound/4687) · [PubChem · Adenosine](https://pubchem.ncbi.nlm.nih.gov/compound/60961) · [Heme · HEM](https://www.rcsb.org/ligand/HEM)

<a id="event-energy-drink-caffeine"></a>

##### 098 · Energy drink, caffeine only

Caffeine and metabolites · oral · [Definition](data/events/drinks/energy.json) · [Recording](data/recordings/drinks/energy.json) · [Parameters](data/parameters/caffeine.json)

- **Energy drink** · 55 model outputs · [Reference time course](data/parameters/caffeine-tour.json)

**Also accepts** · caffeine in an energy drink, energy drinks, energy drink, energy drink caffeine, energy drink caffeine only

**Molecular views** · [Caffeine · A₂A receptor (5MZP)](https://www.rcsb.org/structure/5MZP) · [Adenosine · A₂A receptor (2YDO)](https://www.rcsb.org/structure/2YDO) · [Heme · human CYP1A2 (2HI4)](https://www.rcsb.org/structure/2HI4)

**Deposited components** · Caffeine · Adenosine · Heme

**Reference structures for concentration samples** · Caffeine, Paraxanthine

No brand, taurine, sugar, heartbeat, alertness or combined drink model.

[White et al., caffeine exposure](https://pmc.ncbi.nlm.nih.gov/articles/PMC4898153/) · [Miles-Chan et al., beverage comparison](https://pmc.ncbi.nlm.nih.gov/articles/PMC4393199/) · [PubChem · Caffeine](https://pubchem.ncbi.nlm.nih.gov/compound/2519) · [PubChem · Paraxanthine](https://pubchem.ncbi.nlm.nih.gov/compound/4687) · [PubChem · Adenosine](https://pubchem.ncbi.nlm.nih.gov/compound/60961) · [Heme · HEM](https://www.rcsb.org/ligand/HEM)

#### Alcohol

<a id="event-ethanol"></a>

##### 099 · Alcoholic drink, ethanol only

Exposure and tissue context · oral · [Definition](data/events/drinks/ethanol.json) · [Recording](data/recordings/drinks/ethanol.json)

- **Alcoholic drink, ethanol only** · Fixed model run · 0–8 hours · 961 samples · Arterial ethanol (mmol/L), Brain ethanol (mmol/L), Liver ethanol (mmol/L), Arterial acetaldehyde (µmol/L), Liver acetaldehyde (µmol/L), Portal ethanol (mmol/L), Stomach contents (mmol), Intestinal contents (mmol), Stomach tissue (mmol), Intestinal tissue (mmol), Lung tissue (mmol), Gastric removal (mmol), Hepatic conversion (mmol), Acetaldehyde removal (mmol), Mixed venous ethanol (mmol/L), Gastrointestinal venous ethanol (mmol/L), Splenic and pancreatic venous ethanol (mmol/L), Hepatic venous ethanol (mmol/L), Cerebral venous ethanol (mmol/L), Renal venous ethanol (mmol/L), Coronary sinus ethanol (mmol/L), Pulmonary venous ethanol (mmol/L), Mixed venous acetaldehyde (µmol/L), Gastrointestinal venous acetaldehyde (µmol/L), Splenic and pancreatic venous acetaldehyde (µmol/L), Hepatic venous acetaldehyde (µmol/L), Cerebral venous acetaldehyde (µmol/L), Renal venous acetaldehyde (µmol/L), Coronary sinus acetaldehyde (µmol/L), Pulmonary venous acetaldehyde (µmol/L), Portal acetaldehyde (µmol/L)

**Also accepts** · alcohol, ethanol

**Molecular views** · [Alcohol dehydrogenase (1HSZ)](https://www.rcsb.org/structure/1HSZ) · [Aldehyde dehydrogenase 2 (1O00)](https://www.rcsb.org/structure/1O00) · [NMDA receptor (6IRA)](https://www.rcsb.org/structure/6IRA)

**Deposited components** · Zinc and NAD⁺ · Magnesium and NAD⁺

**Reference structures for concentration samples** · Ethanol, Acetaldehyde

This is a modified model with no whole-body metabolic optimizer. The reference remains male on either atlas. No individual blood alcohol, impairment or driving estimate.

[NMDA receptor current](https://pubmed.ncbi.nlm.nih.gov/2467382/) · [GluN1 sensitivity](https://pubmed.ncbi.nlm.nih.gov/11572853/) · [Blood–brain barrier](https://pmc.ncbi.nlm.nih.gov/articles/PMC4314297/) · [Playback reference](https://doi.org/10.1371/journal.pcbi.1009110) · [ethanol pbpk model](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Zhu_2021_ethanol_pbpk.R) · [MATLAB driver](https://github.com/LMSE/HH-PBPK-Ethanol/blob/b14305aedf548f341dec41100c418010b0e16cce/main.m) · [Equations](https://github.com/LMSE/HH-PBPK-Ethanol/blob/b14305aedf548f341dec41100c418010b0e16cce/ODE.m) · [Alcohol dehydrogenase](https://pmc.ncbi.nlm.nih.gov/articles/PMC6527027/) · [NAD (oxidized) · NAD](https://www.rcsb.org/ligand/NAD) · [Zinc ion · Hydration](https://www.mdpi.com/2673-8015/2/3/14) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Zinc ion · ZN](https://www.rcsb.org/ligand/ZN) · [PubChem · Ethanol](https://pubchem.ncbi.nlm.nih.gov/compound/702) · [PubChem · Acetaldehyde](https://pubchem.ncbi.nlm.nih.gov/compound/177) · [Aldehyde dehydrogenase 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC6541449/) · [Mitochondrial membranes](https://pmc.ncbi.nlm.nih.gov/articles/PMC3161574/) · [Magnesium ion · MG](https://www.rcsb.org/ligand/MG) · [PubChem · Acetate](https://pubchem.ncbi.nlm.nih.gov/compound/175) · [UniProt · Q05586](https://www.uniprot.org/uniprotkb/Q05586)

[All events](#events) · [Sources and credits](#credits)

<a id="events-vitamins"></a>

### Vitamins

<a id="event-vitamin-c"></a>

#### 100 · Vitamin C tablet

Exposure and tissue context · oral chewable tablet · [Definition](data/events/vitamins/c.json) · [Recording](data/recordings/vitamins/c.json)

- **Plasma ascorbate** · Figure estimate · 0–480 minutes · 13 samples · Plasma ascorbate change (µmol/L)
- **Urinary ascorbate** · Figure estimate · 0–480 minutes · 9 samples · Urinary ascorbate change (µmol/mmol creatinine), Plasma ascorbate change (µmol/L)

**Also accepts** · ascorbic acid, vitamin c

**Molecular views** · [Vitamin C transport (8JF1)](https://www.rcsb.org/structure/8JF1) · [Ascorbate · human SVCT1 transporter (8JEW)](https://www.rcsb.org/structure/8JEW)

**Deposited components** · Ascorbate

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

No immune protection claim or extrapolation to other vitamins.

[Carr et al., Figures 2 and 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC3847741/) · [Publisher](https://www.mdpi.com/2072-6643/5/11/4451) · [Vitamin C transport](https://pmc.ncbi.nlm.nih.gov/articles/PMC4959991/) · [UniProt · Q9UHI7](https://www.uniprot.org/uniprotkb/Q9UHI7) · [PubChem · Ascorbate](https://pubchem.ncbi.nlm.nih.gov/compound/54679076) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA)

<a id="event-vitamin-d3"></a>

#### 101 · Vitamin D3

Exposure and tissue context · oral · [Definition](data/events/vitamins/d3.json) · [Recording](data/recordings/vitamins/d3.json)

- **Vitamin D3 · two weeks** · Fixed model run · 0–336 hours · 57 samples · Venous D3 (nmol/L), Venous 25(OH)D3 (nmol/L)

**Also accepts** · cholecalciferol

**Molecular views** · [Vitamin D 25-hydroxylation (3C6G)](https://www.rcsb.org/structure/3C6G) · [25-hydroxyvitamin D₃ · human vitamin D binding protein (1J78)](https://www.rcsb.org/structure/1J78)

**Deposited components** · 25-hydroxyvitamin D₃ · Cholecalciferol

**Reference structures for concentration samples** · Cholecalciferol, Calcifediol

No deficiency diagnosis, supplement plan or instantaneous effect.

[Huang and You plus supporting information](https://pmc.ncbi.nlm.nih.gov/articles/PMC8302240/) · [Alternative R implementation](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Huang_2021_cholecalciferol_pbpk.R) · [Vitamin D 25-hydroxylation](https://pubmed.ncbi.nlm.nih.gov/18511070/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Cholecalciferol](https://pubchem.ncbi.nlm.nih.gov/compound/5280795) · [PubChem · Calcifediol](https://pubchem.ncbi.nlm.nih.gov/compound/5283731)

[All events](#events) · [Sources and credits](#credits)

<a id="events-supplements"></a>

### Other supplements

#### Creatine

<a id="event-creatine-monohydrate"></a>

##### 102 · Creatine monohydrate

Exposure and tissue context · oral · [Definition](data/events/supplements/creatine.json) · [Recording](data/recordings/supplements/creatine.json)

- **Creatine** · Study means · 0–480 minutes · 9 samples · Plasma creatine (% of peak)

**Molecular views** · [Phosphocreatine formation (1I0E)](https://www.rcsb.org/structure/1I0E) · [Creatine · human creatine transporter (9KRH)](https://www.rcsb.org/structure/9KRH)

**Deposited components** · Creatine

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

No muscle gain, muscle saturation, strength or exercise predictions.

[Jäger et al., Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC2206055/#T2) · [Phosphocreatine formation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3129826/) · [PubChem · Creatine](https://pubchem.ncbi.nlm.nih.gov/compound/586) · [Conformer · Creatine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000024A00000007/SDF) · [PubChem · Phosphocreatine](https://pubchem.ncbi.nlm.nih.gov/compound/9548602) · [Conformer · Phosphocreatine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0091B33A0000002B/SDF) · [UniProt · P48029](https://www.uniprot.org/uniprotkb/P48029)

#### Melatonin

<a id="event-melatonin"></a>

##### 103 · Melatonin

Exposure and tissue context · oral capsule · [Definition](data/events/supplements/melatonin.json) · [Recording](data/recordings/supplements/melatonin.json)

- **Melatonin · two release profiles** · Figure estimate · 0–480 minutes · 16 samples · Plasma melatonin (pg/mL)

**Also accepts** · immediate release, sustained release

**Molecular views** · [Melatonin hydroxylation (2HI4)](https://www.rcsb.org/structure/2HI4) · [Sulfation of hydroxymelatonin (1LS6)](https://www.rcsb.org/structure/1LS6) · [Melatonin receptor MT1 (6ME4)](https://www.rcsb.org/structure/6ME4)

**Deposited components** · Heme · 3′-Phosphoadenosine 5′-phosphate

**Reference structures for concentration samples** · Melatonin

No sleep onset, duration, quality or personal circadian prediction.

[Thanawala et al., Figure 2 and Table 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC11510348/) · [Publisher](https://www.mdpi.com/1999-4923/16/10/1248) · [Melatonin hydroxylation](https://pubmed.ncbi.nlm.nih.gov/15616152) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Melatonin](https://pubchem.ncbi.nlm.nih.gov/compound/896) · [PubChem · 6-Hydroxymelatonin](https://pubchem.ncbi.nlm.nih.gov/compound/1864) · [Sulfation of hydroxymelatonin](https://pubmed.ncbi.nlm.nih.gov/26577053/) · [3′-Phosphoadenosine 5′-phosphate · A3P](https://www.rcsb.org/ligand/A3P) · [PubChem · 6-Sulfatoxymelatonin](https://pubchem.ncbi.nlm.nih.gov/compound/65096) · [Melatonin receptor MT1](https://pubmed.ncbi.nlm.nih.gov/17072839) · [UniProt · P48039](https://www.uniprot.org/uniprotkb/P48039)

[All events](#events) · [Sources and credits](#credits)

<a id="events-nicotine"></a>

### Nicotine products

#### Inhaled

<a id="event-cigarette-nicotine"></a>

##### 104 · Cigarette, nicotine only

Exposure and tissue context · inhaled, cigarette · [Definition](data/events/nicotine/cigarette.json) · [Recording](data/recordings/nicotine/cigarette.json)

- **Cigarette, nicotine only · Run 1** · PK-Sim recording · 0–100 percent · 303 samples · Brain tissue (% of own peak), Peripheral venous plasma (% of own peak)
- **Cigarette, nicotine only · Run 2** · PK-Sim recording · 0–100 percent · 303 samples · Brain tissue (% of own peak), Peripheral venous plasma (% of own peak)

**Also accepts** · nicotine from a cigarette, smoking, cigarette

**Molecular views** · [α4β2 nicotine site (5KXI)](https://www.rcsb.org/structure/5KXI) · [Nicotine oxidation (4EJJ)](https://www.rcsb.org/structure/4EJJ) · [Nicotine · α7 nicotinic receptor (9LH9)](https://www.rcsb.org/structure/9LH9)

**Deposited components** · Nicotine

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Nicotine only. No smoke mixture, vaping, lung injury, addiction or effectiveness claim.

[Kovar et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC7467963/) · [Open Systems Pharmacology](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/README.md) · [PK-Sim project](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/Nicotine-Cotinine-PBPK-Model.pksim5) · [UniProt · P43681](https://www.uniprot.org/uniprotkb/P43681) · [PubChem · Nicotine](https://pubchem.ncbi.nlm.nih.gov/compound/89594) · [Nicotine oxidation](https://pmc.ncbi.nlm.nih.gov/articles/PMC8167289/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Cotinine](https://pubchem.ncbi.nlm.nih.gov/compound/854019) · [UniProt · P36544](https://www.uniprot.org/uniprotkb/P36544)

#### Gum

<a id="event-nicotine-gum"></a>

##### 105 · Nicotine gum

Exposure and tissue context · oral mucosa and swallowed fraction · [Definition](data/events/nicotine/gum.json) · [Recording](data/recordings/nicotine/gum.json)

- **Nicotine gum · Run 1** · PK-Sim recording · 0–100 percent · 303 samples · Brain tissue (% of own peak), Peripheral venous plasma (% of own peak)
- **Nicotine gum · Run 2** · PK-Sim recording · 0–100 percent · 303 samples · Brain tissue (% of own peak), Peripheral venous plasma (% of own peak)
- **Nicotine gum · Run 3** · PK-Sim recording · 0–100 percent · 303 samples · Brain tissue (% of own peak), Peripheral venous plasma (% of own peak)

**Molecular views** · [α4β2 nicotine site (5KXI)](https://www.rcsb.org/structure/5KXI) · [Nicotine oxidation (4EJJ)](https://www.rcsb.org/structure/4EJJ) · [Nicotine · α7 nicotinic receptor (9LH9)](https://www.rcsb.org/structure/9LH9)

**Deposited components** · Nicotine

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Nicotine only. No smoke mixture, vaping, lung injury, addiction or effectiveness claim.

[Kovar et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC7467963/) · [Open Systems Pharmacology](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/README.md) · [PK-Sim project](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/Nicotine-Cotinine-PBPK-Model.pksim5) · [UniProt · P43681](https://www.uniprot.org/uniprotkb/P43681) · [PubChem · Nicotine](https://pubchem.ncbi.nlm.nih.gov/compound/89594) · [Nicotine oxidation](https://pmc.ncbi.nlm.nih.gov/articles/PMC8167289/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Cotinine](https://pubchem.ncbi.nlm.nih.gov/compound/854019) · [UniProt · P36544](https://www.uniprot.org/uniprotkb/P36544)

#### Patch

<a id="event-nicotine-patch"></a>

##### 106 · Nicotine patch

Exposure and tissue context · transdermal · [Definition](data/events/nicotine/patch.json) · [Recording](data/recordings/nicotine/patch.json)

- **Nicotine patch · Run 1** · PK-Sim recording · 0–100 percent · 303 samples · Brain tissue (% of own peak), Peripheral venous plasma (% of own peak)

**Also accepts** · transdermal nicotine

**Molecular views** · [α4β2 nicotine site (5KXI)](https://www.rcsb.org/structure/5KXI) · [Nicotine oxidation (4EJJ)](https://www.rcsb.org/structure/4EJJ) · [Nicotine · α7 nicotinic receptor (9LH9)](https://www.rcsb.org/structure/9LH9)

**Deposited components** · Nicotine

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Nicotine only. No smoke mixture, vaping, lung injury, addiction or effectiveness claim.

[Kovar et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC7467963/) · [Open Systems Pharmacology](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/README.md) · [PK-Sim project](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/Nicotine-Cotinine-PBPK-Model.pksim5) · [UniProt · P43681](https://www.uniprot.org/uniprotkb/P43681) · [PubChem · Nicotine](https://pubchem.ncbi.nlm.nih.gov/compound/89594) · [Nicotine oxidation](https://pmc.ncbi.nlm.nih.gov/articles/PMC8167289/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [PubChem · Cotinine](https://pubchem.ncbi.nlm.nih.gov/compound/854019) · [UniProt · P36544](https://www.uniprot.org/uniprotkb/P36544)

[All events](#events) · [Sources and credits](#credits)

<a id="events-cannabis"></a>

### Cannabis

#### Oral

<a id="event-thc-oral"></a>

##### 107 · Oral THC

Exposure and tissue context · oral · [Definition](data/events/cannabis/oral.json) · [Recording](data/recordings/cannabis/oral.json)

- **Oral THC · reference model** · Fixed model run · 0–24 hours · 241 samples · THC (ng/mL), 11-OH-THC (ng/mL), THC-COOH (ng/mL)

**Also accepts** · oral cannabis

**Molecular views** · [Hepatic THC metabolism (5W0C)](https://www.rcsb.org/structure/5W0C) · [Cannabinoid receptor CB1 (7WV9)](https://www.rcsb.org/structure/7WV9)

**Deposited components** · Heme

**Reference structures for concentration samples** · Δ9-THC, 11-Hydroxy-THC, THC-COOH

No generic cannabis, CBD-only product, intoxication score or drug test prediction.

[Li et al.](https://pubmed.ncbi.nlm.nih.gov/39831603/) · [R implementation](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Li_2025_tetrahydrocannabinol.R) · [Hepatic THC metabolism](https://pmc.ncbi.nlm.nih.gov/articles/PMC11648329/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Δ9-THC](https://pubchem.ncbi.nlm.nih.gov/compound/16078) · [PubChem · 11-Hydroxy-THC](https://pubchem.ncbi.nlm.nih.gov/compound/644022) · [PubChem · THC-COOH](https://pubchem.ncbi.nlm.nih.gov/compound/108207) · [UniProt · P21554](https://www.uniprot.org/uniprotkb/P21554)

#### Inhaled

<a id="event-thc-vaporized"></a>

##### 108 · Vaporized cannabis (track THC)

Exposure and tissue context · inhaled, vaporized medical cannabis · [Definition](data/events/cannabis/vaporized.json) · [Recording](data/recordings/cannabis/vaporized.json)

- **Vaporized cannabis · serum** · Figure estimate · 10–480 minutes · 10 samples · Serum THC (ng/mL), Serum metabolite (ng/mL), Serum metabolite (ng/mL)

**Also accepts** · vaporized thc, vaporized cannabis, vaporised cannabis

**Molecular views** · [Hepatic THC metabolism (5W0C)](https://www.rcsb.org/structure/5W0C) · [Cannabinoid receptor CB1 (7WV9)](https://www.rcsb.org/structure/7WV9)

**Deposited components** · Heme

**Reference structures for concentration samples** · Δ9-THC, 11-Hydroxy-THC, THC-COOH

Separate from oral THC and smoked products. No impairment, detection window or use advice.

[Busardò et al., Figures 3 and 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC7828520/) · [Separate inhalation model with a different protocol](https://github.com/nlmixr2/nlmixr2lib/blob/03be6dcc75eacefbef089b160fc37f2787119f2e/inst/modeldb/specificDrugs/Henthorn_2024_tetrahydrocannabinol.R) · [Hepatic THC metabolism](https://pmc.ncbi.nlm.nih.gov/articles/PMC11648329/) · [Microsomal enzyme orientation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/) · [Endoplasmic reticulum](https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Δ9-THC](https://pubchem.ncbi.nlm.nih.gov/compound/16078) · [PubChem · 11-Hydroxy-THC](https://pubchem.ncbi.nlm.nih.gov/compound/644022) · [PubChem · THC-COOH](https://pubchem.ncbi.nlm.nih.gov/compound/108207) · [UniProt · P21554](https://www.uniprot.org/uniprotkb/P21554)

[All events](#events) · [Sources and credits](#credits)

<a id="events-activities"></a>

### Physical activities

#### Exercise

<a id="event-exercise"></a>

##### 109 · Exercise and recovery

Cardiorespiratory response · [Definition](data/events/activities/exercise.json) · [Recording](data/recordings/activities/exercise.json) · [Transport](data/transport/activities/exercise.json)

- **Exercise Stages** · Pulse recording · 0–2130 seconds · 431 samples · Work rate level (fraction), Metabolic power (W), Heart rate (beats/min), Breathing rate (breaths/min), Oxygen use (mL/min)
- **Exercise VO2max** · Pulse recording · 0–690 seconds · 422 samples · Heart rate (beats/min), Breathing rate (breaths/min), Oxygen use (mL/min), Metabolic power (W), Sweat rate (mg/min)

**Also accepts** · workout, exercising, physical activity

**Molecular views** · [Oxygenated hemoglobin (2DN1)](https://www.rcsb.org/structure/2DN1) · [Creatine kinase (1I0E) · ATP replenishment (1I0E)](https://www.rcsb.org/structure/1I0E)

**Deposited components** · Oxygen-bound heme

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Fixed reference scenario only. No prediction for the person looking at it.

[ExerciseStages](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/energyenvironment/ExerciseStages.json) · [ExerciseVO2max](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/energyenvironment/ExerciseVO2max.json) · [Oxygenated hemoglobin](https://pubmed.ncbi.nlm.nih.gov/16765986/) · [PubChem · Oxygen](https://pubchem.ncbi.nlm.nih.gov/compound/977) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [Creatine kinase](https://pubmed.ncbi.nlm.nih.gov/28286928/) · [PubChem · Phosphocreatine](https://pubchem.ncbi.nlm.nih.gov/compound/9548602) · [Conformer · Phosphocreatine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0091B33A0000002B/SDF) · [PubChem · Creatine](https://pubchem.ncbi.nlm.nih.gov/compound/586) · [Conformer · Creatine](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000024A00000007/SDF) · [PubChem · ADP](https://pubchem.ncbi.nlm.nih.gov/compound/6022) · [Conformer · ADP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000178600000111/SDF) · [PubChem · ATP](https://pubchem.ncbi.nlm.nih.gov/compound/5957) · [Conformer · ATP](https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/0000174500000096/SDF)

#### Breathing

<a id="event-breath"></a>

##### 110 · Deep breathing

Cardiorespiratory response · [Definition](data/events/activities/breathing.json) · [Recording](data/recordings/activities/breathing.json) · [Transport](data/transport/activities/breathing.json)

- **Conscious Respiration** · Pulse recording · 0–8 seconds · 245 samples · Lung volume (mL), Inspiratory flow (L/s), Expiratory flow (L/s)
- **Diaphragm and airflow** · Human recording · 0–10 seconds · 501 samples · Surface EMG (µV), Spirometer flow (L/s), Adjusted airflow (L/s), Volume change (mL)

**Also accepts** · deep breath, breathing

**Molecular views** · [Deoxygenated hemoglobin (2DN2)](https://www.rcsb.org/structure/2DN2) · [Oxygenated hemoglobin (2DN1)](https://www.rcsb.org/structure/2DN1) · [Bicarbonate exchange (7TY7)](https://www.rcsb.org/structure/7TY7) · [Carbonic anhydrase II (3D92)](https://www.rcsb.org/structure/3D92)

**Deposited components** · Heme · Oxygen-bound heme · Bicarbonate · Carbon dioxide

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The recording gives relative volume after drift correction. The nerve paths and gas transfer are modelled.

[RespiratoryEMG](https://doi.org/10.1016/j.dib.2019.104217) · [ConsciousRespiration](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/miscellaneous/ConsciousRespiration.json) · [Deoxygenated hemoglobin](https://pubmed.ncbi.nlm.nih.gov/16765986/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Oxygen](https://pubchem.ncbi.nlm.nih.gov/compound/977) · [Bicarbonate exchange](https://www.ncbi.nlm.nih.gov/books/NBK532988/) · [UniProt · P02730](https://www.uniprot.org/uniprotkb/P02730) · [PubChem · Bicarbonate](https://pubchem.ncbi.nlm.nih.gov/compound/769) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [PubChem · Carbon dioxide](https://pubchem.ncbi.nlm.nih.gov/compound/280)

[All events](#events) · [Sources and credits](#credits)

<a id="events-environment"></a>

### Environmental exposures

#### Altitude

<a id="event-altitude"></a>

##### 111 · High altitude

Cardiorespiratory response · [Definition](data/events/environment/altitude.json) · [Recording](data/recordings/environment/altitude.json) · [Transport](data/transport/environment/altitude.json)

- **High Altitude Environment Change** · Pulse recording · 0–950 seconds · 379 samples · Heart rate (beats/min), Breathing rate (breaths/min), Oxygen saturation (fraction)

**Also accepts** · altitude change

**Molecular views** · [Deoxygenated hemoglobin (2DN2)](https://www.rcsb.org/structure/2DN2) · [Oxygenated hemoglobin (2DN1)](https://www.rcsb.org/structure/2DN1) · [Bicarbonate exchange (7TY7)](https://www.rcsb.org/structure/7TY7) · [Carbonic anhydrase II (3D92)](https://www.rcsb.org/structure/3D92)

**Deposited components** · Heme · Oxygen-bound heme · Bicarbonate · Carbon dioxide

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Fixed reference scenario only. No prediction for the person looking at it.

[HighAltitudeEnvironmentChange](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/energyenvironment/HighAltitudeEnvironmentChange.json) · [Deoxygenated hemoglobin](https://pubmed.ncbi.nlm.nih.gov/16765986/) · [Heme · HEM](https://www.rcsb.org/ligand/HEM) · [PubChem · Oxygen](https://pubchem.ncbi.nlm.nih.gov/compound/977) · [Bicarbonate exchange](https://www.ncbi.nlm.nih.gov/books/NBK532988/) · [UniProt · P02730](https://www.uniprot.org/uniprotkb/P02730) · [PubChem · Bicarbonate](https://pubchem.ncbi.nlm.nih.gov/compound/769) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [PubChem · Carbon dioxide](https://pubchem.ncbi.nlm.nih.gov/compound/280)

#### Cold

<a id="event-cold-water"></a>

##### 112 · Cold-water immersion

Cardiorespiratory response · [Definition](data/events/environment/cold.json) · [Recording](data/recordings/environment/cold.json) · [Transport](data/transport/environment/cold.json)

- **Cold Water Submersion** · Pulse recording · 0–5450 seconds · 379 samples · Skin temperature (°C), Core temperature (°C), Heart rate (beats/min), Breathing rate (breaths/min)

**Also accepts** · cold plunge, cold water, submersion

**Molecular views** · [TRPM8 cold sensor (8BDC)](https://www.rcsb.org/structure/8BDC) · [Cold sensor in a membrane vesicle (9ZF0)](https://www.rcsb.org/structure/9ZF0) · [An open cold-sensor pore (8E4L) · A calcium site beside the cold sensor pore (8E4L)](https://www.rcsb.org/structure/8E4L)

**Deposited components** · Calcium ion

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Fixed reference scenario only. No prediction for the person looking at it.

[ColdWaterSubmersion](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/energyenvironment/ColdWaterSubmersion.json) · [TRPM8 cold sensor](https://pmc.ncbi.nlm.nih.gov/articles/PMC10587237/) · [UniProt · Q7Z2W7](https://www.uniprot.org/uniprotkb/Q7Z2W7) · [Cold sensor in a membrane vesicle](https://www.nature.com/articles/s41586-026-10276-2) · [UniProt · Q8R4D5](https://www.uniprot.org/uniprotkb/Q8R4D5) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA) · [Calcium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/11456545/) · [Calcium ion · CA](https://www.rcsb.org/ligand/CA)

[All events](#events) · [Sources and credits](#credits)

<a id="events-responses"></a>

### Physiological responses

#### Respiratory

<a id="event-cough"></a>

##### 113 · Coughing

Cardiorespiratory response · [Definition](data/events/responses/cough.json) · [Recording](data/recordings/responses/cough.json) · [Transport](data/transport/responses/cough.json)

- **Cough** · Pulse recording · 0–90 seconds · 364 samples · Lung volume (mL), Inspiratory flow (L/s), Expiratory flow (L/s)

**Also accepts** · cough

**Molecular views** · [Empty transmitter pocket (9DMG)](https://www.rcsb.org/structure/9DMG) · [Muscle acetylcholine receptor (9DMH)](https://www.rcsb.org/structure/9DMH) · [Clearing acetylcholine (4EY4)](https://www.rcsb.org/structure/4EY4)

**Deposited components** · Acetylcholine

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

Fixed reference scenario only. No prediction for the person looking at it.

[Cough](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/patient/Cough.json) · [UniProt · P02708](https://www.uniprot.org/uniprotkb/P02708) · [PubChem · Acetylcholine](https://pubchem.ncbi.nlm.nih.gov/compound/187) · [Clearing acetylcholine](https://pmc.ncbi.nlm.nih.gov/articles/PMC8733319/) · [PubChem · Acetate](https://pubchem.ncbi.nlm.nih.gov/compound/175) · [PubChem · Choline](https://pubchem.ncbi.nlm.nih.gov/compound/305)

#### Stress

<a id="event-stress"></a>

##### 114 · Acute stress

Cardiorespiratory response · [Definition](data/events/responses/stress.json) · [Recording](data/recordings/responses/stress.json) · [Transport](data/transport/responses/stress.json)

- **Acute Stress** · Pulse recording · 0–1820 seconds · 373 samples · Heart rate (beats/min), Breathing rate (breaths/min), Mean arterial pressure (mmHg), Blood epinephrine (µg/L)

**Also accepts** · stress

**Molecular views** · [Adrenaline synthesis (3HCD)](https://www.rcsb.org/structure/3HCD) · [Epinephrine · β₁ receptor (7BTS)](https://www.rcsb.org/structure/7BTS)

**Deposited components** · Epinephrine · Norepinephrine

**Reference structures for concentration samples** · Epinephrine

The adrenal gland illustrates the human mechanism. Pulse applies release at the renal vessels and measures systemic and aortic epinephrine.

[Physiology](https://pulse.kitware.com/_endocrine_methodology.html) · [AcuteStress](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/patient/AcuteStress.json) · [PubChem · Norepinephrine](https://pubchem.ncbi.nlm.nih.gov/compound/439260) · [PubChem · Epinephrine](https://pubchem.ncbi.nlm.nih.gov/compound/5816) · [UniProt · P08588](https://www.uniprot.org/uniprotkb/P08588)

#### Fluid balance

<a id="event-fluid-loss"></a>

##### 115 · Fluid loss through sweating

Cardiorespiratory response · [Definition](data/events/responses/fluid-loss.json) · [Recording](data/recordings/responses/fluid-loss.json) · [Transport](data/transport/responses/fluid-loss.json)

- **Moderate Dehydration With Salt Water** · Pulse recording · 0–14520 seconds · 428 samples · Blood volume (L), Blood sodium (g/dL), Sweat rate (mg/min), Heart rate (beats/min)

**Also accepts** · sweating, sweat, dehydration

**Molecular views** · [Water in the secretory coil (3D9S)](https://www.rcsb.org/structure/3D9S) · [CFTR chloride channel (5UAK)](https://www.rcsb.org/structure/5UAK) · [Sodium recovery in the duct (6WTH)](https://www.rcsb.org/structure/6WTH)

**Deposited components** · Water oxygen · Sodium ion

**Reference structures for concentration samples** · Sodium ion

Fixed reference scenario only. No prediction for the person looking at it.

[ModerateDehydrationWithSaltWater](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/data/human/adult/scenarios/nutrition/ModerateDehydrationWithSaltWater.json) · [Water in the secretory coil](https://pubmed.ncbi.nlm.nih.gov/21950762/) · [UniProt · P55064](https://www.uniprot.org/uniprotkb/P55064) · [PubChem · Water](https://pubchem.ncbi.nlm.nih.gov/compound/962) · [CFTR chloride channel](https://pubmed.ncbi.nlm.nih.gov/12548396/) · [UniProt · P13569](https://www.uniprot.org/uniprotkb/P13569) · [Chloride ion · Hydration](https://pubs.rsc.org/en/content/articlelanding/1988/dc/dc9888500137) · [Chloride ion · CL](https://www.rcsb.org/ligand/CL) · [Sodium recovery in the duct](https://pmc.ncbi.nlm.nih.gov/articles/PMC6773238/) · [Sodium ion · Hydration](https://pubmed.ncbi.nlm.nih.gov/28249415/) · [Sodium ion · NA](https://www.rcsb.org/ligand/NA)

#### Hormone references

<a id="event-menstrual-cycle"></a>

##### 116 · Menstrual cycle

Serum hormones · [Definition](data/events/responses/menstrual-cycle.json) · [Recording](data/recordings/responses/menstrual-cycle.json) · [Parameters](data/parameters/hormones.json)

- **Standardised ovulatory cycle** · Phase medians · 0–29 days · 30 samples · Estradiol (pmol/L), Luteinizing hormone (IU/L), Progesterone (nmol/L)

**Also accepts** · ovarian cycle, menstrual hormones, estradiol cycle, cycle hormones, ovulation, ovulation cycle, luteinizing hormone, progesterone, estradiol

**Molecular views** · [Luteinizing hormone (prediction)](https://alphafold.ebi.ac.uk/entry/P01229) · [Estradiol in blood (1LHU)](https://www.rcsb.org/structure/1LHU) · [Progesterone in blood (4BB2)](https://www.rcsb.org/structure/4BB2) · [Estradiol · human estrogen receptor alpha (1A52)](https://www.rcsb.org/structure/1A52) · [Progesterone · human progesterone receptor (1A28)](https://www.rcsb.org/structure/1A28)

**Deposited components** · Estradiol · Progesterone

**Reference structures for concentration samples** · Estradiol, Progesterone

The subphase medians do not describe a single person or predict fertility. The ovary and uterus appear on the female reference. The other reference keeps the same study values in a blood view. The detailed tissue and circulation illustrate anatomy. Marker density follows the relative serum value. Secretory rates and tissue concentrations are unknown.

[Anckaert et al., 2021](https://doi.org/10.1016/j.plabm.2021.e00211) · [Table 1 and Supplement S3](https://pmc.ncbi.nlm.nih.gov/articles/PMC8042396/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Cycle physiology](https://www.ncbi.nlm.nih.gov/books/NBK279054/) · [Tissue reference](https://histology.siu.edu/erg/ovary.htm) · [Luteinizing hormone](https://www.uniprot.org/uniprotkb/P01229/entry) · [Estradiol in blood](https://pubmed.ncbi.nlm.nih.gov/27113851/) · [PubChem · Estradiol](https://pubchem.ncbi.nlm.nih.gov/compound/5757) · [PubChem · Progesterone](https://pubchem.ncbi.nlm.nih.gov/compound/5994)

<a id="event-testosterone"></a>

##### 117 · Daytime testosterone

Serum hormones · [Definition](data/events/responses/testosterone.json) · [Recording](data/recordings/responses/testosterone.json) · [Parameters](data/parameters/hormones.json)

- **Daytime testosterone** · Fitted ratios · 8–16 hours · 97 samples · Total testosterone (% of 08:00)

**Also accepts** · testosterone rhythm, testosterone levels, testosterone throughout the day, daily testosterone, testosterone over the day, testosterone cycle, testosterone in blood

**Molecular views** · [Testosterone in blood (1D2S)](https://www.rcsb.org/structure/1D2S) · [Testosterone · human androgen receptor (2AM9)](https://www.rcsb.org/structure/2AM9)

**Deposited components** · Testosterone

Inspect individual structures here. A count per unit volume requires a linked absolute concentration.

The measurements refer to the study group. They cannot establish a hormone level for the selected body. Testicular anatomy is available on the male reference. The other reference retains the blood and receptor views. The detailed tissue and circulation illustrate anatomy. Marker density follows the relative serum value. Secretory rates and tissue concentrations are unknown.

[Brambilla et al., 2009](https://pubmed.ncbi.nlm.nih.gov/19088162/) · [Daytime ratios](https://pmc.ncbi.nlm.nih.gov/articles/PMC2681273/) · [Testosterone physiology](https://www.ncbi.nlm.nih.gov/books/NBK526128/) · [Tissue reference](https://histology.leeds.ac.uk/home/male/sertoli_cells/) · [Testosterone in blood](https://pubmed.ncbi.nlm.nih.gov/12065592/) · [PubChem · Testosterone](https://pubchem.ncbi.nlm.nih.gov/compound/6013)

[All events](#events) · [Sources and credits](#credits)

<a id="credits"></a>

## 12. Sources and attribution

The [research section](#research) describes the methods. The [event reference](#events) links to the studies and models for each case.

The [copyright notice](LICENSE) reserves the rights to original Human.exe code, documentation and artwork. The source records below identify the terms for third-party materials. Each [event definition](data/events/) links to its specific references. The [study records](data/sources/studies.json) and [calculation protocols](data/parameters/protocols.json) document how source data became playback inputs.

### Anatomy and molecular references

**Anatomy.** Kristen Browne and Heidi Schlehlein, HuBMAP Human Reference Atlas, 2026. *3D Reference Organ Set for Female, v1.10* (`10.48539/HBM637.DWBM.744`) and *3D Reference Organ Set for Male, v1.10* (`10.48539/HBM833.WZWN.425`). [Female source](https://cdn.humanatlas.io/digital-objects/ref-organ/united-female/v1.10/metadata.json) · [Male source](https://cdn.humanatlas.io/digital-objects/ref-organ/united-male/v1.10/metadata.json) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Includes Visible Human and Allen brain structures. Selected layers, grouped, aligned, simplified, recolored, staged and lit for Human.exe.

**Exploration models.** [MervinR07, open-anatomy-3d](https://github.com/MervinR07/open-anatomy-3d/blob/main/ATTRIBUTION.md) combines BodyParts3D, HuBMAP anatomy and a MakeHuman surface. Human.exe fits vessels and organs, reconstructs interfaces, reduces meshes for distant views and adds materials and motion. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with the MakeHuman surface under CC0.

**Vessels.** HuBMAP Human Reference Atlas [Vasculature Common Coordinate Framework](https://github.com/hubmapconsortium/hra-vccf) and [Vessel.csv](https://github.com/hubmapconsortium/hra-vccf/blob/main/Vessel.csv), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The regional network uses name matches and parent relationships. The matched table has SHA-256 `98083124c28c093bfc345d4b9726461dbe13721913d8e713b26cab12cfe48931`. The fitted bridges, reconstructed branches and local signal distribution are specific to Human.exe. [Ii et al., version 2](https://doi.org/10.5281/zenodo.14638706), CC BY 4.0, supplies 250 endpoints fitted to the cortex for the reconstructed pial trees.

**Chest and nerves.** [Rodero et al., 2021, mesh 15](https://doi.org/10.5281/zenodo.4590294), CC BY 4.0. Chamber surfaces, outer wall and fiber directions extracted and fitted to each reference. Elias Soltani, Liam Fisher, David P. Nickerson, Peter Hunter and Nat Castaneda Ruan, [SPARC whole-body model 307 v8](https://doi.org/10.26275/bbvg-gj86), 2025, CC BY 4.0. Selected nerve pathways mapped into the body frame. Biagetti, Carnielli, Crippa, Falaschetti, Scacchia, Scalise and Turchetti, [diaphragm surface EMG and airflow](https://doi.org/10.1016/j.dib.2019.104217), 2019, CC BY 4.0. The recording retains its own acquisition time.

**Digestive and urinary anatomy.** Lin, Christie and Hunter, [Generic human gastrointestinal tract scaffold](https://doi.org/10.26275/w7su-jcsw), SPARC, 2024, Creative Commons Attribution. The two walls are subdivided, fitted and deformed for playback. The [Edinburgh Gut Cell Atlas Project](https://github.com/Comparative-Pathology/GCA-Models) supplies paths from the HuBMAP Visible Human female and male models, [Burger et al., 2023](https://doi.org/10.1186/s12911-023-02111-9), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We reverse the paths, resample them between landmarks, fit them to the two references and reconstruct local folds. The [guides](data/parameters/intestine.json) identify each version and source digest. HuBMAP's united organ sets provide the Yao lymph node, kidney layers, collecting systems, bladder and pelvic anatomy. These are transformed to local landmarks. The connecting ducts include reconstructed segments. Heidi Schlehlein, Human Reference Atlas [3D Glomerulus FTU v1.0](https://cdn.humanatlas.io/digital-objects/3d-ftu/glomerulus/v1.0/metadata.json) (`10.48539/HBM523.RDFD.869`), 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The mesh is simplified, small gaps are closed and 14 capillary routes are traced. The capsule, tubular path and return network are representative additions.

**Kidney tissue.** [Zhou and colleagues](https://doi.org/10.5281/zenodo.18433676), cube 2 of S-20-28, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [importer](client/scripts/renal/scan.ts) crops and resamples a labelled volume around a glomerulus. The scan provides context for a separate Human Reference Atlas structure.

**Liver tissue.** Cheng Xing and Gary Bader, [Multiscale human liver volume electron microscopy](https://doi.org/10.5281/zenodo.17360859). Reticulum and mitochondrial labels from sections 299–319 are cropped, reconstructed in 3D, smoothed and simplified. The source and derived volume remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The local view of [PDB 2HI4](https://www.rcsb.org/structure/2HI4) uses CYP1A2 and heme with the inhibitor omitted. The separate chemical comparison does not depict an observed catalytic trajectory.

**Cortical reconstruction.** Shapson-Coe et al., [Science, 2024](https://doi.org/10.1126/science.adk4858). H01, Lichtman Lab at Harvard and Connectomics at Google. [Released data](https://h01-release.storage.googleapis.com/data.html) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Human cortical segment 751294744 and, in the interactive study, seven neighboring traces. Extracted, cropped, rescaled, recolored and rendered. The vessel mask is cropped, traced and connected to fitted vessels. The input shard has SHA-256 `018bf9e9e64e7e33847b08d5bb7029c6b9d7abc34d95f48b30d9bd7035a7e41e`.

**Membrane proteins.** [Gastric pump 6JXK](https://doi.org/10.2210/pdb6JXK/pdb) · [Abe et al.](https://doi.org/10.7554/eLife.47701) and [losartan complex 9ZXC](https://doi.org/10.2210/pdb9ZXC/pdb) · [primary article](https://doi.org/10.1073/pnas.2602538123). The viewer uses selected coordinates from the Protein Data Bank and membrane annotations from [UniProt](https://www.uniprot.org/help/license), CC BY 4.0. It adds orientation, cutaway geometry, color and movement.

**Renal transporters.** The proximal tubule uses [dapagliflozin 8HEZ](https://www.rcsb.org/structure/8HEZ) · [structure study](https://doi.org/10.1038/s41594-023-01134-0) and [empagliflozin 7VSI](https://www.rcsb.org/structure/7VSI) · [structure study](https://doi.org/10.1038/s41586-021-04212-9). Fourteen [SGLT2 membrane regions](https://www.uniprot.org/uniprotkb/P31639/entry) guide orientation.

**Predicted NKCC2 structure.** [AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk/entry/Q13621), Google DeepMind and EMBL-EBI, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [license](https://alphafold.ebi.ac.uk/assets/License-Disclaimer.pdf) · [Jumper et al.](https://doi.org/10.1038/s41586-021-03819-2). The [coordinate conversion](client/scripts/cotransporter.ts) checks the sequence against [UniProt Q13621](https://www.uniprot.org/uniprotkb/Q13621/entry). It extracts residues 175–448 and 458–646 of AF-Q13621-F1 v6, retaining 3,519 non-hydrogen atoms from 463 residues with local confidence scores of at least 70. Ten backbone intervals orient the illustration in the membrane. The viewer applies its own colors and scale. The predicted coordinates describe one protein subunit.

**Molecular structure.** Cheng et al., [PDB 5MZP](https://www.rcsb.org/structure/5MZP) · [primary article](https://doi.org/10.1016/j.str.2017.06.012). Archival coordinates under CC0. Stabilized human adenosine A₂A receptor construct with caffeine, conformer A. Selected chains and atoms, omitted fusion region, simplified protein trace and ligand bonds, rescaled and recolored.

**BodyParts3D.** “BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International”. [Source and terms](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The studio uses three reoriented and recolored upper digestive structures. The interactive atlas also restores vessels and selected internal organs from the version 4.0 geometry, corrects grouping and fits the surfaces to the two bodies.

**Airway.** Yang et al., [PDB 7DHI](https://www.rcsb.org/structure/7DHI) and [primary article](https://doi.org/10.1093/nsr/nwaa284). Selected receptor and salbutamol, simplified and recolored from CC0 coordinates.

**Cyclooxygenase.** Orlando, Lucido and Malkowski, [PDB 4PH9](https://www.rcsb.org/structure/4PH9) and [primary article](https://doi.org/10.1016/j.jsb.2014.11.005). Mouse COX-2 with ibuprofen. Selected chain and ligand, simplified and recolored from CC0 coordinates.

### Physiology, models and recorded data

**Heartbeat.** Yubing Shi and Rod Hose, University of Sheffield, *Lumped-parameter cardiovascular model with Windkessel after-load*. [PMR exposure 43](https://models.physiomeproject.org/e/43) · [pinned version](https://models.physiomeproject.org/workspace/cardiovascular_circulation_windkessel/@@file/a47dc58c5d9bfff363de6a4ab2528d4513640d76/) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The example uses eight normalized MathML identifiers and a single cycle from the numerical solution. See also Lloyd, Lawson, Hunter and Nielsen, *The CellML Model Repository*, Bioinformatics 24(18), 2122–2123 (2008).

**Pulse Physiology Simulation Engine.** © 2018–2025 Kitware, Inc. and Contributors. Selected signals, gaps and summaries derive from version 4.3.2 outputs referenced in [release 4.4.1](https://gitlab.kitware.com/physiology/engine/-/tree/REL_4_4_1). [License](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/LICENSE) · [Notice](https://gitlab.kitware.com/physiology/engine/-/blob/REL_4_4_1/NOTICE).

**Systems pharmacology.** Human.exe uses selected signals from the [dapagliflozin model v0.10.0](https://zenodo.org/records/23618447) and its control. The [reproducibility article](https://journal.physiomeproject.org/articles/S000034) by N. Nemitz, M. Elias and M. König describes v0.9.8. The [glimepiride](#event-glimepiride), [losartan](#event-losartan) and [omeprazole](#event-omeprazole) entries identify their respective archives.

**Nicotine.** [Kovar and colleagues](https://pmc.ncbi.nlm.nih.gov/articles/PMC7467963/) and the [Open Systems Pharmacology nicotine and cotinine model](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/blob/36ed2f4e3e207cf401680c77691b485c69fbe206/README.md). Each of the six selected runs has a relative time axis and independently normalized signals. The [source durations](data/parameters/intervals.json) match the case and revision of the archived simulation. The solver converts [PK-Sim minutes](https://github.com/Open-Systems-Pharmacology/docs/blob/master/appendix.md) to seconds for transit while the display retains the original percentage clock.

**Study data.** The [event catalogue](#events) identifies models, published observations, estimates from figures and study arms. Source publications and calculations have different terms. See the records for [paracetamol](data/events/medicines/pain/paracetamol.json), [aspirin](data/events/medicines/pain/aspirin.json) and [vitamin D3](data/events/vitamins/d3.json) for examples.

### Source licences and notices

| Material | Source and terms |
|---|---|
| Cortical reconstruction | [H01 project page](https://h01-release.storage.googleapis.com/landing.html), release citation, crop, segment identity, transforms and license. |
| Molecular structures | [wwPDB usage policy](https://www.wwpdb.org/about/usage-policies), [CC0](https://creativecommons.org/publicdomain/zero/1.0/), entry citation, selected chain and transformations. Published figures and site images have separate terms. |
| CellML | Windkessel [license and citation page](https://models.physiomeproject.org/e/43/MainWindKessel.cellml/license_citation), versioned model and imported dependencies. |
| Pulse | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), [bundled licence](data/sources/pulse/license.txt) and [notice](data/sources/pulse/notice.txt). |
| Dapagliflozin | [Project terms](https://github.com/matthiaskoenig/dapagliflozin-model) and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) for the model. The software has separate terms. |
| Nicotine | [Kovar study](https://doi.org/10.1007/s40262-020-00880-4) and [versioned project](https://github.com/Open-Systems-Pharmacology/Nicotine-Cotinine-Model/tree/36ed2f4e3e207cf401680c77691b485c69fbe206) with run-specific normalization. |
| Typography | Manrope and IBM Plex Mono distributions and their [SIL Open Font License](https://openfontlicense.org/open-font-license-official-text/). |

[Return to the guide](#humanexe) · [All events](#events) · [Project structure](#architecture)

<a id="studio"></a>

## 13. Studio assets and verification

Open [studio/human.blend](studio/human.blend) in Blender 5.3. The female scene opens on an eight-second breathing preview. The male scene has the same clock and its own landmarks. In each body, expand the system collections and select a mesh to edit its shape keys. The body surface uses wire display in the viewport and a translucent material for renders. The other six scenes are independent, static references.

### Playback

Each marker pair is an independent recording. Set Blender’s preview range to the corresponding inclusive frames. For seconds within a recording, use (frame − first frame) / 50. The left-heart curves include subframe keys every 5 ms.

| Engine clip | Frames | Seconds | Source samples | Binding |
| --- | --- | ---: | ---: | --- |
| breath | 1–401 | 8 | 245 | Pulse ConsciousRespiration, total lung volume |
| cough | 451–4951 | 90 | 364 | Pulse Cough, total lung volume |
| exercise | 5001–111501 | 2130 | 431 | Pulse ExerciseStages, heart and breathing rates |
| exercise-vo2max | 111551–146051 | 690 | 422 | Pulse ExerciseVO2max, heart and breathing rates |
| left-heart | 146101–146151 | 1 | 201 | Physiome left atrium and ventricle volumes |

The four Pulse runs retain their StandardMale reference subject on both atlases. Their source rows in `studio/signals/` match the archived SHA-256 entries in `data/sources/pulse/inputs.json`. Each pulse file preserves the archive SHA-512, scenario, version, units and recorded values. Both signed airflow series remain available. See `studio/signals/pulse-license.txt` and `studio/signals/pulse-notice.txt`.

The [Shi and Hose model](https://models.physiomeproject.org/workspace/cardiovascular_circulation_windkessel/rawfile/a47dc58c5d9bfff363de6a4ab2528d4513640d76/MainWindKessel.cellml) supplies the last second of the project's 32-second run. This component study stays outside the event catalog. It has no right-heart or caffeine response. Deformation amplitudes and directions are illustrative across all five clips. Neither an individual response nor anatomical strain can be read from a mesh.

### Engine interface

Use the [export manifest](studio/exports/manifest.json). Each row supplies file, metadata, geometrySha256, metadataSha256 and meshes. The eight GLBs have baked coordinates, glTF Y up, uint32 indices, float32 attributes and no Draco compression. Bodies use metres with subject left at positive X. Each retains 28 groups. In the original atlas files, isolated renal hila had been grouped with the lungs. Each export moves those triangles and source IDs into the corresponding kidney. No input triangles were removed.

Every animated mesh has one relative POSITION target in metres. Add weight × delta to the position before projection. For packed geometry, apply the layer scale once to both position and delta. Choose one clip at a time. On seek, evaluate from elapsed source seconds. Clear unused channels and respect reduced motion.

- `inhale` drives lung_L, lung_R, bronchi and body. Normalize recorded total lung volume by its own run’s range. During exercise use 0.35 times the breathing cycle instead.
- `contract` drives ventricle_L, ventricle_R, septum and papillary during exercise. The valves in this Blender clip stay fixed. The interactive heart uses a separate moving valve reconstruction. For either rate, integrate the linearly interpolated absolute rate per minute over source seconds, divide by 60 and evaluate (1 − cos(2π × cycles)) / 2. Phase and excursion are artistic choices.
- `left-heart` uses only ventricle_L’s `contract` and atrium_L’s `atrium-contract`. Each uses one minus its own normalized volume. The browser’s combined heart layer omits this independent study.

GLB samplers interpolate linearly. The app evaluates exercise phase directly and holds the last available lung-volume sample until the next row. Sample timestamps are shared. Between recorded samples expect differences in the visual interpolation.

The neuron and its 18 µm radius crop share a frame at 100 µm per display unit. The detail has open boundaries. The neuron scene also holds seven independent H01 wire traces in a hidden collection, available as `studio/assets/cells/cortex/traces.bin` and `studio/assets/cells/cortex/traces.json`. They stay outside the surface GLBs. Binding views use 1 nm per display unit. 5MZP shows a stabilized human A₂A construct, 4PH9 shows mouse COX-2 and 7DHI shows an engineered β₂ receptor. These structures provide no binding trajectories. The BodyParts3D digestive inset uses metres and has no registration to HuBMAP. Source credits are embedded in the GLBs and companions.

### Rebuild and verify

From the root, run `cargo run --locked --bin studio` to rebuild eight scenes in memory and compare them with the reviewed exports. The command checks source hashes, renal regrouping, topology, positions, normal lengths, deformation deltas, time samples, weights and source metadata. It also checks all five clips on both atlases. To save new GLBs, companions and a manifest, run `cargo run --locked --bin studio -- target/studio`. Review the candidate set before replacing `studio/exports/` as a unit.

The Rust exporter reads source GLBs, metadata, `studio/recipe.json` and the recordings in `studio/signals/`. It preserves source normals while regrouping vertices. The web packer recomputes normals after quantization. The original Blender scene remains an editable art source. Export mesh changes as source GLBs and update their reviewed hashes and materials to include them in a rebuild. The command does not read or write the Blender authoring file.

After installing the app dependencies, run `npm run verify` in `client/` to replay the reviewed clips in Three.js. Rebuild the browser assets after changing an export.

<a id="reproduce"></a>

## 14. Reproducing results

The [preparation script](client/scripts/prepare.ts) compiles WebAssembly and packages the checked-in assets. The [production build](client/scripts/build.ts) writes the client and release manifest to `client/dist/`. See [local setup](readme.md#run-locally). The following commands check the numerical models or repeat selected source conversions. Run Cargo commands from the repository root and npm commands from `client/`. Rebuilding source assets replaces derived files.

- [Calculation protocols](data/parameters/protocols.json) define the fixed runs and figure calibrations. From the root, `cargo run --locked --bin events` checks the stored model tracks. [Source records](data/sources/studies.json) pin the input files. The separate meal model uses the [food composition table](data/parameters/foods.json).
- `cargo run --locked --bin heldt` and `cargo run --locked --bin hormones` check the independent heart reference and the two hormone cases.

<a id="rollout"></a>

### Adding an event

1. Define the event in [data/events/](data/events/). Give it a stable ID, route, supported preparations, aliases, sources, terms and limits.
2. Connect each preparation to the matching [recording](data/recordings/), [transport record](data/transport/) or [model parameters](data/parameters/). Keep the source clock, measurement units and missing values intact.
3. Map the route to anatomical sites on both bodies. Select the [molecular scenes](data/parameters/molecular/scenes.json) and readings relevant to each site. A concentration sample requires an identified substance and a measurement that can be converted to concentration.
4. Check [molecular inspection and return](client/tests/player/molecular.test.ts) and [sample identity and units](client/tests/player/solution.test.ts). Test each preparation on both bodies.
5. In `client/`, run `npm run catalog -- --write` to regenerate the [event reference](#events) and coverage table. Run `npm run catalog` to check them without changing the file.

<a id="journey-tests"></a>

### Playback checks

Run `npm run build` in `client/` before testing a browser. On macOS, `npm run test:browser` exercises the built app in WebKit using local responses. Add `-- --molecules` to inspect each preparation, or `-- --molecules --male --phone` to test the male reference at a narrow width. These checks cover navigation and playback. They cannot establish clinical accuracy.

<details>
<summary>Rebuild anatomical and molecular assets</summary>

- The checked-in vessel surfaces and branch connections can be rebuilt from [BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) and the [HRA vascular table](https://github.com/hubmapconsortium/hra-vccf/blob/main/Vessel.csv). From `client/`, use the [registration sequence](#registration-order) after changing primary vessel guides. [Registration and limits](#vessels) describe how placement and transport are checked.
- The [intestinal guides](data/parameters/intestine.json) use the [Edinburgh Gut Cell Atlas](https://github.com/Comparative-Pathology/GCA-Models). The fitter uses the centreline length of each reference as a target and lets the loops move around neighbouring structures. The [registration sequence](#registration-order) covers the path import, fit, vessel rebuild and motion checks.
- Run `npm run cortex:scan -- /path/to/cache` in `client/` to rebuild the [H01 field](data/parameters/cortex.json). The build script verifies three input shards and combines the image, soma and vessel data in the same physical coordinates. The JPEG decoder is only used for this preparation step.
- Rebuild the cortical vessels in `client/` with `npm run build` to prepare the atlas, then `npm run pial -- /path/to/brain_modeling` using [Ii et al., version 2](https://doi.org/10.5281/zenodo.14638706). Run `npm run capillaries -- /path/to/cache` to verify and trace the [Harvard and Google H01 vessel mask](https://h01-release.storage.googleapis.com/data.html). The command downloads the required shard if it is absent. Both commands write [geometry parameters](data/parameters/). Run `npm run build` again to repack the viewer.
- The build constructs renal vessel interiors and smaller copies of the filter from the [prepared glomerulus](studio/assets/interiors/glomerulus.glb). To repeat the source conversion in `client/`, run `npm run glomerulus -- /path/to/glomerulus.glb` with the [HRA v1.0 source](https://cdn.humanatlas.io/digital-objects/3d-ftu/glomerulus/v1.0/metadata.json) and compare the printed SHA-256 digest with the [interiors manifest](studio/assets/interiors/manifest.json).
- The [kidney scan](https://doi.org/10.5281/zenodo.18433676) uses `complete_cube_2.tif` and `complete_label_2.tif` from `highres_training_16bit_cubes.zip` and `highres_training_labels.zip`. Extract those two files into the same directory. In `client/`, run `npm run kidney -- /path/to/directory` to verify both source hashes and recreate [the cortical volume](studio/assets/interiors/kidney.vol).
- The [liver sample](https://doi.org/10.5281/zenodo.17360859) uses the VAST segmentation in `mito_er_GTmask_VAST_format.zip`. Extract the archive and run `npm run liver -- /path/to/mito_er_prediction_corrected_all_yuna.vsseg` from `client/`. The importer verifies the source checksum and reads only the relevant blocks for reconstruction. The extracted source uses about 4 GB of disk space.
- From `client/`, `npm run sites -- /path/to/structures` uses the [structure list](studio/assets/bindings/sites.json), the corresponding PDB mmCIF files named by ID, the 7KI0 dictionary and the UniProt text records `P30556.txt` and `P31639.txt`. For the gastric pump, place `6JXK.cif` and `P19156.txt` in the same directory and run `npm run pump -- /path/to/structures`.
- For NKCC2, place [Q13621.txt](https://rest.uniprot.org/uniprotkb/Q13621.txt) and `AF-Q13621-F1-model_v6.cif` from the [human AlphaFold v6 release](https://ftp.ebi.ac.uk/pub/databases/alphafold/v6/UP000005640_9606_HUMAN_v6.tar) in that directory. Run `npm run cotransporter -- /path/to/structures` and then `npm run build` to package the results.

- To rebuild the [molecular library](data/parameters/molecular/), run `npm run molecules -- /path/to/structures` with the pinned source cache. Add `--fetch` after the directory to retrieve missing files.

</details>

<a id="hosting"></a>

## 15. Hosting and data flow

The [Axum server](server/src/main.rs) listens on `127.0.0.1:8787` by default. For a different address, set `HUMAN_HOST` and `PORT` in the server environment. Serve the client and API from the same origin, or build with `VITE_HUMAN_API_URL` set to the API's HTTPS origin and set `HUMAN_APP_ORIGIN` to the page's exact origin on the server.

The [local launcher](client/scripts/serve.ts) reads the Boundless and Deepgram settings and the two usage limits from the root `.env`. Existing environment values take precedence. Supply the remaining [settings](.env.example) through the process environment. Keep credentials out of the browser build.

### Prompts and speech

- **Prompt interpretation.** The [assistant](server/src/assistant.rs) sends Boundless the prompt, body, current scene, playback position, available actions and recent operation names. `BOUNDLESS_API_KEY` enables this service. `BOUNDLESS_MODEL` defaults to `openai/gpt-6-luna`. The player runs one event at a time. When a request combines separate events, the assistant offers individual choices and waits for confirmation.
- **Fallback.** `BOUNDLESS_FALLBACK_MODEL` defaults to `deepseek/deepseek-v4.1-flash-1214`. Set it to an empty string to keep retries on the primary model. A timeout or temporary service failure allows one more attempt through Boundless. Both attempts share a 23-second deadline for prompts. A malformed correction can only be retried as a correction. Rate limits, exhausted credits and authentication failures stop the request. If no valid action comes back, the prompt stays editable.
- **Narration.** Boundless receives the prompt, ordered scene descriptions, selected signal and final state. A script has its own time budget and at most two attempts. The fallback model can recover a failed request or complete missing lines. With `DEEPGRAM_API_KEY` configured, the [speech service](server/src/assistant/speech.rs) sends the resulting passages to [Deepgram](https://developers.deepgram.com/reference/text-to-speech/speak-request). The server can retain up to ten scripts and their recordings in memory for up to one hour.
- **Usage.** The default rolling hourly limits per server process are 300 Boundless attempts, including retries, and 30,000 speech characters. Set `HUMAN_AI_REQUESTS_PER_HOUR` or `HUMAN_SPEECH_CHARS_PER_HOUR` to change the limits. Zero disables the corresponding service. Restarting the process clears these counters and the in-memory cache.

<a id="sessions"></a>

### Saved runs and device pairing

The [browser](client/src/sync/bind.ts) stores a local checkpoint with the event, version, body, time, view and selection. On reload, the player restores the paused state and reconstructs the values from the selected run.

Optional pairing requires MongoDB. Set `MONGODB_URI` and optionally `MONGODB_DATABASE` in the server environment. From `client/`, run `npm run sync -- issue`. Save the account fingerprint and pairing code privately. The server displays the code once. Start the server with `npm run serve`. Open **Human.exe → Pair device** on each device and enter the same code. Reloading the page requires pairing again.

Anyone with the code can read, replace or clear the shared checkpoint. The server stores the session inputs in plaintext and a fingerprint of the code. Use HTTPS between devices. A revision conflict requires a choice between the local and remote copies. Run `npm run sync -- revoke "$ACCOUNT_ID"` with the account fingerprint to remove the shared record. Each browser retains its local copy.

### Geometry and releases

The client loads geometry from the server by default. For Cloudflare R2, set `R2_PUBLIC_URL` to a public HTTPS origin that permits GET requests from the app. Serve `models/<name>.<sha256>.bin` as `application/octet-stream` without a `Content-Encoding` header. The client checks each digest and can retry through Axum.

Keep the overview, detail and muscle packs with the corresponding `dist/assets/` files. From the repository root, `cargo run --locked -p human-server -- upload` publishes the verified packs from `client/dist/models/`. Supply `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET` and a scoped `CLOUDFLARE_API_TOKEN` only to the upload process.

<details>
<summary>Stage and restore local releases</summary>

From `client/`, stage a local copy in a new directory.

```sh
npm run build
releases="$(mktemp -d)"
id="$(npm run --silent sync -- stage "$releases")"
npm run sync -- activate "$releases" "$id"
HUMAN_DIST="$releases" npm run serve
```

Keep the directory for subsequent builds. After activating another version, run `npm run sync -- rollback "$releases"` to select the previous release. Restart the server to load it.

</details>

[Back to the guide](#humanexe) · [All events](#events) · [Sources and credits](#credits)
