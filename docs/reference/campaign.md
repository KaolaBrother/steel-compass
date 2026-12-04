# Campaign transitions and controls — Godot reference record

Recorded from the Godot 4.4 build in this repository (`project.godot`, `scenes/`, `scripts/`). This is the reference for the campaign flow that the port must match: menu and stage selection, pause, loss, restart, Continue and the stage-ten exit, the gameplay HUD fields, and the keyboard/gamepad bindings.

## Reproduction

The observations below were captured headlessly on Godot `4.4.stable` by driving the real scene and signal handlers:

```sh
Godot --headless --path <project checkout> -s docs/reference/campaign_probe.gd
Godot --headless --path <project checkout> -s docs/reference/respawn_probe.gd
```

Each probe prints one `OBS {json}` line per step: `state`, `level`, `score`, `lives`, `paused`, UI visibility, HUD label texts and the level-complete stats. Button presses are emitted on the actual `Button` nodes (`emit_signal("pressed")`), identical to a click or a gamepad/keyboard confirm. Three harness shortcuts stand in for long play; each calls the same handler the real path calls:

- `force_level_complete()` sets `enemy_count = 0`, `active_enemies = 1` and calls `game_manager._on_enemy_destroyed()` — the handler a real last kill uses — instead of destroying 20 tanks.
- `gm.current_level = 9` before Continue reaches the stage-ten boundary without replaying stages 3–9; the Continue code path is unchanged.
- `gm._on_eagle_destroyed()` is invoked directly; `bullet._hit_wall` reaches it via `call_deferred` when a shot reduces the eagle's health to 0 (`scripts/bullet.gd:106-112`).

## Screens

All UI lives in `scenes/main.tscn` (menu) and inside the instantiated `scenes/game.tscn` / `scenes/level_complete.tscn`. The game world is cleared and rebuilt on every state entry; UI text is Chinese.

| Surface | Node path | Fields |
| --- | --- | --- |
| Title / main menu | `scenes/main.tscn` `UI` | Title `3D坦克大战`; `MainMenu`: `开始游戏`, `选择关卡`, `退出游戏` |
| Stage select | `UI/LevelSelect` (hidden until opened) | Label `选择关卡`; ten buttons `Level1Button`–`Level10Button` named `第N关 - <theme>` (e.g. `第一关 - 基础战场` … `第十关 - 终极决战`); `BackButton` `返回` |
| Gameplay HUD | `game.tscn` `GameUI` | `ScoreLabel` `分数: N` (top-left), `LivesLabel` `生命: N` (below score), `PauseButton` `暂停` (top-right), dynamic `EnemiesLabel` `剩余敌方坦克: N` (created at 900,50 on first `_update_ui`), transient `BonusMessageLabel` and `CountdownLabel` |
| Pause panel | `GameUI/PausePanel` (hidden) | `游戏暂停`, `ResumeButton` `继续游戏`, `MenuButton` `返回主菜单` |
| Game over panel | `GameUI/GameOverPanel` (hidden) | `游戏结束`, `MessageLabel`, `FinalScoreLabel` `最终分数: N`, `MenuButton` `返回主菜单` |
| Level complete | `level_complete.tscn` | `关卡完成！`, `ScoreLabel` `得分: N`, `TanksDestroyedLabel` `摧毁坦克: N`, `TimeLabel` `用时: MM:SS`, `ContinueButton` `继续`, `MenuButton` `返回主菜单` |

## Input map (`project.godot [input]`, deadzone 0.5)

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| `ui_left` | `A`, Left Arrow | D-pad Left (button 13), Left Stick X− (axis 0) |
| `ui_right` | `D`, Right Arrow | D-pad Right (button 14), Left Stick X+ (axis 0) |
| `ui_up` | `W`, Up Arrow | D-pad Up (button 11), Left Stick Y− (axis 1) |
| `ui_down` | `S`, Down Arrow | D-pad Down (button 12), Left Stick Y+ (axis 1) |
| `ui_select` (fire) | Space | button 0 (A / Cross) |
| `missile_strike` | `M` | — |
| `air_support` | `N` | — |

Gameplay reads `Input.get_vector("ui_left","ui_right","ui_up","ui_down")` for movement and `ui_select` to fire (`scripts/player_tank.gd:89,110`); `M`/`N` are polled in `game_manager._process` (`scripts/game_manager.gd:806-811`). Menus use Godot's built-in `ui_accept`/`ui_up`/`ui_down` focus navigation — Enter, Space or gamepad button 0 confirms the focused button. There is **no keyboard/gamepad pause binding**: pause is pointer-only via the `暂停` button (`game_manager.gd:413-418`).

## State machine

`GameState { MENU, PLAYING, PAUSED, GAME_OVER, LEVEL_COMPLETE }` (`scripts/game_manager.gd:4`), driven by `_set_game_state` (`:57-91`).

- `MENU` → `_setup_menu`: UI visible, `MainMenu` shown, `LevelSelect` hidden, world cleared (`:109-117`).
- Entering `PLAYING`: from `PAUSED` only unpauses; from `LEVEL_COMPLETE` calls `_start_game(true)`; otherwise `_start_game(false)` (`:70-85`).
- `_start_game(false)` resets `score = 0`, `lives = 30` (`:122-124`); `_start_game(true)` keeps both. Either way `enemy_count`/`active_enemies` reset and `_load_level(current_level)` runs (`:217-244`).
- `PAUSED` sets `get_tree().paused = true` and shows `PausePanel` (`:148-167`).
- `GAME_OVER` shows `GameOverPanel` with the final score (`:170-189`).
- `LEVEL_COMPLETE` frees the game instance and shows the stats screen (`:192-214`).

Level data: 13×13 grid, `CELL_SIZE = 2.0`, cell enum `EMPTY/BRICK/STEEL/WATER/TREES/EAGLE/PLAYER_SPAWN/ENEMY_SPAWN` (`scripts/generators/map_generator.gd:6-10`); ten `LEVEL_N_MAP` tables (`:13-180`). Each level spawns 20 enemies (`max_enemies`), at most 4 active, one every 3 s, 15 % boss chance (`game_manager.gd:14-20,270-345`). Level complete fires when `enemy_count <= 0 and active_enemies <= 0`, after a 2 s delay (`:491-494`).

## Recorded transitions

Starting state for every run is a fresh launch: `main.tscn` boots into `MENU` (`project.godot` `run/main_scene`). Observed `OBS` values are quoted from the probe runs.

### Boot → menu

- State `MENU`, `level=1`, `score=0`, `lives=3` (initial variable; becomes 30 on first start), `ui_visible=true`, `main_menu=true`, `level_select=false`, no game instance.

### Stage selection

1. `MENU` → press `选择关卡` → `LevelSelect` visible, `MainMenu` hidden; state stays `MENU`.
2. Press `Level3Button` → `PLAYING`, `level=3`, `score=0`, `lives=30`; HUD `分数: 0`, `生命: 30`, `剩余敌方坦克: 20`.
3. Press `返回` → back to `MainMenu`. `LevelSelectButton` → `LevelSelect` again; any `LevelNButton` starts level N with `score=0`, `lives=30`.
4. `开始游戏` always starts `level=1` (`_on_start_button_pressed`, `game_manager.gd:406-408`).

### Pause

- `PLAYING` → `暂停` → `PAUSED`, `get_tree().paused=true`, `PausePanel` visible. Observed: `state=PAUSED`, `paused=true`, `pause_panel=true`.
- `继续游戏` (or `暂停` again — the handler toggles, `:413-418`) → `PLAYING`, unpaused, panel hidden; level/score/lives unchanged.
- `返回主菜单` inside the pause panel → `MENU`; the game instance is freed. Score/lives keep their values in the manager but the next start resets them.

### Loss — lives out

- Each player tank has `health=3`; `destroy()` emits `player_destroyed` → `lives -= 1` (`player_tank.gd:292-304`, `game_manager.gd:449-453`).
- `lives > 0` → 2 s timer → `_respawn_player` at `PlayerSpawn` (`:460-480`). Observed: `lives` 30→29, HUD `生命: 29`, new player child after ~2 s. Respawned tank is invincible 1.0 s (`player_tank.gd:52`); a hit during that window is ignored (`take_damage` early-returns, `:164-167`).
- `lives <= 0` → `GAME_OVER`: `GameOverPanel` visible, `MessageLabel` `坦克被摧毁！`, `FinalScoreLabel` `最终分数: <score>`, HUD `生命: 0`. Observed at `score=0`: `state=GAME_OVER`, `gameover_panel=true`, `lives=0`.

### Loss — eagle (base) destroyed

- The `EAGLE` map cell spawns a destructible wall (`health=1`) in `Level/Map/Props` (`map_generator.gd:369-372`, `wall_generator.gd:39-43`). Any bullet that reduces it to 0 triggers `game_manager._on_eagle_destroyed` via `call_deferred` (`bullet.gd:106-112`).
- Result: `GAME_OVER` with `MessageLabel` `老鹰被摧毁，游戏结束！` and the same final-score line; **lives are not decremented** (observed `lives=30` after eagle loss). Enemy AI looks for an `eagles` group that is never populated, so the base falls only to incidental fire or the player (`enemy_tank.gd:126-129`, `boss_tank.gd:98-100`).

### Restart

- There is **no reachable restart button**: `_on_restart_button_pressed` exists (`game_manager.gd:410-411`) but nothing connects to it, and no scene defines a restart control.
- The de-facto restart: on the `GAME_OVER` screen the `暂停` button is still visible and clickable; pressing it runs `_on_pause_button_pressed`, which sees `current_state != PLAYING` and enters `PLAYING` → `_start_game(false)` — same `current_level`, `score=0`, `lives=30`. Observed: `GAME_OVER(level=1)` → `PLAYING(level=1, score=0, lives=30)`.
- A fresh `开始游戏` or level-select pick is the full reset: `level` per selection (Start forces 1), `score=0`, `lives=30`, `enemy_count=20`, `active_enemies=0`.

### Continue and the stage-ten exit

- `LEVEL_COMPLETE` → `继续` → if `current_level < 10`: `current_level += 1`, `PLAYING` via `_start_game(true)` — **score and lives carry forward**; HUD refreshes to the carried values. Observed: complete at `score=1334, lives=7` → `PLAYING level=2 score=1334 lives=7`.
- `继续` on stage 10 (`current_level == max_level`) → `MENU` (`game_manager.gd:424-435`). Observed: `LEVEL_COMPLETE(level=10, score=1534, lives=7)` → `MENU`; the next `开始游戏` resets to `level=1, score=0, lives=30`.
- `返回主菜单` on the level-complete screen → `MENU` at any stage.

### Level-complete stats

Shown on `LEVEL_COMPLETE`: `得分: <score>` (live score), `摧毁坦克: <max_enemies - enemy_count>` (20 minus unspawned remainder), `用时: MM:SS` — **static scene text `用时: 01:45`, never updated by code** (`level_complete.tscn:59-63`; no writer exists). Confirmed in observations: `lc_time` stayed `用时: 01:45` on every completion.

## What carries forward

| Transition | Carries | Resets |
| --- | --- | --- |
| Continue → next stage | `score`, `lives`, `current_level+1` | `enemy_count=20`, `active_enemies=0`, spawn timer, bonuses, game instance |
| Stage-ten exit → menu | nothing visible; `score`/`lives`/`level` remain in the manager until next start | — |
| Game over → restart (pause-button quirk) | `current_level` | `score=0`, `lives=30`, world rebuilt |
| Any fresh start (Start / level pick) | — | `score=0`, `lives=30`, `level` per entry, world rebuilt |
| Pause → resume / pause → menu | resume keeps everything; menu frees the instance, next start resets | — |

## Quirks and dead code (verified)

- `lives` starts at 30 per run, not the scene's default label `生命: 3`; the label only shows the real value after `_update_ui`.
- `MainMenu`/`LevelSelect` `visible` flags stay stale-true during play; the parent `UI` is hidden so it is cosmetic only.
- `gameover_msg`/`final_score` read scene defaults (`坦克被摧毁！`, `最终分数: 0`) while playing — panel hidden, values overwritten on game over.
- `GAME_OVER` does not pause the tree; enemies keep simulating (they have no target without a player).
- `scripts/destructible.gd` (`class_name Destructible`) is unused — walls are plain `StaticBody3D` + meta.
- `eagle_shield` bonus cleanup exists in `_update_bonus_effects` (`game_manager.gd:766-777`) but no code path grants that bonus type anymore.
