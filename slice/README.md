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
removal.
