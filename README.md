# 3D Battle City

**[English](README.md) | [简体中文](README.zh-CN.md)**

A 3D remake of the classic *Battle City* (坦克大战), shipped as one browser build on the
vrpai WebGPU/WASM engine. Ten hand-made stages carry one day of battle from a sunlit brick
courtyard to a siege at night. The engine-independent simulation lives in `slice/`; the
WebGPU renderer, input and screens live in `web/`. Every tank, wall, prop and effect is
procedural code; the repository imports no 3D models.

This page describes the build at
[`ec1d46d`](https://github.com/KaolaBrother/3dbattlecity/commit/ec1d46d2ecf58202f8b8037930ff9e5a5b4cb1c8),
the #115 verification merge. Documentation commits after it do not change the game.
The [capture book](docs/redesign-captures/README.md) holds the before/after record of the
redesign, and the [design record](docs/design.md) is the one-page reference for changing
the game.

The legacy Godot 4.4 project (`project.godot`, `scenes/`, `scripts/`) was retired in
[#7](https://github.com/KaolaBrother/3dbattlecity/issues/7) after parity and clean-checkout
verification. Its last working revision is recorded under
[Godot baseline](#godot-baseline-historical-reproduction).

## Run the browser build

Requirements:

- macOS with a WebGPU-capable browser. Verified with Chromium 158 on macOS 27.2.1
  (`apple metal-3`, non-fallback adapter); the page's WebGPU requirement message also admits
  Safari 18 and later.
- Node.js >= 20.19 and `openssl` for the local HTTPS server (macOS ships both).

From a clean checkout:

```sh
cd web
npm install
npm run serve
```

Open <https://localhost:8443> and accept the self-signed certificate prompt. The first
`npm run serve` writes the certificate into `web/.certs/` (gitignored).
`PORT=<port> npm run serve` changes the port. `?stage=N` (or `?level=N`) opens stage N
directly; a bare URL boots the campaign menu. `?quality=lite` or `?quality=full` forces the
quality preset, and `?unlock=all` opens every stage for testing.

The install unpacks the two pinned vrpai tarballs in `web/vendor/`; there is no other build
step.

## Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Drive | Arrow keys or WASD | on-screen joystick | d-pad or left stick (0.5 dead zone) |
| Fire | Space or Enter | FIRE button | button 0 (A/Cross) |
| Missile strike | M | missile button | — |
| Air support | N | bomber button | — |
| Pause | Escape or P | `暂停` button | Start |
| Menus | Tab or arrow keys move focus, Enter activates | tap | d-pad/stick moves focus, A confirms |

Missile strike and air support are earned charges: each missile-strike or air-support pickup
adds one charge, the maximum is two, and a button is disabled until a charge is ready. The
touch buttons for both abilities show the charges as two pips and sit beside FIRE. The sound
toggle is the same button in the menu footer, the game HUD and the pause panel on every
device. The pause panel
offers `继续`, `重新开始`, `地图` and the sound toggle. Any key, tap or gamepad button skips
the stage intro card or finishes the results count; that press does nothing else.

## Ten stages, five biomes, one day

| Stages | Biome | The day | Boss |
| --- | --- | --- | --- |
| 1–2 · 砖墙庭院 · 老城小巷 | Brick Courtyard | morning → late morning | — |
| 3–4 · 沙漠碉堡线 · 运河大桥 | Desert Outpost | hard noon → golden hour | 桥头守卫 (stage 4) |
| 5–6 · 河畔要塞 · 暮色森林 | River Fortress | dusk → blue hour | — |
| 7–8 · 钢铁城门 · 铸造厂火线 | Steel Citadel | overcast evening → night | 导弹元帅 (stage 7) |
| 9–10 · 月下港湾 · 最后的围城 | Night Siege | moonlight → fires and alarms | 城堡王冠 (stage 10) |

The three duels are stages 4, 7 and 10. Every stage is a hand-authored 13×13 board with its
own landmark, tactical idea, roster and par time.

Four phone captures (440×956) from the #115 capture book:

| Stage 1 · Brick Courtyard | Stage 4 · Desert Outpost, first duel |
| --- | --- |
| ![Stage 1 at 440×956](docs/redesign-captures/after/stage01-440x956.jpg) | ![Stage 4 at 440×956](docs/redesign-captures/after/stage04-440x956.jpg) |
| **Stage 7 · Steel Citadel, second duel** | **Stage 10 · Night Siege, final duel** |
| ![Stage 7 at 440×956](docs/redesign-captures/after/stage07-440x956.jpg) | ![Stage 10 at 440×956](docs/redesign-captures/after/stage10-440x956.jpg) |

The [capture book](docs/redesign-captures/README.md) also holds all ten stages at 1280×720,
the menu, the campaign map, the results screen and a boss duel, each in a before and after
pair from the same deterministic run.

## What is in the build

- Ten 13×13 stages over five biomes, each with an authored roster of 15–22 units and at most
  four active at once. Seven enemy kinds (basic, fast, power, armor, mortar, rail, bulwark)
  enter with roam, hunt or raid intent; the three bosses are duels with an entrance, a weak
  window that takes double damage, phase breaks and a finale.
- Destructible brick, indestructible steel, water that stops tanks while shells cross it, and
  canopy that tanks and shells pass through while it hides what is under it. The Eagle base
  ends the run when it falls.
- Eight pickups: invincibility (6 s), rapid fire (8 s), freeze enemies (4 s), a heavy shell
  (three rounds at +1 damage), the Eagle ward (a steel ring for 12 s that returns as brick),
  an extra life, a missile-strike charge and an air-support charge.
- Three lives per run, an extra life up to nine, and a clean clear up to five. Kills within
  four seconds chain to a ×5 multiplier; each stage pays bonuses for no life lost, beating
  par and keeping the Eagle's wall intact. One star is for clearing, a second for losing no
  life, a third for also beating par. Best score, best time and stars are kept per stage,
  and stage N+1 unlocks when stage N is cleared.
- A title diorama, campaign map, stage intro, pause, results and game-over screens in one
  Chinese interface, with a HUD for lives, health, score, chain, enemy count and boss health.
- Ten stage themes on one day arc, up to eight dynamic lights, and `full`/`lite` quality
  presets with a one-way automatic drop. All models, textures, effects and music cues are
  procedural or local; nothing is fetched from a CDN.

The exact rules, tables and code links are in the [design record](docs/design.md).

## Supported devices and verification

The integrated ten-stage build was verified in
[#115](https://github.com/KaolaBrother/3dbattlecity/issues/115): all ten stages were cleared
from the menu, including the duels on stages 4, 7 and 10, with zero WebGPU validation
messages and zero uncaught errors; a macOS WKWebView fixture loaded and drew every stage; and
mid-stage saves on every biome and every duel resumed with no differences. The verification
used proxy profiles, not physical devices:

- Phone profile: 440×956 at 3×, CPU throttled 4×. `full` measured p95 9.5–14.0 ms against
  the 16.7 ms budget.
- Tablet profile: 1280×800, CPU throttled 6×. `full` measured p95 13.8–34.3 ms against the
  33.3 ms budget; one stage-6 pass measured 34.3 ms under heavy machine load, and the
  automatic drop engages `lite` on the heaviest stages.

The physical iPhone/iPad run is the Owner's post-release step recorded in #115. The vrpai
delivery route, the emulation profiles and the low-end tablet analysis are in
[`docs/reference/vrpai-delivery-route.md`](docs/reference/vrpai-delivery-route.md).

## Project structure

- `slice/` — engine-independent simulation and tests: `game-slice.mjs`, `campaign.mjs`,
  `encounters.mjs`, `enemy-intent.mjs`, `stage-layouts.mjs`, `stage-rules.mjs`, `stakes.mjs`,
  `campaign-snapshot.mjs`, `campaign-map.mjs`, `sim-harness.mjs`, `replay.mjs`,
  `bomber-pass.mjs`, `screens.mjs` and `fixtures/`; the rest of the suite sits beside them.
- `web/` — WebGPU renderer, input and interface: `main.js`, `input.mjs`, `screens.mjs`,
  `hud.mjs`, `stage-flow.mjs`, `stage-panels.mjs`, `campaign-map.mjs`, `menu-diorama.mjs`,
  `touch-controls.mjs`, `stage-plan.mjs`, `stage-scene.mjs`, `stage-themes.mjs`,
  `lighting.mjs`, `light-pool.mjs`, `quality.mjs`, the tile, effect and tank modules,
  `biomes/`, `audio/`, the HTTPS dev server `serve.mjs`, and the pinned vrpai packages under
  `vendor/`.
- `docs/` — [documentation index](docs/README.md), the design record, the save-format rules,
  the redesign capture book and historical gameplay reference records.
- `kaola-workflow/` — KPM workflow configuration and generated context (`context.md`).

## Development

```sh
node --test slice/*.test.mjs
node --test web/*.test.mjs
node web/stage-report.mjs
```

The slice is plain ES modules with no DOM, engine or renderer imports; the browser build
consumes it at `/slice/`. The engine and SDK are pinned in `web/vendor/vrpai-pin.json` and
are never rebuilt here. The stage design checks run with the slice suite; the design record
explains the rules they enforce.

## Godot baseline (historical reproduction)

The Godot 4.4 project served as the parity reference for the browser build and was removed by
[#7](https://github.com/KaolaBrother/3dbattlecity/issues/7). The port's only gameplay change
to it was #22's simultaneous touch controls (`scenes/game.tscn`, `scripts/touch_controls.gd`).

- **Last working Godot revision:** `6851309373bef27f97ce7b3b9e4a8c2073305904` (the #13
  revision).
  Godot `4.4.stable.official.4c311cbee` boots the game headlessly at that revision and runs
  `docs/reference/tile_probe.gd` to `TILE-PROBE-END` with no script errors; the Godot tree was
  unchanged from that revision through `5becbb9` (the last commit before #7), so any revision
  in that range reproduces it.
- **Untouched pre-port baseline:** `ecedce501a15d0558e0e035ee00749e08614936f`; the #11 and
  #12 probes verified it boots and runs headlessly.

To reproduce from git history:

```sh
git worktree add /tmp/3dbattlecity-godot-6851309 6851309373bef27f97ce7b3b9e4a8c2073305904
Godot --headless --path /tmp/3dbattlecity-godot-6851309 --import   # once, builds the class cache
Godot --path /tmp/3dbattlecity-godot-6851309                       # then press F5 to play
```

`Godot --headless --path /tmp/3dbattlecity-godot-6851309 -s docs/reference/tile_probe.gd` re-runs the tile probe in that historical checkout. The baseline is retired and is not part of the shipped build.

## License

The project declares MIT (see the original statement in this README's history). Note: the
repository currently contains no standalone `LICENSE` file.

## Contributing

Issues and improvement suggestions are welcome!
