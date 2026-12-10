# vrpai web slice

Browser slice of 3D Battle City on the vrpai WebGPU/WASM engine. The engine and
SDK are vendored, pinned to `KaolaBrother/vrpai-cli@799453c8cac9e071df7bece65dd0808c561bdd57`
(see `vendor/vrpai-pin.json` for package versions, tarball digests and the wasm
SHA-256 — the engine binary itself is never rebuilt here).

## Requirements

- Node.js >= 20.19 and `openssl` (macOS ships both)
- A WebGPU-capable browser (Chrome/Edge on macOS; Safari 18+)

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
the certificate prompt. `PORT=<port>` overrides the port.

The page renders one of the ten procedural stages on a WebGPU canvas. The game
HUD shows the playing state; the menu footer shows the served revision, and
`window.__vrpaiReport` exposes the pinned revision, packages, adapter and frame
counter for scripted checks.

## Stage scenery

`stage-plan.mjs` consumes `slice/stage-layouts.mjs` (served at `/slice/`) and
turns each 13x13 stage into ground, boundary, brick, steel, water, trees, eagle
and spawn-marker descriptors. `stage-scene.mjs` renders those descriptors with
procedural geometry and canvas materials:

| Element | Geometry | Scale (world units) | Material |
| --- | --- | --- | --- |
| ground | box | 29.9 x 0.1 x 29.9 at y -0.6, 13x13 grid | palette `ground` canvas with a subtle grid |
| skirt | box | 240 x 0.1 x 240 just under the ground | palette `groundAccent` |
| brick | box | 1.8 x 1.5 x 1.8 | palette `brick` canvas courses with `mortar` joints |
| steel | box | 1.8 x 1.5 x 1.8 | palette `steel` canvas panel, metalness 0.35 / roughness 0.4 (generator 0.8 / 0.2) |
| water | merged surface and bank per cluster | 1.8 footprint, surface just above the ground top, bank 0.15 wide | palette `water`, animated albedo, three pooled ripple cards per cluster |
| trees | one merged crown-and-trunk mesh per tile, four skins | 1.8 footprint, canopy top 1.76-2.30 | palette `canopy` with skin tint; a destroyed tile leaves a stump |
| boundary | steel boxes | 27 x 2 x 2 at x/z +/-14.5 | palette `perimeter` steel |
| spawn marker | flat disc | radius 0.5, 0.02 high | emissive red (enemy) |

The Eagle tile keeps its plan descriptor and its wall cell, but `stage-scene.mjs` draws
no placeholder for it: `eagle-hq.mjs` owns that tile's visual, the enemy gates and the
player pad. Spawn markers stay flat discs for the enemy spawn points only; the player
spawn is marked by the single gold pad described below.

The scale and colours were extracted from the retired Godot baseline's map and wall
generators (`6851309373bef27f97ce7b3b9e4a8c2073305904`); the tree tiles now use
the four canopy skins of `tile-canopy.mjs` (broadleaf, palm, pine, net) rather
than the generator's five-tree scatter, and their cells stay passable cover.
Each scenery kind shares its procedural geometry and material across plain
meshes; `tile-water.mjs` gives the transparent water an explicit `uv2` vertex
stream so WebKit WebGPU draws it without hitting the 8-byte fallback stream.
Spawn markers are flat discs at ground level and are never obstacles.

The plan keeps the generator's steel metalness and roughness (0.8 / 0.2) for
comparison. The serverless WebGPU engine has no scene environment or IBL, where
a metal that rough renders black, so the renderer draws the steel panel at
metalness 0.35 / roughness 0.4 with a faint textured emissive: the grey panel
and its seams read on screen while the plan values still match the generator.

## Eagle headquarters, gates and ward

`eagle-hq.mjs` builds the headquarters on the Eagle tile, one gate at every enemy
spawn point on the perimeter, and the one player pad. `main.js` imports it, constructs
it once, calls `bind({plan, theme, level})` at stage bind and `update(slice, dt)` in
the frame loop, and exposes the instance as `window.__vrpaiEagle` for QA.

The monument is a stepped stone plinth, a gold trim band, a merged box-and-wedge gold
eagle and a flag pole whose banner sways: four standing meshes built from the
`fx-cards.mjs` UV2 box and a local wedge prism, coloured from the theme's `perimeter`
plus the fixed gold. `setState("intact" | "threatened" | "destroyed")` switches the
look; threatened pulses the banner and trim red by `level`, destroyed swaps the four
standing meshes for a rubble pile and a broken statue. In the frame loop the module
derives destroyed from the Eagle wall, threatened from the nearest living enemy inside
`threatRadius`, and the ward from `slice.eagleWard`.

The ward dome is a UV2 hemisphere with a procedural hexagon alpha texture: it covers
the monument and pulses while `eagleWard` is true, and the first update that sees the
ward absorbed flashes and breaks it out over `breakDuration`.

Each enemy spawn point gets one merged arch with a warning-stripe canvas and one light
bar, two meshes per gate and at most seven gates. `spawnCharge(wave)` reads
`slice.wave.timer` and stays 0 until the last second before a spawn, so the bars fill
without touching the simulation. One gold chevron pad sits at the first player spawn.

## Stage themes, lights and quality

`stage-themes.mjs` is the one table that owns each stage's look: ten frozen
entries keyed by level plus `menu`, each with a `biome` (courtyard, desert,
river, citadel, siege; two stages each along one day from morning to night),
sun, ambient, hemisphere, clear colour, fog, bloom, grade, vignette, up to four
`lamps` and a `palette`. `stage-scene.mjs` reads the palette for the ground,
skirt, brick, steel, water, canopy and perimeter; brick, steel, canopy, Eagle and
perimeter meshes are created as shadow casters and the ground receives.
`lighting.mjs` `applyStageTheme(engine, theme, quality)` sets every engine global
the table names on each stage bind and on the menu, so no stage inherits the one
before it. The first `app.commit()` sends the SDK's `scene/clear`, which resets
the engine's sun, ambient, exposure and clear colour on its next frame; `main.js`
re-applies the theme once that frame has presented. The shadow map is requested
at 1024 before the renderer starts.

`light-pool.mjs` owns all eight dynamic lights: slots 0-3 are stage lamps
(`setLamps(list)` at stage bind), 4-6 are effect pulses and 7 is a reserve.
`pulse({x, y, z, color, intensity, range, duration, priority})` returns a slot
or `null`; a pulse decays quadratically and frees its slot, and a higher
priority replaces the weakest pulse. `quality.mjs` has two presets: `full`
(bloom, pulses, four lamps, FXAA) and `lite` (no bloom or pulses, two lamps,
resolution scale 0.85). While playing, a rolling p95 of 120 frame intervals
above 22 ms drops `full` to `lite` once per session; `?quality=lite` or
`?quality=full` forces a preset. `window.__vrpaiLighting` exposes `current`,
`theme()`, `quality` and `lights`.

`fx-cards.mjs` holds the shared UV2-safe geometry used where a WebKit WebGPU
draw needs the explicit position/normal/uv/uv2/index vertex layout: water calls
`uv2BoxGeometry` (the layout verified in the stage scene) and transient effect
meshes take `flatCardGeometry`, a flat ground-facing card with the same four
streams and an index. `window.__vrpaiFx` exercises the path from the live page:
`show(id, {x, z, y?, width?, depth?, color?, opacity?, emissiveIntensity?})`
adds or re-shows a cached leaf mesh over the ground, `hide(id)` clears its
footprint without releasing the slot, and `snapshot()` reads each leaf's server
entity id, visibility and world position — a repeated `show` on one id reuses
the same entity. Stage rebinds clear all leaves.

The camera is fitted to the playable bounds (`GRID.bounds`, expanded by 2.5
units to include the boundary walls) at 36 degree fov and 68 degree elevation.
The canvas backing store is sized on load, resize and orientation change, and
the camera is framed for that backing-store aspect each time. `frameView`
returns the camera position, the framed extents and the normalised device
coordinates of all eight framed corners, so a capture can prove the bounds are
inside.

## Background music

`bgm.mjs` maps each campaign stage to one of the ten local MP3 loops in
`audio/bgm/` at volume 0.4. After the first keyboard, pointer or touch gesture it
decodes the selected track into a Web Audio buffer, trims encoder-edge silence and
loops a seamless crossfaded region; if decoding is unavailable it falls back to the
same local files through the HTML audio path. Playback follows the playing screen and
stage changes, shares the HUD sound mute toggle, and pauses while the page is hidden
or unload-cached before resuming on return.

## Campaign checkpoints

`checkpoint.mjs` persists one JSON record per run to `localStorage` under the
versioned key `3dbattlecity:checkpoint:v1` (`{v, tick, state}`). Storage
acquisition, reads, parse, writes and removal are all guarded, so restricted
WebKit storage, quota failures and malformed data degrade to "no resumable run"
without breaking gameplay. `load()` validates the envelope version and delegates
schema acceptance to the injected `decode` callback (the slice codec), returning
`{tick, state}` or `null`.

`createCheckpointSaver({capture, decode, storage, events, document, now,
intervalMs, key, stringify, isHidden})` is driven from the frame loop: callers
`markDirty(tick)` on advancing steps (a cheap flag — no serialization), and
`update()` captures, stringifies and writes at most once per `intervalMs`
(default 2 s) with the latest settled state. `transition(tick)` writes
immediately at settled action/event boundaries (stage start/clear, pause,
damage/destruction/respawn, pickup, enemy/boss death); requests for an
already-saved tick coalesce into one checkpoint. `visibilitychange` to hidden,
`pagehide` and `beforeunload` flush synchronously without waiting for a later
frame, and `flush()` covers explicit points such as returning to the menu.
`clear()` removes the record for terminal or replaced runs and cancels pending
dirty state so stale work can neither resurrect a deleted run nor overwrite its
replacement; `dispose()` detaches the page listeners. `snapshot()` exposes
capture/write counters, cumulative and last capture/write durations, the saved
tick and the last guarded error for tests and QA.

`continue-flow.mjs` owns the ordinary-boot save lifecycle. On a non-query boot it
loads and validates the checkpoint through the slice codec before the menu is
presented; a valid run adds a distinct 继续游戏 menu action labelled with the
saved stage, score and lives, while missing, malformed or incompatible data
leaves the ordinary fresh menu usable. Choosing Continue hydrates the saved
simulation at its stored tick and leaves a paused checkpoint paused. 开始新游戏
and an explicit stage choice clear then replace the record; merely opening or
leaving level select does not. Returning to the menu flushes the live slice
before it is dropped. Final-stage completion and game over remove the save,
including any pending periodic write. Query-booted `?stage=N`/`?level=N`
sessions are isolated and perform no checkpoint lookup, write or clear.

`records.mjs` owns `3dbattlecity:records:v1`: per stage the best stage score,
best time and stars, plus `unlockedThrough`. Clearing stage N unlocks N+1 and
level select disables the rest. With no readable records, an existing
checkpoint unlocks every stage up to its own (one more if it sits on the
completion screen). A missing or corrupt value falls back to defaults.
`?unlock=all` opens every stage without saving that, and direct stage queries
write no records.

Restoring a run rebinds the scene from the slice before presentation: removed
or damaged wall cells are applied to the new stage scene, and player visibility
and facing, active enemies, pickups, live shots, missiles, warnings, bomber and
effect ages are synchronized directly from state with neutral input. Impact,
collection, sound and damage events are not replayed to reconstruct that frame.

## Stage selection

While no stage is bound the menu shows a living diorama: `menu-diorama.mjs`
draws the stage-1 layout under the `menu` theme (banner, canopy and water keep
animating, the camera drifts a few degrees around the board centre and holds
still under reduced motion) without stepping the simulation. The wordmark sits
on a dark plate with the tank icon; with a checkpoint the 继续 button is the
primary action and names the stage it resumes, otherwise 开始新游戏 is primary.
The footer carries the sound toggle and the served game revision
(`/game-revision.txt`, the checkout's HEAD). 退出游戏 appears only when a host
registers a `quit` `window.webkit.messageHandlers` entry (checked on every
render, so it may appear before or after load); pressing it emits the `quit`
action, which `main.js` forwards to that handler, and `slice/campaign.mjs`
still treats `quit` as unhandled.

The page boots to the campaign menu. Start and the level-select action load
their stage into the playing screen; `?stage=N` (or `?level=N`) opens stage N
directly in an isolated session that does not use the ordinary checkpoint.
`window.__vrpaiStage` gives the same control to scripted checks, and
`select` also switches the screen to playing at that stage:

```js
await __vrpaiStage.select(7)
__vrpaiStage.current()
__vrpaiStage.snapshot()
await __vrpaiStage.setViewport(1200, 849)
```

`snapshot()` carries the stage level and table, `bounds`, grid, element counts,
scenery and spawn counts, the brick cells, camera position and coverage, and
the projected bounds extent. `setViewport` sets the canvas backing store and
reframes, for captures at a known resolution.

## Playable slice

The page runs the campaign driver `slice/campaign.mjs`, which owns the screen
state machine and the live `slice/game-slice.mjs` run (`createSlice({stage,
wave})`) — spawning, score, lives, respawn, loss and level completion follow
the recorded campaign transitions of `docs/reference/campaign.md`. Arrow keys
or WASD drive the player, Space or Enter fires, and the on-screen joystick and
fire and ability buttons give the same actions on touch. `touch-controls.mjs`
runs the buttons: they stay hidden while the primary pointer is fine until the
first touch or pen contact, the fire button's radial sweep reads
`slice.fireCooldown / slice.fireRate`, and each ability button shows its charges
as two pips and pulses once when one is gained. `input.mjs` runs the joystick: a
thumb on the ring drives from the ring centre, a thumb elsewhere in the
bottom-left zone moves the ring under itself, the knob follows to a 52 px radius,
and the tank takes the nearest of the four directions outside a 16 % deadzone,
changing only once the thumb is 8° past a diagonal. A standard gamepad maps its
d-pad and left stick (0.5 deadzone) to the four directions and button 0
(A/Cross) to fire in play and to confirm the focused menu control on the
screens, with d-pad/stick moving the focus — the `ui_*` bindings of the
Godot input map. Pause opens and closes with the `暂停` button, Escape or P, and
the gamepad Start button. While `wave.respawnTimer` runs the HUD shows a respawn
chip with a radial countdown instead of the game-over panel.

## Stage screens

`stage-flow.mjs` owns the beginning and end of a stage, and `stage-panels.mjs`
draws them. A fresh stage opens with a 2.2 s intro card; `main.js` does not step
the simulation while it shows. The results screen counts up kills by type, the
chain surplus and each earned bonus from `slice.tally` and the stage stats, then
stamps the stars; `下一关` on stage ten reads `主菜单`. Any key, tap or gamepad
button skips the card or completes the count, and that press does nothing else.
Game over sets engine saturation to 0.3 when its panel appears (after the Eagle
sequence) and restores the theme's value when it closes; `重试本关` restarts with
the stage-entry score and 3 lives. Pause offers `继续`, `重新开始`, `地图`, the
sound toggle and a pictogram for the input last used. `地图` opens level select.

## Gameplay HUD

`slice/screens.mjs` builds the DOM-free HUD model (`screenView(state).hud`) and
`hud.mjs` with `hud.css` draws it: one top band (48 CSS px in landscape, 56 in
portrait, plus the safe-area inset) holding stage, lives, health, enemy pips,
score, chain badge, pause and sound, with the boss bar along its lower edge.
Buff chips sit under the band; ability chips with key caps appear at the bottom
only on a fine pointer. `frameObstacles` hands the camera fit the band and the
touch controls, so every stage is framed the same. The DOM is written only when
a value changes; base-threat, low-health and pickup alerts are also announced
through a polite live region.

The slice simulates the shared stage cells: walls block tank movement and
shots by the recorded tile rules, destructible cells take damage per hit,
and every `wall-destroyed` event removes the matching scenery tile through
`stageScene.removeCell` + `commit`. Entering the menu clears the world like
the Godot state machine; starting or continuing a run rebuilds the slice
and the scenery together, restoring every wall.

## Tank preview and silhouettes

`tank-preview.html` renders `web/tank-models.mjs` without the stage, against
the pinned SDK. `?view=lineup` keeps the original six-kind row, `?view=family`
shows the ten enemy silhouettes in a dedicated reference view
(`gameView` at `0, 28.7, 8.7`, fov 50), not the play camera, and
`?view=closeup&kind=<kind>` plus `?view=damage` behave as before. `face=front`
turns the row toward the camera;
`gray=1` switches the role-based grayscale used for outline comparison (chassis
0.78, turret 0.5, track 0.16) so base colours cannot carry the class read;
`hud=0` hides the readout. Long models auto-fit the closeup camera.

`window.__tankPreview` exposes `survey()`, `state()`, `rebuild()`, `advance(kind,
distance)`, `setDamage(kind, health)`, `setBossHue(offset)`, `setGrayscale(on)`
and `frame()`. `survey()` reports mesh, material, geometry and shadow-caster
counts per kind, the world muzzle from `ShootPoint`, yaw/forward and the first
track pad; `rebuild()` disposes every tank and reports the disposed count and any
root left attached.

The ten-family comparison at spawn (one mesh is one engine entity):

| Kind | Meshes | Materials | Geometries | Silhouette |
| --- | --- | --- | --- | --- |
| basic | 11 | 7 | 9 | shared baseline hull and turret |
| fast | 12 | 7 | 10 | narrow hull, rear fins |
| power | 11 | 7 | 9 | long barrel |
| armor | 12 | 7 | 10 | merged skirts and front plate, box turret |
| mortar | 11 | 7 | 9 | open-top hull, up-pointing wide tube, two stabiliser legs |
| rail | 9 | 6 | 7 | twin prongs reaching well past the hull |
| bulwark | 12 | 7 | 10 | wide dozer shield with a bright edge, rear engine grille |
| guard | 13 | 10 | 11 | girder frame and twin heavy barrels, teal |
| marshal | 17 | 11 | 12 | box launcher with four warheads and an antenna, purple |
| crown | 17 | 12 | 15 | crown turret with rail prong, mortar tube and missile rack, red and gold |

`elite-tank-models.mjs` holds the specialist and stage-boss shapes. Specialists
keep the steel-blue enemy hull and carry the type colour on the weapon. Stage
bosses are drawn 1.25 times wide and 1.6 times tall on a dark ground ring over
the unchanged `TANK_HALF_EXTENT = 0.9` footprint. `tank.sync(enemy)` fills the
rail strip from `attack`, removes one armour panel set per `duel.phase` and sets
the marshal's warheads from `missileCooldown`; `tank.setWeak(on)` lights the
boss core. The pinned engine draws a mesh created with `visible = false`, so
these parts are added and removed rather than hidden, and parts added after the
first commit hang from a group. All kinds keep the five primary casting leaves,
and every kind keeps the world muzzle at `(0, 0.6, -2.4)`.
The pin is unchanged and no mesh or SDK file is imported.

## Verification

```sh
node --test "web/*.test.mjs"
node web/stage-report.mjs
node web/stage-report.mjs --json
```

The test suite compares every stage plan, scale constant, material, cover rule,
spawn marker and camera frame with the shared layouts and frozen reference
constants. The report prints the grid, counts, concealment range and framing
distance/coverage for all ten stages.

## Bomber pass controlled scene

`bomber-pass-view.mjs` builds the procedural vrpai meshes for the bomber, bombs
and expanding orange explosion spheres/lights and syncs them against a
`slice/bomber-pass.mjs` pass state. `bomber-demo.html` (`bomber-demo.js`)
launches a controlled pass over the 26×26 stage bounds (or `?extent=godot` for
`-20..20`) with target markers and exposes `window.__bomberDemo` and
`window.__bomberDemoReport` for trajectory, drop, damage and despawn checks.

## Arena build: stages

`arena.html` (`arena/game.mjs`) plays stage N of the stage registry
`slice/arenas/registry.mjs` from its intro card to its results screen; stage 1
is 集市广场 · Market Plaza (`slice/arenas/stage-01.mjs`). `arena/stage-route.mjs`
reads `?stage=N` (stage 1 without it) and refuses an unregistered stage with a
panel that links the registered ones. The page title names the stage and the
stage plays track N of `bgm.mjs`. The results screen offers 下一关 when the
registry has a next stage, which opens `?stage=N+1` with the same query, and
says 已通过最后一关 after the last one; game over retries the same stage. It runs `slice/arena-slice.mjs` in the fixed-step loop and
draws it with the world view (in the courtyard look of `arena/courtyard.mjs`,
merged into the existing world layers), the tank pool, the arena HUD
(`arena/hud.mjs`) and the supply pick (`arena/pick-screen.mjs`).
`arena/session.mjs` adapts the sim to the HUD model and projects between the
ground and the screen; `arena/flow.mjs` is the screen flow (intro → play →
supply pick → results or game over, with pause); `arena/screens.mjs` draws
the intro, pause, game-over and results panels with the classes of
`screens.css`; `arena/teaching.mjs` shows each of four hints once per page
(driving, aiming, the back-step and armour facing). Sound is the stage's
track of `bgm.mjs` and the existing cues of `audio.mjs`. The page keeps nothing in
browser storage, so v9's keys are never written.

| Query | Effect |
|---|---|
| `stage=N` | the registered stage to play (1 by default; an unknown stage is refused) |
| `kit=desert`, `kit=river`, `kit=citadel`, `kit=siege` with `theme=N` | a biome kit's proving arena under stage N's theme instead of a registered stage (desert 3–4; river 5 in the fort look, 6 in the forest look; citadel 7 in the forecourt look, 8 in the foundry look; siege 9 in the harbour look, 10 in the siege look) |
| `seed=N` | the run's seed (otherwise taken from the clock) |
| `quality=…` | as in `index.html` |

Keys: WASD or arrows drive, the mouse aims, the left button fires, Space
fires with smart aim, Shift or the right button is the ability, Q the
support strike, Esc or P pauses, M mutes. Touch: the left half is the
floating stick, the right half aims (tap fires at the smart-aim target,
drag aims by hand).

The world view takes the arena's `look` (else its `biome`). `courtyard`
dresses the plaza; `fort` (star fort at dusk: furrowed turf, stone-kerbed
water, ramparts and bastion points beyond the outline, braziers) and
`forest` (blue hour: clearings and trails, rocks along a ravine's rim, pines
beyond the outline, lanterns) are the river looks of `arena/river.mjs`;
`forecourt` (gate forecourt on an overcast evening: flagstones and gate paths,
a colonnade of steel pillars with raised galleries, sodium lamps) and
`foundry` (foundry at night: conveyor lanes along the turntable's axes, soot,
catwalks and stacks, furnace lamps) are the citadel looks of
`arena/citadel.mjs`; `harbour` (harbour by moonlight: paving seams, piers and
bollards along the deep water, a banded lighthouse on the rock, a breakwater
and wave lines on the dark sea) and `siege` (siege by fire: ash and embers,
rubble along the ring walls, a beacon tower with a brazier, burnt ruins beyond
the outline, fire lamps) are the siege looks of `arena/siege.mjs`. Each adds vertices to the existing layers, never a mesh. Up to eight authored
lamps (`lamps` of the arena) stand in the look; the four nearest the view
are live (`arena/lamps.mjs`). A fog bank (`fogBank` cover) conceals in the
sim and in the view thickens the theme's fog by `set_fog_density` and
`set_fog_color` as the player's tank nears it, to the density that hazes the
view's focus by `haze` at the camera's distance, so the fog reads the same on
every viewport (`arena/weather.mjs`, `ARENA_VIEW.weather`); it has no mesh.
A turntable's disc is one toy posed by `rotation.y = −turntableAngle`, so the
hulls the sim carries on it turn with the disc; a crucible's channel metal is
one toy posed by material (`crust`, `hot`, `molten`) and lift, its pour lights
one light-pool pulse slot (`ARENA_VIEW.world.pourPulse`), and the HUD world
clock shows the time to the next pour (`pour`) when the arena has no storm.
The tide's sandbars and quays are one water layer (`water-tide-<prop>`) moved
by `position.y` to `waterLevels`, and its gauge float reads the level and
turns `hot` while the water closes; the clock counts to the next ebb or flood
(`tide`). A collapsing wall section is one toy: buried while it stands, `hot`
and wobbling at full height under its warning, then tipped outward, slid over
its slab and squashed to the low cover height as charred rubble; a warning
wall takes the clock (`collapse`). While a section warns, and for `linger`
seconds after it falls, `createAlarm` pulses `set_tint` and `set_temperature`
toward `ARENA_VIEW.weather.alarm` and then writes the hour's grade back.

`window.__arena` exposes `state` (`ready`, `refused` or `error`), `stage`, `snapshot()`, `sim()`, `flow`, `input`, `pick`,
`project(x, y)`, `unproject(sx, sy)` and `restart(seed)` for harnesses.

## Arena render spike

`arena-bench.html` (`arena/main.mjs`) is the free-angle render spike of #142,
served beside `index.html` and sharing its lighting, light pool, quality
presets and mesh parking. It draws a compiled arena (`slice/arena/`): the
static world merged into one mesh per material (`arena/world-mesh.mjs`),
the world view of #149 and four-mesh tanks that follow a scripted pose
stream through the fixed-step loop (`arena/loop.mjs`, `SIM.dt`, at most
three steps a frame, drawn between the two latest states). The follow
camera (`arena/camera.mjs`) and the texel-snapped shadow target
(`arena/shadow-follow.mjs`) take their numbers from `ARENA_VIEW` in
`slice/tuning.mjs`. The page takes no player input.

The world view (`arena/world-view.mjs`) draws the world state of
`slice/world-props.mjs` and its events. Every change is a transform, a
material swap or an instance matrix; no geometry is written after a mesh
enters the scene.

- Masonry (`arena/masonry.mjs`): three `InstancedMesh`es per arena (whole,
  cracked, rubble). A chunk changes state by moving its matrix from one
  mesh to another; a cleared chunk is parked in all three. Rubble is drawn
  as low cover.
- Toys (`arena/toys.mjs`): one mesh per toy, pivoted so that a barrel
  flattens, a tower falls along its authored line, a gate sinks, a
  drawbridge rises, an emplacement aims and a sluice gate rises out of its
  channel. A marked tree (`form: "tree"`) is a trunk with a crown and a
  painted band. Switch posts, pressure plates, capture pads and sluice
  wheels share one static fixture mesh.
- Fire patches (`arena/fires.mjs`): pooled cards that leave the scene when
  they burn out, each with a light pulse from the light pool.
- Water: the merged water mesh moves on its vertical axis
  (`setWaterLevel`). Each sluice draws the bodies it drains and the bodies
  it floods on two meshes of their own, set every frame to
  `waterLevels(arena, state)` of `slice/world-props.mjs`; a flooded ford
  swaps to the deep-water material in the step its banks close. A ravine is
  drawn as a dark gully with no water surface.
- Effects: `shell-fx`, `combat-fx`, `destruction-fx` and `battle-scars`
  take heading vectors, arena materials, armour zones and chunk ids; the
  view adds the breaching shell's heading to `chunk-collapsed` and the fall
  line to a fallen topple's `prop-settled`.

`arena/demolition.mjs` drives the real `slice/ballistics.mjs` and
`slice/world-props.mjs` against the arena: hidden batteries shoot every
chunk and toy from a cell with a line of fire, a share of shots hits the
scripted tanks (kept alive) in front, side and rear, and the arena is
rebuilt every 75 s.

| Query | Effect |
|---|---|
| `scene=budget` | the budget arena of `arena/scenes.mjs`: 36 masonry runs (160 chunks), 24 toys, 8 lamps and seven tanks |
| `masonry=runs` | the #142 comparison: up to three static meshes per run and no world view; `masonry=instanced` (the default view) also rewrites four matrices a frame, as #142 measured |
| `demolition` | runs the demolition script; `seed=N`, `period=S` (seconds between shots, default 0.3) |
| `only=chunk\|prop` | the demolition shoots only masonry or only toys |
| `prime=S` | runs the demolition `S` seconds before the first frame |
| `freeze=1` | stops the demolition after `prime` |
| `chunks=pattern` | without `demolition`: each run shows whole, cracked and rubble chunks in turn |
| `water=M`, `tide=1` | water level offset in metres; a 20 s tide of ±0.25 m |
| `pad=N` | adds small filler meshes until the scene holds `N` |
| `focus=centre`, `focus=corner`, `focus=x,y` | pins the camera focus instead of following |
| `dolly=1` | holds the 1.15 dolly |
| `readout` | meshes, draws per render pass (bundled draws included), frame p50/p95 |
| `quality=full\|lite` | as `index.html` |

`window.__arena.snapshot()` returns the same numbers plus the engine's cull
statistics, the commit and `commit-error` counts, the meshes by group
(`world`, `tanks`, `scars`, `effects`), the world view's counts of drawn
events and chunk states, and the demolition's shots, cycles and chunk
states.

## Device checks

`window.__vrpaiDrive` drives the same input path for scripted checks:

```js
await __vrpaiDrive.run([{ for: 0.4, direction: "right" }, { for: 0.05, fire: true }, { for: 1.0 }])
```

`run` accepts the fixture script shape (`{for, direction?, fire?}`, one fire
press at segment start) and resolves to a slice snapshot. `press`/`release`/
`fire`/`state`/`snapshot` cover ad-hoc checks. `window.__vrpaiCampaign`
exposes the campaign driver (`action`, `step`, `state`, `level`, `slice`),
and `__vrpaiScreens.press(id)` clicks the recorded controls for scripted
transition runs. `window.__vrpaiReport` carries
the build revision, browser, adapter, first presented and first interactive
frame stamps, and the captured `interaction.log`.

## Homing missile visual

A missile present in `slice.missiles` is rendered procedurally with the red
cylinder body, silver head, four fins and orange flame of `homing_missile.gd`;
its target or terrain impact leaves a one-second orange explosion mesh that
shrinks and fades before removal. While `slice.missileWarning` is live — the
boss windup before a hostile launch — a pulsing red ground ring plus a hovering
diamond marker track the firing boss, shrinking and flashing faster as
`remaining` counts down; both disappear on launch or cancellation. The slice
snapshot exposes the same windup as `missileWarning {enemy, x, y, remaining,
duration}`.
`window.__vrpaiMissile` exposes the projectile API for controlled checks:
`createTarget(options)` creates a mutable target object, `launch({position,
target})` enters one missile into the slice, and `snapshot()` reads the live
missile state. Slice snapshots also include active missiles and explosion
effects.
