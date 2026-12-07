import test from "node:test";
import assert from "node:assert/strict";
import {
  BONUS_TYPES,
  BOSS_AI,
  BOSS_DUEL,
  BOSS_DUELS,
  DUEL_ATTACKS,
  createSlice,
  freezeEnemy,
  spawnEnemy,
  stepSlice,
} from "./game-slice.mjs";
import { BOSSES } from "./encounters.mjs";
import { GRID } from "./stage-layouts.mjs";
import { createCampaign } from "./campaign.mjs";
import { ACTIONS } from "./screens.mjs";

const EPS = 1e-6;
const FRAMES = [1 / 30, 1 / 60];

function rngQueue(values, fallback = 0.99) {
  let index = 0;
  return () => (index < values.length ? values[index++] : fallback);
}

function run(slice, seconds, dt, action = {}) {
  const events = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) events.push(...stepSlice(slice, action, dt));
  return events;
}

function runUntil(slice, dt, predicate, maxSeconds = 30) {
  const events = [];
  const steps = Math.round(maxSeconds / dt);
  for (let i = 0; i < steps && !predicate(slice, events); i += 1) {
    events.push(...stepSlice(slice, {}, dt));
  }
  return events;
}

function duelBoss(encounter, spec = {}) {
  return { variant: "boss", encounter, x: 0, y: 0, direction: "up", ...spec };
}

function commitments(events) {
  return events.filter(
    (event) => event.type === "special-windup-started" || event.type === "duel-commitment-started",
  );
}

function stageWith(entries) {
  const cells = Array.from({ length: GRID.rows }, () => Array(GRID.columns).fill("empty"));
  for (const [column, row, element] of entries) cells[row][column] = element;
  return { level: 99, table: "DUEL_TEST_MAP", cells };
}

test("the duel tables carry the three authored encounters", () => {
  assert.equal(BOSS_DUELS.guard.health, 64);
  assert.deepEqual([...BOSS_DUELS.guard.thresholds], [32]);
  assert.deepEqual(BOSS_DUELS.guard.phases.map((phase) => [...phase]), [["guard-shot"], ["guard-double"]]);
  assert.equal(BOSS_DUELS.marshal.health, 72);
  assert.deepEqual([...BOSS_DUELS.marshal.thresholds], [40]);
  assert.deepEqual(BOSS_DUELS.marshal.phases.map((phase) => [...phase]), [
    ["marshal-shot", "reposition"],
    ["marshal-shot", "reposition", "missile", "reposition"],
  ]);
  assert.equal(BOSS_DUELS.crown.health, 90);
  assert.deepEqual([...BOSS_DUELS.crown.thresholds], [60, 30]);
  assert.deepEqual(BOSS_DUELS.crown.phases.map((phase) => [...phase]), [
    ["rail"],
    ["rail", "mortar"],
    ["rail", "mortar", "missile"],
  ]);
  assert.equal(DUEL_ATTACKS["guard-shot"].aim, 1.2);
  assert.deepEqual([...DUEL_ATTACKS["guard-shot"].shots], [0]);
  assert.equal(DUEL_ATTACKS["guard-shot"].recover, 1.8);
  assert.deepEqual([...DUEL_ATTACKS["guard-double"].shots], [0, 0.35]);
  assert.equal(DUEL_ATTACKS["guard-double"].recover, 2.0);
  assert.equal(DUEL_ATTACKS["marshal-shot"].recover, 2.0);
  assert.equal(DUEL_ATTACKS.rail.aim, 1.2);
  assert.equal(DUEL_ATTACKS.mortar.aim, 1.4);
  assert.equal(DUEL_ATTACKS.missile.recover, 2.0);
  assert.equal(DUEL_ATTACKS.reposition.move, 1.0);
  assert.equal(DUEL_ATTACKS.recover.recover, 2.0);
  assert.equal(BOSS_DUEL.phaseCue, 1.0);
  for (const encounter of ["guard", "marshal", "crown"]) {
    assert.equal(BOSSES[encounter].alone, true, `${encounter} enters alone`);
  }
});

test("a boss spawned with an encounter ID publishes HP, phase and attack state", () => {
  const slice = createSlice({ rng: rngQueue([]) });
  const boss = spawnEnemy(slice, duelBoss("guard"));
  assert.equal(boss.variant, "boss");
  assert.equal(boss.encounter, "guard");
  assert.equal(boss.health, 64);
  assert.equal(boss.maxHealth, 64);
  assert.equal(boss.duel.phase, 0);
  assert.equal(boss.duel.pendingPhase, null);
  assert.equal(boss.duel.cycle, 0);
  assert.throws(() => spawnEnemy(slice, { variant: "boss", encounter: "bogus" }), /unknown boss encounter/);
  assert.throws(() => spawnEnemy(slice, { variant: "basic", encounter: "guard" }), /only valid on the boss variant/);
  run(slice, 0.1, 1 / 60);
  assert.ok(boss.attack, "expected the first scripted commitment");
  const copy = JSON.parse(JSON.stringify(boss.attack));
  assert.equal(copy.kind, "guard-shot");
  assert.equal(copy.stage, "aim");
  assert.equal(copy.duration, DUEL_ATTACKS["guard-shot"].aim);
  assert.deepEqual(JSON.parse(JSON.stringify(boss.duel)), {
    encounter: "guard",
    phase: 0,
    pendingPhase: null,
    cycle: 1,
  });
});

test("the Guard marks the player's cardinal lane, fires one straight shell and recovers for 1.8 s", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 5, invincible: 0 },
      enemies: [duelBoss("guard")],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = run(slice, 4.5, dt);
    const windup = events.find((event) => event.type === "special-windup-started");
    assert.ok(windup, "expected the lane mark");
    assert.equal(windup.kind, "guard-shot");
    assert.equal(windup.enemy, boss.id);
    assert.equal(windup.duration, 1.2);
    assert.deepEqual(windup.direction, { x: 0, y: -1 });
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(fired, "expected the straight shell at mark end");
    assert.equal(fired.special, "guard-shot");
    assert.equal(fired.damage, 2);
    assert.deepEqual(fired.direction, { x: 0, y: -1 });
    assert.ok(
      Math.abs(fired.at - windup.at - 1.2) <= dt + EPS,
      `shot lead ${fired.at - windup.at} @${1 / dt}fps`,
    );
    const hit = events.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit, "the stationary player takes the shell");
    assert.equal(hit.damage, 2);
    assert.equal(slice.player.health, 3);
    const windups = events.filter((event) => event.type === "special-windup-started");
    assert.equal(windups.length, 2, `windups ${windups.map((w) => w.at)}`);
    const gap = windups[1].at - fired.at;
    assert.ok(gap >= 1.8 - EPS && gap <= 1.8 + 2 * dt + EPS, `punish window ${gap} @${1 / dt}fps`);
    assert.equal(boss.x, 0, "the Guard holds position through its commitments");
    assert.equal(boss.y, 0);
    assert.deepEqual(boss.direction, { x: 0, y: -1 });
    assert.equal(events.filter((event) => event.type === "enemy-shot-fired").length, 2);
    for (const shot of events.filter((event) => event.type === "enemy-shot-fired")) {
      assert.equal(shot.special, "guard-shot", "scripted shots only; no random gunfire");
    }
  }
});

test("one sidestep leaves the locked lane", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 5, invincible: 0 },
      enemies: [duelBoss("guard")],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(3 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.stage === "aim") {
        slice.player.x = 3;
        moved = true;
      }
    }
    assert.ok(events.some((event) => event.type === "enemy-shot-fired"));
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 5);
  }
});

test("fire lands normal damage outside the weak window, double inside, and nothing during the cue", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      wave: { remaining: 0, lives: 5, playerSpawn: { x: 0, y: -10 } },
      enemies: [duelBoss("guard", { health: 40 })],
      player: { x: 0, y: -10, direction: "down", health: 10, invincible: 60 },
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const stages = new Set();
    const all = [];
    const fireTicks = Math.round(0.7 / dt);
    let guard = 0;
    while (slice.enemies.length > 0 && guard < 2400) {
      const events = stepSlice(
        slice,
        { fire: guard % fireTicks === 0 && slice.shots.length === 0 && slice.fireCooldown <= 0 },
        dt,
      );
      guard += 1;
      all.push(...events);
      for (const event of events) {
        if (event.type === "tank-hit" && event.target === boss.id) {
          const stage = boss.attack?.stage ?? "idle";
          stages.add(stage);
          if (event.blocked) assert.equal(event.damage, 0, `a shielded hit removes nothing in ${stage}`);
          else if (event.weak) assert.ok(event.damage === 2 || event.health === 0, `weak hit removed ${event.damage}`);
          else assert.equal(event.damage, 1, "a hit outside the window lands in full");
        }
      }
    }
    assert.ok(stages.has("recover"), `hits landed during recovery, saw ${[...stages]}`);
    assert.equal(all.filter((event) => event.type === "enemy-destroyed").length, 1);
    const down = all.filter((event) => event.type === "boss-destroyed");
    assert.equal(down.length, 1);
    assert.equal(down[0].encounter, "guard");
    assert.equal(slice.score, 2000, "the guard table score, once");
    assert.equal(slice.counters.bossesDestroyed, 1);
    const drops = all.filter((event) => event.type === "bonus-spawned");
    assert.equal(drops.length, 1);
    assert.ok(BONUS_TYPES.includes(drops[0].bonusType));
    const changed = all.filter((event) => event.type === "boss-phase-changed");
    assert.equal(changed.length, 1);
    assert.equal(changed[0].phase, 1);
    assert.ok(
      all.some((event) => event.type === "special-windup-started" && event.kind === "guard-double"),
      "phase two runs the double-shot pattern",
    );
  }
});

test("crossing the threshold breaks the phase at once and cues the second pattern for 1 s", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 20, invincible: 60 },
      enemies: [duelBoss("guard")],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let wounded = false;
    const steps = Math.round(8 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!wounded && boss.attack?.stage === "recover") {
        boss.takeDamage(16);
        wounded = true;
      }
      events.push(...stepSlice(slice, {}, dt));
    }
    assert.equal(boss.health, 32);
    const broken = events.find((event) => event.type === "duel-phase-broken");
    assert.equal(broken?.phase, 1);
    const cue = events.find((event) => event.type === "duel-commitment-started" && event.kind === "phase-cue");
    assert.ok(cue, "expected the phase cue");
    assert.equal(cue.phase, 1);
    assert.equal(cue.duration, BOSS_DUEL.phaseCue);
    const changed = events.find((event) => event.type === "boss-phase-changed");
    assert.ok(changed, "expected the phase adoption");
    assert.equal(changed.phase, 1);
    assert.ok(
      Math.abs(changed.at - cue.at - BOSS_DUEL.phaseCue) <= dt + EPS,
      `cue held ${changed.at - cue.at} @${1 / dt}fps`,
    );
    const during = events.filter((event) => event.at > cue.at && event.at <= changed.at);
    assert.equal(during.some((event) => event.type === "enemy-shot-fired"), false, "no firing during the cue");
    const double = events.find((event) => event.type === "special-windup-started" && event.kind === "guard-double");
    assert.ok(double, "the phase-two pattern follows the cue");
    const shots = events.filter((event) => event.type === "enemy-shot-fired" && event.at > double.at);
    assert.ok(shots.length >= 2, `volley shots ${shots.map((s) => s.at)}`);
    const gap = shots[1].at - shots[0].at;
    assert.ok(Math.abs(gap - 0.35) <= dt + EPS, `second shot ${gap} later @${1 / dt}fps`);
    assert.deepEqual(shots[0].direction, shots[1].direction, "the second shot rides the locked lane");
    assert.equal(boss.duel.pendingPhase, null);
    assert.equal(boss.duel.phase, 1);
  }
});

test("one sidestep evades both shots of the phase-two volley", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 10, invincible: 0 },
      enemies: [duelBoss("guard", { health: 32 })],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(5 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.kind === "guard-double" && slice.enemies[0].attack?.stage === "aim") {
        slice.player.x = 3;
        moved = true;
      }
    }
    const shots = events.filter((event) => event.type === "enemy-shot-fired" && event.special === "guard-double");
    assert.equal(shots.length, 2, `volley ${shots.map((s) => s.at)}`);
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 10);
  }
});

test("a frozen boss pauses the mark clock and the missile cooldown", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 20, invincible: 60 },
      enemies: [duelBoss("guard", { missileCooldown: 1.0 })],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let froze = false;
    let frozenRemaining = null;
    let frozenCooldown = null;
    const steps = Math.round(4 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!froze && boss.attack?.stage === "aim" && boss.attack.remaining < 0.8) {
        freezeEnemy(slice, boss, 0.5);
        froze = true;
        frozenRemaining = boss.attack.remaining;
        frozenCooldown = boss.missileCooldown;
      }
      events.push(...stepSlice(slice, {}, dt));
      if (froze && boss.frozen && boss.attack) {
        assert.ok(Math.abs(boss.attack.remaining - frozenRemaining) < EPS, "the mark clock stops while frozen");
        assert.equal(boss.missileCooldown, frozenCooldown, "the missile cooldown pauses while frozen");
      }
    }
    const started = events.find((event) => event.type === "special-windup-started");
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.ok(started && fired, `windup ${started?.at} fired ${fired?.at}`);
    const lead = fired.at - started.at;
    assert.ok(lead >= 1.2 + 0.5 - dt - EPS && lead <= 1.2 + 0.5 + 3 * dt + EPS, `frozen lead ${lead} @${1 / dt}fps`);
  }
});

test("the lane shell is intercepted by cover", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: stageWith([[6, 4, "brick"], [6, 3, "brick"]]),
      player: { x: 0, y: -10, health: 10, invincible: 0 },
      enemies: [duelBoss("guard")],
      rng: rngQueue([]),
    });
    const events = run(slice, 3.0, dt);
    const wallHit = events.find((event) => event.type === "wall-hit" && event.column === 6 && event.row === 4);
    assert.ok(wallHit, "the brick intercepts the lane shell");
    assert.equal(wallHit.enemy, slice.enemies[0]?.id ?? "enemy-1");
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 10);
  }
});

test("the cue shields the boss and the later kill scores exactly once", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      wave: { remaining: 0, lives: 5, playerSpawn: { x: 0, y: -10 } },
      player: { x: 0, y: -10, health: 20, invincible: 60 },
      enemies: [duelBoss("guard", { health: 34 })],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let stage = 0;
    const steps = Math.round(12 / dt);
    for (let i = 0; i < steps && slice.enemies.length > 0; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (stage === 0 && boss.attack?.stage === "recover") {
        boss.takeDamage(1);
        stage = 1;
      } else if (stage === 1 && boss.attack?.stage === "cue") {
        boss.takeDamage(99);
        assert.equal(boss.health, 32);
        stage = 2;
      } else if (stage === 2 && boss.attack?.stage === "aim") {
        boss.takeDamage(99);
        stage = 3;
      }
    }
    assert.equal(stage, 3, "the cue ran before the kill");
    assert.equal(countOf(events, "enemy-destroyed"), 1);
    assert.equal(countOf(events, "boss-destroyed"), 1);
    assert.equal(events.filter((event) => event.type === "boss-phase-changed").length, 1);
    assert.equal(slice.score, 2000);
    assert.equal(slice.counters.bossesDestroyed, 1);
    assert.equal(events.filter((event) => event.type === "bonus-spawned").length, 1);
  }
});

function countOf(events, type) {
  return events.filter((event) => event.type === type).length;
}

test("the Marshal fires the warned shot and repositions only between commitments", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 20, invincible: 60 },
      enemies: [duelBoss("marshal")],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    const moves = [];
    let last = { x: boss.x, y: boss.y };
    const steps = Math.round(12 / dt);
    for (let i = 0; i < steps; i += 1) {
      const stageBefore = boss.attack?.stage ?? "idle";
      events.push(...stepSlice(slice, {}, dt));
      if (boss.x !== last.x || boss.y !== last.y) {
        moves.push(stageBefore);
        last = { x: boss.x, y: boss.y };
      }
    }
    const kinds = commitments(events).map((event) => event.kind);
    assert.deepEqual(kinds.slice(0, 4), ["marshal-shot", "reposition", "marshal-shot", "reposition"]);
    assert.ok(moves.length > 0, "the Marshal actually repositions");
    assert.ok(
      moves.every((stage) => stage === "move"),
      `movement outside the reposition commitment: ${JSON.stringify(moves)}`,
    );
    const reposition = events.find((event) => event.type === "duel-commitment-started" && event.kind === "reposition");
    assert.ok(reposition);
    assert.equal(reposition.duration, DUEL_ATTACKS.reposition.move);
    const windup = events.find((event) => event.type === "special-windup-started");
    const fired = events.find((event) => event.type === "enemy-shot-fired");
    assert.equal(fired.special, "marshal-shot");
    assert.equal(fired.damage, 2);
    assert.ok(Math.abs(fired.at - windup.at - 1.2) <= dt + EPS, `shot lead ${fired.at - windup.at}`);
    const hit = events.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit, "the warned shell reaches a stationary player");
    assert.equal(hit.blocked, true, "the still-invincible player shrugs it off");
    const next = commitments(events).filter((event) => event.at > reposition.at)[0];
    const opening = next.at - fired.at;
    assert.ok(opening >= 2.0 - EPS, `recovery at least 2 s, saw ${opening}`);
  }
});

test("one sidestep leaves the Marshal's warned lane", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -10, health: 10, invincible: 0 },
      enemies: [duelBoss("marshal")],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(4 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.stage === "aim") {
        slice.player.x = 3;
        moved = true;
      }
    }
    assert.ok(events.some((event) => event.type === "enemy-shot-fired" && event.special === "marshal-shot"));
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 10);
  }
});

test("the Marshal alternates the warned shot and the limited-guidance missile at 5 HP", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, health: 20, invincible: 60 },
      enemies: [duelBoss("marshal", { health: 40 })],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = run(slice, 16, dt);
    const changed = events.find((event) => event.type === "boss-phase-changed");
    assert.ok(changed, "the 5 HP threshold cues phase two");
    assert.equal(changed.phase, 1);
    const kinds = commitments(events).map((event) => event.kind);
    const cueIndex = kinds.indexOf("phase-cue");
    assert.deepEqual(
      kinds.slice(cueIndex + 1, cueIndex + 5),
      ["marshal-shot", "reposition", "missile", "reposition"],
      `pattern order ${kinds}`,
    );
    const warning = events.find((event) => event.type === "missile-warning-started");
    const launched = events.find((event) => event.type === "missile-launched");
    assert.ok(warning && launched, "the missile turn replays the windup and launch");
    assert.equal(warning.enemy, boss.id);
    assert.equal(launched.enemy, boss.id);
    assert.equal(launched.damage, BOSS_AI.missileDamage);
    assert.ok(
      launched.at - warning.at >= BOSS_AI.missileWindup - EPS
        && launched.at - warning.at <= BOSS_AI.missileWindup + dt + EPS,
      `windup ${launched.at - warning.at} @${1 / dt}fps`,
    );
    const afterLaunch = commitments(events).find((event) => event.at > launched.at);
    assert.ok(afterLaunch, "the next commitment follows the missile");
    const opening = afterLaunch.at - launched.at;
    assert.ok(opening >= 2.0 - EPS, `post-missile recovery ${opening} @${1 / dt}fps`);
    const impact = events.find((event) => event.type === "missile-impact");
    assert.ok(impact, "the guided missile finds the stationary player");
    assert.equal(impact.blocked, true, "the still-invincible player takes no damage");
    assert.equal(impact.damage, 0);
    assert.equal(impact.targetHealth, 20);
  }
});

test("an ineligible missile becomes a recovery and retries on its next turn", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, health: 20, invincible: 60 },
      enemies: [duelBoss("marshal", { health: 40 })],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = runUntil(slice, dt, () => boss.duel.phase === 1 && boss.attack === null, 10);
    boss.duel.cycle = 2;
    boss.missileCooldown = 1.0;
    const first = events.length;
    events.push(...run(slice, 6, dt));
    const later = events.slice(first);
    const kinds = commitments(later).map((event) => event.kind);
    assert.equal(kinds[0], "recover", `ineligible missile recovers first: ${kinds}`);
    const recover = later.find((event) => event.type === "duel-commitment-started" && event.kind === "recover");
    assert.equal(recover.duration, DUEL_ATTACKS.recover.recover);
    assert.equal(kinds[1], "missile", `the missile retries on the next turn: ${kinds}`);
    const warning = later.find((event) => event.type === "missile-warning-started");
    const launched = later.find((event) => event.type === "missile-launched");
    assert.ok(warning && launched, "the retry launches the missile");
  }
});

test("a cancelled missile windup retries the missile on its next turn", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, health: 20, invincible: 0 },
      enemies: [duelBoss("marshal", { health: 40 })],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let dropped = false;
    let restored = false;
    const steps = Math.round(20 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!dropped && slice.missileWarning !== null) {
        slice.player.active = false;
        dropped = true;
      }
      if (dropped && !restored && slice.missileWarning === null && boss.attack === null) {
        slice.player.active = true;
        restored = true;
      }
      events.push(...stepSlice(slice, {}, dt));
    }
    const cancelled = events.find((event) => event.type === "missile-warning-cancelled");
    assert.ok(cancelled, "the dropped player cancels the windup");
    assert.equal(cancelled.cause, "player-inactive");
    const warnings = events.filter((event) => event.type === "missile-warning-started");
    assert.ok(warnings.length >= 2, `the missile retries after the cancel: ${warnings.map((w) => w.at)}`);
    assert.ok(events.some((event) => event.type === "missile-launched"), "the retry still launches");
  }
});

test("the Crown alternates a locked rail lane and a 2 s recovery", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, health: 20, invincible: 0 },
      enemies: [duelBoss("crown")],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = run(slice, 8, dt);
    const windups = events.filter((event) => event.type === "special-windup-started");
    assert.ok(windups.length >= 2, `windups ${windups.map((w) => w.at)}`);
    for (const windup of windups) assert.equal(windup.kind, "rail");
    const fired = events.filter((event) => event.type === "enemy-shot-fired");
    for (const shot of fired) {
      assert.equal(shot.special, "rail");
      assert.equal(shot.damage, 2);
    }
    const hit = events.find((event) => event.type === "tank-hit" && event.target === "player");
    assert.ok(hit, "the stationary player takes the rail shell");
    assert.equal(hit.damage, 2);
    const gaps = windups.slice(1).map((event, index) => event.at - windups[index].at);
    for (const gap of gaps) {
      assert.ok(
        gap >= 1.2 + 2.0 - EPS && gap <= 1.2 + 2.0 + 3 * dt + EPS,
        `rail cadence ${gap} @${1 / dt}fps`,
      );
    }
    assert.equal(boss.x, 0);
    assert.equal(boss.y, 0);
  }
});

test("the rail lane misses once the player crosses out of it", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, health: 10, invincible: 0 },
      enemies: [duelBoss("crown")],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(4 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.stage === "aim") {
        slice.player.x = 3;
        moved = true;
      }
    }
    assert.ok(events.some((event) => event.type === "enemy-shot-fired" && event.special === "rail"));
    assert.equal(events.some((event) => event.type === "tank-hit" && event.target === "player"), false);
    assert.equal(slice.player.health, 10);
  }
});

test("at 8 HP the Crown alternates the rail and a marked mortar tile", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: stageWith([]),
      player: { x: -4, y: -8, health: 20, invincible: 0 },
      enemies: [duelBoss("crown", { health: 60 })],
      rng: rngQueue([]),
    });
    const events = run(slice, 12, dt);
    const changed = events.find((event) => event.type === "boss-phase-changed");
    assert.ok(changed && changed.phase === 1, "the 8 HP threshold cues phase two");
    const kinds = commitments(events).map((event) => event.kind);
    const cueIndex = kinds.indexOf("phase-cue");
    assert.deepEqual(kinds.slice(cueIndex + 1, cueIndex + 5), ["rail", "mortar", "rail", "mortar"]);
    const mortar = events.find((event) => event.type === "special-windup-started" && event.kind === "mortar");
    assert.ok(mortar, "expected the marked tile");
    assert.equal(mortar.duration, DUEL_ATTACKS.mortar.aim);
    const impact = events.find((event) => event.type === "mortar-impact");
    assert.ok(impact, "the tile strike lands on the stationary player");
    assert.equal(impact.hit, true);
    assert.equal(impact.damage, 1);
    assert.equal(impact.column, 4);
    assert.equal(impact.row, 2);
    const mortarFired = events.find((event) => event.type === "special-windup-started" && event.kind === "mortar" && event.at > mortar.at);
    if (mortarFired) {
      const recoverGap = mortarFired.at - impact.at;
      assert.ok(recoverGap >= 2.0 - EPS, `2 s opening after the mortar: ${recoverGap}`);
    }
  }
});

test("the marked mortar tile never follows: leaving the tile dodges it", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: stageWith([]),
      player: { x: -4, y: -8, health: 20, invincible: 60 },
      enemies: [duelBoss("crown", { health: 60 })],
      rng: rngQueue([]),
    });
    const events = [];
    let moved = false;
    const steps = Math.round(12 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, {}, dt));
      if (!moved && slice.enemies[0].attack?.kind === "mortar" && slice.enemies[0].attack?.stage === "aim") {
        slice.player.x = 0;
        moved = true;
      }
    }
    const impact = events.find((event) => event.type === "mortar-impact");
    assert.ok(impact, "the lob still lands on the locked tile");
    assert.equal(impact.hit, false);
    assert.equal(slice.player.health, 20);
  }
});

test("at 4 HP the Crown cycles rail, mortar and the eligible missile with 2 s openings", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: stageWith([]),
      player: { x: 0, y: -12, health: 20, invincible: 0 },
      enemies: [duelBoss("crown", { health: 30 })],
      rng: rngQueue([]),
    });
    const events = run(slice, 20, dt);
    const changed = events.filter((event) => event.type === "boss-phase-changed");
    assert.equal(changed.length, 1);
    assert.equal(changed[0].phase, 2, "crossing both thresholds lands on the last phase");
    const kinds = commitments(events).map((event) => event.kind);
    const cueIndex = kinds.indexOf("phase-cue");
    assert.deepEqual(
      kinds.slice(cueIndex + 1, cueIndex + 4),
      ["rail", "mortar", "missile"],
      `phase three cycle ${kinds}`,
    );
    const launched = events.find((event) => event.type === "missile-launched");
    assert.ok(launched, "the missile leg launches");
    const starts = commitments(events);
    for (let i = 1; i < Math.min(starts.length, cueIndex + 8); i += 1) {
      const gap = starts[i].at - starts[i - 1].at;
      assert.ok(gap >= 1.0 - EPS, `one pattern at a time, gap ${gap}`);
    }
    const mortarImpact = events.find((event) => event.type === "mortar-impact");
    const nextStart = starts.find((event) => event.at > mortarImpact.at);
    assert.ok(
      nextStart.at - mortarImpact.at >= 2.0 - EPS,
      `2 s opening after the mortar: ${nextStart.at - mortarImpact.at}`,
    );
  }
});

test("damage skipping thresholds lands on the latest phase", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: stageWith([]),
      player: { x: 0, y: -12, health: 20, invincible: 60 },
      enemies: [duelBoss("crown")],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let wounded = false;
    const steps = Math.round(6 / dt);
    for (let i = 0; i < steps; i += 1) {
      if (!wounded && boss.attack !== null) {
        boss.takeDamage(87);
        wounded = true;
      }
      events.push(...stepSlice(slice, {}, dt));
    }
    assert.equal(boss.health, 3);
    const cues = events.filter((event) => event.type === "duel-commitment-started" && event.kind === "phase-cue");
    assert.equal(cues.length, 1, "one cue even when damage skips a threshold");
    const changed = events.filter((event) => event.type === "boss-phase-changed");
    assert.equal(changed.length, 1);
    assert.equal(changed[0].phase, 2, "the skipped phases land on the final phase");
    const kinds = commitments(events).map((event) => event.kind);
    const cueIndex = kinds.indexOf("phase-cue");
    assert.equal(kinds[cueIndex + 1], "rail", "phase three opens with the rail");
  }
});

test("the boss missile is intercepted by intact cover", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      stage: stageWith([[6, 3, "steel"]]),
      player: { x: 0, y: -12, health: 20, invincible: 0 },
      enemies: [duelBoss("marshal", { health: 40 })],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = runUntil(slice, dt, (s, e) => e.some((event) => event.type === "missile-launched"), 15);
    const wallEvents = run(slice, 4, dt);
    const all = events.concat(wallEvents);
    const wallHit = all.find((event) => event.type === "wall-hit" && event.element === "steel");
    assert.ok(wallHit, "the steel plate intercepts the missile");
    assert.equal(wallHit.enemy, boss.id);
    assert.equal(all.filter((event) => event.type === "missile-wall-impact").length, 1);
    assert.equal(all.some((event) => event.type === "missile-impact"), false);
    assert.equal(slice.player.health, 20);
    const steel = slice.stage.walls.get("6,3");
    assert.equal(steel.alive, true, "steel survives the first missile contact");
    assert.equal(steel.missileHits, 1);
  }
});

test("a running player outruns the guided missile after its window closes", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      player: { x: 0, y: -12, health: 20, invincible: 0 },
      enemies: [duelBoss("marshal", { health: 40 })],
      rng: rngQueue([]),
    });
    const events = [];
    const steps = Math.round(18 / dt);
    for (let i = 0; i < steps; i += 1) {
      events.push(...stepSlice(slice, { direction: "right" }, dt));
    }
    assert.ok(events.some((event) => event.type === "missile-launched"), "the missile turn fires");
    assert.equal(events.some((event) => event.type === "missile-impact"), false, "the runner is missed");
  }
});

test("the duel pauses while the player is down and resumes after the wave respawn", () => {
  for (const dt of FRAMES) {
    const slice = createSlice({
      wave: { remaining: 0, lives: 5, playerSpawn: { x: 0, y: -8 } },
      player: { x: 0, y: -10, health: 1, invincible: 0 },
      enemies: [duelBoss("guard")],
      rng: rngQueue([]),
    });
    const [boss] = slice.enemies;
    const events = [];
    let fired = false;
    const steps = Math.round(10 / dt);
    for (let i = 0; i < steps; i += 1) {
      const action = !fired && boss.attack?.stage === "aim"
        ? { fireShot: { x: 0, y: -8, direction: "up", damage: 9, faction: "enemy", source: boss } }
        : {};
      if (action.fireShot) fired = true;
      events.push(...stepSlice(slice, action, dt));
    }
    assert.ok(fired, "the killing shot fired during the mark");
    const destroyed = events.find((event) => event.type === "player-destroyed");
    assert.ok(destroyed, "the shot downed the player");
    const cancelled = events.find((event) => event.type === "special-windup-cancelled");
    assert.ok(cancelled, "the running mark cancels when the player drops");
    assert.equal(cancelled.cause, "player-inactive");
    const respawned = events.find((event) => event.type === "player-respawned");
    assert.ok(respawned, "the wave respawns the player");
    const laterWindups = events.filter(
      (event) => event.type === "special-windup-started" && event.at > respawned.at,
    );
    assert.ok(laterWindups.length > 0, "the duel resumes after the respawn");
    const duringDown = events.filter(
      (event) =>
        (event.type === "special-windup-started" || event.type === "duel-commitment-started")
        && event.at > cancelled.at
        && event.at < respawned.at,
    );
    assert.equal(duringDown.length, 0, `no commitments while the player was down: ${duringDown.map((e) => e.kind)}`);
  }
});

test("a paused campaign freezes the duel clock", () => {
  const handle = createCampaign({ rng: rngQueue([]) });
  handle.action({ type: ACTIONS.start });
  const slice = handle.slice;
  slice.player.invincible = 60;
  const boss = spawnEnemy(slice, duelBoss("guard", { x: 0, y: 0 }));
  const dt = 1 / 60;
  const played = [];
  for (let i = 0; i < Math.round(0.6 / dt); i += 1) played.push(...handle.step({}, dt));
  assert.ok(played.some((event) => event.type === "special-windup-started"), "the duel is running");
  assert.ok(boss.attack, "a commitment is live at pause");
  const remaining = boss.attack.remaining;
  const time = slice.time;
  handle.action({ type: ACTIONS.pause });
  for (let i = 0; i < 30; i += 1) assert.deepEqual(handle.step({}, dt), []);
  assert.equal(slice.time, time, "the slice does not advance while paused");
  assert.equal(boss.attack.remaining, remaining, "the mark clock holds");
  handle.action({ type: ACTIONS.pause });
  const resumed = [];
  for (let i = 0; i < Math.round(1.5 / dt); i += 1) resumed.push(...handle.step({}, dt));
  assert.ok(resumed.some((event) => event.type === "enemy-shot-fired"), "the duel completes after resume");
});

test("duel replays are deterministic under the same seed", () => {
  for (const dt of FRAMES) {
    const script = () =>
      createSlice({
        player: { x: 0, y: -12, health: 30, invincible: 0 },
        enemies: [duelBoss("marshal", { health: 40 })],
        enemySeed: 613,
      });
    const runs = [script(), script()].map((slice) => run(slice, 12, dt));
    const [a, b] = runs;
    assert.deepEqual(a.map((event) => event.type), b.map((event) => event.type));
    assert.deepEqual(a, b);
  }
});
