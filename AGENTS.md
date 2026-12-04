<!-- kpm:section owner: kernel id: context-link -->
## Project context (KPM)

Before project work, read the current project context at `kaola-workflow/context.md`. Read it again when resuming work or before using a component after its settings or installed version change. Follow the linked native Skill for detailed use.
<!-- kpm:section-end owner: kernel id: context-link -->

# 3D Battle City

A 3D remake of *Battle City* built with **Godot 4.4** on the **Forward+** renderer, targeting macOS. All 3D models, materials, walls, tanks, props, and effects are procedurally generated from GDScript (no imported 3D model assets).

## Engineering rules

- Stay strictly within the requested scope; do not add unrequested features or refactors.
- Use **Godot 4.4** syntax, APIs, and GDScript conventions only.
- Keep all assets procedural (CSG geometry and procedural materials) unless explicitly asked otherwise.
- Do not add code comments or docstrings in project code (per the KPM global `no-comments` rule).

## Repository layout

- `project.godot` — Godot 4.4 project configuration (Forward+)
- `scenes/` — game, menu, tanks, bullets, bombs, bonuses, and level-complete UI scenes
- `scripts/` — gameplay logic (`game_manager.gd`, `player_tank.gd`, `enemy_tank.gd`, `boss_tank.gd`, `bullet.gd`, `homing_missile.gd`, `bomb.gd`, `bomber.gd`, `power_up.gd`, `bonus.gd`, `destructible.gd`)
- `scripts/generators/` — procedural map, wall, tank, and prop generators (`map_generator.gd`, `wall_generator.gd`, etc.)
- `docs/` — project documentation index
- `kaola-workflow/` — KPM workflow configuration, composition, and generated context (`context.md`)

## KPM mode

- This project runs in **no-Host mode** (`host` disabled; Delegator + Resident + Seat Pool).
- Temporary task files go under `.tmp/<task>/` and reproducible build outputs under `.build/<task>/` (per `kaola-workflow/resources.json`).
