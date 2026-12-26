# Design record

One page for the next person who changes the game. The simulation lives in `slice/`, the
renderer and interface in `web/`. This record states each rule once and links the code that
enforces it. The game is the arena build: `web/index.html` boots
[`web/arena/game.mjs`](../web/arena/game.mjs), which drives the arena slice in
[`slice/game-slice.mjs`](../slice/game-slice.mjs). The [capture book](redesign-captures/README.md)
records the earlier grid build for reference.

## Vision and the six pillars

The campaign is one day of battle: ten small, hand-made places, one objective per phase, and
a player who can read the board at a glance. Every change is judged against these pillars.

1. **Readable first.** The ground is mid-value and actors are the brightest, most saturated
   things on the board. Materials keep one signature in every look: masonry is warm and
   jointed, steel is cool and riveted, sandbag is soft and stacked, rock is pale and rough,
   water is flat, cool and moving. The palette comes from the theme table in
   [`web/stage-themes.mjs`](../web/stage-themes.mjs) and the look tables in
   [`web/arena/world-mesh.mjs`](../web/arena/world-mesh.mjs) rather than hard-coding a
   place colour.
2. **Chunky and tactile.** Bevels, caps, contact shadows, staged damage and debris that stays.
   Wall chunks crack and collapse through [`slice/world-props.mjs`](../slice/world-props.mjs);
   [`web/battle-scars.mjs`](../web/battle-scars.mjs) keeps the marks after the effect has gone.
3. **One day.** Light, palette and place change with the hour, and the player feels the day
   run out. The ten themes are stages 1–10 of [`web/stage-themes.mjs`](../web/stage-themes.mjs);
   a stage never inherits the previous stage's light.
4. **Every action answers back.** Sight, sound and screen react in three strengths: light,
   medium and heavy. Enemy hits and kills keep the camera steady and simulation running while
   the hull flash, debris and fireball mark the impact. [`web/feel.mjs`](../web/feel.mjs),
   [`web/camera-feedback.mjs`](../web/camera-feedback.mjs),
   [`web/combat-fx.mjs`](../web/combat-fx.mjs) and
   [`web/destruction-fx.mjs`](../web/destruction-fx.mjs) own that response.
5. **The objective is the story.** Each phase declares one of the six kinds —
   `defend`, `hunt`, `escort`, `breach`, `hold`, `push` — in
   [`slice/objectives.mjs`](../slice/objectives.mjs). The enemy directors under
   [`slice/ai/`](../slice/ai/) give every unit a reason to raid, hunt or hold ground, and
   [`web/arena/hud.mjs`](../web/arena/hud.mjs) announces the objective's danger state.
6. **One interface language.** Icons before words, Chinese text, and nothing that does not
   apply to the device in hand. [`slice/screens.mjs`](../slice/screens.mjs) builds the
   DOM-free screen and HUD models, [`web/arena/screens.mjs`](../web/arena/screens.mjs) draws
   them, and [`web/arena/input.mjs`](../web/arena/input.mjs) shows touch controls only when
   the pointer is coarse or the first touch has arrived.

## The story

The campaign is one story in five chapters (#216). [`slice/arenas/chapters.mjs`](../slice/arenas/chapters.mjs)
names them — 老城, 大漠, 雾河, 铁城, 围城 — with one line each, and groups the registry by each
entry's `chapter`; a chapter opens with its first registry stage.

- **Main menu.** One main button leads the story: 「开始故事」 for a new player, 「继续故事」 with the
  chapter and the stage after that, and 「重新开始故事」 once the last stage is passed. Starting again
  keeps every record. When an update puts new stages behind the farthest passed one, 「继续故事」 leads
  to the first of them and a second button, 「从最远的一关继续」, goes on from the farthest; after that
  the second button reads 「回去补打新关」 and leads back. The menu also holds the difficulty, the 画质 setting, 「章节回顾」 and the 远征.
- **From stage to stage.** The button opens `?run=story`, which plays the stage the
  [record](save-format.md#records) stands on. After a win the results count down
  `ARENA_FLOW.nextSeconds` once the tally ends and go on to the next stage; a tap on the results or
  a key stops the countdown. After the last stage the results say so and lead back to the menu, also
  when new stages before it are still open.
- **Chapter card.** The first stage of a chapter opens with a card: chapter, name and one line. A tap
  or a key passes it, `ARENA_FLOW.chapterSeconds` does so too. It shows once for each time through
  the story, and never in front of a saved fight.
- **Places for dialogue.** [`web/arena/story.mjs`](../web/arena/story.mjs) has one hook for each
  place: `chapter` before the chapter card, `opening` before the loadout card, `closing` after the
  results. A script is a function of the registry entry that returns `(done) => …`; while it plays the
  flow stands on the `scene` screen. A place without a script goes straight on.
- **Chapter review.** 「章节回顾」 lists the passed stages under their chapters with stars and medals,
  and replays one with `?stage=N`. A replay shows no chapter card and does not go on by itself.

### Scenes and battle radio

`web/story/` holds the dialogue (#217): the cast and the script in
[`cast.mjs`](../web/story/cast.mjs) and [`lines.mjs`](../web/story/lines.mjs), and
[`layer.mjs`](../web/story/layer.mjs), the one module the page and the menu talk to.

- **Scenes.** A full-screen layer over a painted backdrop for each chapter and hour, one line at a
  time: prologue, opening, closing and epilogue. A press finishes the line, the next goes on; 「跳过」
  or Escape ends the scene. After a recording the scene goes on by itself, without one it waits. A
  scene plays once for each time through the story; the review offers it again.
- **Battle radio.** `RADIO_CUES` in [`radio.mjs`](../web/story/radio.mjs) maps every cue of the
  script to the phase clock, an event or the state of the fight; a cue marked `later` has no source
  yet. Each line comes once a run, two at most wait, and none starts under a hint or a danger call.
- **Portraits and voices.** `web/story/portraits/manifest.json` and `web/story/voice/manifest.json`
  list what ships: 20 faces and one recording for each line, with its length and a `gain` that
  brings all speakers to about the same loudness. `provenance.json` beside each names the
  generator, the words that were sent and a hash of every file. A file loads only for the scene or
  the call that needs it. A face that is not listed is drawn as a silhouette in the character's
  colour, a line that is not listed is text only. A changed line needs a new recording.
- **English.** [`lines-en.mjs`](../web/story/lines-en.mjs) holds the English words of every line
  under the same id, `cast.mjs` the English names and call signs, and `web/story/voice/en/` one
  English recording for each line with its own manifest and provenance. `spokenIn` in
  [`language.mjs`](../web/story/language.mjs) turns a line into the language that is set. A changed
  Chinese line needs its English line looked at too.
- **Switches.** 「剧情对白」 turns scenes and radio off, 「配音」 steps the recordings through
  on, soft and off, 「语言」 sets the names, words and voices of scenes and radio to 中文 or English;
  every other screen stays Chinese. A call on the air changes at once and is spoken again. The 远征
  has neither scenes nor radio.

## The day arc and the five looks

The stages run in story order in [`slice/arenas/registry.mjs`](../slice/arenas/registry.mjs);
each entry carries its `STAGE_*_ENCOUNTER` from `slice/arenas/stage-*.mjs`, the Chinese name,
the chapter, the hour, the light (`theme`) and the battle piece (`track`, two per chapter). The stage number and the title
come from the place in the list. The `level` in a stage file is its strength, not its number. The world dressing comes from the `LOOKS` table in
[`web/arena/world-mesh.mjs`](../web/arena/world-mesh.mjs) — the look named in the table below — and
the light from [`web/stage-themes.mjs`](../web/stage-themes.mjs).

| Stage | Title | Look | Hour | Boss |
|---|---|---|---|---|
| 1 | 第一关 · 集市广场 | courtyard | sunrise | — |
| 2 | 第二关 · 老城弯街 | courtyard | sun | — |
| 3 | 第三关 · 南门货场 | courtyard | sunrise | — |
| 4 | 第四关 · 双塔大街 | courtyard | sun | — |
| 5 | 第五关 · 环城铁路 | courtyard | sunset | 装甲列车 (train) |
| 6 | 第六关 · 碉堡弧线 | desert | sun | — |
| 7 | 第七关 · 白盐湖 | salt | sun | — |
| 8 | 第八关 · 绿洲营地 | oasis | sunset | — |
| 9 | 第九关 · 双峡 | gorge | sun | — |
| 10 | 第十关 · 运河大桥 | desert | sunset | 桥头守卫 (warden) |
| 11 | 第十一关 · 河畔星堡 | fort | sunset | — |
| 12 | 第十二关 · 暮色林地 | forest | moon | — |
| 13 | 第十三关 · 老水坝 | fort | sunset | — |
| 14 | 第十四关 · 林中三路 | forest | moon | — |
| 15 | 第十五关 · 雾湖 | forest | moon | 蜂巢 (hive) |
| 16 | 第十六关 · 铸造厂 | foundry | moon | — |
| 17 | 第十七关 · 编组站 | foundry | moon | — |
| 18 | 第十八关 · 外城墙 | forecourt | cloud | — |
| 19 | 第十九关 · 兵工厂大道 | forecourt | cloud | — |
| 20 | 第二十关 · 钢铁城门 | forecourt | cloud | 导弹元帅 (marshal) |
| 21 | 第二十一关 · 月下港湾 | harbour | moon | — |
| 22 | 第二十二关 · 滩头 | beach | moon | — |
| 23 | 第二十三关 · 断后 | siege | flame | — |
| 24 | 第二十四关 · 双烽火 | siege | flame | — |
| 25 | 第二十五关 · 最后的围城 | siege | flame | 城堡王冠 (crown) |

Elsewhere in this document "stage N" names the file `stage-0N.mjs`, not the place in the story.
The duels are the five stages with a boss above, entered through the gate each stage declares in its
`boss` marker; the duel choreography lives in [`slice/duel.mjs`](../slice/duel.mjs),
[`slice/marshal.mjs`](../slice/marshal.mjs), [`slice/train.mjs`](../slice/train.mjs),
[`slice/hive.mjs`](../slice/hive.mjs) and [`slice/crown.mjs`](../slice/crown.mjs). Each stage's encounter is authored in its
`slice/arenas/stage-*.mjs` file as one to three phases; every phase names an objective kind
and a list of beats — `{ id, gates, trigger, units }` — whose units carry role, carrier,
mark and structure points. [`slice/ai/director.mjs`](../slice/ai/director.mjs) validates
each roster and phase shape. Campaign rosters range from 33 to 56 enemies, and fewer than half
of them are ordinary tanks. A stage's fullest phase holds four enemies at once on stage 1, five up
to stage 6 and six from stage 7; another phase may hold one fewer, and never fewer than four. Most of them have two structure points, so one drone hit can destroy
them; heavier units keep more. Defenders must clear every wave. Completing
an escort, capture, breach or hunt can end that phase before the last reserves arrive.
Longer holds on stages 2, 4, 5 and 8 and slower convoys on stages 6 and 9 give those
waves time to arrive. Each stage adds three to five full-height timber or masonry blocks.
They break sight lines until a big-cannon shot opens the lane. The drone leaves them intact.

Enemies come in squads (`DIRECTOR.squad`). The director splits a beat into groups of three; a group
picks one gate and its tanks follow each other 0.6 s apart, and the next group waits for the spawn
interval. They come out side by side and not on top of each other: `DIRECTOR.spawnSpread` spreads a
group over 6 m to each side of the gate and `DIRECTOR.spawnGap` keeps 5 m between two tanks. A squad leader enters only when the cap has room for two, so the field fills with a group
and not with a trickle, and the gate marker shows only the gate that group will use. A pair that
must arrive together, like the stage 8 twins, is written as two beats.

A build carried through the campaign grows the player's gun, so the enemies answer it at the point
where damage lands: past six carried cards every enemy, strongpoint and boss divides the damage it
takes by a toughness that grows by `VETERANS.tough` with each card up to the last one
`VETERANS.cards` counts, and every hit on the player bites deeper by `VETERANS.bite` a card
(#226). A lane base takes `VETERANS.base` of that toughness, so a lane battle stays a push and not
a wait, and on both difficulties one more enemy may fire at the same time for every
`VETERANS.gun` of those cards. SP numbers, bars and medals stay as authored, and a fall or a crush still kills outright. The first stages and the
Gauntlet's early stages are untouched.

In a `hold` or `escort` phase the director releases the phase roster along the progress bar.
The first group fills the cap and the rest arrive evenly until 85 % of the bar. When the
bar stalls (the player leaves the zone, the convoy waits for the tide), a time schedule stretched
to 1.6 × the bar's nominal length may run at most one squad ahead of it (`DIRECTOR.paced`), so fast
kills never empty the field halfway through the bar (#183). Defend, breach and hunt
phases are not paced.

Enemies fight at a distance the player can see (#214). A tank keeps track of the player up to
`FIRE.range` (30 m) and opens fire inside `FIRE.engage` (20 m), on the player and on the beacon
alike; until then it drives closer, and on a stage with troops it fires on a friend within its reach
meanwhile. A sniper keeps the full range, so a shot from beyond the screen
always comes from the one unit that is announced for it.

Enemy fire leaves the player room to dodge (#233). A gun takes its direction at the start of the
wind-up before the shot (`FIRE.glint`) and keeps it: the shell leaves along that line, whatever the
player does in the meantime. The direction is a guess. It counts on a share of the player's speed between the
two values of `FIRE.guess.lead` and is off to one side by up to `FIRE.guess.spread`; both are drawn
from the tank's id and the step, so a replay misses the same way. Enemy tank shells fly at 10 to
12 m/s and boss shells at 12 to 13 m/s, so a turn during the wind-up gets the tank out of the line. A
gun that aims at anybody else (a friend, a turret, a beacon) follows its target to the shot and leads
it exactly. The number of enemies that may fire at the same time is unchanged; the reload
is a little shorter, which keeps the pressure up.

A heavy tank can be flanked (#233). Its front turns shells away, so its sides must be within reach:
while it only turns on the spot to face somebody, its hull turns at `ROLES.bulwark.turn` of the usual
rate (`braceTurn` in [`slice/ai/steering.mjs`](../slice/ai/steering.mjs)), and its turret is slower than
its hull. On the road it steers as before. A stage 8 twin braces only when its partner is gone, because
the pair guards its flanks together.

No enemy waits where nothing happens (#226). A mortar without a young fix leaves its firing spot and
drives towards the player until somebody sees them again; a sniper that has seen nobody for
`ROLES.sniper.wait` seconds takes another spot; an assault tank that guards ground looks for a lost
player until it has met them; and in a hunt phase the assault tanks go for the
player, because the ground they were sent to belongs to the phase before.

Three rules keep a phase from waiting on nothing (#184). The escort objective keeps the convoy on
its road: a ford current or a push from another tank no longer moves it, so a convoy held up in
Stage 6's east ford resumes when the way clears. A bridge on the convoy's remaining road takes
no damage while the escort runs, so no shell can cut the only crossing and strand the convoy
(#196); once the convoy has crossed, or in any other phase, the bridge can fall as before. A tank
that a falling bridge cannot kill — shielded or just respawned — is set down on the nearer bank. A
boss whose gate is occupied drives in at the first free spot on the way to its floor. A squad that has not seen the player for
`PERCEPTION.search` seconds closes on where the player is — hunters drive on until they see the
player, so a wall between them is driven round — instead of waiting at its last known point; the
fix stays old, so no artillery fires on it. Stage
9's first ebb comes at 24 s, so an unhindered convoy waits under 15 s at the sandbar while its
first waves are still on the field.

Every pickup type has a carrier in the campaign: each stage drops one support charge and at most
six pickups, and stages 3, 5 and 6 carry the beacon ward, heavy shell, freeze, rapid fire and
extra life. The momentum meter also pays the support ability: every `MOMENTUM.supportCost` chain
steps grant one support charge, up to `PICKUP.supportChargeMax`.

The support missiles fly from a launch tower beside the base (#228), never from the player's
tank. [`slice/launch-tower.mjs`](../slice/launch-tower.mjs) finds its place once per stage: open
ground 4.5–11 m from the beacon, from the own headquarters in a push and from the start
elsewhere, clear of walls, water, ramps, props and marks, and off the roads that the waves and the
convoy use. The tower is scenery without a solid, so it stops neither a tank, a shell nor a sight
line, and no state field or hash carries it. A strike fires ten missiles of half a point of damage
in under three seconds at the enemy nearest the objective first, at most `SUPPORT.share` damage on
one tank before the next gets its turn; a missile whose target dies picks a new one, and a started
salvo goes on while the player's tank is out. The card 值守发射 (`UPGRADES.towerWatch`) makes the
tower fire three to five missiles of one point by itself every 16 to 10 s, without a charge and only
when there is something to hit.

The turret support (#229) stands a gun in front of the player's tank for one charge. It costs no
stars: 扳手 hands it over at the start of chapter two, with the same gate as the companion (#226).
[`slice/turrets.mjs`](../slice/turrets.mjs) looks for the spot: `SUPPORT.turret.front` metres ahead,
else the nearest free ground around it, clear of walls, water, ramps, decks, tanks, the launch tower
and the convoy's road, and in the player's line of fire; with no such spot the charge stays. A turret
is an ordinary troop with the order `post`, so it aims, fires, saves and dies as every friend does;
`fixed` keeps it on its spot, lets the player's own side drive past it and keeps it from taking an
outpost. Its kills are the player's. Two stand at once and a third call replaces the oldest. An enemy
that sees the player still shoots the turret first when it is nearer than `SUPPORT.turret.draw` of the
player's distance, so a turret also draws fire. The card 炮台强化 (`UPGRADES.turretKit`) makes the
turrets, standing ones too, fire faster and carry more SP, and at level 3 allows a third; it is in the
deck only when the turret is the chosen support. On a stage without friends
`state.allies` and `state.troops` exist only once a turret has been placed.

Every gun meets a boss's plate by one rule, `weakPointMultiplier` in
[`slice/ballistics.mjs`](../slice/ballistics.mjs): the Crown's collar gap, then the Warden's
grille, then the weak multiplier of the zone struck. A shell and the Railgun's beam are judged
where they strike; a Howitzer shell that lands on a boss is judged as a hit from the side its
shooter stands on, so it is turned by the front and counts on a track, a rack or a corner turret
like any other hit. Other blasts (barrels, mines, bombs) still do nothing to fortress plate. A
heavy-shell pickup also lets the next three Railgun beams read side armour on a front hit.

A stage pays three supplies (`UPGRADES.supplies` and `UPGRADES.kills` in
[`slice/tuning.mjs`](../slice/tuning.mjs)): one in every intermission between
objectives, and the rest at kill counts. Once the player carries `UPGRADES.steady.from` cards, about
the end of the first chapter, a stage pays two, so the deck still has a choice to offer in the last
stage. A kill supply lands on the wreck when that spot
can be driven to and is not a bridge deck, and at a supply point otherwise, and a supply that comes due while another is out
waits its turn, so two never lie on the field together. A picked card goes back into the deck until
it reaches its top level in `UPGRADES.levels`; each level is a row of that card's table, and every
modifier is recomputed from the list of picks. An offer leans towards the families already picked
(`familyPull`, counted up to `familyCap`), so a build gathers a style without closing the others.

The picks stay for the campaign. A cleared stage records them, the next stage starts with them, and
a lost or restarted stage starts again from the build it was entered with. The mission card and the
results list the build with its levels. The Gauntlet carries its own build from stage to stage.
Because a supply can open an offer in the middle of a fight, the offer ignores clicks, confirm keys
and button A for its first 350 ms and never takes a held one; the number keys answer at once.

A supply offer holds only cards the equipped gun can use: the four firepower cards act on direct
shells, so they are never offered to the Howitzer or the Railgun (`cardFits` in
[`slice/upgrades.mjs`](../slice/upgrades.mjs)). An HE shell's blast spares the player's own side,
as a direct shell does.

The deck grows in three batches. A card with `after: n` joins it once the build holds `n` picks, at
the pick that makes the number full or at the start of the stage: 连锁爆炸, 磁力回收 and 背水一战
after six, 点燃, 侧袭, 备用弹舱 and 并肩作战 after twelve, 战地回收, 震荡信号 and 士气 after eighteen.
New cards stand at the end of `CARDS` and are pushed behind the shuffled deck, so a run that stays
below the first batch draws the same offers as before. A card is also left out where it could do
nothing: 并肩作战 needs a companion, 士气 any friend on the stage (an ally, a companion or the
turret as the support), and 侧袭 a gun that shoots straight. Everything a card has to remember (the blasts
to come, the kills counted, the fire on a tank) exists only once the card is held, so a stage without it
keeps its state and its hashes.

The rules of the second set are in [`slice/upgrades.mjs`](../slice/upgrades.mjs) and their numbers in
`UPGRADES`:

- 连锁爆炸 (`chainBlast`): a tank the player destroys explodes `delay` later. The blast spares the
  player's side and stops at walls, and a tank it kills explodes in turn. One wreck gives one
  blast, so a chain ends with the last tank it can reach.
- 点燃 (`ignite`): a drone hit sets the target alight, and a fresh hit starts the time again. At level
  2 a tank that dies alight leaves a patch of fire, never more than `slick.most` at once. The
  patch burns enemies only.
- 侧袭 (`flank`): a big-gun hit on the side or the rear deals more, the Railgun's beam included.
- 背水一战 (`lastStand`): at a third of the SP or less the guns load faster and the tank drives faster,
  until a repair lifts it again.
- 战地回收 (`salvage`): every fifth kill within `reach` metres of the player gives back 1 SP, every
  fourth at level 2, so it pays for close fights. The count waits at the full number while the tank is
  whole. Drones of the hive and strongpoints do not count, here or for a chain.
- 磁力回收 (`magnet`): pickups and a landed supply crate slide to the player from `reach` metres.
- 震荡信号 (`shockCall`): calling any support stuns the enemies close to the player as the freeze
  pickup does, a boss for half the time.
- 并肩作战 (`sideBySide`): the companion is back sooner and does the own special better: the Sparrow's
  marks count for more, the Wrench repairs faster, the Anvil draws fire from further away and the
  Swift loads faster.
- 士气 (`morale`): allies, the companion and turrets within `reach` of the player load faster.
- 备用弹舱 (`spareRack`): one more shot in the magazine of the big gun, for every gun.

A kill by a blast or a fire belongs to the player and counts for objectives and medals. The effects are
in [`web/arena/card-fx.mjs`](../web/arena/card-fx.mjs): rings, plus signs and the sign of morale come
from batches that are made with the stage, and only when its build can reach the first batch.

## Surfaces and their signatures

An arena is a polygon authored with the spec helpers in
[`slice/arena/spec.mjs`](../slice/arena/spec.mjs) — walls, gates, water, props, towers,
markers — and compiled by [`slice/arena/compile.mjs`](../slice/arena/compile.mjs) into
solids, chunks, tiers, ramps, water and a navigation mesh. The materials a wall or chunk
carries decide what a shell does to it; the visual signature is what must survive every
look skin.

| Surface | Simulation role | Signature in every look |
|---|---|---|
| masonry | destructible chunks; crack, collapse, clear; one big-cannon shot clears a chunk | warm jointed work with a staged damaged read |
| sandbag | low cover; one big-cannon shot breaks a segment | soft stacked bags, never a hard edge |
| timber | crates and timber walls; a shell pierces one, one big-cannon shot breaks it | warm boards on a dark frame |
| steel | indestructible blocks | cool riveted plate with a bright bevel |
| rock | indestructible terrain | pale rough mass, always part of the surround |
| water | stops tanks; shells pass over it | the one large, flat, saturated, cool, moving surface, below the ground line |

The world meshes are built as batched layers by
[`web/arena/world-mesh.mjs`](../web/arena/world-mesh.mjs) — surface, bed, water, ramp,
decal and apron — so a stage is a handful of draw calls, not a mesh per cell. Props
(barrels, awnings, sluices, towers, toppling cover) come from
[`slice/world-props.mjs`](../slice/world-props.mjs) and draw through the arena's own view
modules.

Each block is drawn as the thing it is by
[`web/arena/solid-forms.mjs`](../web/arena/solid-forms.mjs): a timber block is a framed and
braced crate, steel is a bevelled plate with panel grooves and rivets, brick wears a plinth
and a pale stone coping, a rock is a faceted boulder and a wide one a shelf carrying a pile
of them, a canopy is a crown of leaf clumps, and the houses round a courtyard have hipped
roofs, windows and chimneys. The detail is read from above, so the tops carry most of it.
Every form stays inside the block's collision outline and goes into the mesh the block
already had, so the mesh count is unchanged and a broken block takes its detail with it. A
fog bank has no crown: it is a pale wash on the ground under the fog.

The water carries a ragged line of foam along every open shore, built into the water's own
mesh so it rises and drains with it, and
[`web/arena/ambience.mjs`](../web/arena/ambience.mjs) sets crests drifting over it and
lapping at the edge. The same module gives each look its air: dust in the courtyard, blown
sand in the desert, leaves at the fort, fireflies and needles in the forest, ash in the
forecourt, embers in the foundry and the siege, and mist over the harbour and the fog banks.
Each kind is one instanced mesh whose matrices are a function of play time, so a pause holds
the picture, no geometry is rewritten and a stage gains four meshes at most. The counts are
capped per quality tier, the low tier has no mist, and reduced motion stills the water and
clears the air. The engine keeps the bounds an instanced mesh had when it was created and
culls by them, so a hidden instance shrinks in place and is never parked away from the arena.

Every layer carries one procedural 128 px detail tile, mapped in world metres so the grain
keeps one scale across a stage: [`web/arena/world-detail.mjs`](../web/arena/world-detail.mjs)
names the tile of each look's ground and of each material, and
[`web/arena/detail-patterns.mjs`](../web/arena/detail-patterns.mjs) paints them. The same
module bakes the contact shade into vertex colours — the ground darkens within 1.4 m of a
solid and a wall darkens toward its foot — on a ground mesh refined to half a metre only
near solids, so no screen-space occlusion pass runs. The destructible chunks of
[`web/arena/masonry.mjs`](../web/arena/masonry.mjs) wear the brick tile with the same foot
shade, under the same coping until they collapse.

## Units, the look pass and sound

The tanks, the three bosses and the objective units are modelled in Forma, one source per
unit under [`web/models/src/`](../web/models/src/), and baked by
[`web/models/bake.mjs`](../web/models/bake.mjs) into one file,
[`web/models/units.glb`](../web/models/units.glb): quantised attributes, occlusion baked into
the vertex colours, and each unit's turret pivot, muzzle and track measurements in its node
extras. [`web/arena/unit-models.mjs`](../web/arena/unit-models.mjs) reads it with
[`web/glb-geometry.mjs`](../web/glb-geometry.mjs) and
[`web/arena/tank-view.mjs`](../web/arena/tank-view.mjs) draws each unit as the same four
meshes as before — hull, turret, two tracks — so the mesh budget is unchanged. A material
name is a paint role: `hull`, `turret` and `accent` take the faction's colours, the rest keep
their authored colour. When the file is missing the procedural builds draw instead.

The support ordnance — missile, bomb and bomber — is modelled the same way under
[`web/models/src/ordnance/`](../web/models/src/ordnance/) and baked with `--set ordnance` into
[`web/models/ordnance.glb`](../web/models/ordnance.glb), one `body` mesh per model.
[`web/arena/ordnance-view.mjs`](../web/arena/ordnance-view.mjs) draws every missile
nose-first along its sim velocity with a nozzle flame and an exhaust plume, bombs nose-first
along their fall and the bomber on its heading; all missiles in the air share one instanced mesh for
the bodies and one for the flames. [`web/arena/tower-view.mjs`](../web/arena/tower-view.mjs) draws
the launch tower, whose hatch opens before the first missile of a salvo, and
[`web/arena/turret-view.mjs`](../web/arena/turret-view.mjs) every placed turret with its health bar in
three instanced meshes that draw nothing while no turret stands. Every explosion — missile, bomb, barrel,
ammunition dump, tank and boss — comes from one kit,
[`web/arena/explosions.mjs`](../web/arena/explosions.mjs): a flash, a lobed fireball, rising
smoke, a low dust dome, thrown debris and a light pulse on the timing of
[`web/blast-fx.mjs`](../web/blast-fx.mjs); the scorch stays with the battle scars. Each quality
tier caps the kit's pools, and the Low tier keeps every layer. A barrel's dust dome reaches its
damage radius. The scorch and track marks lie 28–44 mm above the ground, over every painted
ground layer (26 mm at most). The camera's near plane sits at 4 m, so one depth step stays under
0.3 mm at the far edge of a portrait phone or iPad screen and the marks never fight the ground.

An enemy shell is one glowing red-orange comet, a round head that runs out into its tail
([`web/shell-fx.mjs`](../web/shell-fx.mjs)), twice as wide as the player's, so it reads on sand, snow
and at night.

Three enemy trucks change what the player shoots first; their numbers sit in `SPECIALISTS` and
[`slice/specialists.mjs`](../slice/specialists.mjs) steps them. The **aegis** truck follows its
nearest ally and every four seconds puts a ward on one ally in reach that swallows the next hit
whole; its wards drop when it dies. The **ram** truck never shoots: it drives at the player, arms
when it is close and sees a target, and bursts after its fuse. A burst hurts every side, so a ram
shot down among its own is a chain kill, and driving off during the fuse spares the player. The
**mender** truck gives a damaged ally one point a second, never a marked target or a boss. An aegis
or mender with no ally left fights as a hunter. [`web/arena/specialist-fx.mjs`](../web/arena/specialist-fx.mjs)
draws the ward as a violet bubble, the help as a short line between the two trucks, and the armed
ram's exact blast radius on the ground.

The page side of a rescue and an intercept lives in
[`web/arena/mission-fx.mjs`](../web/arena/mission-fx.mjs). A captive stands in a pen with a ring at
the distance that frees him; the ring takes the enemy colour while guards are near and fills while
he is being freed, and the rescue is one wave, one beam and one light pulse. The road of an
intercept is one mesh per phase with arrows and an exit gate. The session's HUD input carries the
words: his marker says guards, distance, progress or falling health, and the road note counts the
trucks stopped and how many may still pass. A lost captive and too many escaped trucks have their
own cause line. The **command car**, the **transport** and the **truck** are procedural builds in
[`web/arena/tank-view.mjs`](../web/arena/tank-view.mjs); the transport's ramp is an extra mesh on a
hinge. The specialist effects draw the command car's reach as a dashed ring and one yellow double
chevron over every unit it drives on, all signs in one instanced draw. Everything is built and parked at stage start, so a fight adds no node
to the scene, and `poolBudget` widens the tank pool and drops to two draws a tank for a stage with
captives or trucks. `?stage=rescue-trial` and `?stage=intercept-trial` open the two trial stages.

A stage's `aces` chance turns some of its ordinary units into **aces**
([`slice/aces.mjs`](../slice/aces.mjs), numbers in `ACES`): plated (more SP and thicker plate),
frenzied (faster hull, turret and gun) or mending (closes its own wounds after a pause). The stage
seed and the unit's id decide who and which, at most two live at once, and marked targets, escorts
and the trucks never turn. An ace pays double and always drops a pickup.

A stage's `events` list feeds two **field events** a run
([`slice/field-events.mjs`](../slice/field-events.mjs), numbers in `FIELD`), different kinds at
seeded times: an airdrop near the player, an enemy shelling that follows the player and hurts both
sides, a friendly bomber pass over a crowd, a **raid** of three or four drones from the edge, and a
**hauler**, a truck that crosses the arena without firing and spills two pickups when it is shot
down. No event starts during a boss fight or
an intermission, a hauler waits while six enemies are on the field, a hauler leaves by itself, and a phase can end while one is still on the road.

Enemy **drones** are there to be dodged (#235, [`slice/wasps.mjs`](../slice/wasps.mjs), numbers in
`FLIGHT`). They circle the player, turn red one after the other, dive at the spot where the player
stood at that moment and burst. A player who stands still is always hit; one who turns aside when a
drone goes red is not. They fly over walls and water, do not push tanks, do not count for a zone, an
outpost or the end of a stage, and the automatic lock of the big gun leaves them alone. The escort
drones shoot them first. They come in a raid or from the **drone truck**, which stays far off like a
mortar, stops, opens for 1.2 seconds and lets three or four go. It loads again six seconds after its
last drone is gone, and its drones fall when it is destroyed. The hive's swarm flies with the same
module. [`web/arena/wasp-view.mjs`](../web/arena/wasp-view.mjs) draws all of them in two batches, calm
and red, with no line or mark on the ground.

The **helicopter** (#236, [`slice/copters.mjs`](../slice/copters.mjs), numbers in `COPTER`) comes from
stage 11 on, one or two a stage, as an ordinary spawn of a wave. It circles the player over walls and
water, stops, shows its glint for 0.6 seconds, fires three shells and rests before it circles again.
`tank.air` is its height above the ground: 3.4 on the move and 2 while it stands. Above 2.4 it is
`aloft`: a tank shell passes below it and the big gun's lock leaves it alone. The escort drones and
the sentry guns aim at it at any height, and their shells are `high`: they rise to it, pass over
walls and hit nothing on the ground. So the drones bring it down alone in five to eight seconds, and
a shot fired while it stands makes that shorter. It blocks no tank, sets off no mine and does not
count for a zone or an outpost. The page draws it, its marks and its tap target at its height, spins
the rotor, plays the `rotor` loop by distance, and drops the wreck from where it was hit. Its
structure is small on paper, 7 or 8, because `VETERANS.tough` multiplies it late in a campaign.

[`web/arena/field-fx.mjs`](../web/arena/field-fx.mjs) draws one mark per ace — a dashed ring with
stacked plates, spikes or a cross above it, so the trait reads without its colour — the falling
crate with its green landing ring, and the red ring of the next shell.

A destroyed unit bursts in its own paint at a size set by its bulk, and
[`web/arena/wrecks.mjs`](../web/arena/wrecks.mjs) leaves its own model behind: the turret is
thrown up, turns over and lands on open ground beside the charred hull — or back on the hull
when nothing around it is open — while the hull burns for a few seconds and then sinks away.
A wreck is a picture only; it never blocks a tank or a shell, and one under a respawning player
goes down at once. A boss finale rolls smaller blasts over the standing hull before the large
one. Reduced motion replaces all of it with a soft flash and a short smoke.

The player's strike missile carries
`SUPPORT.loft` in the sim: it climbs nose-up, cruises above walls, which it clears while above
their top, and dives onto its target or, when the target dies, onto the last aim point.

The `high` and `medium` quality tiers install one post-process pass,
[`web/arena/look-pass.mjs`](../web/arena/look-pass.mjs), on the engine's composer chain: an
ink outline from the depth gap to the four neighbours, cloud shadows that drift in world
space, a cool-shadow and warm-light split tone, a contrast curve, saturation and grain. A
theme entry may carry a `look` override and a `lampGain`; a storm fades the outline and the
cloud shadows so the whiteout stays a whiteout.

A sound cue is one to three layers in [`web/audio.mjs`](../web/audio.mjs): a recorded stem
from [`web/audio/sfx/`](../web/audio/sfx/) when it has decoded, the seeded recipe of
[`web/audio/sfx-synth.mjs`](../web/audio/sfx-synth.mjs) otherwise. Effects and the music of
[`web/bgm.mjs`](../web/bgm.mjs) meet on one bus with a shared reverb, a compressor and a
ceiling below full scale, and a heavy cue ducks the music for a moment. While a character
speaks, the music and the effects step back and the voice stays above the battle.

[`web/score.mjs`](../web/score.mjs) names the pieces and says which one a moment gets: the title
on the map, the chapter card and the loadout card, one under the scenes, the stage's battle
piece in the fight, the boss's own piece from its announcement until it falls, and one each for
victory and defeat. A row gives the file, the loop points (`from`, `to`), the cross-fade at the
loop (`join`), the level and the fade-in. The player never decodes a whole piece. It cuts the
file at its MP3 frames, decodes about six seconds ahead and lays the chunks end to end on the
audio clock. For this the files are 48 kHz MP3 without a bit reservoir and without a header
frame (`-reservoir 0 -write_xing 0 -id3v2_version 0`). A new piece takes over when its first
chunk is ready; a piece that does not load leaves the one before it playing.
The nineteen pieces share one theme: the title states it, and the others were composed with
passages of the title as their reference. They are generated with ElevenLabs; the song ids, the
seeds and a hash of every file are in
[`web/audio/bgm/provenance.json`](../web/audio/bgm/provenance.json).

The effect recipes render in short slices from page load, before the first gesture creates the
audio context, and [`web/quality.mjs`](../web/quality.mjs) is not fed the frames those slices
stretch, so the warm-up cannot cost a phone its `high` tier.

## The theme table and how to add or tune a stage

[`web/stage-themes.mjs`](../web/stage-themes.mjs) is the one table of the look: ten frozen
entries keyed by level plus one `menu` entry. Each entry carries `biome`, `hour`, `sun`,
`ambient`, `hemisphere`, `clear`, `fog`, `bloom`, `grade` (exposure, contrast, saturation,
temperature, tint), `vignette`, up to four `lamps`, a `palette`, and optionally a `lampGain`
and a `look` override for the look pass.
[`web/lighting.mjs`](../web/lighting.mjs) applies the whole entry
on every stage bind, and a test proves that applying theme A then theme B leaves the same
engine state as applying B alone. The engine multiplies an ambient colour by an intensity that
clearing the scene sets to zero, so `ambient` reaches it inside the sky and ground light
(`skyAndGround`, a share of 0.2), which uses the same formula.

The engine also dithers its last pass against banding. The check for smooth areas reads the
picture many times per pixel and took about a fifth of the frame's GPU time, and these stages
show no banding without it, so [`web/output-dither.mjs`](../web/output-dither.mjs) switches it
off where the pipeline is created.

To add a stage:

1. Author the arena in a new `slice/arenas/stage-*.mjs` with the
   [`slice/arena/spec.mjs`](../slice/arena/spec.mjs) helpers: outline, walls with materials,
   gates, water, props and the markers the objective and boss need.
2. Add its encounter in the same file: `id`, `par` (a 5 s step from 60 to 240 s), one to three phases with an objective
   kind each, the beats' gates, triggers and units with one to six pickup carriers (a support
   charge among them), the `aces` chance, an `events` list of three kinds at least and four medals, the last one hidden. No mix of fallen props and lost bridges may cut the player
   off from the enemies; `slice/stage-06.test.mjs` shows how to check it.
3. Add one line at its place in [`slice/arenas/registry.mjs`](../slice/arenas/registry.mjs): the
   encounter, a Chinese name, its `chapter`, an `hour`, a `theme` of
   [`web/stage-themes.mjs`](../web/stage-themes.mjs) (a new one when the light is new) and a
   `track`. The numbers and titles of the stages after it move by themselves and records stay with
   their stages. Do not touch `LEGACY_STAGE_IDS`.
4. Pass the arena rules and the director check —
   `node --test slice/arena-registry.test.mjs` runs both for every registered stage. A
   mid-fight v2 fixture must be recorded for the new stage (see saves).
5. Capture a screenshot at 1280×720 and check that a neighbouring look differs visibly and
   that the stage is distinguishable at 160 px.

To tune a stage, edit its one theme entry or its look constants and recapture; do not
hard-code a place colour in a mesh or effect. `node --test web/stage-themes.test.mjs`
checks the table's completeness, the mid-value ground and the no-leak property.

## The armoured train

The boss of 环城铁路 (`ring-line`, #219) runs on rails. The rules are in
[`slice/train.mjs`](../slice/train.mjs) and `TRAIN`, the track is `boss.rail` in
[`slice/arenas/ring-line.mjs`](../slice/arenas/ring-line.mjs): an entry line out of the tunnel, a
closed ring and two sidings, each with a lever.

- **The fight.** Two switches are held first. Then the engine rolls out of the tunnel with a gun
  car, a troop car and a second gun car behind it and circles on the ring. A lost car never comes
  back and makes the train faster. The engine throws aside whatever stands on the rails, friend or
  foe, and the last car does it when the train backs out. The troop car sets down tanks.
- **The switch.** The player stands within 2.4 m of a lever for 1.2 s. At the fork the train runs
  into that siding, stands there for eight seconds with its boiler bare and backs out; the switch
  falls back and stays locked for ten seconds. Outside the siding the plate lets a quarter of a hit
  through at the side and rear and nothing at the front.
- **The page.** [`web/arena/train-models.mjs`](../web/arena/train-models.mjs) builds the shapes and
  [`web/arena/train-view.mjs`](../web/arena/train-view.mjs) moves them. The track is one mesh. The
  switch blades and the lever's arrow and lamp share one colour: red for the ring, green for the
  siding, grey while the lever is locked. The engine and cars are pool tanks in two meshes each;
  what moves on them (boiler plates, rods, doors, lamps) sits in one kit that follows the view. The
  rail glows ahead of the way the train is moving, also into a set siding and behind the last car.
  A lost car slides off the track, burns and sinks, and a burnt frame keeps its place in the train.
- **HUD.** `hudInput` adds `objective.cars` (one bar for each car), a note (进站, 锅炉暴露, 离站)
  and `rail` for the minimap; the markers and one edge arrow name the levers while no switch is set.

All of it is in the scene before the stage starts, and `web/arena-train.test.mjs` plays the fight and
counts that nothing joins later.

## The hive

The boss of 雾湖 (`mist-lake`, #222) is a drone carrier on an air cushion. The rules are in
[`slice/hive.mjs`](../slice/hive.mjs) and `HIVE`; the water stations and the landings are `boss.lake`
in [`slice/arenas/mist-lake.mjs`](../slice/arenas/mist-lake.mjs).

- **On the water.** It moves between the stations. The front stops every hit and the sides and rear
  let a quarter through.
- **The swarm.** It opens the hatch and lets four to six drones out, one after the other. They circle
  the player and dive one by one after a mark. While the hatch is open the hull takes normal damage.
  Each drone shot down keeps the hatch open longer and the last one of a wave adds a bonus, up to
  nine seconds. A drone dies when it dives, when it hits something or after fourteen seconds.
- **Ashore.** It crosses the shore on one of the landings, rams what stands in the way, friend or
  foe, and has a bare engine at the rear until it is back on the water.
- **The page.** [`web/arena/hive-view.mjs`](../web/arena/hive-view.mjs) draws the carrier, the hatch
  and the wake from meshes that are in the scene before the stage starts.

## The open dam

老水坝 (`old-dam`, #222) has one wheel. A shell on it opens the sluice: the lake empties into the
spillway and onto the lower road, and what stands there in deep water drowns. The dry lake bed is a
new way across meanwhile. After a while (`PROPS.sluice`) the lake fills again and the wheel can be
shot once more. All ten trucks of the second phase use the lower road.

## The iron city's new ground

- **编组站** (`rail-yard`, #223). Goods trains cross on a timetable (`freight` in
  [`slice/arenas/rail-yard.mjs`](../slice/arenas/rail-yard.mjs), rules in
  [`slice/rails.mjs`](../slice/rails.mjs), numbers in `PROPS.freight`). The signals turn red and a
  bell rings three seconds before. A passing train stops shells and crushes whatever stands on the
  rails, friend or foe. The radio calls it out.
- **外城墙** (`outer-wall`, #223). A phase with `waves` sends an allied squad every 22 s, six tanks at
  most ([`slice/waves.mjs`](../slice/waves.mjs), `ALLIED_WAVES`). Each breach is held by one wall gun.
  While it stands the squad waits at the ditch; when it falls, `breach-opened` sends the squad
  through. The player decides which breach opens first.
- **兵工厂大道** (`arsenal-avenue`, #223). A lane battle on three streets with a harder barracks and
  headquarters. Workshop gates send heavies on their own clock: `keepTime` keeps the beats of a phase
  from coming early. The gantry crane beside the middle outpost falls across the avenue and becomes a
  wall.

## The siege's three nights

- **滩头** (`beachhead`, #224). A lane battle from the water: the allied boats land their tanks below a
  sea wall with three ways up. A gun on the wall can be taken and turned round.
- **断后** (`rearguard`, #224). Three phases: bring the column over the bridge, hold the bridgehead
  while four trucks cross on their own, then hold the plunger. The bridge is `mined`: nothing breaks
  it before the end, and a hold zone with `blows` sets the charges off and takes what stands on it.
- **双烽火** (`twin-beacons`, #224). A defence of two fires forty metres apart (`names` in the
  objective, `beaconsOf` in [`slice/objectives.mjs`](../slice/objectives.mjs)). Either one going out
  loses the stage. The HUD has a bar for each and an arrow names the one under fire. Then the siege
  guns that shelled them are taken out.

## The scene stands still during a fight

In Safari, adding or removing one engine node costs the page 2 to 6 ms on a desktop chip and
more on a phone, and the first draw of a new material can stop a frame while its pipeline is
built. A fight therefore adds and removes nothing (#213). Three rules keep it so:

- **Everything a stage can show is in the scene before it starts, hidden.**
  [`web/fx-park.mjs`](../web/fx-park.mjs) owns that: `stow` adds a node hidden, `enter` shows it
  and `leave` hides it in place. Every effect module has a `prepare` that stows its usual number.
  The engine builds a pipeline at the first draw and never draws a hidden node, so the page
  calls `warm` before its first commit: every hidden mesh is drawn once while the stage loads
  and is then hidden again.
- **Small pieces are drawn in batches.** [`web/fx-batch.mjs`](../web/fx-batch.mjs) gives one
  instanced mesh to all shells, sparks, chips, flames, smoke puffs, scorch marks or track marks
  of one material; each frame draws what is live and shrinks the rest to specks. The engine
  ignores a per-instance opacity, so pieces that fade are spread over a few opacity steps, and
  hot chips and flames shrink out.
- **Tanks and wrecks share one stock.** `createTankPool` in
  [`web/arena/tank-view.mjs`](../web/arena/tank-view.mjs) builds the units that
  [`web/arena/tank-roster.mjs`](../web/arena/tank-roster.mjs) reads from the stage's waves, at
  most `ARENA_VIEW.budget.tankStock`. A spawn takes a spare of its kind, and a wreck borrows the
  dead unit's own view in a charred material and gives it back when it has sunk.

## The light budget and the quality tiers

There are eight dynamic lights, owned by one pool in
[`web/light-pool.mjs`](../web/light-pool.mjs): slots 0–3 are stage lamps, 4–6 are effect
pulses and 7 is the reserve. A theme declares at most four lamps (`MAX_STAGE_LAMPS`). A pulse
decays quadratically, frees its slot, and a higher-priority pulse replaces the weakest one.

[`web/quality.mjs`](../web/quality.mjs) defines three tiers:

| Tier | Lamps | Pulses | Bloom | Depth of field | Look pass | Antialias | Pixel ratio | Canvas pixels | On a handheld | Shadow map |
|---|---|---|---|---|---|---|---|---|---|---|
| `high` | 4 | yes | yes | yes | yes | FXAA | at most 2 | at most 2 073 600 | at most 1 200 000 | at most 2048 |
| `medium` | 2 | no | no | no | yes | FXAA | at most 1.5 | at most 1 000 000 | at most 850 000 | at most 1024 |
| `low` | 2 | no | no | no | no | none | at most 1.25 | at most 600 000 | at most 600 000 | at most 512 |

A handheld (`handheldDevice`) is a touch device with a coarse primary pointer whose screen's
short side is at most 810 px: a phone or a small pad. It keeps its tier's effects and draws
fewer pixels, because its glass is small and dense and its GPU also has to stay cool (#213).
The HUD is page text and stays at the screen's full sharpness.

`high` is the picture the game is authored for. `medium` is the tier #185 measured on the
iPad mini (#200): it keeps the look pass and FXAA and gives up the glow, depth of field, two
lamps, about half of the pixels and three quarters of the shadow-map texels. `low` keeps the engine grade, the shadows
and the composition and gives up the glow, the look pass (its depth-sampling composer chain),
FXAA, two of the four lamps, more than two thirds of the pixels and three quarters of the
shadow-map texels, for entry-level tablet GPUs such as the MatePad SE 11 (#199). The
frame's cost is mostly the main pass, which scales with the pixels (#185), so the tier sizes
the canvas itself (`renderSize`: the device pixel ratio capped by the tier, then shrunk to
the tier's pixel budget) and the engine's resolution scale stays 1, because FXAA and the look
pass run at canvas size. The shadow map is sized once at boot, the smaller of the view
class's size and the tier's cap; the engine reads it only when the renderer starts, so a tier
change in play keeps the page's shadow map until the next page load.

Every tier draws through the engine's direct route (`requestDrawRoute` in
[`web/lighting.mjs`](../web/lighting.mjs)). The engine's default meshlet route spent a fixed
quarter of a tablet's GPU frame and half of the engine's CPU time on per-mesh cull
dispatches, a depth pyramid and a probe blend that a scene of about seventy meshes gains
nothing from; the picture is the same within frame-to-frame noise.

The tier is chosen in this order:

1. `?quality=high`, `?quality=medium` or `?quality=low` (`full`, `med` and `lite` still work
   as aliases) forces a tier and stops the monitor.
2. The player's 画质 setting — 自动, 高, 中 or 低 — is kept in the records and offered on the
   main menu and in the pause card
   ([`web/arena/quality-control.mjs`](../web/arena/quality-control.mjs)). 高, 中 and 低 pin
   the tier.
3. On 自动 the tier is what the monitor learned earlier in this browser session, else the
   device prior (`deviceTier`): a touch device whose screen's short side is at least 600 CSS
   px starts on `medium` when it is an iPad whose short side is at most 810 px (the iPad mini
   and the older 9.7 to 10.2 inch iPads), and on `low` when it is an Android or HarmonyOS
   tablet or a tablet whose
   browser sends a desktop agent (`Windows NT`, `X11; Linux`) while its primary pointer is
   coarse and cannot hover (`(pointer: coarse) and (hover: none)`; Huawei's tablet browser
   does this by default, #199). Phones, larger iPads, touch laptops and desktops start on
   `high`.

On 自动 the monitor counts, while playing, the frame intervals over 22 ms in a rolling window
of 120. When more than a fifth of the window is slow it steps down — `high` to `medium` to `low`, then
`low`'s pixel budget to 0.7 and to 0.5 of itself — and never back up on its own. When the
last step is still slow, it settles on the sharpest state whose frame pace is within 10 % of
the best one measured on the way down, and stops; the pace is the mean of the fastest nine
tenths of the window, so a hitch does not count. A step that bought nothing is undone, so a
browser frame-rate cap (a phone in Low Power Mode runs the page at 30 Hz) ends back on
`high` instead of blurring the picture. A window that is not slow ends the
comparison and keeps the state. What the monitor learned lives in session storage, so the
per-stage page loads resume from it. `window.__vrpaiLighting` reads the current theme,
preset and lights.

Rendering failures fall back instead of leaving a blank 3D view (#199). The look pass goes
through `applyLookSafe` ([`web/arena/look-pass.mjs`](../web/arena/look-pass.mjs)): a chain
the engine refuses, a pass the readiness gate reports as not drawing after the first frame,
or the first uncaptured WebGPU error (watched by
[`web/gpu-watch.mjs`](../web/gpu-watch.mjs)) clears the chain and drops the page straight to
`low` (no look pass, no FXAA) for the rest of the page, whatever the setting; the shadow map
keeps its boot size.
GPU errors that keep coming a few frames after that, a lost device or a render loop that
stopped on its surface show the `#boot-error` box in Chinese with the raw error underneath;
so does a boot failure, which says to open the page over `https://` when the context is not
secure (WebGPU is only offered there) or to use a WebGPU browser when `navigator.gpu` is
missing ([`web/boot-error.mjs`](../web/boot-error.mjs)). The snapshot's `look.broken`, `quality.fallback`,
`gpu` and `shadowMapSize` fields and the `look-fallback`, `gpu-error`, `gpu-lost` and
`render-failure` log entries read back what happened.

## Stage design rules and how to run them

[`slice/arena/rules.mjs`](../slice/arena/rules.mjs) checks every registered arena through
`evaluateArena`; a failure names the stage, the rule and the place. The rules in
`ARENA_RULE_NAMES` are `reach`, `two-approaches`, `breach-cost`, `fair-start`, `asymmetry`,
`identity`, `no-pocket`, `width`, `high-ground`, `not-a-grid` and `budget`: routes must exist and
split, a breach must cost something, the start must be fair, the shape must not collapse into the
old grid, and the compiled world must stay inside its draw budget.

A campaign stage is also a battlefield with a front and a rear (#214), and `STAGE_RULE_NAMES` adds
three rules for it. `front`: seen from the start, the beacon and every place the player has to hold,
all enemy gates lie within 200°, and no gate is closer than 28 m to the start or the beacon.
`gate-room`: a squad finds free ground around its gate. `open-ground`: the field holds at least
3,600 nav cells, and 72 % of its land can be driven on. The camera looks north, so the gates lie in
the north, the player starts in the south, and the supply points sit on the player's side. The
allow-list is empty, so a new arena that breaks a rule fails
`node --test slice/arena-registry.test.mjs` until it is fixed.
[`slice/arenas/shapes.mjs`](../slice/arenas/shapes.mjs) holds the curves the stage files share.

## Lane battles and friends

`push` is the sixth objective (#215). Both sides own one headquarters, one barracks per road and a
road map in the stage file (`own`, `foe`, `lanes`); `slice/lanes.mjs` runs the war and
`slice/ai/troops.mjs` drives the vehicles in it. The numbers live in `LANES` and `TROOPS`.

- Every barracks that still stands sends a squad down its road every 20 s. A side has at most 7
  vehicles on the march and 4 on one road, and every minute the squads gain one health point.
- Each road has an outpost. Standing in it without an opponent takes it in 5 s. The side that holds
  it gets one more vehicle per squad on that road, repairs its vehicles there, and opens the other
  side's barracks on that road to fire. A fallen barracks opens the headquarters. The headquarters
  that falls first loses the battle.
- Troops march two abreast, stand behind a stopped friend instead of pushing it, spread out where
  the road ends, and stop to shoot at whatever they see. Without the player the front holds near the
  middle; the player decides which road breaks.
- A friend's shell does half of its gun's damage (`TROOPS.friend`), so the fight stays the player's.
  Enemy troops and the player's turrets hit with the whole gun.
- Troops, structures and friends are ordinary tanks with `troop: true` or `strongpoint: true` and a
  `faction`, so ballistics, armour, repair and saves treat them like any other. Friends live in
  `state.allies`; the player's shells pass their own side.

On the page friends wear one blue-green paint on every biome (`web/arena/sides.mjs`), and vehicles
and structures in a lane battle carry health bars from one instanced mesh (`web/arena/bars.mjs`).
Bases and their ruins are in `web/arena/bases.mjs`. Everything is built at the start of the stage and
parked, so a wave adds no scene node. `?stage=lane-trial` opens a two-road trial battle that is in no
menu; it needs `slice/fixtures/lane-stage.mjs` in the published files.

## Companions

One friend may join the player on a stage (#220). `slice/companions.mjs` runs all four on top of the
friends of the lane battles: a companion is a tank in `state.allies` with a `guard` order whose place
moves. The numbers live in `COMPANIONS`, the choice is `companion` in the loadout.

| | 麻雀 Sparrow | 扳手 Wrench | 铁砧 Anvil | 雨燕 Swift |
| --- | --- | --- | --- | --- |
| Vehicle, health points | light, 16 | medium, 16 | heavy, 32 | helicopter, 14 |
| Joins after the stage before | `south-gate` | `stage-03` | `oasis` | `old-dam` |
| Skill | marks the enemy it aims at | repairs | draws fire | shoots down what flies |

- **Orders.** One command switches between 跟我走 and 守住这里 (E, the pad's top button, or a tap on
  the companion's plate). Following, it stands 3 to 7 m beside or behind the player, never in the
  gun's line; holding, it stays where the order was given. It never parks on a road, gives way to the
  player instead of pushing, and a convoy drives through it.
- **Mark.** An aimed-at enemy takes a quarter more damage for 5 s after the last look. There is one
  mark at a time. Specialists, elites and heavies come before plain tanks; a building is not marked.
- **Repair.** Within 7 m, one point at a time: the player every 20 s once the last hit is 6 s old, else
  the beacon every 9 s, else the most damaged turret, friend or own base every 4 s. The launch tower
  has no health, so there is nothing to repair on it.
- **Draw.** An enemy within 9 m that sees the Anvil aims at it instead of the player.
- **Sky (#237).** The Swift is a helicopter with the flight of [`slice/copters.mjs`](../slice/copters.mjs):
  2 m high over open ground, 3.4 m when a wall lies on her way. She stands lower than 2.4 m most of the
  time, so a tank shell reaches her; while she crosses a wall it does not. She keeps 4 to 7 m from the
  player so that her rotor does not cover the tank, pushes nobody and takes no outpost. A drone or a
  helicopter in sight comes before every tank: she fires at once, without the glint, over walls as well,
  and her light shell does 7.5 times its damage to it. That is one shell for a drone and four to six
  for a helicopter. Against tanks her gun is as weak as the others', and she needs a free line of fire.
- **Fire.** A companion's shell does 0.7 of its gun's damage (`COMPANIONS.damage`).
- **Fall and return.** A destroyed companion drives in again from the base after 10 s, with a warning
  3 s before. The base is the own headquarters in a lane battle, the beacon where one is defended and
  the player's start elsewhere, the place the launch tower stands by. It costs no life and is no lost
  ally: it raises `companion-down`, never `ally-destroyed`. The player's shells pass it, and its kills
  score for the player.
- **Rest.** After 15 s without any input the companion stops shooting, marking and repairing, so a
  player who does nothing is not carried.
- **Who is there.** A companion opens when the stage before its own is cleared; while a stage is not in
  the registry it stays closed. A stage that frees a character of that name offers no companion of
  that name. Nobody is the choice until the first one is open; then that one comes along until the
  player picks. The Gauntlet takes the same loadout.
- A stage without a companion keeps no field of it: its state is the same to the last bit.

On the page the companion keeps the body of its unit with its own gear and paint (`COMPANION_KITS` in
`web/arena/tank-view.mjs`). `web/arena/companion-view.mjs` draws the mark (a frame on the ground and a
sight above the enemy), the order sign and the repair ring; the meshes are made at the start of a
stage that has a companion and are hidden while they are not due. The plate in the HUD shows name,
health and order, or the seconds until the return, and is the touch button. A portrait takes the
place of the icon once its picture has loaded.

## Scoring, stars, lives and records

The values are one table, `STAKES` in [`slice/stakes.mjs`](../slice/stakes.mjs); the
simulation applies it in [`slice/game-slice.mjs`](../slice/game-slice.mjs).

- **Lives.** A fresh campaign stage or retry starts at zero points with 3 lives on
  both difficulties. Campaign records persist. An extra life raises the count to
  at most 9. A clear without losing a life adds one if below 5. The Gauntlet carries
  score and lives between stages and restarts from stage 1 after game over.
- **Difficulty.** The menu defaults to 标准 (Standard). 简单 (Easy) keeps the
  former Standard lives, enemy pace, roster and fire-token budget. Standard
  adds a basic tank to each director beat and one active slot. Only aces
  gain health, exactly five times their rounded, trait-adjusted SP. They
  retain their luminous mark, supply drop and two-active limit, and show
  a health bar outside lane battles too.
  In a final hunt, an ace accompanies the marked force. A final defense
  sends one in its last wave. Hold, push, intercept and breach send one
  from the last wave's gates at 40% progress so fast clears can see it.
  These enemies respect the cap and never change the victory condition.
  Each chapter boss calls up to two light escorts on engagement and every
  six seconds while fighting, up to four ground escorts. A troop car
  reserves two of those places for its passengers. Cars and airborne
  drones have their own limits. The Gauntlet keeps its authored encounters.
- **Score.** Kills pay their unit value; a kill within four seconds of the previous kill
  raises a multiplier from ×1 up to ×5, and the bosses pay 2,000–5,000. Only the surplus
  above the base value is banked in `chainBonus`.
- **Clear bonuses.** No life lost 1,000; strictly under the authored par 500.
- **Stars.** One for clearing, a second for losing no life, a third for also beating par.
- **Medals.** Each stage has three open medals and one hidden objective, the entry with
  `secret: true` in its medal list. [`slice/medals.mjs`](../slice/medals.mjs) shows it as
  「隐藏目标」 with its `hint` until it is earned once; from then on the map card and the results
  name it. It counts like any other medal.
- **Hull ranks.** Each of the three hulls earns its own experience, one point for every 100 points
  of stage score and half of that for a lost stage, and climbs ten ranks (`SERVICE` in
  [`slice/tuning.mjs`](../slice/tuning.mjs), [`slice/service.mjs`](../slice/service.mjs)). Every
  rank after the first gives one small gain; the tenth stands at +2 armour points, −8% reload and
  +6% speed, and nothing goes past it. The gains multiply with the picked cards and hold in the
  Gauntlet. Rank 1 adds no state, so its simulation, hashes and replays are the plain ones. One
  pass of the campaign in one hull reaches about rank 6. The mission card shows the rank, the
  experience bar and the gains; the results and the game-over panel show what the stage paid.
- **Paints.** Eight paints recolour the player's tank and nothing else: the standard gold, two for
  stars, two for medals, one for hidden objectives, and one each at rank 5 and rank 10 of any hull
  ([`web/arena/paints.mjs`](../web/arena/paints.mjs)). A paint must stand off all ten grounds and
  every enemy hull at least as well as the gold does; `web/arena-paints.test.mjs` measures it, so
  no paint may drift towards the enemy's blue-grey or a stage's ground.
- **Records.** [`web/arena/records.mjs`](../web/arena/records.mjs) keeps
  `3dbattlecity:records:v3`: best score, best time, stars and medals by stage id,
  plus the passed stages, the story's place, the selected loadout, the experience of each hull, the
  chosen paint and the best Gauntlet run. Missing or unreadable records are made from the read-only
  v2 or v1 key. The results and the menu read this record through [`web/stage-flow.mjs`](../web/stage-flow.mjs)
  and [`web/arena/campaign-map.mjs`](../web/arena/campaign-map.mjs).

## Saves

The authoritative wording of the save rules is
[`save-format.md`](save-format.md); [`slice/campaign-snapshot.mjs`](../slice/campaign-snapshot.mjs)
reads the version-1 envelope and [`slice/arena-snapshot.mjs`](../slice/arena-snapshot.mjs)
owns the version-2 arena checkpoint:

- A valid version-1 save has no free-angle arena state. The v2 reader restarts the
  same numbered stage with the saved score and lives, subject to the current lives cap.
- A version-2 save whose stage content changed resumes at the start of that same stage with
  the saved score, lives and loadout, and the Continue label says 「从本关开头」. Malformed
  envelopes and unknown versions are still rejected.

The committed v1 examples are in [`slice/fixtures/v1/`](../slice/fixtures/v1/) and the v2
mid-fight examples in [`slice/fixtures/v2/`](../slice/fixtures/v2/), one per registered
stage; [`slice/arena-fixtures-v2.test.mjs`](../slice/arena-fixtures-v2.test.mjs) hydrates
each to its recorded hash and continues it against the uninterrupted run.
