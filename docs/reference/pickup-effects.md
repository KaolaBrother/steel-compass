# Pickup and bonus reference (Godot build)

Reference record for the Godot build of *3D Battle City* at `workflow/issue-11` from `origin/main`. The Godot code is unchanged from `ecedce5`; the vrpai work merged into `origin/main` before this run added `slice/`, `web/` and the campaign record only. It traces every pickup spawn, collection, effect, duration, expiry and score or life change, marks the definitions that no running path reaches, and records live observations from the same build. The vrpai port consumes this record in #26 and #4.

## How the reference was measured

- Engine: Godot `4.4.stable.official.4c311cbee`, headless run of the unmodified project.
- Harness: [`pickups_probe.gd`](pickups_probe.gd) starts the real `main.tscn`, drives the real `game_manager` start and Continue/Restart handlers, and reads back the live nodes, materials and state.
- Reproduce with a Godot 4.4 binary:

  ```sh
  Godot --headless --path <project checkout> -s docs/reference/pickups_probe.gd
  ```

  Each observation is one `PICKUP-OBS {json}` line, matching the `OBS` form of `campaign_probe.gd`. A run takes about two minutes; `Engine.time_scale` shortens the 10 s and 60 s waits while the game code still consumes scaled deltas.
- The headless renderer is a dummy, so visuals are read from the generated node tree and materials (shape, size, colour, light range, particle amount), not from captured pixels.
- To isolate one effect per run, the harness clears the previous run's residual `active_bonuses` and missile counters before each type case and raises the player's health for the timed cases. The dedicated Continue, Restart and pause cases do not clear those fields.
- Bonus type is always the production uniform roll. The harness re-spawns through `_spawn_bonus` until the wanted enum appears, so no type is forced and the roll itself is unchanged (600 consecutive rolls produced 87-115 of each type, expected 100).

## Spawn path

The only production caller that creates a bonus is the boss death path:

1. `_spawn_enemy_tank` rolls a boss with `randf() < 0.15` (15% per enemy spawn, `scripts/game_manager.gd:20`, `:276`). A stage has 20 enemies, at most 4 active, one spawn attempt every 3 s (`:13`, `:15`, `:17`, `:19`, `:219`).
2. `BossTank.destroy` emits `enemy_destroyed` and `boss_destroyed`, plays the explosion and calls `game_manager.call_deferred("_spawn_bonus", global_position)` (`scripts/boss_tank.gd:159`, `:169`, `:176`, `:182`).
3. `_spawn_bonus` instantiates `scenes/bonus.tscn`, connects `bonus_collected` to `_on_bonus_collected`, and adds it under `Level/Props` at the boss death position (`scripts/game_manager.gd:502`, `:513`, `:516`, `:519`).

Observed: a boss with 4 health, killed at `(-11.99, 0, -11.96)` (one run), produced one bonus 0.27 units away (the box bobs around its spawn point) and added 400 score (100 regular + 300 boss, `scripts/game_manager.gd:485`, `:499`); lives were unchanged. Three non-boss enemies killed in a clean run produced no bonus, no `PowerUp` node and 300 score.

No other pickup spawn exists. There is no `power_up.tscn`; no code instantiates `PowerUp`; `PropGenerator.generate_prop` has no caller (`scripts/generators/prop_generator.gd:30`). The six classic power-ups in `scripts/power_up.gd` are therefore unreachable (see [Unreachable definitions](#unreachable-definitions)).

Expected bosses per stage is about 3 (20 x 0.15); the bonus can therefore appear roughly 0-8 times per stage in practice. A boss may die inside walls, water or trees; the drop is not relocated (the old placement search was removed, `scripts/game_manager.gd:506`).

## The bonus box itself

All six reachable pickups share one `Area3D` implementation (`scenes/bonus.tscn` + `scripts/bonus.gd`):

| Property | Value | Source |
| --- | --- | --- |
| Lifetime | 15.0 s of unpaused play | `scripts/bonus.gd:17`, `:42` |
| Blink | when under 5 s left; visibility toggles at an accelerating rate | `:55` |
| Motion | rotates 1.0 rad/s; bobs +/-0.3 around spawn at 2.0 rad/s | `:17`, `:48`, `:51` |
| Visual | silver 1x1x1 `CSGBox3D` (albedo `#cccccc`, metallic 0.7, roughness 0.2) with a type symbol on the front face, an `OmniLight3D` (energy 1.0, range 3.0) and a 20-particle `CPUParticles3D` | `:74`, `:94`, `:276` |
| Symbol | two sphere halves (invincibility), 3 boxes (eagle), cylinder+sphere+2 fins (missile), 3 crossed boxes+sphere (freeze), 2 spheres+box (life), 2 boxes+3 spheres (air support) | `:113` |
| Glow/particle colour | gold, blue, red, cyan, green, magenta in enum order | `:258` |
| Collision | `BoxShape3D` 1.2 x 1.2 x 1.2 | `:106` |
| Collection | only a `PlayerTank` body; second entry ignored; the box is freed immediately | `:311` |
| Collection effect | one root node with 30 one-shot particles and a fading light (5.0 energy, 5.0 range), freed after 1 s | `:335`, `:376` |
| HUD message | centred yellow 24 px label, 3 s fade, then freed | `scripts/game_manager.gd:669` |
| Pause | timers stop with the tree; observed 1.04 s of pause left the 9.933 s invincibility countdown unchanged (the box lifetime ticks in pausable physics too) | `scripts/game_manager.gd:785` |

Observed box life in a clean run: spawned at 15.0 s, rotated 0.5 rad in 0.5 s, entered the under-5 s blink, and was freed at 15 s. It never grants score by itself.

The type is a uniform `randi() % 6` at `_ready` (`scripts/bonus.gd:61`), so a drop has a 1/6 chance of each type. Repeat collections of the same type stack independent bookkeeping entries where the effect has a timer; nothing caps a type at one.

## Reachable pickups

All six enum values are reachable and were collected in the build. Durations below are game time while the state is `PLAYING`.

| Type | Immediate effect | Duration and expiry | Score / lives | Observed |
| --- | --- | --- | --- | --- |
| `INVINCIBILITY` | Player becomes invincible and blinks (model visibility toggles every 0.1 s); damage is ignored | 10 s; expiry clears the flag, kills the blink tween and restores visibility. The `active_bonuses` "invincibility" entry expires silently | 0 / 0 | Timer 9.967 s on collect; clear after 10.3 s; message "无敌状态激活！持续10秒" |
| `EAGLE_SHIELD` | Applies rapid fire: each shot fires 3 rounds at 0, 0.1 and 0.2 s. Fire cadence is unchanged (`fire_rate` stays 0.5 s); the burst does not shorten the cooldown. Shows an orange countdown at (900, 80) | 60 s of `PLAYING`; expiry clears the flag, restores the cooldown value saved at pickup (not `fire_rate`) and hides the countdown. `rapid_fire_timer` on the tank is set but never decremented | 0 / 0 | 3 `player_shoot` emissions; countdown "快枪手模式: 00:59" then 00:00 hidden; 60.0 s duration |
| `MISSILE_STRIKE` | Starts a 10-missile sequence if not already active: first missile immediately, then one every 2 s. Each missile takes a random current enemy as target, deals 2 damage and lives 8 s | Ends after the 10th launch or stalls while no enemy exists; `missile_strike_active` stays true in the stalled case. Not reset by Continue or Restart | 0 / 0 at pickup; 100 per regular enemy killed, 400 for a boss | First launch count 1 and 1 missile node; 10 launches in 18 s with "导弹打击进度：10/10"; see [Continue and Restart](#continue-and-restart) |
| `FREEZE_ENEMIES` | Every enemy present at collection gets `is_frozen = true`, a 10 s timer and a one-time blue tint (blend 0.5). Movement, firing, boss colour cycling and boss missile cooldown stop; the tank can still be damaged | 10 s per enemy, ticked in the enemy's physics step; the flag clears but the blue tint is never restored. Enemies spawned later are not frozen. The `active_bonuses` entry expires silently | 0 / 0 | 3 frozen immediately; a 4th spawned during the freeze stayed unfrozen; all unfrozen after 10.4 s with the tint still applied |
| `EXTRA_LIFE` | `add_life()` increments lives and refreshes the HUD | Instant; no timer entry | 0 / +1 | Lives 30 to 31; message "获得额外生命！" |
| `AIR_SUPPORT` | Spawns one bomber at y = 8 from a random map side, flying at 15 units/s. It drops a bomb every 0.2 s while inside the bounds and frees itself 7 units outside | Bomber pass about 3-5 s; each bomb falls 2 s, then explodes with radius 3.0 and damage 2 against **every** tank (player and enemies) | 0 / 0 at pickup; 100 per enemy killed; can remove a player life | Bounds read as -20..20; a first bomb target of (20.37, 0, 3.23) (one run) lies outside the 26x26 playfield; 12-14 concurrent bombs; player health 3 to 1; one enemy destroyed (+100) |

Effect dispatch is `bonus_collected` -> `game_manager._apply_bonus_effect` (`scripts/game_manager.gd:519`, `:524`). Player-side timers live in `_set_invincibility` and `_set_rapid_fire` (`scripts/player_tank.gd:441`, `:461`); enemy freeze lives in `EnemyTank.freeze` (`scripts/enemy_tank.gd:423`).

### Effects that are not what the README says

- `EAGLE_SHIELD` is rapid fire (`scripts/game_manager.gd:530`, `:568`), not a shield. The eagle-symbol visual and the enum name remain, the HUD message says "快枪手模式" and the runtime effect is the 60 s triple shot. The dead `eagle_shield` cleanup branch (`:766`) still refers to the old design. The README entry "Eagle Shield" (`README.md:57`) therefore describes a behaviour that does not run.
- The README's classic power-up list (`README.md:46`) describes a system that cannot spawn; see below.

## Unreachable definitions

Each item is unreached by any running path; the call-path evidence is the absence of a caller or of the scene resource.

| Definition | Evidence |
| --- | --- |
| `PowerUp` (`scripts/power_up.gd`) and all six classic effects STAR, GRENADE, TANK, HELMET, SHOVEL, CLOCK | No `res://scenes/power_up.tscn` exists (`ResourceLoader.exists` returned false; `scenes/` has no power-up scene). No script instantiates `PowerUp` or loads `power_up.gd`; `PropGenerator.generate_prop` (`scripts/generators/prop_generator.gd:30`) has no caller. Only the enum, colours, effect names and visual builders exist. |
| `PlayerTank.upgrade` (damage +1, fire rate -0.1) | Only caller is `_apply_star_effect` (`scripts/power_up.gd:52`), inside the unreachable power-up. No other path increases player damage or fire rate. |
| Shovel/base-wall fortify and restore | `_apply_shovel_effect` and `_restore_base_walls` read group `base_walls` (`scripts/power_up.gd:76`, `:118`); no node joins that group (`add_to_group` appears only for `player_tanks`, `enemy_tanks`, `boss_tanks`). The effect would be empty even if spawned. |
| `game_manager._get_map_bounds` real bounds | It reads group `walls` (`scripts/game_manager.gd:898`), which no node joins; it always returns -20..20 while the map is 26 x 26 (13 cells x 2.0, `scripts/generators/map_generator.gd:9`, `:10`). Air-support entry points and bombs are placed against the wrong extent. |
| Boss/enemy eagle targeting | `eagles` group (`scripts/boss_tank.gd:98`, `scripts/enemy_tank.gd:126`) is never populated, so the fallback target is always the player. |
| `_on_restart_button_pressed` | Defined at `scripts/game_manager.gd:410`, connected by no button. A scan of every `BaseButton` in `game.tscn` for this callable returned 0 connections; no Restart button exists in `main.tscn`, `game.tscn` or `level_complete.tscn`. |
| `_update_bonus_effects` "eagle_shield" branch | `scripts/game_manager.gd:766`; no code appends an effect with `type == "eagle_shield"` (rapid fire uses `"rapid_fire"`). |
| "invincibility" and "freeze_enemies" expiry branches | Their timer entries are decremented (`:752`) but the match has no branch for them (`:754`), so expiry is a no-op there; the real end state is owned by the tank script. |

Two related README statements are stale: "Eagle Shield" and the classic power-up list. The modern bonus set is the only pickup system that runs.

## Continue and Restart

"Continue" below means the level-complete Continue button (`_on_continue_button_pressed`, `scripts/game_manager.gd:424`), which is the only Continue in the build. "Restart" means the de-facto restart recorded in `docs/reference/campaign.md`: press the still-visible `暂停` button on the game-over screen (`_on_pause_button_pressed` enters PLAYING, then `_start_game(false)`). The dedicated `_on_restart_button_pressed` handler is unreachable, and a fresh Start from the menu is the full reset.

| Transition | What carries | What is rebuilt | Timed effects | Missile strike |
| --- | --- | --- | --- | --- |
| Continue (level complete -> next level) | Score and lives are preserved; `current_level` increments. The level-complete panel shows the run score and "destroyed tanks = 20 - enemy_count" | `_start_game(true)` clears the world, reloads the next map and spawns a fresh player and enemies; `enemy_count`, `active_enemies` and the spawn timer reset | Do not transfer: the new player starts with only the 1 s spawn invincibility and no rapid fire; new enemies are not frozen. The old `active_bonuses` entries stay in the registry with their remaining timers (targets freed) and expire without effect. The countdown label belongs to the freed instance | **Carries.** `missile_strike_active`, count and 2 s timer are not reset, so launches continue in the next level. Observed count 1 -> 2 after 2.3 s in stage 2. With no enemy present the sequence stalls and `missile_strike_active` remains true |
| Restart (GAME_OVER -> `暂停` -> PLAYING; see `campaign.md`) | Nothing: score becomes 0, lives become 30, level stays the same | New world and new player | Do not transfer for the same reason; old entries persist in the registry | **Carries.** Observed at game over `missile_strike_active = true`, count 0; after the restart the new run reached count 1 within 2.3 s. A leftover sequence can therefore fire into a fresh run |
| Death / respawn | Lives decrement; after 2 s a new player spawns with 1 s invincibility | New player only | Do not transfer; the old targets are freed | Continues |
| Menu / game over / pause | - | - | Timers and launches only advance in `PLAYING` (`scripts/game_manager.gd:785`); pause left both timers unchanged | Pauses, resumes with the run |

The restart and any fresh `_start_game(false)` set `lives = 30` (`scripts/game_manager.gd:124`), superseding the declared `lives = 3` (`:11`). A first run therefore starts with 30 lives; the HUD initial value in `game.tscn` is only a label placeholder.

Continue at stage 10 returns to the menu instead of loading another stage (`scripts/game_manager.gd:426`); the bonus and missile state then stops with `PLAYING` and the next Start is a fresh `_start_game(false)`.

## Score and life summary

| Event | Score | Lives |
| --- | --- | --- |
| Collecting any bonus | 0 | 0 except Extra Life |
| `EXTRA_LIFE` | 0 | +1 |
| Regular enemy destroyed | +100 | 0 |
| Boss destroyed | +400 total (100 + 300) | 0 |
| Bonus spawn (boss death) | 0 (already counted by the boss) | 0 |
| Player destroyed | 0 | -1 |
| Air-support bomb kills an enemy | +100 | 0 |
| Air-support bomb destroys the player | 0 | -1 |

## Port implications for #26 and #4

- Implement adjacency on the real spawn recipe (boss death, 15% boss roll), a 15 s box with the under-5 s blink, and the uniform six-way type roll. Do not port the classic power-up table as reachable content unless the product decision changes; it has no spawn path.
- Timed effects must own their expiry outside the registry: the Godot registry entries are bookkeeping and their expiry branches are dead or silent. Expiry and restoration belong to the player/enemy effect owner.
- `EAGLE_SHIELD` must be ported as rapid fire 60 s, or renamed and re-specced. Its visual and README text are the only shield-like parts.
- Freeze applies to the enemies alive at collection only and leaves its tint behind; decide deliberately whether the port keeps the tint and the "present enemies only" scope.
- Missile strike is a run-level sequence, not a player buff: 10 launches, 2 s apart, 2 damage, random current target, and it survives Continue and Restart in the reference. That carry is likely a defect; #4/#26 must choose whether the port keeps or fixes it and say which.
- Air support can damage the player because the bomb targets both tank groups, and its bounds are wrong because the `walls` group is empty. Port the intended playfield extent and decide friendly fire explicitly.
- The missile flight itself is tracked by #19/#25: a controlled launch climbed from 2 to 9+ units without turning and missed a target 6 units away, while another run scored two missile kills. Do not treat missile hit behaviour as settled by this record.

The campaign-level view of the same transitions (menus, HUD, death and the stage-ten exit) is in [`campaign.md`](campaign.md); this record adds only the pickup and carried-effect facts.
