# Steel Compass · web build

Browser build of Steel Compass 《钢铁罗盘》 on the vrpai WebGPU/WASM engine. The
engine and SDK are vendored, pinned to
`KaolaBrother/vrpai-cli@e63d4a90475681bde8db024ac8cc2429093922dd` (see
`vendor/vrpai-pin.json` for package versions, tarball digests and the wasm SHA-256 —
the engine binary itself is never rebuilt here).

## Requirements

- Node.js >= 20.19, npm and `openssl`
- A WebGPU-capable browser

## Build (clean checkout)

```sh
cd web
npm install
```

The install unpacks the two pinned tarballs in `vendor/` into `node_modules/`.
There is no other build step — the page runs the shipped ESM bundles directly
through an import map.

## Launch (HTTPS)

```sh
npm run serve
```

First run generates a self-signed localhost certificate into `.certs/` (gitignored).
The server binds `https://localhost:8443` — open it in your browser and accept
the certificate prompt. `PORT=<port>` overrides the port. The server maps `/slice/`
to the repository's `slice/` directory and `/game-revision.txt` reports the
checkout's HEAD at server startup. Other paths serve files under `web/`,
so the page also plays from a nested path on a static host.

`index.html` loads `arena/game.mjs` as a module and boots the main menu
at the bare URL. `?run=story` plays the story from the stage the record stands on,
`?stage=N` opens campaign stage N, `?run=gauntlet` the 远征 run over every stage, `?day=YYYY-MM-DD` its day seed, `?phase=N` a mid-stage start,
`?seed=N` a fixed seed, `?mut=<id>+<id>` mutators, `?kit=<name>` a proving-kit
stage with `?theme=N` its look, `?quality=high|low` a quality tier,
`?unlock=all` every stage, and `?save=0` disables the checkpoint autosave.

`window.__arena` exposes the boot report and `snapshot()` — seed, stage, screen,
flow and the live sim state (score, lives, enemies, player, loadout, charges) —
for scripted checks; `window.__arenaMap` is the main menu while it is open.

## Layout

`arena/game.mjs` owns boot, routing, the frame loop and the checkpoint wiring.
The arena page modules live in `arena/`:

- `arena/flow.mjs` — the screen state machine (chapter card, scene, intro, playing,
  paused, results, game over) built on `slice/screens.mjs` models.
- `arena/campaign-map.mjs` — the main menu: the story button, difficulty and 画质,
  the 章节回顾 of passed stages with their cards, and the 远征 card; drawn into
  `#screens` while no stage is bound.
- `arena/story.mjs` — the places where a dialogue script can play: before the
  chapter card, before the loadout card and after the results.
- `arena/screens.mjs`, `arena/hud.mjs`, `arena/loadout-card.mjs`,
  `arena/pick-screen.mjs`, `arena/teaching.mjs` — the DOM surfaces: stage intro
  and results, the playing HUD, the pre-stage loadout card, the upgrade pick
  screen and the first-run teaching overlay. `arena/quality-control.mjs` is the
  画质 row (自动 / 高 / 低) the main menu and the pause card share. `stage-flow.mjs` builds the
  results tally model and `stage-panels.mjs` draws it.
- `arena/input.mjs` and `arena/orders.mjs` — mouse clicks route to ground or fire
  one big-cannon shot at a selected enemy. On touch, steer with the left stick
  and tap an enemy, cover or open ground to fire one big-cannon shot there. Space,
  the 大炮 button and gamepad button 7 fire at the turret's current target. With
  no charge a tap only calls `onEmpty`, which shakes the button. There is no aim
  line. Touch controls appear on a coarse pointer or after the first touch. On a
  gamepad the left stick drives, the right stick turns the turret and buttons
  6/2 lay a mine and call support. E, button 3 or a tap on the companion's plate
  tells it to follow or to hold.
- `arena/drone-view.mjs` — the procedural drone that circles the player tank; the
  slice's `slice/drone.mjs` fires it.
- `arena/minimap.mjs` — terrain, player heading, enemies, gates and objectives.
- `arena/loadout-fx.mjs` — support effects, including missile strikes and bomber passes.
- `arena/tower-view.mjs` — the launch tower beside the base, its hatch and the launch flash.
- `arena/turret-view.mjs` — the placed turrets, their health bars and their unfolding.
- `arena/companion-view.mjs` and `arena/companion-face.mjs` — the companion's mark, order
  sign and repair ring, and its portrait or icon.
- `arena/stage-route.mjs` — the `?stage`/`?run`/`?day` URL contract and page
  titles (`钢铁罗盘 · <title>`).
- `arena/world-mesh.mjs` and the look modules `arena/courtyard.mjs`,
  `arena/desert.mjs`, `arena/river.mjs`, `arena/citadel.mjs`, `arena/siege.mjs` —
  batched world geometry: surface, bed, water, ramp, decal and apron layers, so a
  stage is a handful of draw calls.
- `arena/world-detail.mjs`, `arena/detail-patterns.mjs` — the surface detail of
  those layers: one 128 px procedural tile per material (paving, cobble, sand,
  turf, earth, slab, plate, crag, plank, sack, masonry) mapped in world metres,
  and the contact shade baked into the ground and wall-foot vertex colours.
  `arena/masonry.mjs` gives the destructible chunks the same brick tile.
- `arena/look-pass.mjs` — the one post-process pass, on both quality tiers, a WGSL
  `ShaderPass` on the engine's `EffectComposer` chain: depth-edge ink outline,
  drifting cloud shadows, split-tone, curve, saturation and grain. A storm fades
  the outline and the cloud shadows in four steps.
- `arena/unit-models.mjs` — loads `models/units.glb` once at boot and hands
  `arena/tank-view.mjs` the hull, turret and track geometry of each unit kind;
  a missing or failed load leaves the procedural builds in place.
- `arena/ordnance-models.mjs`, `arena/ordnance-view.mjs` — load
  `models/ordnance.glb` (missile, bomb, bomber, procedural builds as the
  fallback) and draw the support ordnance: each missile nose-first along its
  velocity with a nozzle flame, an exhaust plume and launch backblast; bombs
  nose-first along their fall; the bomber on its heading; and every missile or
  bomb impact as a flash, a lobed fireball, rising smoke, a dust dome, thrown
  debris and a light pulse, timed by `blast-fx.mjs`. Low keeps every layer with
  smaller pools and fewer debris.
- `arena/scenes.mjs`, `arena/script.mjs`, `arena/demolition.mjs` — the scripted
  stage-play harness the tests and capture book drive.
- `arena/camera.mjs` — the free camera fit (`frameView`), `arena/session.mjs`
  the per-stage engine session, `arena/checkpoint.mjs`/`arena/records.mjs` the
  campaign saves and records. Records also manage session storage for Gauntlet
  runs and automatic quality. See the [save rules](../docs/save-format.md) for
  keys and the migration of older records.

The shared modules in `web/` serve that page:

- `stage-themes.mjs` — the one table of the look: ten frozen entries keyed by
  level plus `menu` (`biome`, `hour`, `sun`, `ambient`, `hemisphere`, `clear`,
  `fog`, `bloom`, `grade`, `vignette`, up to four `lamps`, `palette`).
  `lighting.mjs` `applyStageTheme(engine, theme, quality)` applies the whole
  entry on every stage bind so no stage inherits the one before it.
- `output-dither.mjs` — switches off the engine's costly output dither when its
  pipeline is created.
- `light-pool.mjs` — all eight dynamic lights: stage lamps, effect pulses and a
  reserve; `quality.mjs` holds the `high`/`low` tiers, the device prior, the
  canvas pixel budget and the one-way automatic step-down.
- `tank-models.mjs`, `elite-tank-models.mjs`, `tank-geometry.mjs` — the
  procedural tank meshes, boss shapes, damage states and carrier badges.
- `models/` — the unit models: one Forma source per unit in `models/src/` (plus
  the shared `models/src/kit.forma`), `models/bake.mjs`, and the baked
  `models/units.glb` (twenty units, quantised attributes, baked occlusion in the
  vertex colours), plus `models/src/ordnance/` baked into `models/ordnance.glb`
  (missile, bomb, bomber). `glb-geometry.mjs` is the dependency-free GLB reader the page
  and the bake share.
- `combat-fx.mjs`, `destruction-fx.mjs`, `pickup-fx.mjs`, `shell-fx.mjs`,
  `blast-fx.mjs`, `battle-scars.mjs`, `bomber-pass-view.mjs`, `fx-cards.mjs`,
  `fx-park.mjs` — the pooled effect layers; `fx-cards.mjs` holds the shared
  UV2-safe geometry the WebKit WebGPU draw needs.
- `camera-feedback.mjs`, `feel.mjs` — hit-stop, shake and the light/medium/heavy
  response tiers keyed by sim event.
- `audio.mjs`, `bgm.mjs`, `audio/` — the cue mixer (at most eight voices) and
  the local MP3 loops; M toggles mute during play. A cue is one to three buffer
  layers: the decoded stem from `audio/sfx/` when it is ready, the seeded
  procedural recipe of `audio/sfx-synth.mjs` otherwise. Effects and music share
  one dry bus, one convolution reverb, one compressor and a soft ceiling.
- `icons.mjs`, `pickup-symbols.mjs` — the SVG pictograms and pickup glyphs.
- `checkpoint.mjs` — the shared guarded checkpoint saver the arena checkpoint
  drives; it still reads the v1 key `3dbattlecity:checkpoint:v1` for migration.
- `event-guards.mjs` — the input-event guards, `serve.mjs` the HTTPS dev
  server, `ui-tokens.css`/`ui-kit.css`/`screens.css`/`teaching.css`/
  `arena/game.css`/`arena/hud.css` the styles.

## Unit models

The tanks, bosses and objective units are authored in Forma, the modelling
language of the vrpai toolchain, and baked ahead of time; the page never runs
Forma. To change a model, edit its `models/src/<name>.forma` and re-bake from the repository root.

```sh
npm install --prefix <scratch> forma-3d
FORMA_LIB=<scratch>/node_modules/forma-3d/lib/index.mjs node web/models/bake.mjs
FORMA_LIB=<scratch>/node_modules/forma-3d/lib/index.mjs node web/models/bake.mjs --set ordnance
```

`forma-3d` is a build-time tool under its own licence and is not vendored or
shipped. A part's name prefix sets its slot (`hull_`, `turret_`, `track_`; a
`mark_pivot` and a `mark_muzzle` are required), its material name sets its paint
role, and only the left track is authored. The bake refuses a model over its
triangle budget and stamps the digest of the sources into the file;
`node --test web/unit-models.test.mjs` fails when `units.glb` is older than a
source. The ordnance set is one `body_` slot per model, shaded without the ground
term, and `web/arena-ordnance.test.mjs` checks `ordnance.glb` against its sources.

## Simulation contract

`arena/game.mjs` drives `slice/game-slice.mjs` (`createArenaSlice` /
`stepArenaSlice`), served at `/slice/`. The slice is engine-free ES modules: it
imports no DOM, engine or renderer code, and all art-facing names — materials,
objective kinds, event types — are the wire names the web modules key on.

## Tests

```sh
node --test ../slice/*.test.mjs *.test.mjs
```

(run from the repository root as `node --test slice/*.test.mjs web/*.test.mjs`).
The `web/*.test.mjs` suite covers the view modules against the pinned SDK
layouts, the page's relative-URL contract, and the docs-paths check that keeps
`AGENTS.md` and `docs/design.md` naming only paths that exist.
