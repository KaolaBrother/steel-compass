# Wave spawning and outcome rules — Godot reference record

Recorded from the Godot 4.4 build in this repository (`project.godot`, `scenes/`, `scripts/`). This is the reference for the wave and outcome rules `game_manager.gd` owns: the enemy spawn clock and draw order, the blocked-spawn retry, the freed-slot refill, per-event score/lives/remaining counts, player death and respawn, eagle loss and the last-kill completion.

## Reproduction

The observations below were captured headlessly on Godot `4.4.stable` by driving the real scene and signal handlers:

```sh
Godot --headless --path <project checkout> -s docs/reference/wave_probe.gd
```

The probe prints one `OBS {json}` line per step: `t_ms`, `state`, `score`, `lives`, `enemy_count` (unspawned remainder), `active_enemies`, every `Tanks/EnemyTanks` child with its `tank_type` meta and position, the player children/position/invincibility and the HUD label texts. The only harness shortcuts are direct calls into the same handlers the real path uses: `tank.take_damage(999)` for kills (the bullet's `_hit_tank` calls the same `take_damage`), a manual `TankGenerator.generate_tank(BOSS)` wired exactly like `_spawn_enemy_tank` for the boss-kill record, `gm.enemy_count = 0` to reach the last kill without spawning 20 tanks, `gm._on_eagle_destroyed()` (reached in play by `bullet._hit_wall` via `call_deferred`, `scripts/bullet.gd:106-112`), and `Node3D` blockers added to the `enemy_tanks` group on the spawn markers to occupy every point (`_is_spawn_point_clear` only reads `global_position` of group members, `game_manager.gd:348-359`).

`EnemyTanks` children also count transient `Explosion` Node3Ds (no `tank_type` meta, shown as `t:-1`) — `destroy()` adds them to the tank's parent (`enemy_tank.gd:319-321`); `active_enemies` is the authoritative wave count, not the child count.

## Wave rules (source of truth: `scripts/game_manager.gd`)

- Constants: `max_enemies 20`, `max_active_enemies 4`, `enemy_spawn_interval 3.0`, `boss_spawn_chance 0.15`, spawn-clear radius 2.0, respawn timer 2.0, level-complete timer 2.0 (`:14-20,300,460,493`).
- `_load_level` sets `enemy_count = 20`, `active_enemies = 0`, `enemy_spawn_timer = 0` (`:219-221`) — the timer starts at zero, so the **first spawn fires on the first `PLAYING` frame**.
- `_process` each frame: `enemy_spawn_timer -= delta`; when `timer <= 0 and enemy_count > 0 and active_enemies < 4` it calls `_spawn_enemy_tank` and **always resets the timer to 3.0** (`:789-793`).
- `_spawn_enemy_tank` draw order per attempt (`:270-345`): `is_boss = randf() < 0.15`; otherwise `random_value = randf()` → `<0.5` BASIC, `<0.75` FAST, `<0.9` POWER, else ARMOR; then `enemy_spawns.shuffle()` and the first marker whose 2.0 radius holds no tank (`player_tanks` ∪ `enemy_tanks` group members) wins. **When every point is occupied the function returns after consuming the draws — the timer was already reset, so the retry comes at the next 3.0 boundary.**
- The `active < 4` gate sits outside the call: while saturated the timer falls below zero and a slot freed by a kill refills on the **next frame**, not the next interval.
- The spawned tank's `position.y = 0` at the marker; `_ready` draws its own random facing (`enemy_tank.gd:42-43`).
- Spawn markers: `EnemySpawn<N>` children of `Level/Map/Spawns`, one per `enemy_spawn` cell in row-major order (`map_generator.gd:380-384`); level 1 has three at (−12,−12), (0,−12), (12,−12).
- `enemy_count -= 1` and `active_enemies += 1` only on a successful spawn; `active_enemies -= 1` in `_on_enemy_destroyed` (`:341-342,488`).

## Outcome rules

- `_on_enemy_destroyed`: `add_score(100)` (which calls `_update_ui` **before** `active_enemies -= 1` — so `EnemiesLabel` `剩余敌方坦克: N` = `enemy_count + active_enemies` captured before the decrement and shows the just-killed tank until the next update, `:483-489,393`).
- `_on_boss_destroyed`: `add_score(300)` — a boss nets 400 because `boss_tank.destroy()` emits `enemy_destroyed` then `boss_destroyed` (`boss_tank.gd:168-169`), then defers the bonus-box drop to `_spawn_bonus` (`boss_tank.gd:182-187`).
- `player_tank.destroy()` → `player_destroyed` → `lives -= 1`; `lives > 0` → `create_timer(2.0)` → `_respawn_player` at `Spawns/PlayerSpawn` (the first `PlayerSpawn` child — `get_node` returns the first match when a stage has two markers, `map_generator.gd:374-378`). `lives <= 0` → `GAME_OVER`, `MessageLabel` `坦克被摧毁！`. The respawned tank is a fresh `PLAYER` tank: health 3, facing `Vector3.FORWARD`, `can_fire`, invincible 1.0 s (`player_tank.gd:6-18,52`).
- Eagle: the `EAGLE` cell wall (health 1) reaches `_on_eagle_destroyed` from any bullet that drops it to 0 → `GAME_OVER`, `MessageLabel` `老鹰被摧毁，游戏结束！`; **lives are not decremented**.
- Last kill: `_on_enemy_destroyed` checks `enemy_count <= 0 and active_enemies <= 0` → `create_timer(2.0)` → `LEVEL_COMPLETE` with `得分: <score>`, `摧毁坦克: <max_enemies - enemy_count>` (`:491-494,203-207`). The world keeps simulating during the 2 s.

## Recorded transitions (level 1 run, headless)

| Step | t_ms | Observed |
| --- | --- | --- |
| `start` | 0 | `active=1`, `remaining=19` — first spawn already landed before the first snapshot (immediate spawn at the zeroed timer); spawned FAST tank at ≈(0,−12), the middle marker |
| `cadence-10→11` | 2666→2923 | `active` 1→2 — second spawn ≈3.0 s after the first |
| `cadence-22→23` | 5733→5985 | `active` 2→3 — third spawn ≈6.0 s |
| `cadence-34→35` | 8797→9054 | `active` 3→4 — fourth spawn ≈9.0 s, then `remaining=16`, `active=4` held for the rest of the poll |
| `pre/post-free-slot` | 11606→12013 | kill one of four → `active` back to 4 within ~0.4 s (`remain` 16→15, `score` 0→100): the saturated timer was already past due, so the slot refilled at the next frame |
| `blockers-placed`, kill | 12013→12517 | all three markers occupied by `enemy_tanks`-group nodes + one kill → `active=3`, `remain=15` |
| `blocked-0…8` | 13268→19285 | ~6.8 s with a free slot and `remaining > 0`: **no spawn** — every attempt blocked, the timer reset each time |
| `unblocked-0…2` | 20037→21541 | blockers removed at 19285; next spawn only at the next ~3.0 s boundary (active 3→4 by 21541) — not immediate |
| `regular-kill` | 23874 | `score` 200→300 (`+100`) |
| `boss-kill` | 24122 | `score` 300→700 (`+400`: 100 `enemy_destroyed` + 300 `boss_destroyed`) |
| `player-destroyed` | 24173 | `lives` 30→29, HUD `生命: 29` |
| `pre-respawn` | 25162 | player still absent ~1.0 s after the kill |
| `post-respawn` | 26574 | player back at (−4,12) — `PlayerSpawn` — `is_invincible=true`, ≈2.0–2.4 s after the kill |
| `last-kill` | 26652 | `enemy_count=0`, last four kills (`score` 700→1400: three regular + one boss), `active=0`, still `PLAYING` |
| `complete-pending` | 27644 | still `PLAYING` ~1.0 s after the last kill |
| `level-complete` | 29254 | `LEVEL_COMPLETE` ≈2.0–2.6 s after the last kill; `得分: 1400`, `摧毁坦克: 20` |
| `continue-next-level` | 31129 | level 2, `score=1400`/`lives=29` carried, `enemy_count` re-armed (already 19 after the immediate spawn) |
| `game-over-eagle` | 31295 | `GAME_OVER` via `_on_eagle_destroyed`; `lives=29` unchanged, `score=1400` kept |

## Per-event record the port must reproduce

Each wave/outcome event carries `score`, `lives`, `remaining` (unspawned `enemy_count`) and `active` — the post-update values at the moment of the event:

- spawn: variant draw protocol above, `remaining`/`active` after decrement/increment;
- blocked attempt: counts unchanged (no spawn, timer already reset);
- enemy destroyed: `score` after +100, `active` after −1 (bosses emit `boss-destroyed` next with `score` after the +300, i.e. +400 net);
- player destroyed: `lives` after −1; `lives>0` → respawn in 2.0 s; `lives<=0` → `game-over` (`cause` lives);
- eagle wall destroyed → `game-over` (`cause` eagle), `lives` unchanged;
- last kill (`remaining==0 && active==0` at a reap) → `level-complete` 2.0 s later.
