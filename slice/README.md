# Engine-independent slice

Pure game state for a player, a brick and a shot. No engine, DOM or rendering
imports; the browser bootstrap supplies its own view and input mapping.

## State and stepping

`createSlice(options)` returns the state: `player {x, y, direction, health,
damage, faction, width, depth, active, invincible}`,
`brick {x, y, w, h, removed}`, `shots` (the live shot list), `tanks` (extra
tank targets shots can hit), `bounds`, speeds, `fireRate`, `fireCooldown` and
`counters {shotsFired, bricksRemoved, wallsRemoved, tanksDestroyed}`.

`stepSlice(slice, action, dt)` advances one step. `action.direction` is one of
`up`, `down`, `left`, `right` or `null`; a held direction also sets the facing.
`action.fire` presses fire: while `fireCooldown` is at zero it launches a shot
along the facing from the muzzle (`MUZZLE_OFFSET` 2.4 ahead of the tank centre)
and sets the cooldown to `fireRate` (the Godot 0.5 s cadence); a press inside
the cooldown is lost, matching the Godot `is_action_just_pressed` gate.
`action.fireShot` fires a shot outside the player gate — one object or a list
of `{x, y, direction, source?, faction?, damage?, speed?, lifetime?}`; with a
`source` tank and no coordinates the shot spawns at that tank's muzzle.
`dt` is the elapsed seconds for the step, so a render loop at any frame rate
produces the same outcome for the same input timeline.

Each shot is a point swept against the brick rectangle, the stage cells, live
tanks and the boundary each step, and dies at its `lifetime` (the Godot 5 s)
or on leaving `bounds`. A wall contact returns `wall-hit`; brick and eagle
cells take `shot.damage` per hit (`brick-removed`, `wall-destroyed`,
`game-over`). A tank contact returns `tank-hit`: a shot only hits a tank whose
faction differs from its source faction (`player` shots hit `enemy` tanks and
never their own side), applies the Godot damage, and returns `tank-destroyed`
when the target reaches zero health. The player tank ignores damage while
`invincible` is nonzero (`blocked: true` on the event) — the Godot 1.0 s spawn
protection and the 1.5 s window after each real hit — and a destroyed player
stops driving and firing. Opposing-faction shots annihilate each other
mid-flight (`shots-collided`), matching the Godot bullet-versus-bullet rule. A
lone-`brick` shot contact removes it with `brick-hit`/`brick-removed`, and a
spent shot reports `shot-expired` with its `cause` (`bounds` or `lifetime`).

## Tank targets

`createTankTarget(options)` returns a mutable enemy tank target — ground-plane
`x`/`y`, the Godot tank collision `width`/`depth` (1.8 each), `health`,
`faction` (`"enemy"` by default) and `active`. Push it into `slice.tanks` to
give shots a target; `takeDamage` subtracts `health` and flips `active` at
zero, matching the Godot enemy `take_damage` (no post-hit invincibility). The
player is its own target entry: `slice.player` carries `faction: "player"`,
`health` 3 and `damage` 1 from `scripts/player_tank.gd`.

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
missile radius. In a stage slice the same 3D segment is swept against every
collision-enabled live wall cell and the boundary ring, and the earliest
terrain or target contact wins. Wall reachability comes from the generated
collider heights and passability: brick and steel span the 1.5-unit cell-wall
collider, water only its 0.5-unit surface, the eagle its 2.0-unit collider and
trees stay unreachable because their collision shape is disabled. A terrain
contact emits the stage `wall-hit` record with the firing source, emits
`missile-wall-impact` and removes the flight object immediately. A brick is
removed outright; steel records `missileHits`, survives the first contact and
is removed by the second. Other wall health and the ordinary shot damage rules
are unchanged.

A target hit applies 2 damage, emits `missile-impact` with the final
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
change 3.0 s, aim dot 0.9, steer and collision-shot chance 0.3, and a 2.0 s
destroy explosion. `spawnEnemy(slice,
{variant, x, y, direction, ...})` registers one tank on `slice.enemies`, and
`createSlice({enemies: [...]})` does the same at build time. A spec direction
is a cardinal name or a vector; omitted, the spawn consumes one draw from the
slice's enemy stream — `options.enemySeed` seeds a deterministic mulberry32
stream and `options.rng` overrides it outright. The boss variant lives in
[Boss tanks](#boss-tanks); the wave spawner lives in
[Wave and outcome](#wave-and-outcome).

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

Enemy shots ride the shared `slice.shots` stream as `faction: "enemy"` shots
fired from the muzzle offset — they sweep the stage cells and boundary like
the player's, damage destructible walls by the variant damage (POWER
one-shots a brick), hit the player through `tank-hit` with the invincibility
block applied, annihilate player shots in flight through `shots-collided`,
and pass through enemy tanks under the same-faction rule.
`enemy.takeDamage(amount)` owns per-hit health; a zeroed tank is reaped the
same step into `enemy-destroyed` plus an `enemy-explosion` effect that emits
`enemy-cleanup` after 2.0 s. `counters` gains `enemiesSpawned`,
`enemyShotsFired` and `enemiesDestroyed`.

## Specialist enemies

`SPECIAL_ATTACKS` names three opt-in variants — `mortar`, `rail` and
`bulwark` — registered in `ENEMY_VARIANTS` beside the ordinary four. They
spawn only by explicit ID (`spawnEnemy(slice, {variant: "mortar", ...})` or a
`createSlice({enemies: [...]})` spec): the wave variant draw stays limited to
the four regulars plus the boss chance, so they never appear until a roster
activates them. Each replaces the aimed-shot think with a telegraphed
pattern; on `slice.enemies` it rides the same spawn, move, freeze, sweep and
reap paths as any enemy.

An in-flight pattern lives on the enemy as serializable state:
`enemy.attack = { kind, stage, remaining, duration, aim, direction }` —
`stage` is `"aim"` (the visible windup) then `"recover"` (the committed
cooldown), `aim` holds the mortar's captured tile `{column, row, x, y}` (a
point `{x, y}` off-stage) and `direction` the rail lane or bulwark facing
locked at decision time. While `attack` is set the enemy stops moving,
thinking and turning; the freeze gate suspends the clock like any enemy
clock, and reaping a dead owner emits `special-windup-cancelled` with cause
`"enemy-destroyed"`. Losing the player mid-windup cancels with
`"player-inactive"`; a live target is required to start one.

Only one hostile special pattern exists arena-wide at a time: a pending
boss `missileWarning`, a flying enemy-faction missile or one `"aim"`-stage
attack occupies the shared slot. Specialists decide in `slice.enemies` order
at their think tick and simply do not start while the slot is taken — a
deferred attack is never queued, so the aim it finally captures reflects the
live state at its own start, not the moment it first wanted to fire.

- `mortar` (2 HP): marks the player's current tile for 1.4 s
  (`special-windup-started` with the captured `aim`), then the arc lands one
  `mortar-impact` on that tile for 1 player damage — the mark never follows
  the player, the arc clears cover, the lob can only hurt the player (never
  walls or the eagle), and a sidestep off the marked tile dodges it. The
  event reports `hit`, `damage`, `blocked` and `targetHealth`; a lethal lob
  runs the same `resolvePlayerDestroyed` books as a shot death. Recover
  2.0 s.
- `rail` (2 HP): requires the player inside a cardinal lane (perpendicular
  offset within `laneHalf` = the tank half-extent); it locks the nearer lane
  and holds the guide for 1.2 s, then fires one straight ordinary shell
  along the locked direction (`enemy-shot-fired` with `special: "rail"`) at
  the shared shell speed — walls, boundary and cover rules apply, so
  crossing the line or standing behind brick dodges it. A player outside
  every lane is never acquired. Recover 2.0 s.
- `bulwark` (3 HP): locks its facing onto the player for 1.2 s, fires a
  normal straight shot (`special: "bulwark"`) and stays committed for 1.5 s
  after — it only reorients outside the commitment, so a player can circle
  it freely. Its front plate glances ordinary rounds (`tank-hit` with
  `blocked: true`, `glanced: true`, `damage: 0`) when the shot direction
  opposes the facing by more than `glanceDot` (-0.5); flanks and the rear
  take normal damage, and rounds with `damage > 1` deal their marked damage
  straight through. Blast damage (missiles, bomber blasts) rides the
  existing `takeDamage` path and ignores the plate.

## Boss tanks

`ENEMY_VARIANTS.boss` carries the `tank_generator.gd` BOSS meta — speed 2.25,
health 4, damage 2, fire rate 1.0 — and `BOSS_AI` the `boss_tank.gd` clocks
plus the #54 missile profile: think interval 1.0 s, direction change 4.0 s,
aim dot 0.8, steer chance 0.5, the shared 0.3 collision-shot chance, a 2.0 s
destroy explosion, an 8.0 s launch-to-launch missile cooldown, a two-shot
missile gate, a 1.0 s windup, missile speed 7, damage 1, lifetime 4 s, a 0.75 s
guidance window at 45°/s and a 1.1 launch altitude (the `MissileLaunchPoint`
marker height: turret 0.6 + marker 0.5). A boss is a regular enemy on every
shared path — spawn with `spawnEnemy(slice, {variant: "boss", ...})` or
`createSlice({enemies: [...]})`; it also carries `shotCount` and
`missileCooldown`.

Each think the boss fires like a regular enemy under its own aim/steer odds;
every shot (aimed or collision) increments `shotCount`, matching the
overridden `shoot()`. When `shotCount >= 2` and the missile cooldown has
cleared, the same think opens a windup instead of launching outright:
`slice.missileWarning` records `{enemy, remaining, duration}` and a single
`missile-warning-started` event fires. Only one pending warning or flying
hostile missile exists arena-wide; a think re-checks eligibility once the
previous missile ends, subject to the firing boss's 8.0 s launch-to-launch
cooldown, which is armed at launch, ticks after movement and pauses while
frozen. The windup itself counts active simulation time only — it suspends
while the firing boss is frozen and cancels (`missile-warning-cancelled`
with the cause) when the boss dies or the player goes inactive, and no
windup starts while the player is inactive.

A completed windup launches the missile aimed at the player's current centre
at tank height from the 1.1 launcher point and emits `missile-launched` with
the boss's id. The flight rides the shared sweep path in `homing` phase from
birth: speed 7, damage 1, lifetime 4 s, and for the first 0.75 s it corrects
toward the target capped at 45°/s, then holds its last heading; losing the
target loses guidance permanently. Terrain, target, ground and expiry
handling are the shared rules, so intact steel still intercepts it. A missile
impact on a still-invincible player explodes without damage (`blocked: true`,
damage 0), matching `is_invincible` in `take_damage`.

A boss's defeat adds `boss-destroyed` after `enemy-destroyed`, drops one
bonus box at the exact death position and counts `bossesDestroyed`. The drop
rolls a uniform type from `BONUS_TYPES` (one draw of the enemy stream, the
Godot `randi() % 6`) — matching `_spawn_bonus`: a 15 s box the player alone
collects by contact (tank half-extent + box half 0.6 = 1.5 reach), emitting
`bonus-collected` with its type; uncollected boxes emit `bonus-expired` at
lifetime end. `counters` gains `bonusesSpawned`, `bonusesCollected` and
`bonusesExpired`. Collection dispatches into the pickup effects below (#26
and #4). Colour cycling and damage visuals are rendering and are not ported.

Each live box also carries its generated `bonus.gd` visual state for
renderers: `age`, `spin` (the 1.0 rad/s turntable), `bob` (the ±0.3 sine at
2.0 rad/s) and `visible` (solid while `lifetime >= 5`, then the recorded
blink until expiry). `BONUS_PRESENTATION` holds the traced box size, silver
material, glow light and animation constants, and `BONUS_VISUALS` gives each
type its symbol name and color (gold/blue/red/cyan/green/purple plus the
amber `stacked-shells` and teal `battlement` icons), matching
`_get_bonus_color`.

### Boss duels

`BOSS_DUELS` names the three encounter-ID'd bosses from
[`encounters.mjs`](encounters.mjs) — `guard` (Bridge Guard, 64 HP, roster
final at stage 4), `marshal` (Missile Marshal, 60 HP, stage 7) and `crown`
(Citadel Crown, 78 HP, stage 10). Spawning
`spawnEnemy(slice, {variant: "boss", encounter: "guard"})` — or the matching
`createSlice({enemies: [...]})` spec — validates the ID, attaches
`enemy.encounter` and `enemy.duel = {encounter, phase, pendingPhase, cycle}`,
and defaults `health`/`maxHealth` to the duel's authored HP unless
`options.health` overrides it. Any other variant rejects `encounter`. A duel
boss keeps the shared reap, score and bonus-drop path and adds the encounter to
`boss-destroyed`; its `duel` state and in-flight `attack` serialize through the
campaign snapshot.

In a wave the boss is staged. When no enemy is left alive the wave emits
`boss-incoming` and waits `BOSS_DUEL.incoming` (3.0 s); the boss then appears at
the stage's `bossGate` cell (default: the top-centre enemy spawn) once no tank
covers it, and drives to the nearest open cell two rows into the arena
(`duel.entrance`, `duel-entrance-completed`; a tank in the way ends the drive
where it stands). While entering it takes no damage and starts no attack.

The `recover` commitment is the weak window (`duel-weak-window-opened` /
`duel-weak-window-closed`): damage from any source is doubled, the shell hit
carries `weak: true`, and the first hit of a window lengthens it by 0.5 s.

At zero health the boss enters `duel.finale` (`duel-finale-started`): it stands
still for 1.5 s, enemy shells and any pending missile warning are cleared, and
surviving escorts are removed without score (`duel-escort-removed`). Then the
ordinary `enemy-destroyed`, `boss-destroyed` and score follow, and the stage
completes after its normal delay.

A duel replaces the think/gunfire loop with a commitment cycle: each tick the
boss is not in a commitment, `duel.cycle` picks the next turn from
`spec.phases[duel.phase]`, starts it and emits `duel-commitment-started` (or
`special-windup-started` for the warned kinds). While `enemy.attack` is set
the boss holds position and facing — it rotates only to lock a lane at aim
time and moves only inside a `reposition` commitment — and no default random
gunfire or collision shot can fire. A boss under a duel never thinks, so it
never opens the regular missile think; its `missile` turns replay the same
windup/cooldown/warning-slot/flight rules directly. Losing the player
mid-`"aim"` cancels the windup with `player-inactive`; an in-flight missile
warning cancels the same way, and the missile turn simply retries on its next
cycle. While the player is inactive no new turn is selected.

HP thresholds are one-way and immediate: the step that crosses a threshold
cancels the current commitment, removes every enemy shell, emits
`duel-phase-broken` and starts a `BOSS_DUEL.phaseCue` (1.0 s) `"phase-cue"`
commitment during which the boss takes no damage. The cue ends with
`boss-phase-changed`, the new phase and a reset cycle. Damage that skips
thresholds lands on the latest phase with a single cue. A phase's `escorts`
(ordinary enemies, `escort: true`) then enter through the gate as soon as it is
clear: none for the guard, one `basic` in the marshal's phase two, and one each
in the crown's phases two and three.

- `guard` — `guard-shot`: marks the player's dominant cardinal lane for
  1.2 s (`lane: true` + the locked `direction`), then fires one straight
  shell (`special: "guard-shot"`); recover 1.8 s. At 32 HP `guard-double`
  adds a second shell down the same locked lane 0.35 s later, then recovers
  2.0 s.
- `marshal` — `marshal-shot` is the same 1.2 s warned shell (2 damage) with
  a 2.0 s recovery, alternated with 1.0 s `reposition` moves. At 33 HP the
  cycle becomes shot → reposition → `missile` → reposition: the missile turn
  reuses the #54 windup (1.0 s `missile-warning-started`), the 8.0 s
  launch-to-launch cooldown and the arena warning slot, and counts as
  eligible only when the cooldown has cleared, the player is active and the
  slot is free — an ineligible turn spends a 2.0 s `recover` commitment and
  retries next cycle; a launched missile still recovers 2.0 s.
- `crown` — `rail` is a locked cardinal lane windup (1.2 s) firing the rail
  shell (2 damage) then a 2.0 s recovery. At 52 HP it alternates rail with
  `mortar` (the specialist 1.4 s marked tile, 1 damage). At 26 HP the cycle is
  rail → mortar → missile, each followed by its 2.0 s opening; warning
  durations never shorten.

## Wave and outcome

`createSlice({stage, wave: true})` — or `wave: {...}` with overrides — replays
the `game_manager.gd` wave and outcome rules on top of a stage slice
([waves.md](../docs/reference/waves.md) is the Godot record). The slice gains
`score`, `lives` (3) and `wave {remaining, active, timer, maxActive,
interval, spawns, playerSpawn, respawnTimer, completeTimer}`; the player
starts at the stage's first `player_spawn` marker facing `up` unless its pose
is supplied. Only wave-spawned enemies carry `fromWave` and count in
`wave.active`, matching the manager's `active_enemies` books.

Each step the spawn timer ticks; `timer <= 0` with `remaining > 0` and
`active < 4` runs one attempt and always re-arms 3.0 s: the boss draw
(`rng < 0.15`), the variant draw (`<0.5/0.75/0.9` → basic/fast/power/armor),
then a shuffled pass over the stage `enemy_spawn` markers for the first point
with no tank inside 2.0. A fully blocked attempt emits `enemy-spawn-blocked`
and retries at the next interval; while `active == 4` no attempt runs and the
timer sinks past due, so a freed slot refills on the next frame. A successful
attempt emits `enemy-spawned` and decrements `remaining`.

Reaps add the enemy's score from `STAKES` (`stakes.mjs`, the one table of
score and life values) times the kill-chain multiplier; see
[Stakes](#stakes). A destroyed player emits `player-destroyed` and
drops `lives` by one: `lives > 0` arms a 2.0 s respawn — `player-respawned`
restores the tank at `wave.playerSpawn` with health 3, facing `up`, invincible
1.0 — while `lives <= 0` ends the slice with `game-over` `cause: "lives"`. An
eagle wall still ends it with `cause: "eagle"` and no life loss. The reap that
leaves `remaining <= 0 && active <= 0` arms a 2.0 s timer that emits
`level-complete` and sets `outcome` — after which stepping stops, as with any
outcome. Every wave and outcome event carries the post-update `score`,
`lives`, `remaining` and `active` for the per-event record.

## Stakes

`stakes.mjs` holds `STAKES` and the rules read from it. A reap scores by
authored boss encounter first, then by variant. A kill within 4 s of the
previous one raises the multiplier by one up to 5; a lapse or a damaging hit
on the player resets it, and each change emits `chain-changed`
(`multiplier`, `cause` of `kill`, `timeout` or `hit`).

`level-complete` carries `timeSeconds` (the moment the last enemy was reaped),
`parSeconds` (authored per encounter, 12 s per roster entry by default),
`bonuses {noDeath, underPar, fortress}`, `bonusScore` and `stars`. Under par
is strictly less than par; the fortress is every brick and steel cell around
the Eagle. One star is for clearing, two for losing no life, three for also
beating par. A clear with no life lost adds one life while below 5. The
extra-life pickup adds one while below 9, and a loaded save is capped at 9.

## Pickup effects

`applyBonusEffect(slice, type, events?, at?)` replays
`game_manager._apply_bonus_effect` for the immediate
effects of [`docs/reference/pickup-effects.md`](../docs/reference/pickup-effects.md)
and banks the two chargeable pickups;
`stepBonuses` calls it on every `bonus-collected`. Each applied effect emits
`bonus-effect-applied` with the box `bonusType`, the runtime `effect` and its
`duration`, or `lives` for the instant one.

Timed collections append `slice.activeBonuses` entries like the Godot
`active_bonuses` registry. `invincibility` and `rapid-fire` repeats refill
the single live entry instead of stacking a second timer, so no earlier
collection's clock can cancel the refreshed buff; other types still stack
independent entries. Each step ticks the registry and an expired entry emits
`bonus-effect-expired` with the entry `type`.

- `invincibility` sets `player.invincible` to 6 s; damage is blocked by the
  existing invincibility rule and the flag decays on its own clock, so expiry
  only removes the bookkeeping entry. Re-collecting refreshes the timer to a
  full 6 s. The model blink is rendering and is not ported.
- `rapid-fire` is the 8 s triple fire (a save that still says `eagle-shield`
  is read as `rapid-fire`): it saves the current `fireCooldown`
  on the player and arms `player.rapidFire`. Each `action.fire` press then
  fires the normal shot plus two burst rounds scheduled on
  `slice.pendingBursts` at +0.1 s and +0.2 s, fired from the player's live
  position and facing like `_fire_single_shot`; the press cadence stays
  `fireRate` 0.5 s. A pending burst is cancelled if the flag cleared or the
  tank is gone by its due tick, matching the Godot timer's
  `is_rapid_fire_active` and `is_instance_valid` gates. A repeat collection
  refills the 8 s window. Expiry writes the saved cooldown back and clears
  the flag, so the next press fires one round.
- `freeze-enemies` calls `freezeEnemy` for 4 s on every normal enemy alive
  at collection and 2 s on a boss (`targets` records their ids); frozen
  tanks pause their attack windup and cooldown, enemies spawned afterwards
  are not frozen, in-flight shots continue, and a re-collection restarts a
  frozen tank's own timer. The Godot blue tint is a one-way material change
  and is rendering, not slice state.
- `extra-life` adds one to `slice.lives`, up to 9, when a wave owns the lives count.
- `heavy-shell` refills `slice.heavyShell` to
  `BONUS_EFFECT.heavyShellCount` (3). Each player trigger pull that actually
  fires debits one and stores `player.damage + BONUS_EFFECT.heavyShellBonusDamage`
  on the lead shot's `enemyDamage`, so the bonus reaches enemy tanks only —
  walls see the round's base `damage` and there is no terrain penetration —
  while burst follow-ups never carry it. Blocked pulls never debit and the
  HUD reads the count from `slice.heavyShell`.
- `eagle-ward` sets the single `slice.eagleWard` flag; a repeat reports
  `stacked: true` and cannot raise a second pip. When an `eagle` wall would
  take a lethal hit the ward absorbs it — the wall keeps its health, the
  flag is consumed and `eagle-ward-absorbed` is emitted; the next lethal
  impact resolves normally. It never revives a fallen eagle.
  The same pickup fortifies the base (`slice/fortify.mjs`): the brick cells
  next to the eagle, standing or destroyed, become steel for
  `BONUS_EFFECT.fortifyDuration` (12 s) and then return as brick at full
  health. Each change emits `wall-kind-changed` with `cells`, `kind` and
  `until`. A cell with a tank on it changes only after the tank leaves. A
  repeat collection refills the 12 s, and a save keeps the remaining time in
  `slice.fortify`.

Respawn and stage change follow the trace: a respawned or continued player is
a fresh tank (`rapidFire` cleared, `invincible` back to the 1 s spawn
protection, bursts dead); player death also drops `heavyShell` and the
rapid-fire registry entry while the stage's `eagleWard` survives respawn. A
fresh slice starts with an empty registry, `heavyShell` 0 and `eagleWard`
false, so no timed effect carries into Continue or Restart while stale
entries simply expire on their own clocks.

## Special attacks

`missile-strike` and `air-support` pickups no longer fire on collection: each
banks one use into `slice.abilityCharges` (`{ missileStrike, airSupport }`,
the one authoritative pair in simulation state, starting at 0 and capped at
`ABILITY.maxCharges` = 2 per ability). The collection is normal at capacity —
the box is consumed and the applied record reports `full: true`. Both
`bonus-collected` and `bonus-effect-applied` (`effect: "ability-charge"`)
carry the `ability`, the resulting `count` and `full`, so every control
surface can render the bank.

`action.missileStrike` / `action.airSupport` are spend requests: granted only
during active play with a live player and a positive count, Strike also
needing a live enemy and no strike sequence in progress, Support needing no
active friendly bomber pass. A granted request subtracts exactly one charge
and starts the attack below; a denied request emits `ability-request-denied`
with `ability`, `count` and `reason` (`no-player`, `empty`, `busy`,
`no-target`) and is consumed on the spot — nothing is deferred and no charge
is lost. The two abilities stay independent. `abilityStatus(slice, ability)`
and `abilityStatuses(slice)` report `count`, `usable` and `reason`; the
campaign copies them into `state.abilities` for the keyboard and touch
controls, and snapshot owners serialize the two integers with the slice.
Charges survive respawn, pause and Continue; New Game, a fresh stage pick and
game-over Retry start empty.

- `missile-strike` activation starts `slice.missileStrike` through
  `startMissileStrike`: the first missile
  launches immediately from the player position at altitude 1.5, then one
  launch every 2.0 s until `MISSILE_STRIKE.count` (10) are out, each homing
  on a random live enemy with damage 2 — matching `_apply_missile_strike`
  and `_fire_homing_missile`. With no live enemy (or no active player) the
  sequence stays active and stalls, launching on the next 2.0 s tick once a
  target exists; a trigger while running is consumed without restarting
  (`missile_strike_active`). Each launch emits `missile-launched` with
  `strike: true` plus its `strikeLaunched`/`strikeMax` progress;
  `missile-strike-complete` ends the sequence. `action.missileStrike` is
  also how the browser binds its M key.
- `air-support` spends call `callAirSupport` (`action.airSupport`), pushing a
  `slice.bomberPasses` entry that flies a `bomber-pass.mjs` pass over the
  playfield `slice.bounds`. Godot's `_get_map_bounds` reads the `walls`
  group — which no node joins, so the pass always falls back to a ±20 extent
  on a 26×26 map; the slice ports the intended playfield extent instead
  (`pickup-effects.md` line 128). `air-support-called` carries the entry
  id, side and start pose; every pass event rides out tagged `pass: id`, and
  `air-support-complete` fires on full despawn. Bombs damage every live tank
  inside the 3.0 blast, friendly fire included as traced: the player adapter
  honors `invincible` and arms the 1.5 s post-hit window on a real hit, and
  a downed wave player runs the same `resolvePlayerDestroyed` books as a
  shot death. `counters` gains `missileStrikes` and `airSupportCalled`.

## Stage layouts

`stage-layouts.mjs` carries the ten hand-authored campaign stages. The grid,
element enum and tile rules stay compatible with the retired Godot baseline
(`6851309373bef27f97ce7b3b9e4a8c2073305904`). `STAGES` names each level, its
name, `landmark`, `tacticalIdea`, source table, the 13x13 grid in
`cells[row][column]`, the eagle `base`, every `spawns` marker and, where the
stage declares them, its `bossGate` and `clearings`; `GRID` gives the columns,
rows, cell size, origin and the playable `bounds`; `ELEMENTS` is the element
enum. `cellCenter(column, row)` returns a cell centre and
`elementAt(stage, column, row)` the element there, or `null` outside the grid.
Cell values are element names, so the sheets stay independent of any engine or
renderer.

## Encounters

`encounters.mjs` carries the authored ten-stage encounter tables from issue
#59 and the redesign: `ENCOUNTERS` names each level's ordered `roster` of unit
ids (`UNITS`: basic, fast, power, armor, mortar, rail, bulwark; `BOSSES`:
guard, marshal, crown — each boss one final roster slot that enters alone), its
`maxActive` cap, `spawnInterval` seconds between successful admissions,
`raidCap`, authored `par` time, content `revision`, and its `carriers` —
one-based spawn ordinals that carry exactly one `PICKUPS` id until destroyed.
The campaign passes `encounter: level`; `game-slice.mjs` reads the roster,
intents, caps, par and revision from these tables.

## Bomber pass

`bomber-pass.mjs` reproduces `scripts/bomber.gd` and `scripts/bomb.gd` from a
supplied map extent (`{minX, maxX, minZ, maxZ}`, `{min_x, max_x, min_z, max_z}`,
or `{x, y, w, h}`) and target list, with no engine or DOM imports.
`createBomberPass(options)` initializes a pass from one of four sides (or a
custom start pose), `stepBomberPass(pass, dt, targets)` advances bomber flight,
0.2 s drop cadence, 2.0 s drifting bomb falls, 3.0-radius damage-2 blasts and
1.0 s explosion cleanup, and `isBomberPassComplete(pass)` reports full despawn.

## Campaign

`campaign.mjs` owns the campaign flow that `docs/reference/campaign.md`
records: it holds the current `createScreenState` (menu, level-select,
playing, paused, game-over, level-complete), the live stage `slice`
(`createSlice({stage: level, wave: {score, lives, encounter: level}, abilityCharges})`
— `null` on the menus, where the Godot build clears the world) and the
`maxEnemies` count for the completion statistics.

`campaign.action({type, level?})` applies the recorded transitions: `start`
always enters level 1; `select-level` enters the picked stage; both reset
score 0 / lives 3; `pause` toggles playing/paused and — on the game-over
screen — retries the stage; `retry` is the same game-over action: the stage
restarts with the score and ability charges it was entered with and 3 lives; `menu` clears the world back to the menu; `continue` on level-complete
advances `level + 1` with the run's score and lives carried into the new
slice, and exits to the menu on stage ten. `quit` is unhandled (a browser
cannot quit).

`campaign.step(action, dt)` steps the slice only while the screen is
`playing` (a pause freezes the world like the Godot paused tree) and folds
the result back into the screen state: `score`, `lives` and `enemies`
(`wave.remaining + wave.active`, the Godot `enemy_count + active_enemies`
label) refresh each step, a pending `wave.respawnTimer` surfaces as the
`countdown` line (`重生中` plus the remaining seconds, distinct from the
game-over panel), `game-over` picks its message from `cause`
(`"eagle"` / `"lives"`, lives untouched on the eagle loss) and
`level-complete` fills the statistics — live score, `maxEnemies - remaining`
destroyed, the real stage time, the score earned in this stage, stars and
bonuses.
`campaign.state` is replaced only when one of those values changes, so a
renderer can diff by identity.

### Snapshots

`captureCampaignSnapshot(campaign)` (also `campaign.capture()`) returns a
detached, JSON-serializable v1 snapshot (`SNAPSHOT_VERSION = 1`) for `playing`,
`paused` and non-final `level-complete` checkpoints. `restoreCampaignSnapshot(snapshot, options)`
(and in-place `campaign.restore(snapshot)`) validates version, shape, stage
layout, cell keys, numeric domains and entity links before rebuilding the live
stage wall `Map`, entity damage handlers, missile/shot links, seeded RNG state
and shared bomber-pass RNG bindings. Rejected restores throw `SnapshotError`
without mutating the current campaign. Opaque custom test RNGs continue working
for normal stepping and throw `SnapshotError("unsupported-rng")` on capture.

## Free-angle kinematics

The arena build of `docs/free-angle-blueprint.md` moves tanks through three
modules beside v9. `tuning.mjs` is the one tuning table: `SIM.dt` (1/60 s),
the tank radius, the drive rules, the `vanguard` and `heavy` hulls, grip by
surface, slope factors, the tier height and the collision settings.
`geom.mjs` turns unit vectors by a capped step (`stepRotation`,
`turnToward`), finds circle contacts against circles, capsules and convex
polygons (`prepareShape`, `circleContact`), tests points against shapes and
buckets shapes in a uniform hash (`createSpatialHash`, `queryCircle`).

`kinematics.mjs` reads the compiled-arena shape of the blueprint's appendix.
`createWorld(arena)` prepares the solids, their hash and the ramps;
`createTank(world, spec)` places a tank; `stepTanks(world, tanks, actions)`
advances every tank by one fixed step: drive (`driveTank`: turn, back-step,
throttle, slope, grip, turret, and the carry of a turning turntable,
`carryTank`, which turns the position and the hull heading about the hub and
leaves the turret's aim), then twice a tank-pair pass
(`separateTanks`) and a static pass for every tank (`resolveStatic`), then
tier and height (`updateTier`). Tanks are processed by `id`, solids by
index. A tank that is still inside a solid after the last static pass
returns to its pose at the start of the step; `stepTanks` returns how many
did. `slewTurret`, `rampAt`, `tierAt`, `heightAt`, `surfaceAt` and
`staticPenetration` are exported for the later subsystems and the tests.

## Free-angle navigation

`nav.mjs` plans over the 1 m navigation grid of a compiled arena
(`compileArena(spec).nav`); tanks still move in continuous space.
`createPlanner(arena)` copies the grid, so the compiled arena is never
mutated, and holds the world `revision` (0 at creation). A route moves
between the four neighbours of a cell, joins two tiers only where one of the
cells is a ramp cell (`navLinked`), and enters only cells a tank centre can
stand in, or with `breach: true` also cells that masonry alone blocks
(`navPassable`). A step between neighbours costs the mean of their two
`cost` values.

- `buildField(planner, at, { radius, breach })` is a Dijkstra with a binary
  heap from every passable cell within `radius` of `at` (or the nearest one).
  `fieldFor(planner, key, at, step, options)` caches one field per key and
  rebuilds it when the revision, the goal cell or the options change, at most
  one rebuild per `NAV.fieldInterval` (6) steps across all keys; a key with no
  field yet is built at once. `fieldNext(planner, field, cell)` is the
  discrete next cell; `fieldDirection(planner, field, x, y, out)` writes a
  unit vector from the bilinear gradient of the field's distance, falling
  back to the discrete step where that vector would enter a cell off the
  field within one cell, and returns `false` at the goal.
- `findPath(planner, from, to, { breach })` is an A* with a Manhattan
  heuristic, returning `{ revision, target, breach, cost, cells, points }`
  with `points` string-pulled through passable cells only;
  `pathStale(planner, path, to)` tells when to plan again.
- `lineOfSight(planner, ax, ay, atier, bx, by, btier)` and `lineOfFire`
  apply the tier rule of the blueprint's §3.2: water never blocks, a cliff
  blocks unless one end stands on its upper tier, low cover blocks unless one
  end stands higher, and concealment blocks sight only. Both are symmetric.
  `arena/rules.mjs` uses the same `lineCost` and `navLinked`.
- `setSolidsActive(planner, ids, on)` switches solids (a masonry chunk, a
  prop collider) off or on, re-rasterises the cells around them through
  `rasterizeNav` and bumps the revision; `refreshNav(planner, rect)` does the
  same for any rectangle.

Ties are broken by cell index, so the same arena and calls give the same
fields and paths.

## Free-angle ballistics

`ballistics.mjs` carries shells over a compiled arena (blueprint §2.5, §2.6).
`createBallistics(arena, world)` classifies every solid once; a shell state is
`createShellState()` = `{ shells, nextShellId }`, plain data.

- `armTank(tank, unit)` sets `unit`, `armor`, `gun`, `sp` and `spMax` from the
  `UNITS` row of `tuning.mjs`. `fireShell(state, tank, events, options)` fires
  the tank's `GUNS` entry along its turret from its centre, at its height, with
  `originTier` its tier; options override position, heading, speed or damage.
- `stepShells(ctx, state, tanks, events, { at, active })` runs one fixed step.
  Opposing shells whose swept circles meet before either touches anything else
  cancel (`shots-collided`). Every other shell is swept as a segment with
  `SHELL.radius` against oriented `TANK.hitbox` boxes (never its owner or its
  own faction), the hashed solids and the outline, in up to `SHELL.legs` legs.
  `active(id)` switches a solid off (a fallen chunk).
- A tank contact reads the zone from the incoming heading in the hull frame:
  front within `ARMOUR.frontArc` of the bow (a unit's `frontArc` overrides
  it), rear within `ARMOUR.rearArc` of the stern, else side
  (`armourZone`). Damage is the shell's damage times the class multiplier;
  a zero multiplier bounces the shell off the face while it has `bounces`
  left, keeping `SHELL.keep` of its speed (`shell-ricochet`).
- Steel and rock bounce a shell arriving more than `SHELL.ricochetAngle` off
  the normal; masonry stops it and reports its `chunk`; the first timber is
  pierced; water never stops a shell; props report their `prop`.
- A shell keeps a flight height `h`: it rises with the ground under it (a
  ramp) and never sinks, so it carries on over lower ground. A cliff stops it
  when the ground past the face is more than half a tier above `h`; low cover
  stops it unless its `originTier` is above the cover's tier; it hits a tank
  standing less than half a tier above it.
- `splash(ctx, tanks, x, y, blast, damage, events, options)` gives the full
  damage within `SPLASH.innerShare` of the blast radius and `SPLASH.outer` of
  it beyond, times the target's side multiplier, unless one ray from the
  centre to the tank's centre meets a full-height solid (`splashBlocked`);
  `splashShare` is the same rule for any other target.

Nothing here draws a random number, so the same calls give the same events.

## Free-angle enemy AI and fire control

The enemy brain is in `ai/` and the aim is in `fire-control.mjs` (blueprint §2.7, §2.8).
They read tanks, the planner of `nav.mjs` and a seeded `rng`. They return `move` and
`aim` intents that A1's `stepTanks` drives. Every number is in `FIRE`, `PERCEPTION`,
`STEERING`, `STALL`, `ROLES` and `TOKENS` of `tuning.mjs`. Each `UNITS` row also names
its `hull` (drive rates in `HULLS`) and its `roles`. The `sapper` is the eighth enemy unit.

- **Fire control** (`fire-control.mjs`)
  - `intercept` solves the lead with one square root and caps it at `FIRE.leadCap` s.
  - `selectTarget` scores each candidate by distance, angle off the bow and turret travel.
    Inside `FIRE.manualMemory` s of manual aim, the angle is measured off the manual aim
    instead. The current target keeps a `FIRE.lockBonus` lead.
  - Under smart aim, `stepFireControl` slews to the intercept. Held fire waits until the
    barrel is within `FIRE.holdCone`°. Manual aim snaps to the intercept only when assist
    is set and the target lies within `FIRE.assistCone`°. A shot always leaves along the
    barrel.
  - `stepEnemyGun` fires only when the gun is ready, reloaded and aligned. Even then it
    first emits a `barrel-glint` event and fires `FIRE.glint` s later. The glint cancels if
    the order drops `fire`. `web/audio.mjs` lists `barrel-glint` as a silent event.
- **Perception** (`ai/perception.mjs`)
  - Sight is range plus line of sight across tiers.
  - Each new sighting draws a sight delay from `FIRE.sightDelay`. `sightReady` stays false
    until that delay has run.
  - The last known position is kept for `PERCEPTION.memory` s.
- **Steering** (`ai/steering.mjs`)
  - `navigate` follows a shared nav field, or a private path replanned every
    `STEERING.replan` s.
  - It adds separation from other tanks and three feelers against solids. That deflection
    stays sideways to the route and is capped, so it never turns the route around.
  - It brakes when another tank is ahead.
  - The stall ladder (`trackStall`), measured from the progress anchor:
    1. After `STALL.window` s without `STALL.progress` m of progress, it replans around the
       blocked cells.
    2. `STALL.escalate` s later, it reverses and turns for `STALL.reverse` s.
  - Each rung emits `enemy-stalled { id, x, y, level }`, which only the harness reads.
- **Roles** (`ai/roles.mjs`)
  - The eight roles are `assault`, `hunter`, `flanker`, `sniper`, `artillery`, `bulwark`,
    `sapper` and `runner` (a hunt target making for its gate). `thinkSquad` turns each role into `{ move, fire, special }`, and
    `fireSquad` runs the guns.
  - Attack tokens: at most `TOKENS.cap` enemies shoot at the player at once, or
    `TOKENS.lateCap` from stage `TOKENS.lateLevel`. A token is held for `TOKENS.hold` s,
    then cools down for `TOKENS.cooldown` s.
  - One special wind-up runs at a time.
  - At most `ROLES.flanker.paths` flankers take a flank path at once.
  - A Sapper shoots a barrel whose blast holds the player. Failing that, it shoots the
    masonry chunk between itself and the player.

`sim-harness.mjs` adds the free-angle bots and the sweep:

- `runArenaRound` plays one seed on the proving ground with `idle`, `defender` or `hunter`.
- `runArenaSweep` and `formatArenaSweep` print one table per run:

```sh
node slice/arena-sweep.mjs [--seeds 200] [--enemies 6] [--seconds 60] [--bots idle,defender,hunter]
```

An overlap counts only past `ARENA_SIM.overlapSlack` (0.1 m). That is one step of travel at
the scout's top speed. Within it, contacts are left over from A1's soft separation of enemy
pairs.

## Free-angle specials and support weapons

`special-attacks.mjs` carries v9's mortar and rail patterns into arena space.
`SPECIALS` in `tuning.mjs` holds their aim and recovery times, damage, mortar
blast and minimum range, and rail range. `startSpecialAttack(tanks, attacker,
kind, target, events)` captures the exact world point (mortar) or the exact
unit vector to it (rail); `stepSpecialAttacks(ctx, tanks, events)` advances
aim, impact and recovery by the fixed step. A mortar refuses a start inside
its minimum range and resolves through `splash`. A rail is a zero-radius ray
at any heading: it telegraphs with `special-windup-started`, fires with the
existing shot event marked `special: "rail"` and `beam: true`, pierces masonry
and timber, obeys the shell low-cover and cliff rules, and stops at the first
other full-height solid or opposing tank. `specialSlotBusy` is the one hostile
aiming-pattern/enemy-missile slot.

`missiles.mjs` owns the v9 homing projectile extraction. `game-slice.mjs`
re-exports `HOMING_MISSILE`, `createMissileTarget` and `launchHomingMissile`
and supplies only its stage/contact target adapters, so v9 replays keep their
meaning. For an arena, `createMissileState`, `createArenaMissileContext`,
`stepArenaMissiles` and `stepMissileEffects` are the seam. The missile sweeps
its ground-plane segment against full-height solids and the outline only; low
cover, water and tier cliffs never stop it. Targets use the oriented tank
hitbox at their ground height, damage through `tank-hit` with `cause:
"missile"`, and keep the v9 missile impact, wall-impact, ground-impact,
expiry, explosion and cleanup events.

`bomber-pass.mjs` keeps the v9 pass and adds authored approaches. `approach`
is a ground-plane polyline of at least two `[x, y]` or `{x, y}` points (the
bomber's z is the arena's y); the aircraft follows each segment at its speed
and continues on the final heading after the authored end.
`createArenaBomberPass` uses the arena polygon as its bombing region and its
bounding box only for despawn. `stepArenaBomberPass` resolves bomb blasts
through `splash`, including the full-height solid block.

## Free-angle pickups

`pickups.mjs` implements pickup drops and effects independently of enemy AI
and player fire control. The canonical types are `shield`, `rapid-fire`,
`freeze`, `extra-life`, `heavy-shell`, `beacon-ward`, `repair` and the unified
`support-charge`; v9's `invincibility`, `freeze-enemies`, `eagle-ward`,
`missile-strike` and `air-support` names are aliases. `spawnPickup` creates a
plain `{ id, type, x, y, lifetime }`; `stepPickups` expires it or collects it
when the pickup circle and the tank radius circle overlap, using the existing
`bonus-spawned`, `bonus-collected` and `bonus-expired` events.

`applyPickupEffect` owns the effect state: shield and rapid fire are timed
flags expired by `stepPickupEffects`; freeze writes `frozen`/`frozenTimer` on
the supplied enemies (bosses for half the duration); extra life uses the
campaign cap; repair restores `PICKUP.repair` SP up to `spMax`; heavy shell
sets three charges; beacon ward arms one absorption through `absorbBeaconHit`;
support charges share one capped pool. `firePickupShell` consumes a heavy
charge and fires through `ballistics.fireShell` with `pierceFront`, so a front
hit uses the target's side multiplier for that shell.

## Free-angle stage: objectives, director and orchestrator

`arena-slice.mjs` runs one arena stage (blueprint §2.9, §2.10). It stands beside
`game-slice.mjs`, which v9 keeps shipping until the cutover. A stage is plain data:
`{ id, name, arena, level, par, phases }`. A phase is `{ objective, cap?, beats }`, and a
beat is `{ id, gates, trigger, units }`. The trigger is one of `{ at: s }` (time since the
phase began), `{ left: n }` (live units plus the queue at or below `n`) or
`{ progress: share }` (the objective's progress). A unit entry is
`{ unit, role?, carrier?, mark? }`. `arenas/proving-stage.mjs` is the scripted test stage:
Defend, then Hunt, 15 units.

- `createArenaSlice(stage, { seed, lives, score })` returns `{ stage, ctx, state, events }`.
  `state` is plain data. `ctx` is rebuilt from the stage alone.
- `stepArenaSlice(sim, action)` quantises the action (`normalizeAction`), then runs one
  fixed step in the order of §2.10. It returns the step's events.
- While a supply offer is open, only the pick runs, and no time passes.
- `arenaView(sim)` is the state the view reads.

**Objectives** (`objectives.mjs`)

- **Defend.** `createBeacon` makes the beacon a static target with `OBJECTIVES.beacon.sp`
  SP and the `structure` armour class. Enemy shells, mortar splash and rail beams reach it
  through the normal damage path. Props do not.
- Each step, `warnBeacon` looks `OBJECTIVES.warning.lead` s ahead along every enemy shell
  and checks every aimed wind-up. It emits v9's `eagle-threatened` once per new threat, and
  the event names those `shells` and `enemies`. `hitWarned` checks that a hit was named
  first.
- The phase is won when the director has spent its beats and the field is empty. It is
  lost when the beacon's SP reach 0.
- A `beacon-ward` pickup absorbs the next hit on the beacon (`eagle-ward-absorbed`).
- **Hunt.** The beat entry with `mark: true` is the target. Destroying it wins the phase.
  With `escape: { gate, after }`, the target switches to the `runner` role `after` s after
  it spawns (`target-escaping`). Reaching its gate loses the phase.
- Assault units shoot the beacon when they have a line of fire to it. Within
  `ROLES.assault.breach` m they shoot the masonry chunk that blocks it.

**Director** (`ai/director.mjs`)

- The director replaces the wave timer and keeps the pacing of #136.
- A phase's cap is its `cap`, else `DIRECTOR.caps` by phase index (3, 5, 6).
- One unit spawns every `DIRECTOR.interval` s while the field is below the cap.
- An empty field spawns at once. If no unit is queued, the next beat fires at once.
- A blocked gate emits `enemy-spawn-blocked` and retries on the next step.
- `validateStage` checks the roster (`DIRECTOR.roster`, 15–22), the gates, the roles, the
  hunt mark and the supply marker.

**Lives and phases**

- Lives, the respawn delay, the spawn shield and the game-over rule are v9's
  (`STAGE`, `STAKES`).
- Between phases, `landSupply` drops a supply crate. The next phase begins at the pick, or
  after `DIRECTOR.intermission` s while no offer is open.
- The last phase won ends with v9's `level-complete` and its stars. A lost objective or
  the last life ends with `game-over`, whose `cause` is `beacon`, `escaped` or `lives`.
- The support button spends a support charge on a missile strike (`SUPPORT`).

### Version-2 snapshot and replay

`arena-snapshot.mjs` writes a version-2 snapshot for an arena stage. `campaign-snapshot.mjs`
keeps writing version 1 for v9.

- `captureArenaSnapshot(sim)` stores:
  - `{ version: 2, kind: "arena", stage, arena: { name, revision }, revision, score, lives, seed }`;
  - the state graph: heading vectors, chunk ids, Maps, Sets, shared references and
    non-finite numbers;
  - the planner's revision and the recipe of each flow field.
- The compiled arena, the nav grid, the spatial hash and every flow field that matches the
  current nav are rebuilt on hydrate. Only a field older than the nav is stored.
- `hydrateArenaSnapshot` rebuilds `ctx` and replays the world props onto it.
- A stage whose revision changed restarts at its start with the saved score and lives
  (`stageStart: true`).
- `readSnapshot` reads both versions. `hydrateCampaignSnapshot` still refuses version 2.
- `arenaHash(sim)` hashes the same encoding.
- `replay.mjs` adds `recordArenaRun`, `replayArena` and `packActions` on the quantised
  action stream: `{ kind: "arena-replay", stage, revision, seed, steps, actions, hash }`.

### Bot table

`sim-harness.mjs` adds `createStageBot`, `runArenaStage`, `runArenaSeedSet` and
`runArenaStageSweep`:

```sh
node slice/arena-table.mjs [--stage N|citadel-proving|siege-proving] [--seeds 50] [--seconds 300] [--bots idle,defender,hunter]
node slice/arena-table.mjs --stage N --sweep [--seeds 200] [--seconds 60]
```

`--stage` takes a stage number or id of `arenas/registry.mjs`; without it the table runs
the proving stage. The registry maps each stage number to its encounter, title and hour; a
stage is added by one line, and the page, this table, `arena-sweep.mjs --arena N` and
`ARENA_STAGES` of `arena-snapshot.mjs` read it.

The first command prints the 50-seed table with a digest of every run's state hash. The
second command runs the B3 sweep criteria while the director spawns and enemies die. The
player is invincible in that sweep.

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
rates. It verifies every cell, layout digest, dimension, base and spawn coordinate of
each stage against the frozen reference tables.
