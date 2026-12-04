<!-- kpm:section owner: kernel id: context-link -->
## Project context (KPM)

Before project work, read the current project context at `kaola-workflow/context.md`. Read it again when resuming work or before using a component after its settings or installed version change. Follow the linked native Skill for detailed use.
<!-- kpm:section-end owner: kernel id: context-link -->

# 3D Battle City

A 3D remake of *Battle City* shipped as one browser build on the vrpai WebGPU/WASM engine: `slice/` holds the engine-independent simulation and `web/` holds the WebGPU renderer, input and screens. Every tank, wall, prop and effect is procedural code; no 3D model files are imported. The Godot 4.4 project is the reference baseline only and is retired in #7.

## Engineering rules

- Stay strictly within the requested scope; do not add unrequested features or refactors.
- Write current work as plain ES modules against the pinned vrpai SDK (`web/vendor/vrpai-pin.json`), and keep `slice/` free of DOM, engine and rendering imports.
- Keep all assets procedural (vrpai geometry and procedural materials) unless explicitly asked otherwise.
- Change `project.godot`, `scenes/` and `scripts/` only for a Godot reference record or the #7 retirement; implement new game behavior in `slice/` and `web/`.
- Do not add code comments or docstrings in project code (per the KPM global `no-comments` rule).

## Repository layout

- `slice/` — engine-independent simulation and tests (`game-slice.mjs`, `campaign.mjs`, `screens.mjs`, `stage-layouts.mjs`, `bomber-pass.mjs`)
- `web/` — WebGPU bootstrap: `main.js`, `input.mjs`, `screens.mjs`, stage/tank/bomber/missile views, `serve.mjs`, and the pinned vrpai packages under `vendor/`
- `docs/` — project documentation index and Godot reference records
- `project.godot`, `scenes/`, `scripts/` — Godot 4.4 reference baseline (retired in #7)
- `kaola-workflow/` — KPM workflow configuration, composition, and generated context (`context.md`)

## KPM mode

- This project runs in **no-Host mode** (`host` disabled; Delegator + Resident + Seat Pool).
- Temporary task files go under `.tmp/<task>/` and reproducible build outputs under `.build/<task>/` (per `kaola-workflow/resources.json`).
