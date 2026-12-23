<!-- kpm:section owner: kernel id: context-link -->
## Project context (KPM)

Before project work, read the current project context at `kaola-workflow/context.md`. Read it again when resuming work or before using a component after its settings or installed version change. Follow the linked native Skill for detailed use.
<!-- kpm:section-end owner: kernel id: context-link -->

# Steel Compass · 钢铁罗盘

A 3D tank game shipped as one browser build on the vrpai WebGPU/WASM engine: `slice/` holds the engine-independent simulation and `web/` holds the WebGPU renderer, input and screens. Walls, props and effects are procedural code; the tanks, bosses and objective units are authored as Forma sources in `web/models/src/` and baked into one local `web/models/units.glb`, and the missile, bomb and bomber in `web/models/src/ordnance/` into `web/models/ordnance.glb` (#188), with their procedural builds kept as the fallback. The Godot 4.4 project was retired in #7 (last working Godot commit: `6851309373bef27f97ce7b3b9e4a8c2073305904`), and the grid browser build that followed it was retired by the #180 cutover.

## Release

The Mac mini Kaola Archiver lists static site `3dbattlecity` as **钢铁罗盘 · Steel Compass** (entry `web/index.html`). After a merge to `main`, the 3dbattlecity Delegator asks the VRP-Playground Delegator to publish that exact merge commit. See [Release](README.md#release) for verification and rollback.

## Engineering rules

- Stay strictly within the requested scope; do not add unrequested features or refactors.
- Write current work as plain ES modules against the pinned vrpai SDK (`web/vendor/vrpai-pin.json`), and keep `slice/` free of DOM, engine and rendering imports.
- Keep all assets procedural (vrpai geometry and procedural materials) unless explicitly asked otherwise. The Owner-approved exceptions are the Forma-baked unit models in `web/models/` and the sound-effect stems in `web/audio/sfx/` (#181), the character portraits in `web/story/portraits/` and the voice recordings in `web/story/voice/` (#225), and the film score in `web/audio/bgm/` (#238). All load by relative URL and keep a fallback: a procedural build, a drawn silhouette, the text alone or silence.
- Implement game behavior in `slice/` and `web/`; do not reintroduce Godot project files, scenes or GDScript.
- Do not add code comments or docstrings in project code (per the KPM global `no-comments` rule).

## Repository layout

- `slice/` — engine-independent simulation and its tests: `slice/game-slice.mjs` (the arena slice), `slice/ballistics.mjs`, `slice/kinematics.mjs`, `slice/geom.mjs`, `slice/tuning.mjs`, `slice/pickups.mjs`, `slice/upgrades.mjs`, `slice/mutators.mjs`, `slice/objectives.mjs`, `slice/world-props.mjs`, `slice/loadout.mjs`, `slice/medals.mjs`, `slice/crown.mjs`, `slice/duel.mjs`, `slice/marshal.mjs`, `slice/bosses.mjs`, `slice/missiles.mjs`, `slice/special-attacks.mjs`, `slice/bomber-pass.mjs`, `slice/stakes.mjs`, `slice/weather.mjs`, `slice/nav.mjs`, `slice/fire-control.mjs`, `slice/arena-map.mjs`, `slice/gauntlet.mjs`, `slice/arena-snapshot.mjs`, `slice/campaign-snapshot.mjs`, `slice/screens.mjs`, `slice/sim-harness.mjs`, `slice/replay.mjs`, the arena compiler and rules under `slice/arena/`, the stage registry and encounters under `slice/arenas/`, the AI directors under `slice/ai/`, and `slice/fixtures/`; the rest of the `*.mjs` modules and their tests sit beside them.
- `web/` — WebGPU renderer, input and interface: `web/index.html` boots `web/arena/game.mjs`; `web/arena/` holds the page's camera, HUD, input, screens, world mesh, tank and prop views, and stage routing; `web/` holds the shared effect modules (`web/combat-fx.mjs`, `web/destruction-fx.mjs`, `web/pickup-fx.mjs`, `web/shell-fx.mjs`, `web/blast-fx.mjs`, `web/battle-scars.mjs`, `web/bomber-pass-view.mjs`, `web/fx-cards.mjs`, `web/fx-park.mjs`, `web/fx-batch.mjs`, `web/camera-feedback.mjs`, `web/feel.mjs`, `web/event-guards.mjs`, `web/icons.mjs`, `web/pickup-symbols.mjs`), `web/story/` (the script, scenes, battle radio, portraits and voice player), `web/stage-flow.mjs`, `web/stage-panels.mjs`, `web/stage-themes.mjs`, `web/tank-models.mjs`, `web/tank-geometry.mjs`, `web/elite-tank-models.mjs`, `web/glb-geometry.mjs`, `web/models/` (the Forma sources, `web/models/bake.mjs` and the baked `web/models/units.glb` and `web/models/ordnance.glb`), `web/audio.mjs`, `web/bgm.mjs`, `web/score.mjs`, `web/mp3-frames.mjs`, `web/audio/` (music, `web/audio/sfx-synth.mjs` and the stems under `web/audio/sfx/`), `web/emblem.svg`, `web/lighting.mjs`, `web/light-pool.mjs`, `web/output-dither.mjs`, `web/quality.mjs`, `web/gpu-watch.mjs`, `web/boot-error.mjs`, `web/checkpoint.mjs`, the HTTPS dev server `web/serve.mjs`, and the pinned vrpai packages under `web/vendor/`.
- `docs/` — `docs/README.md` index, `docs/design.md`, `docs/save-format.md`, the `docs/redesign-captures/`, `docs/capture-book-v2/` and `docs/release-captures/` books and the historical records under `docs/reference/`.
- `kaola-workflow/` — KPM workflow configuration, composition and generated `kaola-workflow/context.md`.

## KPM mode

- This project runs in **no-Host mode** (`host` disabled; Delegator + Resident + Seat Pool).
- Temporary task files go under `.tmp/<task>/` and reproducible build outputs under `.build/<task>/` (per `kaola-workflow/resources.json`).
