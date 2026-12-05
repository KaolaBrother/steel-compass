# 3D Battle City

**[English](README.md) | [简体中文](README.zh-CN.md)**

A 3D remake of the classic *Battle City* (坦克大战), shipped as a single browser build on
the vrpai WebGPU/WASM engine. The engine-independent simulation lives in `slice/`, the
WebGPU renderer and input in `web/`, and every tank, wall, prop and effect is generated
procedurally in code from that shared slice. The repository imports no 3D models.

The legacy Godot 4.4 project (`project.godot`, `scenes/`, `scripts/`) was retired in
[#7](https://github.com/KaolaBrother/3dbattlecity/issues/7) after parity and clean-checkout
verification. Its last working revision is recorded under
[Godot baseline](#godot-baseline-historical-reproduction).

## Run the browser build

Requirements:

- macOS with a WebGPU-capable browser. Verified with Chromium 158 on macOS 27.2.1
  (`apple metal-3`, non-fallback adapter); the page's WebGPU requirement message also admits
  Safari 18+.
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
directly; a bare URL boots the campaign menu.

The install unpacks the two pinned vrpai tarballs in `web/vendor/`; there is no other build
step.

## Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Drive | Arrow keys or WASD | on-screen pad | d-pad or left stick (0.5 dead zone) |
| Fire | Space or Enter | FIRE button | button 0 (A/Cross) |
| Missile strike | M | — | — |
| Air support | N | — | — |
| Pause | on-screen `暂停` button | `暂停` button | — |
| Menus | Tab or arrow keys move focus, Enter activates | tap | d-pad/stick moves focus, A confirms |

Missile strike and air support are keyboard-only in the browser build; touch exposes drive
and fire.

## Supported devices and verification

All tiers run the same artifact over HTTPS on `localhost`.

| Tier | How it was verified | Result |
| --- | --- | --- |
| macOS desktop | Chromium 158, native viewport, `apple metal-3` | verified at the #1 three-target route comparison |
| High-end iPhone tier | desktop mobile-viewport/touch emulation, `440x956` @3x, 5 touch points (Owner policy: simulator or emulation) | p95 10.10 ms against the 16.7 ms budget; cold interactive 192 ms |
| Low-end Android tablet tier | tablet-viewport emulation, `1280x800` @2x, Android 14 UA, 6x CPU throttle, plus budget feasibility (Owner policy) | p95 10.10 ms against the 33.3 ms budget; cold interactive 383 ms; backing store capped at `1821x1138` |

The mobile figures are the 600 s runs of #6 at candidate `e755065` (merged as `0555876`).
[`docs/reference/vrpai-delivery-route.md`](docs/reference/vrpai-delivery-route.md) records
the route decision, the emulation profiles and the theoretical low-end tablet analysis.

## Game features

- Ten hand-authored 13×13 stages with the campaign screens (menu, level select, pause, game
  over, level complete) and a 20-enemy wave per stage, at most 4 active at once
- Four regular enemy variants (basic, fast, power, armor) plus the boss tank and its homing
  missile
- Destructible brick, indestructible steel, water, tree cover and the eagle base
- Six bonus boxes: invincibility (10 s), eagle shield (60 s rapid fire), missile strike
  (10 homing missiles), freeze enemies (10 s), extra life, air support (bomber pass)
- Per-stage looping ElevenLabs background music stored locally for offline playback, unlocked
  by the first input gesture and controlled with the shared sound toggle
- Procedural vrpai meshes and instanced stage scenery; no imported models

## Project structure

- `web/` — WebGPU bootstrap: `main.js` (render loop, HUD, viewport), `input.mjs`,
  `screens.mjs`, the stage/tank/bomber/missile views, the HTTPS dev server `serve.mjs`, and
  the pinned vrpai packages under `vendor/`
- `slice/` — engine-independent simulation and tests: `game-slice.mjs`, `campaign.mjs`,
  `screens.mjs`, `stage-layouts.mjs`, `bomber-pass.mjs`, `fixtures/`
- `docs/` — [documentation index](docs/README.md) and historical gameplay reference records
- `kaola-workflow/` — KPM workflow configuration and generated context

## Development

```sh
node --test slice/*.test.mjs
node --test web/*.test.mjs
node web/stage-report.mjs
```

The slice is plain ES modules with no DOM, engine or renderer imports; the browser build
consumes it at `/slice/`. The engine and SDK are pinned in `web/vendor/vrpai-pin.json` and
are never rebuilt here.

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
