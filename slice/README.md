# Engine-independent slice

The whole game simulation of Steel Compass 《钢铁罗盘》 as plain ES modules. No
DOM, engine or rendering imports; the browser page under `web/` supplies the view
and the input mapping. One seeded random source drives everything: the same seed
and the same action stream always give the same state hash.

## Entry points

`createArenaSlice(stage, options)` builds a run state for a compiled encounter
(`stage` is a `STAGE_*_ENCOUNTER` object or a compiled `{arena, ...encounter}`);
options carry `seed`, `lives`, `score`, `loadout`, `phase` and `difficulty`. Pass
`"normal"` for the default campaign or `"easy"` for the original encounter.
The low-level simulation without a difficulty runs the authored encounter for
stage design, the Gauntlet and legacy records. The web session defaults to
`"normal"` and records the selected difficulty.
`stepArenaSlice(sim, action, dt)` advances the fixed-step simulation: the player
action is `{ move: {x, y}, aim, aimPoint, fire, ability, support }`, and every
step appends to the event list the web layer consumes.

State holds `player`, `enemies`, `world` (the compiled arena's solids, chunks,
water, props and navigation), `objectives` per phase, `pickups`, `lobs`,
`charge`, `air`, `tally`, `score`, `phase`, `outcome` and the mutator set.
`finish` settles a stage through `settleStage` — score bonuses for a clean clear
and beating `par`, and one star for clearing, a second for losing no life, a
third for also beating par.

## Module map

- `game-slice.mjs` — the run state and the step: spawns, hits, respawn, phase
  advance, completion and game over.
- `tuning.mjs` — the one table of numbers: SIM, TANK, FIRE, GUNS, HULLS,
  SUPPORT, UPGRADES, MUTATORS, PICKUP, ARMOUR, OBJECTIVES, MOMENTUM, LOADOUT,
  UNLOCKS and the enemy/boss rosters. Tests read the table instead of repeating
  numbers.
- `arena/spec.mjs` — the authoring helpers (`outline`, `wall`, `gate`, `water`,
  props, markers, `objective`, beats) the stage files use; `arena/compile.mjs`
  compiles a spec into solids, chunks, tiers, ramps, water and the navigation
  mesh; `arena/rules.mjs` is the 11-rule stage checker (`ARENA_RULE_NAMES`).
- `arenas/` — the authored stages (`stage-01.mjs` … `stage-10.mjs` from the first
  release and the named ones, such as `south-gate.mjs`), the proving grounds, `registry.mjs` (`ARENA_REGISTRY`: encounter, Chinese name,
  chapter, hour, theme and track, numbered by place) and `chapters.mjs` (the five
  chapters over the registry).
- `objectives.mjs` — the objective kinds `defend`, `hunt`, `escort`, `breach` and
  `hold`, their progress events and the beacon's threat warnings; `missions.mjs` adds
  `rescue` and `intercept`, `lanes.mjs` adds `push`, and `waves.mjs` sends allied squads.
- `ai/` — the enemy directors: `director.mjs` (phase rosters, wave dispatch),
  `roles.mjs` (the ten `ROLE_NAMES` — assault, hunter, flanker, sniper,
  artillery, bulwark, sapper, runner, ghost, twin), `perception.mjs` and
  `steering.mjs` (navigation over the compiled mesh).
- `duel.mjs`, `train.mjs`, `hive.mjs`, `marshal.mjs`, `crown.mjs`, `bosses.mjs` — the
  five stage bosses (train, warden, hive, marshal, crown) and their phase choreography.
- `companions.mjs`, `turrets.mjs`, `launch-tower.mjs` — the friends beside the player.
- `ballistics.mjs`, `kinematics.mjs`, `geom.mjs`, `nav.mjs` — shell flight,
  ricochet and penetration, tank motion and facing, the geometry helpers and
  pathing.
- `fire-control.mjs`, `special-attacks.mjs`, `missiles.mjs`, `bomber-pass.mjs`,
  `weather.mjs` — player gun handling and targeting, the mortar/rail/beam
  special attacks, support-strike missiles, the air-support bomber pass and the
  iron-rain weather.
- `loadout.mjs` — hulls, guns and supports (`LOADOUT_CHOICES`), unlock
  pricing by stars, `equipLoadout`, `firePlayerGun`, `startSupport` and the
  support stepping.
- `pickups.mjs` — the eight canonical pickup types (`shield`, `rapid-fire`,
  `freeze`, `extra-life`, `heavy-shell`, `beacon-ward`, `repair`,
  `support-charge`), spawn/expiry/collection, `PICKUP_ALIASES` for v1 names and
  `absorbBeaconHit`.
- `upgrades.mjs`, `medals.mjs`, `mutators.mjs`, `gauntlet.mjs` — the Gauntlet
  systems: per-run upgrade picks, medal earnings, the five stage mutators and
  the seeded run over every stage (`gauntletDay`).
- `stakes.mjs` — score values, chain window/multiplier, life rules and
  `settleStage` (bonuses and stars).
- `world-props.mjs` — prop definitions and the staged damage/collapse of world
  objects.
- `screens.mjs` — the DOM-free screen and HUD models: `LABELS` (title
  钢铁罗盘), `ARENA_HUD`/`ARENA_HUD_LABELS`, `arenaHudModel`, the map/intro/
  results models and `formatDuration`.
- `arena-map.mjs` — the chapter-review model (`chapterReview`) and the stage card
  (`arenaStageCard`).
- `arena-snapshot.mjs` — the v2 checkpoint schema: `captureArenaSnapshot`,
  `hydrateArenaSnapshot`, `hydrateArenaCampaignSnapshot`, and the v1→v2
  migration (reads a version-1 envelope's level/screen/score/lives/rng and
  re-opens the stage from its start).
- `campaign-snapshot.mjs` — the v1 envelope reader kept for that migration.
- `sim-harness.mjs`, `replay.mjs` — the scripted-run harness (bots, sweeps,
  hash checks) and the action-stream replay the tests share.
- `fixtures/` — `v1/` holds recorded v9 checkpoint payloads the migration tests
  replay; `v2/` the arena snapshots; `arena-rules.mjs` fixture arenas.

## Tests

```sh
node --test *.test.mjs
```

from `slice/`, or `node --test slice/*.test.mjs` from the repository root. The
suite runs the sim headless: every registered stage is checked against the
arena rules and the director, each proving stage is lost by the idle bot and
cleared by its stage bot, and the same seed plus action stream must give the
same state hash.
