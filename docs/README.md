# Documentation index

- [deployment.md](deployment.md) — how to host the game as a static site ([简体中文](deployment.zh-CN.md))

Historical gameplay reference records were captured from the retired Godot 4.4 baseline (last working Godot commit `6851309373bef27f97ce7b3b9e4a8c2073305904`; full probe scripts also live in git history through `5becbb97a6f5cec1fcba6d20d40e790a3aa1951f`):

- [reference/campaign.md](reference/campaign.md) — reference record of campaign transitions, HUD fields, carried state and input bindings
- [reference/enemies.md](reference/enemies.md) — reference record of regular enemy variants: movement, obstruction turns, target selection, think-bound firing, damage/death and freeze
- [reference/boss.md](reference/boss.md) — reference record of boss combat: clocks, aim and steer odds, the shot-count missile gate, missile launch and contact rules, damage, defeat and the bonus drop
- [reference/pickup-effects.md](reference/pickup-effects.md) — reference record of reachable and unreachable pickups, effects, durations, expiry, score and life changes, Continue and Restart
- [reference/tiles.md](reference/tiles.md) — reference record of tile passability, bullet blocking/destruction, tree concealment and eagle destruction
- [reference/waves.md](reference/waves.md) — reference record of the wave and outcome rules: spawn cadence and draw order, blocked-point retry, freed-slot refill, per-event score/lives/remaining counts, player death and respawn, eagle loss and the last-kill completion
- [reference/vrpai-delivery-route.md](reference/vrpai-delivery-route.md) — confirmed vrpai browser WebGPU/WASM delivery route, same-revision three-target comparison (macOS, high-end iPhone tier, low-end Android tablet tier), WebGPU/budget constraints, and the retired Godot baseline revision

Design and redesign records:

- [design.md](design.md) — the one-page design record of the shipped ten-stage game: vision and pillars, the day arc and five looks, the material signatures, the theme table, stage design rules, scoring and the save rules, each linked to the code that enforces it
- [campaign-25.md](campaign-25.md) — the plan of the 25-stage story campaign (#214–#226): battlefield standard, new mechanics, the stage table, story and characters, flow and acceptance; see [design.md](design.md) for shipped behaviour
- [redesign-captures/README.md](redesign-captures/README.md) — the before (`03eaec3`) and after capture book of the ten-stage redesign: ten stages at 1280×720, four at 440×956, menu, map, results and a boss duel
- [capture-book-v2/README.md](capture-book-v2/README.md) — the capture book of the arena build before the cutover (F4, #179): each stage's intro, phases and signature moment at 1280×720 and on a phone, the three bosses, and the map, loadout, pause, Continue, results and Gauntlet screens, all from real-input runs
- [release-captures/README.md](release-captures/README.md) — the before (`f151340`) and after captures of the release polish (F6, #181): the ten stages side by side at 1280×720, the bosses and objective units, real-input moments on desktop and phone, and the map, loadout and pause screens
- [free-angle-blueprint.md](free-angle-blueprint.md) — the free-angle redesign (#138), adopted by the Owner on 2026-12-09 with every recommended default and used to plan the arena build: the Owner page with eight decisions, the audit of v9, the simulation, arena, progression and renderer designs, save migration and the 41-issue delivery DAG; see [design.md](design.md) for shipped behaviour

Project rules:

- [save-format.md](save-format.md) — v1 migration, v2 arena checkpoints, campaign records and session storage
