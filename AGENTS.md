<!-- kpm:section owner: kernel id: context-link -->
## Project context (KPM)

Before project work, read the current project context at `kaola-workflow/context.md`. Read it again when resuming work or before using a component after its settings or installed version change. Follow the linked native Skill for detailed use.
<!-- kpm:section-end owner: kernel id: context-link -->

# 3D Battle City

A 3D remake of *Battle City* shipped as one browser build on the vrpai WebGPU/WASM engine: `slice/` holds the engine-independent simulation and `web/` holds the WebGPU renderer, input and screens. Every tank, wall, prop and effect is procedural code; no 3D model files are imported. The Godot 4.4 project was retired in #7 (last working Godot commit: `6851309373bef27f97ce7b3b9e4a8c2073305904`).

## Engineering rules

- Stay strictly within the requested scope; do not add unrequested features or refactors.
- Write current work as plain ES modules against the pinned vrpai SDK (`web/vendor/vrpai-pin.json`), and keep `slice/` free of DOM, engine and rendering imports.
- Keep all assets procedural (vrpai geometry and procedural materials) unless explicitly asked otherwise.
- Implement game behavior in `slice/` and `web/`; do not reintroduce Godot project files, scenes or GDScript.
- Do not add code comments or docstrings in project code (per the KPM global `no-comments` rule).

## Repository layout

- `slice/` — engine-independent simulation and its tests: `slice/game-slice.mjs`, `slice/campaign.mjs`, `slice/encounters.mjs`, `slice/enemy-intent.mjs`, `slice/stage-layouts.mjs`, `slice/stage-rules.mjs`, `slice/stakes.mjs`, `slice/campaign-snapshot.mjs`, `slice/campaign-map.mjs`, `slice/sim-harness.mjs`, `slice/replay.mjs`, `slice/bomber-pass.mjs`, `slice/screens.mjs` and `slice/fixtures/`; the rest of the `*.mjs` modules and their tests sit beside them.
- `web/` — WebGPU renderer, input and interface: `web/main.js`, `web/input.mjs`, `web/screens.mjs`, `web/hud.mjs`, `web/stage-flow.mjs`, `web/stage-panels.mjs`, `web/campaign-map.mjs`, `web/menu-diorama.mjs`, `web/touch-controls.mjs`, `web/stage-plan.mjs`, `web/stage-scene.mjs`, `web/stage-themes.mjs`, `web/lighting.mjs`, `web/light-pool.mjs`, `web/quality.mjs`, the tile, effect and tank modules, `web/biomes/`, `web/audio/`, the HTTPS dev server `web/serve.mjs`, and the pinned vrpai packages under `web/vendor/`.
- `docs/` — `docs/README.md` index, `docs/design.md`, `docs/save-format.md`, the `docs/redesign-captures/` book and the historical records under `docs/reference/`.
- `kaola-workflow/` — KPM workflow configuration, composition and generated `kaola-workflow/context.md`.

## KPM mode

- This project runs in **no-Host mode** (`host` disabled; Delegator + Resident + Seat Pool).
- Temporary task files go under `.tmp/<task>/` and reproducible build outputs under `.build/<task>/` (per `kaola-workflow/resources.json`).
