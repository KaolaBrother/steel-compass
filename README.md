# 3D Battle City

**[English](README.md) | [简体中文](README.zh-CN.md)**

A 3D remake of the classic *Battle City* (坦克大战), built with Godot 4.4 on the Forward+ renderer. It keeps the original's core loop — defend the eagle base, clear enemy waves, advance through stages — but reimagines it in a fully 3D scene. Every asset (tanks, walls, props, effects) is generated procedurally from code; the repository ships no imported 3D models.

The game is tuned for macOS and runs from the Godot editor with a single keypress.

## Features

- Full 3D Battle City gameplay: enemy waves, defenses, and base protection
- All assets procedurally generated from code (CSG geometry, procedural materials)
- 10 hand-authored stage layouts; stages cycle back to the first map afterwards
- Classic power-ups plus a modern bonus system (see Game Elements below)
- Boss tanks appear with a 15% chance per enemy spawn
- Forward+ rendering pipeline for modern lighting and effects

## Requirements

- Godot 4.4 or later
- macOS is the primary target; the project uses standard Godot APIs and can also be imported on other desktop platforms

## Running

1. Clone or download this repository
2. Open the project with Godot 4.4
3. Press F5 (Run Project) to start

## vrpai web slice

A WebGPU/WASM browser slice renders a procedural brick wall on the pinned vrpai
engine. From a clean checkout: `cd web && npm install && npm run serve`, then
open `https://localhost:8443`. See `web/README.md`.

## Controls

- **Arrow keys** — drive the tank
- **Space** — fire
- **Esc** — pause / resume

## Game Elements

### Tank Types

- **Player tank** — controlled by the player; can be upgraded by star pickups
- **Basic tank** — balanced enemy (50% of spawns)
- **Fast tank** — quicker but lightly armored (25%)
- **Power tank** — stronger shots but slower (15%)
- **Armor tank** — heavily armored (10%)
- **Boss tank** — rare heavy enemy with its own behavior (15% chance per spawn)

### Power-Ups (classic, `power_up.gd`)

- **Star** — upgrade the player tank
- **Grenade** — destroy all enemies on the field
- **Tank** — extra life
- **Helmet** — temporary invincibility
- **Shovel** — temporarily fortify the base walls
- **Clock** — freeze enemies

### Bonuses (modern set, `bonus.gd`)

- **Invincibility**, **Eagle Shield**, **Missile Strike**, **Freeze Enemies**, **Extra Life**, **Air Support** (calls a bomber)

### Map Tiles (`wall_generator.gd`)

- **Brick wall** — destructible
- **Steel wall** — indestructible
- **Water** — impassable for tanks
- **Trees** — visual cover; tanks can pass through
- **Eagle base** — the objective you must protect

## Project Structure

```
├── project.godot           # Godot 4.4 project (Forward+)
├── scenes/                 # game, menu, tanks, bullets, bombs, bonuses, level-complete UI
└── scripts/
    ├── game_manager.gd     # game states, waves, pickups, level flow
    ├── player_tank.gd / enemy_tank.gd / boss_tank.gd
    ├── bullet.gd / homing_missile.gd / bomb.gd / bomber.gd
    ├── power_up.gd / bonus.gd / destructible.gd
    └── generators/         # map, wall, tank, prop generation
```

## Development Notes

All game assets are generated from code:

- CSG (constructive solid geometry) builds the 3D models
- A procedural material system colors walls, tanks, and effects
- Stage layouts are defined as level-map tables in `map_generator.gd` (`LEVEL_1_MAP` … `LEVEL_10_MAP`)

## License

The project declares MIT (see the original statement in this README's history). Note: the repository currently contains no standalone `LICENSE` file.

## Contributing

Issues and improvement suggestions are welcome!
