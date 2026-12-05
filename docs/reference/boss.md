# Boss combat and bonus drop — Godot reference record

Reference record for the Godot build of *3D Battle City* at `workflow/issue-25` from `origin/main`. It measures `scripts/boss_tank.gd` — the `BossTank extends EnemyTank` script every boss runs — for aim, movement, firing, missile launch, damage and death/drop, plus the `_spawn_bonus` path it triggers. Boss spawning odds and wave flow stay with `game_manager` and are not part of this record. The vrpai port consumes this record in issue #25.

## How the reference was measured

- No Godot binary is installed on this machine, so this record is a source trace of `scripts/boss_tank.gd`, `scripts/enemy_tank.gd`, `scripts/generators/tank_generator.gd`, `scripts/homing_missile.gd`, `scripts/game_manager.gd`, `scripts/bonus.gd` and `scripts/generators/map_generator.gd`, with line references.
- Live-run cross-checks come from the earlier headless record [`pickup-effects.md`](pickup-effects.md): a boss killed at `(-11.99, 0, -11.96)` produced exactly one bonus 0.27 units away, added 400 score (100 regular + 300 boss), and left lives unchanged; 600 `_spawn_bonus` type rolls produced 87–115 of each type (uniform 1/6). Three non-boss kills produced no bonus and no `PowerUp` node.
- Regular-enemy mechanics the boss inherits unchanged are recorded in [`enemies.md`](enemies.md); only the boss overrides are restated here.

## Variant constants

`tank_generator.gd` meta for `TankType.BOSS` (`:50-55`): speed **2.25** (3.0 base x 0.75), health **4**, damage **2**, fire_rate **1.0**. `BossTank._ready` (`boss_tank.gd:20-29`) then sets `think_interval = 1.0` (regular 1.5) and `direction_change_interval = 4.0` (regular 3.0), and joins group `boss_tanks`. Collision box, muzzle and movement rules are the shared enemy ones (1.8 x 1.8 footprint, wall face + tank half-extent).

Spawning is a `game_manager` roll: `randf() < 0.15` picks BOSS before the regular variant table (`game_manager.gd:276-282`); the boss gets `boss_tank.gd` via `set_script` and connects `boss_destroyed` to `_on_boss_destroyed` (`:322-326`).

## AI clock (differences only)

Per physics frame `BossTank._physics_process` (`:31-49`) first runs the full `EnemyTank._physics_process` — frozen early-return, fire-cooldown tick, `think` every 1.0 s, random direction pick every 4.0 s, rotate to `current_direction`, `move_and_collide` at speed 2.25 — then, only when not frozen:

1. Colour cycling every 0.05 s (`hue_offset += 0.01`, HSV 0.8/0.8) — visual only, no gameplay effect.
2. `if !can_fire_missile: missile_cooldown -= delta`; at `<= 0` `can_fire_missile = true`. A fired missile therefore starts counting down on the same frame.

The frozen path means a frozen boss also pauses its missile cooldown and colour cycle, matching `freeze(duration)` in `enemy_tank.gd`.

## Aim and firing

`BossTank._think` (`:75-87`) each think tick:

1. `_find_target` (`:90-99`): `target = player_tanks[0]` and early return when any player exists; otherwise `target = eagles[0]` when the group is populated. The `eagles` group is empty in the shipped maps (`enemies.md` target selection), so the fallback is unreachable; when neither group has a node the boss keeps its previous `target` value — a stale, possibly freed reference, unlike the regular `_find_target` which resets to `null`.
2. `if target and can_fire:` `_try_shoot_target` (`:103-121`): `to_target` is the normalized horizontal direction to the target; `forward.dot(to_target) > 0.8` (regular 0.9) → `shoot()`; otherwise `randf() < 0.5` (regular 0.3) steers `current_direction = to_target` and resets `direction_change_time` to 4.0.
3. `if can_fire_missile and shot_count >= 2:` `_fire_missile()` then `shot_count = 0`. This check is **not** gated on `target` or `can_fire` — a boss with two counted shots launches a missile on the think even while its gun is cooling down or no target exists.

`BossTank.shoot` (`:124-129`) calls `super.shoot()` — `can_fire = false`, `fire_cooldown = 1.0`, one bullet at the muzzle with `direction` = facing, `damage` = 2, speed 15, `enemy_shoot` signal — then `shot_count += 1`. The inherited `_handle_collision` (`enemy_tank.gd:163-169`) picks a random direction on contact and fires with probability 0.3 when `can_fire`; because it calls the overridden `shoot()`, **collision shots also increment `shot_count`** and can arm the missile counter.

## Missile launch

`_fire_missile` (`:132-156`): `can_fire_missile = false`, `missile_cooldown = missile_fire_rate` (**6.0 s**); instantiate `homing_missile.tscn` with `missile.damage = damage * 2` (**4** for the boss), `missile.source = self`, `missile.target_group = "player_tanks"`, added to the boss's parent at `$Model/Turret/TurretBase/MissileLaunchPoint` global position — the marker sits at `(0, 0.5, 0)` under `TurretBase`, which itself sits at the `Turret` origin `(0, 0.6, 0)` over the tank centre (`tank_generator.gd:140`, `:176-180`), so the launch point is the tank x/z at altitude **1.1**; the `+1.5` fallback (`:153`) never runs on generated bosses. Firing emits `enemy_shoot` (`:156`) — the HUD/sound signal — but does not call `shoot()`, so a missile launch does **not** increment `shot_count` and does not touch `fire_cooldown`.

Flight is the shared `homing_missile.gd` path: vertical climb to altitude 3.0, `is_homing` begins, `_find_target` picks the **nearest** `player_tanks` node once at homing start and re-seeks only while homing without a target (`:202-219`); steering lerps the forward axis toward the target at `turn_rate` 2.0 (`:50-65`). Contact outcomes (`:222-272`): `PlayerTank` body with an `EnemyTank`/`BossTank` source → `take_damage(4)` then `_explode()`; an invincible player ignores the damage but the missile still explodes (`player_tank.gd:166`); `StaticBody3D` → `hit_wall`, destructible BRICK freed, destructible STEEL needs two missile hits (`missile_hits` meta), TREES freed regardless, then explode. `y <= 0` or `lifetime` 8 s expiry → `_explode()`; the explosion node cleans itself after 1.0 s (`:336-347`).

Wall bodies are 1.5 high (brick/steel), 0.5 (water) or 2.0 (trees/eagle) (`map_generator.gd:349-370`), so a cruising missile at altitude 3 clears every wall; contacts happen only while diving toward a target — a geometric outcome, not a rule.

## Damage and defeat

`take_damage` is inherited (`enemy_tank.gd:198-207`): `health -= amount`, damage-ratio visual above 0, `destroy()` at `health <= 0`. Four player hits (1 damage each) kill the boss; measured health path `[3, 2, 1, 0]`.

`BossTank.destroy` (`:159-179`): `is_destroyed` guard, emit `enemy_destroyed` **and** `boss_destroyed`, hide the model, run the same `_play_explosion` (separate `Explosion` node, cleanup after `max(0.7, 1.5) + 0.5 = 2.0 s`), call `_spawn_bonus` deferred at the death position, `queue_free()`.

`_on_boss_destroyed` adds **+300** on top of the +100 `_on_enemy_destroyed` grants every enemy — 400 total (`game_manager.gd:497-499`, `pickup-effects.md` score table).

## Bonus drop

`game_manager._spawn_bonus` (`game_manager.gd:502-516`) instantiates `scenes/bonus.tscn` directly at the boss death position — no relocation search (`:506`) — connects `bonus_collected` and parents it under `Level/Props`. The box (`scripts/bonus.gd`):

- rolls a uniform type `randi() % 6` at `_ready` — INVINCIBILITY, EAGLE_SHIELD, MISSILE_STRIKE, FREEZE_ENEMIES, EXTRA_LIFE, AIR_SUPPORT (`:61-71`);
- lives **15.0 s** then frees itself (`:40-45`), blinking under 5 s left (`:55-58`); rotates and bobs visually (`:48-52`);
- collects only on a `PlayerTank` body entering its 1.2 x 1.2 x 1.2 box (`:106-110`, `:311-332`) → emits `bonus_collected(type)` and frees itself; a second entry is ignored after `collected`;
- the collected effect dispatch (`_apply_bonus_effect`, `game_manager.gd:524+`) and all timed effects are **out of scope here** — they belong to the pickup port (#26/#4 per `pickup-effects.md`).

## Port implications for #25

- The boss is one variant on the shared enemy path: meta constants plus `think 1.0 / direction-change 4.0 / aim dot 0.8 / steer 0.5` overrides; collision shots count toward the missile gate.
- The missile gate is `shot_count >= 2` checked at every think and reset on launch; the 6.0 s cooldown is independent of the gun cooldown and pauses while frozen.
- The drop is one bonus box at the exact death position with a uniform six-way type roll; the slice needs the spawned event, the 15 s lifetime and player collection, not the effect application.
- Colour cycling, damage visuals, smoke and the explosion nodes are rendering concerns; the port records the destroy/bonus events and the 2.0 s explosion cleanup, not the visuals.
- Wall contact during the missile dive is shared-flight behaviour; the slice sweeps the same 3D segment against reachable stage colliders and the target, so controlled encounters must account for intervening walls.

## Source index

- Clocks/groups: `boss_tank.gd:20-49`; meta: `tank_generator.gd:50-55`; missile marker: `tank_generator.gd:140`, `:176-180`.
- Aim/steer/gate: `boss_tank.gd:75-129`; collision fire: `enemy_tank.gd:163-169`.
- Missile: `boss_tank.gd:132-156`; flight/contact/explosion: `homing_missile.gd:31-74`, `:202-272`, `:274-347`; wall sizes: `map_generator.gd:299-315`, `:349-370`.
- Death/drop: `boss_tank.gd:159-187`; `game_manager.gd:496-516`; bonus box: `bonus.gd:17-58`, `:61-71`, `:106-110`, `:311-332`; live drop observation: `pickup-effects.md` spawn path and score table.
