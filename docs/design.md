# Design record

One page for the next person who changes the game. The simulation lives in `slice/`, the
renderer and interface in `web/`. This record states each rule once and links the code that
enforces it. It describes the build at `ec1d46d`; the [capture book](redesign-captures/README.md)
shows what that build looks like.

## Vision and the six pillars

The campaign is one day of battle: ten small, hand-made places, one base to defend, and a
player who can read the board at a glance. Every change is judged against these pillars.

1. **Readable first.** The ground is mid-value and actors are the brightest, most saturated
   things on the board. Tiles keep one signature in every biome: brick is warm with joints,
   steel is cool and riveted with a bright edge, water is flat, cool and moving, canopy is
   soft and green. The palette comes from the one theme table in
   [`web/stage-themes.mjs`](../web/stage-themes.mjs), and the tiles in
   [`web/tile-walls.mjs`](../web/tile-walls.mjs), [`web/tile-water.mjs`](../web/tile-water.mjs)
   and [`web/tile-canopy.mjs`](../web/tile-canopy.mjs) read it rather than hard-coding a
   biome colour.
2. **Chunky and tactile.** Bevels, caps, contact shadows, staged damage and debris that stays.
   Brick and steel carry a damaged state; [`web/battle-scars.mjs`](../web/battle-scars.mjs)
   keeps the marks after the effect has gone.
3. **One day.** Light, palette and place change with the hour, and the player feels the day
   run out. The ten themes are stages 1–10 of [`web/stage-themes.mjs`](../web/stage-themes.mjs);
   a stage never inherits the previous stage's light.
4. **Every action answers back.** Sight, sound and screen react in three strengths: light,
   medium and heavy. Enemy hits and kills keep the camera steady and simulation running while
   the hull flash, debris and fireball mark the impact. [`web/feel.mjs`](../web/feel.mjs),
   [`web/camera-feedback.mjs`](../web/camera-feedback.mjs) and
   [`web/combat-fx.mjs`](../web/combat-fx.mjs) own that response.
5. **The Eagle is the story.** Enemies come for it, the player is warned, and losing it is
   shown. [`slice/enemy-intent.mjs`](../slice/enemy-intent.mjs) gives every enemy a reason to
   raid or hunt, [`web/eagle-hq.mjs`](../web/eagle-hq.mjs) shows the threat and the ward, and
   [`web/hud.mjs`](../web/hud.mjs) announces the threat.
6. **One interface language.** Icons before words, Chinese text, and nothing that does not
   apply to the device in hand. [`slice/screens.mjs`](../slice/screens.mjs) builds the
   DOM-free screen model, [`web/screens.mjs`](../web/screens.mjs) draws it, and
   [`web/touch-controls.mjs`](../web/touch-controls.mjs) shows touch controls only when the
   pointer is coarse or the first touch has arrived.

## The day arc and the five biomes

The ten stages are two stages per biome, ordered along one day. Every stage declares a
`landmark` and a `tacticalIdea` in [`slice/stage-layouts.mjs`](../slice/stage-layouts.mjs);
the hour and palette come from [`web/stage-themes.mjs`](../web/stage-themes.mjs).

| Stage | Name | Biome | Hour | Tactical idea | Boss |
|---|---|---|---|---|---|
| 1 | 砖墙庭院 · Brick Courtyard | courtyard | morning | three lanes, one base — watch all three | — |
| 2 | 老城小巷 · Old Town Alleys | courtyard | late morning | the fast ones take the long street | — |
| 3 | 沙漠碉堡线 · Bunker Line | desert | hard noon | steel stops your shells, not a mortar — leave cover and hunt it | — |
| 4 | 运河大桥 · The Bridge | desert | golden hour | hold the bridge, but watch the ford | 桥头守卫 |
| 5 | 河畔要塞 · River Fortress | river | dusk | break the line of sight — a rail tank owns any lane it can see along | — |
| 6 | 暮色森林 · Twilight Forest | river | blue hour | you cannot see them until they fire — fight from the clearings | — |
| 7 | 钢铁城门 · Citadel Gate | citadel | overcast evening | its front is a wall — go round | 导弹元帅 |
| 8 | 铸造厂火线 · Foundry Crossfire | citadel | night | two fire lanes cross in the middle — never stop on the crossing | — |
| 9 | 月下港湾 · Flooded Harbour | siege | moonlight | narrow ground — whoever holds a causeway holds everything behind it | — |
| 10 | 最后的围城 · The Last Siege | siege | fires and alarms | everything at once, and the walls are already failing | 城堡王冠 |

The three duels are stages 4, 7 and 10. Each stage has an authored roster of 15–22 units in
[`slice/encounters.mjs`](../slice/encounters.mjs), with three active slots in stages 1–2 and four thereafter, per-entry
roam/hunt/raid intent, a 4–5.5 second spawn interval, a raid cap, a par time and pickup carriers. Clearing the field brings the next regular tank forward to a 0.2 second beat. Bosses retain their solo entrance warning.

## Tile roles and their signatures

The simulation rules are one table, `TILE_RULES` in
[`slice/stage-layouts.mjs`](../slice/stage-layouts.mjs). The visual signature is what must
survive every biome skin.

| Tile | Simulation role | Signature in every biome |
|---|---|---|
| brick | blocks tanks and shells; destructible, two hits | warm masonry with visible joints and a damaged state; biome skins change the material, not the read |
| steel | blocks tanks and shells; indestructible | cool, riveted panel with a bright bevel; its rivets and edge keep it distinct from the ground and the perimeter |
| water | stops tanks; shells pass over it | the one large, flat, saturated, cool, moving surface; it sits below the ground line with a bank, and shadows fall across it |
| canopy | passable to tanks and shells; one hit destroys it; hides what is under it | soft, rounded, green-family crown taller than a tank; the player gets a gold ring locator, enemies get none |
| eagle | the base; one hit ends the run | gold monument on a stepped plinth at the bottom centre; the brightest landmark, with red enemy gates on the perimeter |

The tile visuals are [`web/tile-walls.mjs`](../web/tile-walls.mjs),
[`web/tile-water.mjs`](../web/tile-water.mjs) and
[`web/tile-canopy.mjs`](../web/tile-canopy.mjs); the base and gates are
[`web/eagle-hq.mjs`](../web/eagle-hq.mjs). The biome kits under
[`web/biomes/`](../web/biomes/) own the surround, props and skins, and choose their values
from the theme palette.

## The theme table and how to add or tune a stage

[`web/stage-themes.mjs`](../web/stage-themes.mjs) is the one table of the look: ten frozen
entries keyed by level plus one `menu` entry. Each entry carries `biome`, `hour`, `sun`,
`ambient`, `hemisphere`, `clear`, `fog`, `bloom`, `grade` (exposure, contrast, saturation,
temperature, tint), `vignette`, up to four `lamps` and a `palette` (ground, ground accent,
brick, mortar, steel, water, canopy, perimeter). The citadel's two entries come from
[`web/biomes/citadel.mjs`](../web/biomes/citadel.mjs), and the desert and siege kits adjust
their stages in the kit's `theme()`; the other kits use the table entry.
[`web/lighting.mjs`](../web/lighting.mjs) applies the whole entry
on every stage bind, and a test proves that applying theme A then theme B leaves the same
engine state as applying B alone.

To add a stage:

1. Add the 13×13 layout, `landmark`, `tacticalIdea` and (for a boss stage) `bossGate` to
   [`slice/stage-layouts.mjs`](../slice/stage-layouts.mjs).
2. Add its encounter to [`slice/encounters.mjs`](../slice/encounters.mjs): roster with
   intents, `maxActive`, `spawnInterval`, `raidCap`, `par`, carriers, and a bumped `revision`.
3. Add its theme entry to [`web/stage-themes.mjs`](../web/stage-themes.mjs), or the final
   values to the biome kit. Keep the palette with the biome.
4. Pass the stage rules below with `node --test slice/stage-rules.test.mjs`. The allow-list in
   that test must stay empty.
5. Capture the ten-stage contact sheet at 1280×720 and check that a neighbouring biome
   differs by at least 12/255 in mean luma or 20° in mean hue, and that the stage is
   distinguishable at 160 px.

To tune a stage, edit its one theme entry or its biome kit and recapture; do not hard-code a
biome colour in a tile or effect. `node --test web/stage-themes.test.mjs` checks the table's
completeness, the mid-value ground and the no-leak property.

## The light budget and the quality presets

There are eight dynamic lights, owned by one pool in
[`web/light-pool.mjs`](../web/light-pool.mjs): slots 0–3 are stage lamps, 4–6 are effect
pulses and 7 is the reserve. A theme declares at most four lamps (`MAX_STAGE_LAMPS`). A pulse
decays quadratically, frees its slot, and a higher-priority pulse replaces the weakest one.

[`web/quality.mjs`](../web/quality.mjs) defines two presets:

| Preset | Lamps | Pulses | Bloom | Antialias | Resolution |
|---|---|---|---|---|---|
| `full` | 4 | yes | yes | FXAA | 1.0 |
| `lite` | 2 | no | no | FXAA | 0.85 |

While playing, a rolling p95 over 120 frame intervals above 22 ms drops `full` to `lite` once
and never back up in the same session. `?quality=full` or `?quality=lite` forces a preset and
disables the drop. `window.__vrpaiLighting` reads the current theme, preset and lights.

## Stage design rules and how to run them

[`slice/stage-rules.mjs`](../slice/stage-rules.mjs) checks every stage; a failure names the
stage, the rule and the cell. The rules in that file are:

- **Reach.** Every enemy gate has a path to the Eagle's fortress when bricks count as
  passable, and at least two approach lanes share no cell outside the fortress.
- **Breach cost.** The fewest brick cells an enemy must destroy to get a line of fire to the
  Eagle is 1 on stages 1–2, 1–2 on stages 3–6 and 2–3 on stages 7–10. It is never 0.
- **Unique fortress.** No two stages share the 5×3 pattern around the Eagle.
- **Asymmetry.** At most 60 % of cells equal their mirror image, on every stage except the
  teaching stage 1.
- **Fair start.** The player spawn has at least two exits, and no enemy gate has a line of
  fire to it.
- **Identity.** Every stage declares a `landmark` and a `tacticalIdea`; a boss stage also
  declares a `bossGate` and an open 3×3 arena in front of it.
- **One player spawn.**

Run `node --test slice/stage-rules.test.mjs` for the rules alone, or the whole slice suite
with `node --test slice/*.test.mjs`. The test's allow-list is empty, so a new stage that
breaks a rule fails the suite until the stage is fixed.

## Scoring, stars, lives and records

The values are one table, `STAKES` in [`slice/stakes.mjs`](../slice/stakes.mjs); the
simulation applies it in [`slice/game-slice.mjs`](../slice/game-slice.mjs).

- **Lives.** A new campaign starts with 3. An extra life raises the count to at most 9; a
  clear without losing a life raises it to at most 5. Game over offers a retry of the current
  stage with the score it had at stage entry and 3 lives; campaign progress is kept.
- **Score.** Basic 100, fast 200, power 300, armor 400, mortar 300, rail 300, bulwark 400;
  桥头守卫 2,000, 导弹元帅 3,000, 城堡王冠 5,000. A kill within four seconds of the previous
  kill raises a multiplier from ×1 up to ×5; a lapsed chain or a hit on the player resets it.
  Only the surplus above the base value is banked in `chainBonus`.
- **Clear bonuses.** No life lost 1,000; strictly under the authored par 500; every brick and
  steel cell around the Eagle still standing 500.
- **Stars.** One for clearing, a second for losing no life, a third for also beating par.
- **Records.** [`web/records.mjs`](../web/records.mjs) keeps
  `3dbattlecity:records:v1`: per stage the best score, best time and stars, plus
  `unlockedThrough`. Clearing stage N unlocks N+1; a checkpoint with no records seeds the
  stages up to its own (one more when it sits on the completion screen). A missing or corrupt
  value falls back to defaults, and a direct `?stage=` session writes no records. The results
  and map read this record through [`web/stage-flow.mjs`](../web/stage-flow.mjs) and
  [`web/campaign-map.mjs`](../web/campaign-map.mjs).

## Saves

The authoritative wording of the two version-1 rules is
[`save-format.md`](save-format.md); [`slice/campaign-snapshot.mjs`](../slice/campaign-snapshot.mjs)
enforces them:

- A version-1 save always loads. A field added later is optional when read and takes its
  default from `SNAPSHOT_V1_DEFAULTS` beside the validation; `SNAPSHOT_VERSION` rises only when
  the writer must store something a v1 reader would reject, and the v2 reader still reads v1.
- A save whose stage content changed resumes at the start of that same stage with its saved
  score and lives, and the Continue label says 「从本关开头」. Malformed envelopes and unknown
  versions are still rejected.

The committed v1 examples are in [`slice/fixtures/v1/`](../slice/fixtures/v1/) and the test
that hydrates them is [`slice/campaign-fixtures.test.mjs`](../slice/campaign-fixtures.test.mjs).
