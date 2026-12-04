# Engine-independent slice

Pure game state for a player, a brick and a shot. No engine, DOM or rendering
imports; the browser bootstrap supplies its own view and input mapping.

## State and stepping

`createSlice(options)` returns the state: `player {x, y, direction}`,
`brick {x, y, w, h, removed}`, `shot` (`null` unless one is in flight),
`bounds`, speeds and `counters {shotsFired, bricksRemoved, wallsRemoved}`.

`stepSlice(slice, action, dt)` advances one step. `action.direction` is one of
`up`, `down`, `left`, `right` or `null`; a held direction also sets the facing.
`action.fire` launches one shot along the facing from the player position while
no shot is active. `dt` is the elapsed seconds for the step, so a render loop at
any frame rate produces the same outcome for the same input timeline. A shot is
a point swept against the brick rectangle each step; a contact removes the shot
and sets `brick.removed`, and a shot that leaves `bounds` expires. Each step
returns its events: `shot-fired`, `brick-hit`, `brick-removed`, `shot-expired`.

## Stage simulation

`createSlice({stage})` — where `stage` is a `STAGES` entry or a level number —
simulates the shared stage cells instead of the lone brick. `slice.stage.walls`
is a `Map` of `"column,row"` to the live wall state (`element`, `x`, `y`,
`passable`, `shotPasses`, `destructible`, `health`, `alive`) built from the
stage cells and `TILE_RULES`, and `slice.outcome` stays `null` until the base
falls.

The tank carries the recorded 1.8-unit collision box: a held direction moves it
until a `passable: false` wall face (or the boundary ring) stops it at
wall-plus-tank reach, while `trees` cells let it through. A shot sweeps each
step against every alive cell whose `shotPasses` is `false` — brick, steel and
eagle — plus the four boundary walls: brick and eagle take `shotDamage` (1) per
hit and are destroyed at zero health, steel kills the shot undamaged, water and
trees let it through to the wall behind, and the boundary is the far wall. Each
hit returns `wall-hit` with the cell, contact point and remaining health; a
destroyed cell also returns `wall-destroyed`, an eagle destruction sets
`slice.outcome` to `"game-over"` and returns `game-over`, after which the slice
stops stepping. `counters` gains `wallsRemoved` next to `bricksRemoved`.

Loading the stage again creates a fresh slice, so every destroyed cell is
restored on reload.

## Homing missiles

`HOMING_MISSILE` carries the Godot projectile constants: speed 12, damage 2,
lifetime 8 s, absolute initial climb altitude 3, turn rate 2, collision radius
0.2 and explosion lifetime 1 s. `createMissileTarget(options)` returns a mutable
target with ground-plane `x`/`y`, vertical `altitude`, the Godot tank collision
dimensions (1.8 x 1.8 x 1.5), `health` and `active`. A caller may also supply
any object with those fields; a `takeDamage(damage)` method owns damage when
present, otherwise the missile subtracts `health` directly.

`launchHomingMissile(slice, {position, target})` starts one missile from the
supplied position, and `action.launchMissile` does the same inside a stepped
replay. This is only the projectile API: boss firing and pickup sequences are
outside this slice. The missile first climbs vertically like
`homing_missile.gd`, then steers with the same normalized direction lerp. The
target object can move between steps. Setting `active` to `false` makes the
target disappear; the missile then continues on its current direction until it
hits the ground or its lifetime expires.

Target contact is swept against the target collision box expanded by the
missile radius. A hit applies 2 damage, emits `missile-impact` with the final
health and removes the flight object immediately, matching the Godot
`take_damage` + `queue_free` ownership. Ground and lifetime removal emit
`missile-ground-impact` and `missile-expired`. Every removal leaves a
`missile-explosion` effect for 1 s and then emits `missile-cleanup`, matching
the Godot explosion timer; `missile-homing`, `missile-launched` and
`missile-target-lost` mark the flight transitions.

## Regular enemies

`ENEMY_VARIANTS` carries the four regular-tank constants read from
`tank_generator.gd` meta — BASIC 3.0/1/1/1.0, FAST 7.0/1/1/0.8, POWER
4.0/2/2/1.2 and ARMOR 2.5/3/1/1.5 as speed/health/damage/fire-rate — and
`ENEMY_AI` the shared `enemy_tank.gd` clocks: think interval 1.5 s, direction
change 3.0 s, aim dot 0.9, steer and collision-shot chance 0.3, bullet speed
15, bullet lifetime 5 s and a 2.0 s destroy explosion. `spawnEnemy(slice,
{variant, x, y, direction, ...})` registers one tank on `slice.enemies`, and
`createSlice({enemies: [...]})` does the same at build time. A spec direction
is a cardinal name or a vector; omitted, the spawn consumes one draw from the
slice's enemy stream — `options.enemySeed` seeds a deterministic mulberry32
stream and `options.rng` overrides it outright. BOSS (`boss_tank.gd`) and
wave spawning stay outside this slice.

Each step an unfrozen enemy follows the Godot order: fire cooldown ticks,
then `think` at every 1.5 s boundary — the player is the only reachable
target because the Godot `eagles` group is empty in the shipped maps — and an
aligned target (dot > 0.9) fires an aimed shot while a misaligned one steers
to `to_target` with probability 0.3; then a 3.0 s boundary picks a random
cardinal; then the tank drives at its variant speed along `current_direction`
swept against the same wall face + tank half-extent rule as the player plus
other tanks, and a contact picks a new random cardinal and fires with
probability 0.3 when the cannon is ready. `freezeEnemy(slice, enemy, seconds)`
replays `freeze(duration)` — no move, think or cooldown tick until the timer
ends.

Enemy shots sweep the stage cells and boundary like the player's, damage
destructible walls by the variant damage (POWER one-shots a brick), hit the
player through `player-hit`, annihilate the player shot in flight through
`shot-collided`, and pass through enemy tanks. `enemy.takeDamage(amount)`
owns per-hit health; a zeroed tank is reaped the same step into
`enemy-destroyed` plus an `enemy-explosion` effect that emits
`enemy-cleanup` after 2.0 s. `counters` gains `enemiesSpawned`,
`enemyShotsFired` and `enemiesDestroyed`.

## Stage layouts

`stage-layouts.mjs` carries the ten reference stages read from
`scripts/generators/map_generator.gd`. `STAGES` names each level, its source
table, the 13x13 grid in `cells[row][column]`, the eagle `base` and every
`spawns` marker; `GRID` gives the columns, rows, cell size, origin and the
playable `bounds`; `ELEMENTS` is the element enum. `cellCenter(column, row)`
returns a cell centre and `elementAt(stage, column, row)` the element there,
or `null` outside the grid. Cell values are element names, so the sheets stay
independent of any engine or renderer.

## Bomber pass

`bomber-pass.mjs` reproduces `scripts/bomber.gd` and `scripts/bomb.gd` from a
supplied map extent (`{minX, maxX, minZ, maxZ}`, `{min_x, max_x, min_z, max_z}`,
or `{x, y, w, h}`) and target list, with no engine or DOM imports.
`createBomberPass(options)` initializes a pass from one of four sides (or a
custom start pose), `stepBomberPass(pass, dt, targets)` advances bomber flight,
0.2 s drop cadence, 2.0 s drifting bomb falls, 3.0-radius damage-2 blasts and
1.0 s explosion cleanup, and `isBomberPassComplete(pass)` reports full despawn.

## Fixtures

`fixtures/*.json` name a starting `slice` and a `script` of timed input
segments (`{for: seconds, direction?, fire?}`; `fire` is one press at the
segment start) plus an `expect` block the test suite checks.

## Verify

```sh
node --test "slice/*.test.mjs"
node slice/replay.mjs slice/fixtures/move-fire-hit.json 30
```

The suite replays every fixture at 30 and 60 rendered frames per second and
asserts the same travel distance, the same shot outcome and exactly one brick
removal. It also replays moving-target missile hits, target disappearance,
ground impact, lifetime expiry and the one-second explosion cleanup at both
rates. It compares every cell, dimension, base and spawn coordinate of each
stage with its source table and prints the ten-stage report.
