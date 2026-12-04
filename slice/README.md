# Engine-independent slice

Pure game state for a player, a brick and a shot. No engine, DOM or rendering
imports; the browser bootstrap supplies its own view and input mapping.

## State and stepping

`createSlice(options)` returns the state: `player {x, y, direction}`,
`brick {x, y, w, h, removed}`, `shot` (`null` unless one is in flight),
`bounds`, speeds and `counters {shotsFired, bricksRemoved}`.

`stepSlice(slice, action, dt)` advances one step. `action.direction` is one of
`up`, `down`, `left`, `right` or `null`; a held direction also sets the facing.
`action.fire` launches one shot along the facing from the player position while
no shot is active. `dt` is the elapsed seconds for the step, so a render loop at
any frame rate produces the same outcome for the same input timeline. A shot is
a point swept against the brick rectangle each step; a contact removes the shot
and sets `brick.removed`, and a shot that leaves `bounds` expires. Each step
returns its events: `shot-fired`, `brick-hit`, `brick-removed`, `shot-expired`.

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
removal. It also compares every cell, dimension, base and spawn coordinate of
each stage with its source table and prints the ten-stage report.
