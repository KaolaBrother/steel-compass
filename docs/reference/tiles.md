# Tile interaction rules — Godot reference record

Reference record for the Godot build of *3D Battle City* at `workflow/issue-13` from `origin/main`. It measures how each map cell type treats tanks, shots, damage and visual cover, and it records one destroyed wall restored on reload. The vrpai port consumes this record.

## How the reference was measured

- Engine: Godot `4.4.stable.official.4c311cbee`, level 1 (`LEVEL_1_MAP` in `scripts/generators/map_generator.gd`), `max_active_enemies` forced to 0 before the first spawn tick so no enemy interferes with the lanes.
- Harness: [`tile_probe.gd`](tile_probe.gd) starts the real `main.tscn`, presses the real `StartButton`, teleports the real `PlayerTank` to chosen cells, holds the real `ui_*` actions for movement and `ui_select` for fire, and reads back live node positions, wall `meta` values and game state.
- Reproduce with a Godot 4.4 binary:

  ```sh
  Godot --headless --path <project checkout> -s docs/reference/tile_probe.gd
  ```

  Each observation is one `TILE-OBS {json}` line. A run takes about two minutes. A fresh checkout needs one `Godot --headless --path <checkout> --import` first so `class_name` globals resolve. `-- --out=<dir>` on a windowed (non-headless) run also saves viewport PNGs per camera step.
- "Passage" is measured by driving the tank into the cell for a fixed time and reading the closest approach to the cell centre (`min_dist_to_cell_center`). Tank collision box is 1.8 x 1.5 x 1.8 (`scripts/generators/tank_generator.gd:67`), so a blocked tank stops 1.8 units from a wall centre — wall face (0.9) plus tank half-extent (0.9). A passable tank reaches ~0.0.
- "Shot passage" tracks the real `Bullet` node frame by frame until it frees itself, recording crossed cells, end position, and the target wall's `health`/`destructible`/`alive` meta before and after.

## Grid and wall construction

`MapGenerator` builds a 13 x 13 grid, `CELL_SIZE = 2.0`, cell centres at x,z in {-12, -10, …, 12} (`scripts/generators/map_generator.gd:10`, `:333`). Brick and steel go under `Level/Map/Walls`, water/trees/eagle under `Level/Map/Props` (`:349-375`). Every cell wall is a `StaticBody3D` sized `CELL_SIZE * 0.9` = 1.8 in x/z (`:349`, `:354`, `:359`, `:364`, `:369`). A steel `Boundary` ring sits just outside the grid (`:300-315`) and is not part of the cell walls.

Per-type properties come from `WallGenerator.WALL_PROPERTIES` (`scripts/generators/wall_generator.gd:18-43`) and are copied to node meta at `:336-341`. `passable == true` disables the `CollisionShape3D` children (`:344-347`) — this is the only mechanism that lets anything through a wall.

| Cell type | Enum | Wall size (x,y,z) | health | destructible | passable | Collision shape |
| --- | --- | --- | --- | --- | --- | --- |
| Ground (empty cell) | `EMPTY` | none | — | — | — | — |
| Brick | `BRICK` | 1.8 x 1.5 x 1.8 | 2 | true | false | enabled |
| Steel | `STEEL` | 1.8 x 1.5 x 1.8 | 999 | false | false | enabled |
| Water | `WATER` | 1.8 x 0.5 x 1.8 | 999 | false | false | enabled |
| Trees | `TREES` | 1.8 x 2.0 x 1.8 (y offset +0.5) | 1 | true | true | **disabled** |
| Eagle | `EAGLE` | 1.8 x 2.0 x 1.8 | 1 | true | false | enabled |

Player/enemy spawn markers (`PLAYER_SPAWN`, `ENEMY_SPAWN`) are plain `Node3D` + `CSGCylinder3D` visuals with no collision (`map_generator.gd:372-382`).

## Tank passage (player tank, speed 5.0, `move_and_slide`)

Measured on level 1 cells; enemy tanks use the same wall bodies (`move_and_collide` + direction change in `scripts/enemy_tank.gd`), so the geometry rules are shared.

| Element | Cell | Result | min_dist to centre | Evidence |
| --- | --- | --- | --- | --- |
| GROUND | (4,6) | PASS | 0.0 | tank crossed the cell centre |
| BRICK | (5,2) | BLOCK | 1.8 | stopped at wall face |
| STEEL | (0,7) | BLOCK | 1.8 | stopped at wall face |
| WATER | (6,7) | BLOCK | 1.8 | stopped at water face — meta `passable=false` and the tank's y-span (-0.75..0.75) overlaps the water box (-0.25..0.25) |
| TREES | (6,5) | PASS | 0.0 | collision shape disabled; tank drives through foliage |
| EAGLE | (6,12) | BLOCK | 1.8 | stopped at eagle face |

Note: `WATER.passable` is `false` in `WALL_PROPERTIES` (`wall_generator.gd:31`), so water blocks tanks through ordinary collision, not through the passable-disable path.

## Shot passage (bullet box 0.2 x 0.2 x 0.5 at y = 0.6, i.e. y-span 0.5..0.7)

The bullet flies at ~15 units/s and dies on the first physics body it touches (`scripts/bullet.gd`). Per element:

| Element | Cell | Result | Observed |
| --- | --- | --- | --- |
| GROUND | (2,0) | flies on | travelled 35 frames across cells (3,0)…(0,0) and died on the boundary steel at x = -13.32 |
| BRICK | (5,2) | hit, 2 damage to clear | shot 1: `health` 2 → 1, wall alive; shot 2: `health` 1 → 0, wall `queue_free()` (`bullet.gd:97-117`) |
| STEEL | (0,7) | hit, no damage | bullet died at the face; `health` stayed 999, `destructible=false` |
| WATER | (6,7) | **passes over** | bullet y-span 0.5..0.7 clears the water box top (0.25); it crossed the water cell and struck the steel wall in cell (6,8) behind it. Water meta unchanged |
| TREES | (6,5) | passes through | no collision; bullet crossed the cell and struck the brick in (6,4) behind it. Trees meta unchanged |
| EAGLE | (6,12) | hit, destroyed | `health` 1 → 0 → `queue_free()`; `_on_eagle_destroyed` deferred → state `GAME_OVER`, message `老鹰被摧毁，游戏结束！` (`bullet.gd:104-112`) |

Damage rule: each bullet hit subtracts `bullet.damage` (1 for a base player shot) from the wall's `health` meta only when `destructible` is true; at ≤ 0 the wall is freed, and an eagle kill additionally triggers game over. Non-destructible walls still kill the bullet (`_explode()` runs outside the destructible branch). Brick hits below lethal also call `_apply_brick_damage_visual`.

Two shot quirks measured along the way:

- **Point-blank spawn overlap**: the muzzle sits ~2.4 units ahead of the tank centre, further than the 2.0-unit cell pitch. A shot fired at an adjacent wall spawns the bullet already inside that wall's box, so the hit registers on the next physics frame. The eagle-sequence shots each recorded exactly `shots: 1` and exactly one health step — one shot, one damage.
- **Trees are destructible in meta but unreachable**: `TREES` has `health=1, destructible=true`, but its collision shape is disabled, so bullets and tanks never touch it. No measured path damages a tree cell.

## Visibility / visual cover

There is no line-of-sight, fog or spotting mechanic anywhere in `scripts/` — visibility is purely whether a cell visually conceals a tank.

| Element | Visual height | Conceals a tank? |
| --- | --- | --- |
| GROUND | none | no |
| TREES | 2.0 foliage around a 1.5-tall tank (`model_top_y` 1.35 observed inside) | yes — the only cover cell |
| BRICK / STEEL | 1.5 wall | n/a — tanks cannot enter |
| WATER | 0.5 surface | no — and shots fly over it anyway |
| EAGLE | 2.0 | n/a — tanks cannot enter |

## Destroyed wall restored on reload

After the eagle kill put the game in `GAME_OVER`, the probe pressed the real `GameOverPanel/MenuButton` → `StartButton` (level reload through the normal start path). The rebuilt level matched the pre-damage snapshot exactly: `walls=68`, `props=14`, and cells (5,2), (6,4), (5,12), (6,12) all `alive` with `health` 2 / 2 / 2 / 1 (brick, brick, eagle, brick). Reload always regenerates walls from `LEVEL_1_MAP`; nothing persists destruction across a restart.

## Observation index

Key `TILE-OBS` lines from the headless run (full log captured during QA):

- Passage: `{"element":"BRICK","result":"BLOCK","min_dist_to_cell_center":1.8}` vs `{"element":"TREES","result":"PASS","min_dist_to_cell_center":0.0}`.
- Brick damage: shot 1 `wall_after.health=1`, shot 2 `wall_after={"alive":false}`.
- Water shot: `bullet_end` inside cell (6,8)'s steel with `wall_after` water unchanged — proof the shot crossed the water cell.
- Eagle: `{"shot":3,"eagle":{"alive":false},"state":"GAME_OVER","gameover_msg":"老鹰被摧毁，游戏结束！"}`.
- Reload: `{"step":"reload","state":"PLAYING","walls":68,"props":14,"after":{…all alive…}}`.
