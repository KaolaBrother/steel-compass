# vrpai Delivery Route Confirmation

- Issue: [#1](https://github.com/KaolaBrother/3dbattlecity/issues/1) (prerequisites [#14](https://github.com/KaolaBrother/3dbattlecity/issues/14), [#15](https://github.com/KaolaBrother/3dbattlecity/issues/15), [#16](https://github.com/KaolaBrother/3dbattlecity/issues/16))
- Decision status: **Confirmed — single vrpai browser WebGPU/WASM route admitted for the P1 port**
- Verified slice revision: `a7c3145d205ed87ad4cc8153b78a186322b84a62` (`web/` and `slice/` have zero diff from [#14](https://github.com/KaolaBrother/3dbattlecity/issues/14) merge `5079e3f4fd4d85b0ea65c11af133283faad5aca0`)
- Pinned vrpai artifact (`web/vendor/vrpai-pin.json`): `KaolaBrother/vrpai-cli@799453c8cac9e071df7bece65dd0808c561bdd57`, `@vrpai/sdk` `1.2.0`, `@vrpai/web-engine` `1.2.0` (optimized WASM SHA-256 `24a715d341c8b1876bcee451358c31326482123be907fba30936facc5d70f62d`)
- Owner verification policy applied ([2026-12-04T12:00Z comment](https://github.com/KaolaBrother/3dbattlecity/issues/1#issuecomment-7410869515)):
  - High-end iPhone tier: verified via iOS Simulator or desktop browser mobile-viewport/touch emulation (physical iPhone handoff not required).
  - Low-end Android tablet tier: verified via browser tablet-viewport emulation, CPU/render throttling, and theoretical feasibility/budget analysis (physical Android tablet handoff not required).

## Accepted Delivery Route

All three target tiers run the exact same browser artifact served over HTTPS (or `localhost` secure context):

- Simulation: engine-independent ES modules under `slice/`
- Rendering & runtime: vendored `@vrpai/sdk` 1.2.0 + `@vrpai/web-engine` 1.2.0 (`WebGPURenderer`, WebGPU + WASM, procedural geometry/materials)
- Input: shared `web/input.mjs` binding desktop keyboard (`Arrow*`/`WASD` + `Space`/`Enter`) and multi-touch pointer events (`#pad` + `#fire`) to the same slice action queue

## Same-Revision Three-Target Comparison

All captures below ran against the identical `web/` and `slice/` tree (`a7c3145d205ed87ad4cc8153b78a186322b84a62`; `git diff 5079e3f..a7c3145 -- web slice` is empty) on host Mac17,14 (Apple M5 Max, 48 GB, macOS 27.2.1, ego-browser Chromium 158.0.0.0) over HTTPS.

### Unified #1 verification run (`a7c3145`, `https://localhost:29443/`)

| Target | Verification profile & input | Adapter | First presented / interactive frame | Simultaneous drive + fire + brick removal | Sustained sample (1.5 s) | Capture |
| --- | --- | --- | --- | --- | --- | --- |
| macOS desktop | Native viewport `1200×849` @2x, keyboard `ArrowRight` held + `Space` | `apple metal-3` (WebGPU, non-fallback) | `#3` / `#4` at **325 ms** (armed 325 ms) | PASS — `held: ["right"]` through removal at `x=3.84`; `shotsFired: 1`, `bricksRemoved: 1` | 118.9 fps (p50 8.3 ms, p95 9.6 ms) | `.kaola/qa/issue-1/macos-desktop.png` (`3e53a635…`) |
| High-end iPhone tier | CDP `440×956` @3x `mobile:true` (iPhone 17 Pro Max class), 5 touch points, real `Input.dispatchTouchEvent` hold right + tap FIRE | `apple metal-3` (WebGPU, non-fallback) | `#3` / `#4` at **314 ms** (armed 308 ms) | PASS — `held: ["right"]` through removal at `x=3.87`; `shotsFired: 1`, `bricksRemoved: 1` | 120.3 fps (p50 8.4 ms, p95 9.6 ms) | `.kaola/qa/issue-1/iphone-emulated.png` (`61ad60cd…`) |
| Low-end Android tablet tier | CDP `1280×800` @2x `mobile:true` (Pixel Tablet class), Android 14 UA, **6x CPU throttle**, 5 touch points, real `Input.dispatchTouchEvent` hold right + tap FIRE | `apple metal-3` (WebGPU, non-fallback) | `#3` / `#4` at **501 ms** (armed 510 ms) | PASS — `held: ["right"]` through removal at `x=3.87`; `shotsFired: 1`, `bricksRemoved: 1` | 120.5 fps (p50 8.3 ms, p95 10.0 ms) | `.kaola/qa/issue-1/android-tablet-emulated.png` (`494d3d23…`) |

Full raw JSON and event logs: `.kaola/qa/issue-1/three-target-comparison.json`.

### Cross-check against prerequisite runs (#14, #15, #16)

| Issue | Target | Revision | First interactive frame | Result & artifact |
| --- | --- | --- | --- | --- |
| [#14](https://github.com/KaolaBrother/3dbattlecity/issues/14) | macOS desktop (`__vrpaiDrive` multi-direction + fire) | `4178dcf` (merged `5079e3f`; identical `web/` + `slice/` to `a7c3145`) | **231 ms** (armed 229 ms, frame `#4`) | PASS — `shotsFired: 1`, `bricksRemoved: 1`; `.kaola/qa/issue-14/device-check.json`, `browser-check.png` |
| [#15](https://github.com/KaolaBrother/3dbattlecity/issues/15) | High-end iPhone emulation (`440×956` @3x, CDP multi-touch) | `a7c3145` | **383 ms** (armed 380 ms, frame `#4`) | PASS — simultaneous hold right + FIRE, `x=0 → 5.71`, `bricksRemoved: 1`; `.kaola/qa/issue-15/device-check.json`, `mobile-check.png`, `touch-hold.png` |
| [#16](https://github.com/KaolaBrother/3dbattlecity/issues/16) | Low-end Android tablet emulation (`1280×800` @2x, Android 14 UA, 6x CPU throttle, CDP multi-touch) | `a7c3145` | **496 ms** (armed 506 ms, frame `#3` presented) | PASS — simultaneous hold right + FIRE, `held: ["right"]` through removal at `x=3.79`, 120.1 fps / 1.59 ms main-thread per frame; `.kaola/qa/issue-16/device-check.json`, `tablet-touch.png`, `budget-analysis.md` |

All six independent captures (three prerequisite runs plus the three-target same-revision verification in `#1`) show consistent behavior: first presented frame `#3`, interactive boot within ~230–385 ms at 1x CPU and ~500 ms at 6x CPU throttle, and deterministic simultaneous drive + fire + brick removal on the same `web/` + `slice/` artifact.

## WebGPU Requirement, Verbatim Failure Modes, and Low-End Feasibility

`@vrpai/sdk` 1.2.0 `WebGPURenderer` is **WebGPU-only** with no WebGL fallback. Two failure paths were captured verbatim in [#16](https://github.com/KaolaBrother/3dbattlecity/issues/16#issuecomment-7411265554) (`.kaola/qa/issue-16/no-webgpu.png`, `no-adapter.png`):

1. `navigator.gpu` absent (non-WebGPU browser or non-secure HTTP context):
   `Error: WebGPURenderer: navigator.gpu is unavailable — serverless mode needs a WebGPU browser (no WebGL fallback in phase 1). For Node, use new App() against vrpai-runtime.`
2. `navigator.gpu` present, `requestAdapter()` returns `null` (blocklisted or non-Vulkan/unsupported GPU driver):
   `Renderer error: no WebGPU adapter found: No suitable graphics adapter found; noop not requested, vulkan not requested, metal not requested, dx12 not requested, gl not requested, webgpu found no adapters`

### Theoretical feasibility on the low-end Android tablet tier

Under the Owner's policy (`"低配的只要是理论上可以就行"`), the route is theoretically feasible for modern WebGPU-capable low-end Android tablets (Android 12+ with Chrome 121+ on Vulkan 1.1+ Qualcomm Adreno / ARM Mali GPUs, e.g., Pixel Tablet / Galaxy Tab A9+ class) served over HTTPS:

- **CPU budget**: 1.59 ms main-thread work per frame under 6x CPU throttle (`.kaola/qa/issue-16/budget-analysis.md`) — >10x headroom against 16.67 ms (60 Hz) and >20x headroom against the 33.3 ms (30 Hz) tablet target in [#6](https://github.com/KaolaBrother/3dbattlecity/issues/6).
- **Draw calls**: 33 standing / 34 with shot in the slice (single render pass, no shadow pass, no post-processing) — ~10–15% of a conservative low-end mobile budget.
- **Memory**: ≤38.9 MB JS heap at ready (8.1 MB post-GC) + 11.54 MB WASM binary + kilobytes of procedural textures/geometry — projected <100 MB, well within a 2–4 GB tablet budget.
- **Emulation boundary**: desktop emulation exercises the host `apple metal-3` GPU rather than a physical Android Vulkan driver, so real-device GPU fill rate, thermal throttling, and driver blocklists remain unmeasured by emulation (accepted under the Owner's policy).

## Engineering Constraints Carried Into P1 and P2

1. **Canvas backing-store sizing and aspect ratio** (resolved by [#21](https://github.com/KaolaBrother/3dbattlecity/issues/21), [#22](https://github.com/KaolaBrother/3dbattlecity/issues/22), [#6](https://github.com/KaolaBrother/3dbattlecity/issues/6)):
   `web/main.js` `applyViewport()` now sizes the `#scene` backing store on load, resize and orientation change, bounded by `maxRenderPixels = 2,073,600`, and reframes the camera for the backing-store aspect; `web/README.md` records the behaviour. The HTML `300×150` default and the stretching seen in `.kaola/qa/issue-1/iphone-emulated.png` were fixed by #21 (`ce9ca0b`) and extended by #17 (`f5217e0`), and the #28/#29/#6 sustained benchmarks ran against the sized canvas (`1821×1138` on the 1280×800 @2x tablet tier).
2. **Cold-start payload and caching** (owners: [#6](https://github.com/KaolaBrother/3dbattlecity/issues/6), [#30](https://github.com/KaolaBrother/3dbattlecity/issues/30)):
   The unbundled slice transfers 11.54 MB WASM + ~2.02 MB across ~250 JS module requests with dev `cache-control: no-store` (~5.4 s raw download at 20 Mbps). Bundling ESM modules, enabling HTTP compression (Brotli/gzip), and serving immutable cache headers for versioned assets are required for realistic mobile cold start.
3. **Fail-fast WebGPU diagnostics** (owners: [#21](https://github.com/KaolaBrother/3dbattlecity/issues/21), [#22](https://github.com/KaolaBrother/3dbattlecity/issues/22)):
   Because `@vrpai/sdk` 1.2.0 has no WebGL fallback, keep an explicit user-facing WebGPU requirement message when `navigator.gpu` or `requestAdapter()` is unavailable.

## Godot Baseline Status

- The Godot tree changed once after `ecedce501a15d0558e0e035ee00749e08614936f`: #22 added the simultaneous touch controls (`M scenes/game.tscn`, `A scripts/touch_controls.gd`; #13 added `scripts/touch_controls.gd.uid`). `git diff --name-status ecedce501a15d0558e0e035ee00749e08614936f..5becbb97a6f5cec1fcba6d20d40e790a3aa1951f -- project.godot scenes scripts` reports exactly those files.
- Last working Godot revision: `6851309373bef27f97ce7b3b9e4a8c2073305904` (#13). Godot `4.4.stable.official.4c311cbee` boots the game headlessly at that revision and runs `docs/reference/tile_probe.gd` to `TILE-PROBE-END` with 23 observations and no script errors (`.kaola/qa/issue-13/tile_probe_headless.log`, re-verified in `.kaola/qa/issue-30/godot-tile-probe-6851309.log`). The Godot tree was unchanged from `6851309` through `5becbb9` (the last commit before #7), so any revision in that range reproduces it.
- The untouched pre-port baseline is `ecedce50`: the #11 (`2dc69f1`) and #12 (`0c806b8`) probes confirmed it boots and runs headlessly (`Godot 4.4.stable.official.4c311cbee`).
- Reproduce the historical baseline in a separate checkout: `git worktree add /tmp/3dbattlecity-godot-6851309 6851309373bef27f97ce7b3b9e4a8c2073305904`, then `Godot --headless --path /tmp/3dbattlecity-godot-6851309 --import` once (builds the class cache) and `Godot --path /tmp/3dbattlecity-godot-6851309` to play from the editor. `Godot --headless --path /tmp/3dbattlecity-godot-6851309 -s docs/reference/tile_probe.gd` re-runs the tile probe.
- The Godot baseline (`project.godot`, `scenes/`, `scripts/`, `docs/reference/*_probe.gd`, `*.uid`, `icon.svg`, `icon.svg.import`) was retired in [#7](https://github.com/KaolaBrother/3dbattlecity/issues/7) after parity and clean-checkout verification.
