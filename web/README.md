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

The page renders a procedural brick wall on a WebGPU canvas and shows the pinned
revision, wasm digest, WebGPU adapter and live frame counter in the HUD.

## Playable slice

The page runs `slice/game-slice.mjs` (served at `/slice/`) and wires the browser
inputs to it. Arrow keys or WASD drive the player, Space or Enter fires, and the
on-screen pad and FIRE button give the same actions on touch. The player, shot
and target brick are scene meshes stepped by `stepSlice` each frame; a hit brick
is removed through the SDK (`scene.remove` + `commit`).

## Bomber pass controlled scene

`bomber-pass-view.mjs` builds the procedural vrpai meshes for the bomber, bombs
and expanding orange explosion spheres/lights and syncs them against a
`slice/bomber-pass.mjs` pass state. `bomber-demo.html` (`bomber-demo.js`)
launches a controlled pass over the 26×26 stage bounds (or `?extent=godot` for
`-20..20`) with target markers and exposes `window.__bomberDemo` and
`window.__bomberDemoReport` for trajectory, drop, damage and despawn checks.

## Device checks

`window.__vrpaiDrive` drives the same input path for scripted checks:

```js
await __vrpaiDrive.run([{ for: 0.4, direction: "right" }, { for: 0.05, fire: true }, { for: 1.0 }])
```

`run` accepts the fixture script shape (`{for, direction?, fire?}`, one fire
press at segment start) and resolves to a slice snapshot. `press`/`release`/
`fire`/`state`/`snapshot` cover ad-hoc checks. `window.__vrpaiReport` carries
the build revision, browser, adapter, first presented and first interactive
frame stamps, and the captured `interaction.log`.

## Homing missile visual

A missile present in `slice.missiles` is rendered procedurally with the red
cylinder body, silver head, four fins and orange flame of `homing_missile.gd`;
its impact leaves a one-second orange explosion mesh that shrinks and fades
before removal. Boss and pickup launch triggers are not connected here.
`window.__vrpaiMissile` exposes the projectile API for controlled checks:
`createTarget(options)` creates a mutable target object, `launch({position,
target})` enters one missile into the slice, and `snapshot()` reads the live
missile state. Slice snapshots also include active missiles and explosion
effects.
