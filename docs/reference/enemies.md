# Regular enemy behavior — Godot reference record

Reference record for the Godot build of *3D Battle City* at `workflow/issue-24` from `origin/main`. It measures `scripts/enemy_tank.gd` — the AI script every regular enemy variant runs — for movement, obstruction turns, target selection, shooting and damage. Per-wave spawning stays in issue #3 and is not covered. The vrpai port consumes this record.

## How the reference was measured

- Engine: Godot `4.4.stable.official.4c311cbee`, level 1, `max_active_enemies` forced to 0 before the first spawn tick so no ambient enemy interferes.
- Harness: [`enemy_probe.gd`](enemy_probe.gd) starts the real `main.tscn`, presses the real `StartButton`, then spawns each variant exactly the way `game_manager._spawn_enemy_tank` does — `TankGenerator.generate_tank(type)` + `set_script(enemy_tank.gd)` + `add_to_group("enemy_tanks")` under `Tanks/EnemyTanks` — at chosen cells with a forced initial direction and `direction_change_time` reset to the 3.0 s interval. Encounters are seeded (`seed(n)` recorded per obs) and read live node positions, `current_direction`, `velocity`, meta values and bullets each physics frame.
- Reproduce with a Godot 4.4 binary:

  ```sh
  Godot --headless --path <project checkout> -s docs/reference/enemy_probe.gd
  ```

  Each observation is one `ENEMY-OBS {json}` line. A run takes about two minutes.

## Variants and reachability

`game_manager._spawn_enemy_tank` (`scripts/game_manager.gd:270-342`) picks a regular variant when the 15% boss roll misses: BASIC 50%, FAST 25%, POWER 15%, ARMOR 10% of regular spawns (`:285-293`). BOSS runs `boss_tank.gd` instead — outside this record (issue #25). All four regular variants share `enemy_tank.gd`; only the meta-fed constants differ (`tank_generator.gd:26-49`):

| Variant | speed | health | damage | fire_rate |
| --- | --- | --- | --- | --- |
| BASIC | 3.0 | 1 | 1 | 1.0 |
| FAST | 7.0 | 1 | 1 | 0.8 |
| POWER | 4.0 | 2 | 2 | 1.2 |
| ARMOR | 2.5 | 3 | 1 | 1.5 |

`enemy_tank.gd` copies the four values from node meta in `_ready` (`:52-60`) and records `max_health`.

## AI clock

Per physics frame (`_physics_process`, `enemy_tank.gd:63-104`), when not frozen:

1. `fire_cooldown -= delta`; when it reaches ≤ 0, `can_fire = true`.
2. `think_time -= delta`; at ≤ 0 → `_think()`, then `think_time = 1.5`. `think_time` starts at 0, so `_think` runs on the **first** physics frame.
3. `direction_change_time -= delta`; at ≤ 0 → `_choose_random_direction()`, then reset to 3.0. It also starts at 0.
4. `rotation.y = signed_angle_to(FORWARD, current_direction)`; `velocity = current_direction * speed`; `move_and_collide`; a returned collision → `_handle_collision`.

Measured: a forced initial direction held for **181 frames ≈ 3.017 s** before the first random pick — matching the reset interval — and `velocity.length()` reads the variant speed exactly (`speed_seen` 3.0 / 7.0 / 4.0 / 2.5). Direction is one of the four cardinals (`_choose_random_direction`, `:152-160`) or a normalized arbitrary vector after steering (`:148`).

## Movement and obstruction

- The tank drives at the variant speed along `current_direction` until a `move_and_collide` contact or the 3.0 s interval pick changes it.
- Obstruction: driving straight at a brick wall, every variant stopped **1.8 units from the wall centre** — the same wall face (0.9) + tank half-extent (0.9) rule as the player — then `_handle_collision` picked a new random direction (`:163-169`). With probability 0.3 it also fires a shot on contact (`:167-169`, `can_fire` permitting); the probe recorded one brick losing 2→1 health to a BASIC collision shot.
- The boundary steel ring obeys the same geometry: a FAST tank pinned at x = 12.6 = inner face 13.5 − 0.9 turned around.

## Target selection

`_find_target` (`:116-128`): `target = player_tanks[0]` if any node is in group `player_tanks`, else `eagles[0]` if any node is in group `eagles`, else `null`. Measured facts:

- The eagle wall is **never** added to `eagles` — `map_generator.gd:370-372` parents it under `Props` with no group call, and `get_nodes_in_group("eagles")` is empty at boot and in play. In the shipped game the fallback is unreachable: with the player removed from `player_tanks`, `target` stays `null` across every think even with the eagle wall present, and no aimed fire happens (two shots still fired — the target-independent 0.3 collision shots).
- When a node is placed in `eagles`, the next think adopts it as `target` and aimed fire resumes — the code path exists and works; the shipped maps just never populate it.

## Shooting

`_think` → `target and can_fire` → `_try_shoot_target` (`:131-149`): `to_target` is the normalized horizontal direction to the target; if `forward.dot(to_target) > 0.9` the tank `shoot()`s; otherwise with probability 0.3 it sets `current_direction = to_target` (a non-cardinal vector) and resets `direction_change_time` to 3.0.

- A measured steer changed the direction vector to exactly the predicted `to_target` (−0.857, 0.514) on the first think.
- `shoot()` (`:172-195`) sets `can_fire = false`, `fire_cooldown = fire_rate`, instantiates `bullet.tscn` under the enemy's parent with `bullet.direction = facing`, `bullet.damage = damage`, `bullet.source = self`, emits `enemy_shoot`, and places the bullet at the `ShootPoint` muzzle ≈ 2.4–2.75 units ahead of the tank centre (same point-blank quirk as tiles.md).
- Measured bullets: direction equals the facing/aim direction, `speed` 15.0, `damage` = variant damage (1/1/2/1).
- Fire cadence while continuously aligned is **think-bound**: shot gaps measured at 91 frames ≈ 1.517 s for all variants — `shoot()` only runs inside `_think` or `_handle_collision`, and every variant's `fire_rate` ≤ 1.5 s expires before the next think (ARMOR's 1.5 s cooldown clears on the same frame the think lands). Fast collisions add occasional misaligned thinks (gaps 2.35/2.63 s) before steering realigns.
- An aimed shot fires on the **first** physics frame when the target is already in front (think_time starts at 0).

## Hits and damage

- Enemy bullets carry `damage` = variant damage and behave like any `bullet.gd` shot: they damage destructible walls on hit (`bullet.gd:97-125`) — measured brick health 2→1 for BASIC/FAST/ARMOR, and 2→0 destroyed in one hit for POWER (damage 2). An eagle hit triggers the same game-over path as a player shot.
- Enemy bullets damage the player: `bullet.gd:81-86` runs `tank.take_damage(damage)` when the source is an `EnemyTank` (or null); measured `hit_tank` events carrying damage 1/1/2/1 per variant.
- Enemy bullets do **not** damage enemy tanks — `_hit_enemy_tank` only fires when `source is PlayerTank` or `source == null` (`bullet.gd:89-94`), and a bullet that takes that branch never explodes on the tank: enemy shots pass through enemy tanks. The same condition means bullet-vs-bullet annihilation only pairs a player shot with an enemy shot (`bullet.gd:41-64`).
- `take_damage(amount)` (`:198-207`): `health -= amount`; at `health <= 0` → `destroy()` → `enemy_destroyed` signal, model hidden, explosion spawned, `queue_free()`. Measured per-hit health: BASIC [0], FAST [0], POWER [1,0], ARMOR [2,1,0]; `enemy_destroyed` fired once; the node freed within a frame.
- The destroy explosion (`:288-420`) is a separate `Explosion` node under the tank's parent that cleans itself after `max(0.7, 1.5) + 0.5 = 2.0 s`; measured cleanup at 119 physics frames ≈ 1.98 s.
- `freeze(duration)` (`:423-429`) sets `is_frozen`/`frozen_timer`; while frozen `_physics_process` returns early — no move, think, cooldown tick or shot. A 1.0 s freeze held the tank for exactly 60 physics frames before it resumed.

## Observation index

Key `ENEMY-OBS` lines from the headless run (full log captured during QA):

- Move: `{"variant":"basic","speed_seen":3.0,"segments":[{"dir":"VEC(1,0)","frames":181,"dist":9.0},…]}` — first random pick after ~3.0 s.
- Obstruct: `{"variant":"*","min_dist_to_wall_center":1.8,"direction_after":"VEC(±1,0)"}` — stop at wall face + turn.
- Aim: `{"variant":"*","bullet":{"direction":[1,0],"speed":15,"damage":<variant>},"shot_gaps_s":[1.517,…],"player_hits":[{"damage":<variant>}]}` — think-bound cadence, aimed fire.
- Steer: `{"steered_dirs":[{"frame":0,"dir":[-0.857,0.514]}]}` — 0.3 steer to `to_target`.
- Damage: `{"variant":"armor","health_per_hit":[2,1,0],"freed":true,"explosion_cleanup_frames":119}`.
- Freeze: `{"still_frames":60,"resumed":true}` for a 1.0 s freeze.
- Bullet-wall: `{"variant":"power","bullet":{"damage":2},"wall_after":{"alive":false}}` vs `{"variant":"basic","wall_after":{"health":1}}`.
- Eagle fallback: `{"eagles_group_size":0,"targets_seen":[…"null"…]}` with the eagle wall present; `{"eagles_group_size":1,"targets_seen":[…"ProbeEagleMarker"…]}` once populated.
