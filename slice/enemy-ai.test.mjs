import assert from "node:assert/strict";
import test from "node:test";

import { createPerception, perceive, sightReady } from "./ai/perception.mjs";
import {
  ROLE_NAMES,
  createBrain,
  createSquad,
  fireSquad,
  inRearArc,
  releaseToken,
  requestSpecial,
  requestToken,
  roleOf,
  rolesOf,
  sapperTarget,
  thinkSquad,
  tokenCap,
} from "./ai/roles.mjs";
import { createStall, steer, trackStall } from "./ai/steering.mjs";
import { compileArena } from "./arena/compile.mjs";
import { arena, barrel, block, box, polygon, polyline, wall } from "./arena/spec.mjs";
import { armTank } from "./ballistics.mjs";
import { createSeededRng } from "./bomber-pass.mjs";
import { createTank, stepTanks } from "./kinematics.mjs";
import { createPlanner } from "./nav.mjs";
import { ARENA_SIM, formatArenaSweep, runArenaRound, runArenaSweep } from "./sim-harness.mjs";
import { ARMOUR, FIRE, HULLS, PERCEPTION, PROPS, ROLES, SIM, STALL, TOKENS, UNITS } from "./tuning.mjs";

function yard(extra = {}) {
  return compileArena(
    arena({
      level: 2,
      name: "ai proof",
      biome: "courtyard",
      landmark: "-",
      tacticalIdea: "-",
      size: { w: 50, h: 40 },
      outline: polygon([[-25, -20], [25, -20], [25, 20], [-25, 20]]),
      terrain: [],
      solids: extra.solids ?? [],
      props: extra.props ?? [],
      markers: { start: [-20, -15], beacon: [0, -15] },
    }),
  );
}

function tankIn(planner, id, faction, unit, x, y, fx = 0, fy = 1) {
  return armTank(createTank(planner.world, { id, faction, hull: UNITS[unit].hull, x, y, fx, fy }), unit);
}

test("every enemy unit has a hull and a role of the roster", () => {
  const enemies = Object.keys(UNITS).filter((u) => UNITS[u].roles.length > 0);
  assert.deepEqual(enemies, ["basic", "fast", "power", "mortar", "rail", "armor", "bulwark", "sapper", "aegis", "ram", "mender", "hauler", "command", "transport", "drone-truck"]);
  for (const unit of enemies) {
    assert.ok(HULLS[UNITS[unit].hull], `${unit} hull`);
    for (const role of rolesOf(unit)) assert.ok(ROLE_NAMES.includes(role), `${unit} role ${role}`);
  }
  assert.equal(roleOf("fast"), "flanker");
  assert.equal(roleOf("rail"), "sniper");
  assert.equal(roleOf("mortar"), "artillery");
  assert.equal(roleOf("armor"), "bulwark");
  assert.equal(roleOf("sapper"), "sapper");
  assert.deepEqual([roleOf("basic", 0), roleOf("basic", 1)], ["assault", "hunter"]);
  assert.ok(HULLS.heavy.turnRate < HULLS.vanguard.turnRate && HULLS.heavy.turretRate < HULLS.vanguard.turretRate);
});

test("perception keeps a last known position for 3 s after sight breaks", () => {
  const planner = createPlanner(yard({ solids: [wall({ material: "steel", height: "full", path: polyline([[-4, 4], [4, 4]]) })] }));
  const enemy = tankIn(planner, 1, "enemy", "basic", 0, 0);
  const player = tankIn(planner, 0, "player", "player", 8, 6);
  const p = createPerception();
  const rng = createSeededRng(3);
  assert.equal(perceive(p, planner, enemy, player, 0, rng), true);
  assert.ok(p.delay >= FIRE.sightDelay[0] && p.delay <= FIRE.sightDelay[1]);
  assert.equal(sightReady(p, p.delay - 0.01), false);
  assert.equal(sightReady(p, p.delay), true);
  player.x = 0;
  player.y = 8;
  for (let t = SIM.dt; t <= PERCEPTION.memory; t += SIM.dt) {
    assert.equal(perceive(p, planner, enemy, player, t, rng), false);
    assert.equal(p.known, true, `known at ${t}`);
    assert.deepEqual([p.lastX, p.lastY], [8, 6]);
  }
  perceive(p, planner, enemy, player, PERCEPTION.memory + 0.05, rng);
  assert.equal(p.known, false);
  player.x = 8;
  player.y = 6;
  perceive(p, planner, enemy, player, 10, rng);
  assert.equal(p.sightAt, 10);
});

test("a squad out of contact for the search time closes on the player instead of waiting at a stale point", () => {
  const a = yard({ solids: [wall({ material: "steel", height: "full", path: polyline([[-12, 0], [12, 0]]) })] });
  const planner = createPlanner(a);
  const player = tankIn(planner, 0, "player", "player", 0, 8);
  const hunter = tankIn(planner, 1, "enemy", "basic", 14, -9);
  const gunner = tankIn(planner, 2, "enemy", "mortar", -14, -9);
  const tanks = [player, hunter, gunner];
  const squad = createSquad(a, planner, { intel: { x: 14, y: -6, fx: 0, fy: 1 } });
  const brains = [createBrain(hunter, "hunter", createSeededRng(1)), createBrain(gunner, "artillery", createSeededRng(2))];
  thinkSquad(squad, brains, tanks, player, PERCEPTION.search, 0, []);
  assert.equal(brains[0].perception.sees, false, "the wall hides the player");
  assert.deepEqual([squad.known.x, squad.known.y], [14, -6], "within the search time the squad holds its last fix");
  assert.equal(brains[0].goal.radius, ROLES.hunter.near);
  thinkSquad(squad, brains, tanks, player, PERCEPTION.search + SIM.dt, 1, []);
  assert.deepEqual([squad.known.x, squad.known.y, squad.known.at], [player.x, player.y, 0], "the squad learns where the player is, and the fix stays old");
  assert.deepEqual(brains[0].goal.at, [player.x, player.y]);
  assert.equal(brains[0].goal.radius, 0, "a hunter out of contact closes until it sees the player");
  assert.equal(brains[1].special, null, "an old fix calls no barrage");
  player.x = 6;
  thinkSquad(squad, brains, tanks, player, PERCEPTION.search + 2 * SIM.dt, 2, []);
  assert.deepEqual(brains[0].goal.at, [6, 8], "the hunt point follows the player while contact is lost");
});

test("a hunter out of contact a few metres from the player behind a wall drives round it instead of stopping there", () => {
  const a = yard({ solids: [wall({ material: "steel", height: "full", path: polyline([[-12, 0], [12, 0]]) })] });
  const planner = createPlanner(a);
  const player = tankIn(planner, 0, "player", "player", 0, 1.45);
  const hunter = tankIn(planner, 1, "enemy", "basic", 0, -1.45);
  const tanks = [player, hunter];
  const squad = createSquad(a, planner, { intel: { x: 0, y: 1.45, fx: 0, fy: 1 } });
  const brains = [createBrain(hunter, "hunter", createSeededRng(1))];
  assert.ok(Math.hypot(player.x - hunter.x, player.y - hunter.y) < ROLES.assault.arrive);
  const held = thinkSquad(squad, brains, tanks, player, PERCEPTION.search, 0, []).get(1).move;
  assert.equal(brains[0].perception.sees, false, "the wall hides the player");
  assert.deepEqual(held, { x: 0, y: 0 }, "inside its hunt radius it holds while the fix is young");
  const move = thinkSquad(squad, brains, tanks, player, PERCEPTION.search + SIM.dt, 1, []).get(1).move;
  assert.ok(Math.hypot(move.x, move.y) > 0, "out of contact it drives on");
  let saw = false;
  for (let k = 2; k < 40 / SIM.dt && !saw; k += 1) {
    const act = thinkSquad(squad, brains, tanks, player, PERCEPTION.search + k * SIM.dt, k, []).get(1);
    stepTanks(planner.world, tanks, [null, act]);
    saw = brains[0].perception.sees;
  }
  assert.equal(saw, true, "it comes round the wall into sight");
});

test("a tank that stopped on a lane leaves it only when it has nowhere else to go", () => {
  const a = yard();
  const planner = createPlanner(a);
  planner.nav.lane.fill(1);
  const { nav } = planner;
  nav.lane[Math.floor((0 - nav.origin[1]) / nav.cell) * nav.columns + Math.floor((3 - nav.origin[0]) / nav.cell)] = 0;
  const player = tankIn(planner, 0, "player", "player", -14, 0);
  const hunter = tankIn(planner, 1, "enemy", "basic", 0, 0);
  const tanks = [player, hunter];
  const think = (exit) => {
    const squad = createSquad(a, planner, { intel: { x: -14, y: 0, fx: 0, fy: 1 } });
    const brains = [createBrain(hunter, "hauler", createSeededRng(1))];
    brains[0].exit = exit;
    thinkSquad(squad, brains, tanks, player, 0, 0, []);
    return brains[0].goal.at;
  };
  assert.deepEqual(think([-14, 0]), [-14, 0], "a live goal is not dropped for the lane");
  assert.ok(think([0, 0])[0] > 2, "a tank that has arrived clears the lane");
});

test("no enemy fires before its sight delay and its 0.3 s glint have run", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const a = yard();
    const planner = createPlanner(a);
    const player = tankIn(planner, 0, "player", "player", 0, 10);
    const enemy = tankIn(planner, 1, "enemy", "power", 0, 0);
    const tanks = [player, enemy];
    const squad = createSquad(a, planner, { intel: player });
    const brain = createBrain(enemy, "hunter", createSeededRng(seed));
    let glint = null;
    let shot = null;
    for (let step = 0; step < 240 && shot === null; step += 1) {
      const time = step * SIM.dt;
      const events = [];
      thinkSquad(squad, [brain], tanks, player, time, step, events);
      if (fireSquad(squad, [brain], tanks, player, time, events).length > 0) shot = step;
      if (glint === null && events.some((e) => e.type === "barrel-glint")) glint = step;
    }
    assert.ok(shot !== null, `seed ${seed} fires`);
    assert.equal(brain.perception.sightAt, 0);
    assert.ok(glint * SIM.dt >= brain.perception.delay - 1e-9, `seed ${seed} glints after the sight delay`);
    assert.equal(shot - glint, Math.round(FIRE.glint / SIM.dt), `seed ${seed} fires one glint after`);
  }
});

test("an ordinary enemy that sees the player at 25 m holds its fire until it is inside its engage range; a sniper fires from 25 m", () => {
  const a = yard();
  const planner = createPlanner(a);
  const steps = Math.round(4 / SIM.dt);
  const watch = (unit, role, distance) => {
    const enemy = tankIn(planner, 1, "enemy", unit, 0, -12);
    const player = tankIn(planner, 0, "player", "player", 0, -12 + distance);
    const tanks = [player, enemy];
    const squad = createSquad(a, planner, { level: 2, intel: player });
    const brain = createBrain(enemy, role, createSeededRng(4));
    const seen = { sees: 0, glints: 0, shots: 0, tokens: 0 };
    for (let step = 0; step < steps; step += 1) {
      const time = step * SIM.dt;
      const events = [];
      thinkSquad(squad, [brain], tanks, player, time, step, events);
      seen.shots += fireSquad(squad, [brain], tanks, player, time, events).length;
      seen.glints += events.filter((e) => e.type === "barrel-glint").length;
      seen.sees += brain.perception.sees ? 1 : 0;
      seen.tokens = Math.max(seen.tokens, squad.tokens.size);
    }
    return seen;
  };
  assert.ok(FIRE.engage < 25 && 25 < FIRE.range);
  for (const [unit, role] of [["basic", "hunter"], ["basic", "assault"], ["power", "hunter"], ["fast", "flanker"], ["armor", "bulwark"]]) {
    assert.deepEqual(watch(unit, role, 25), { sees: steps, glints: 0, shots: 0, tokens: 0 }, `${role} at 25 m sees the player, holds its fire and takes no attack token`);
    assert.equal(watch(unit, role, FIRE.engage + 0.5).shots, 0, `${role} just outside its engage range`);
    assert.ok(watch(unit, role, FIRE.engage - 0.5).shots > 0, `${role} fires inside its engage range`);
  }
  assert.ok(watch("rail", "sniper", 25).shots > 0, "a sniper fires from 25 m");
  assert.equal(watch("rail", "sniper", FIRE.range + 0.5).shots, 0, "a sniper holds beyond the fire range");
});

test("a mortar whose squad has lost the player drives on for a new fix and forgets its old firing spot", () => {
  const a = yard({ solids: [wall({ material: "steel", height: "full", path: polyline([[-12, 0], [12, 0]]) })] });
  const planner = createPlanner(a);
  const player = tankIn(planner, 0, "player", "player", 0, 9);
  const gunner = tankIn(planner, 1, "enemy", "mortar", 0, -9);
  const tanks = [player, gunner];
  const squad = createSquad(a, planner, { intel: { x: 0, y: 9, fx: 0, fy: 1 } });
  const brain = createBrain(gunner, "artillery", createSeededRng(2));
  brain.spot = [0, -9];
  thinkSquad(squad, [brain], tanks, player, PERCEPTION.memory, 0, []);
  assert.equal(brain.goal, null, "with a young fix it stays on its spot");
  assert.deepEqual(brain.spot, [0, -9]);
  thinkSquad(squad, [brain], tanks, player, PERCEPTION.memory + SIM.dt, 1, []);
  assert.equal(brain.spot, null);
  assert.equal(brain.goal.key, "player");
  assert.equal(brain.goal.radius, ROLES.artillery.minRange);
  gunner.y = -12;
  thinkSquad(squad, [brain], tanks, player, PERCEPTION.memory + 2 * SIM.dt, 2, []);
  assert.equal(brain.goal.key, "player", "away from the old spot it does not turn back to it");
});

test("a sniper that has seen nobody from its spot for the wait picks another one", () => {
  const a = yard({ solids: [wall({ material: "steel", height: "full", path: polyline([[-8, 0], [8, 0]]) })] });
  const planner = createPlanner(a);
  const player = tankIn(planner, 0, "player", "player", 0, 9);
  const rail = tankIn(planner, 1, "enemy", "rail", 0, -9);
  const tanks = [player, rail];
  const squad = createSquad(a, planner, { intel: { x: 0, y: 9, fx: 0, fy: 1 } });
  const brain = createBrain(rail, "sniper", createSeededRng(2));
  brain.spot = [0, -9];
  thinkSquad(squad, [brain], tanks, player, 1, 0, []);
  thinkSquad(squad, [brain], tanks, player, 1 + ROLES.sniper.wait - SIM.dt, 1, []);
  assert.deepEqual(brain.spot, [0, -9], "it waits its time");
  thinkSquad(squad, [brain], tanks, player, 1 + ROLES.sniper.wait, 2, []);
  assert.notDeepEqual(brain.spot, [0, -9]);
  assert.ok(Math.hypot(brain.spot[0], brain.spot[1] + 9) >= ROLES.sniper.minMove);
});

test("in a hunt an assault tank goes for the player instead of the last phase's ground", () => {
  const a = yard();
  const planner = createPlanner(a);
  const player = tankIn(planner, 0, "player", "player", 20, 15);
  const enemy = tankIn(planner, 1, "enemy", "basic", -20, -15);
  const squad = createSquad(a, planner, { objective: [-20, 15], intel: { x: 20, y: 15, fx: 0, fy: 1 } });
  const brain = createBrain(enemy, "assault", createSeededRng(2));
  thinkSquad(squad, [brain], [player, enemy], player, 0, 0, []);
  assert.equal(brain.goal.key, "objective");
  squad.hunting = true;
  thinkSquad(squad, [brain], [player, enemy], player, SIM.dt, 1, []);
  assert.equal(brain.goal.key, "player");
});

test("an assault tank that guards ground goes looking for a lost player and returns once it has met them", () => {
  const a = yard();
  const planner = createPlanner(a);
  const player = tankIn(planner, 0, "player", "player", 20, 15);
  const enemy = tankIn(planner, 1, "enemy", "basic", -20, -15);
  const squad = createSquad(a, planner, { objective: [-20, -10], intel: { x: 0, y: 0, fx: 0, fy: 1 } });
  const brain = createBrain(enemy, "assault", createSeededRng(2));
  const goalAt = (time, step) => {
    thinkSquad(squad, [brain], [player, enemy], player, time, step, []);
    return brain.goal?.key ?? null;
  };
  assert.equal(goalAt(PERCEPTION.search, 0), "objective");
  assert.equal(goalAt(PERCEPTION.search + SIM.dt, 1), "player", "nobody has seen the player for the search time");
  enemy.x = 20 - FIRE.engage - 4;
  enemy.y = 15;
  assert.equal(goalAt(PERCEPTION.search + 1, 2), "player", "a glimpse out of reach does not send it back");
  enemy.x = 20 - FIRE.engage + 1;
  assert.equal(goalAt(PERCEPTION.search + 2, 3), "objective");
  const beacon = { x: -20, y: -10, sp: 5, tier: 0 };
  squad.target = beacon;
  enemy.x = -20;
  enemy.y = -15;
  assert.equal(goalAt(PERCEPTION.search * 3 + 3, 4), "objective", "with a beacon to take it does not leave");
});

test("an enemy that sees the player out of its reach fires on the friend in front of it", () => {
  const a = yard();
  const planner = createPlanner(a);
  const enemy = tankIn(planner, 1, "enemy", "armor", 0, -12);
  const player = tankIn(planner, 0, "player", "player", 0, -12 + FIRE.engage + 5);
  const friend = tankIn(planner, 2, "player", "basic", 5, -12);
  const squad = createSquad(a, planner, { level: 2, intel: player });
  squad.others = [friend];
  const brain = createBrain(enemy, "bulwark", createSeededRng(4));
  thinkSquad(squad, [brain], [player, enemy, friend], player, 0, 0, []);
  assert.equal(brain.perception.sees, true);
  assert.equal(brain.order.target, friend);
  assert.equal(brain.order.fire, true);
  assert.equal(squad.tokens.size, 0, "it takes no attack token for a friend");
  player.y = -12 + FIRE.engage - 5;
  thinkSquad(squad, [brain], [player, enemy, friend], player, SIM.dt, 1, []);
  assert.equal(brain.order.target, player, "inside its reach the player comes first");
});

function circled(unit, reach, seconds = 8) {
  const a = yard();
  const planner = createPlanner(a);
  const enemy = tankIn(planner, 1, "enemy", unit, 0, 0);
  const player = tankIn(planner, 0, "player", "player", 0, reach, 1, 0);
  enemy.invincible = Infinity;
  player.invincible = Infinity;
  const squad = createSquad(a, planner, { level: 5, intel: player });
  const brain = createBrain(enemy, roleOf(unit), createSeededRng(4));
  const cos = Math.cos(((UNITS[unit].frontArc ?? ARMOUR.frontArc) * Math.PI) / 180);
  for (let step = 0; step < seconds / SIM.dt; step += 1) {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const d = Math.hypot(dx, dy);
    if ((dx * enemy.fx + dy * enemy.fy) / d < cos) return step * SIM.dt;
    const pull = (reach - d) * 0.6;
    const move = { x: 127 * (dy / d + (dx / d) * pull), y: 127 * (-dx / d + (dy / d) * pull) };
    const actions = thinkSquad(squad, [brain], [player, enemy], player, step * SIM.dt, step, []);
    stepTanks(planner.world, [player, enemy], [{ move }, actions.get(1)]);
  }
  return Infinity;
}

test("a player who circles a heavy inside its hold range reaches its side", () => {
  for (const unit of ["armor", "bulwark"]) {
    const near = circled(unit, 6);
    assert.ok(near >= 1 && near <= 3, `${unit} opens its side after ${near} s at 6 m`);
    assert.ok(circled(unit, 9) > near, `${unit} turns with a player who keeps away`);
  }
  assert.equal(circled("power", 9), Infinity, "a medium tank still turns with the player");
});

test("attack tokens cap at two, three from stage 7, and rotate after their hold", () => {
  assert.equal(tokenCap(1), TOKENS.cap);
  assert.equal(tokenCap(6), 2);
  assert.equal(tokenCap(7), 3);
  const a = yard();
  const squad = createSquad(a, createPlanner(a), { level: 2 });
  assert.deepEqual([1, 2, 3, 4].map((id) => requestToken(squad, id, 0)), [true, true, false, false]);
  assert.equal(requestToken(squad, 1, 1), true);
  assert.equal(requestToken(squad, 1, TOKENS.hold), false);
  assert.equal(requestToken(squad, 3, TOKENS.hold), true);
  assert.equal(requestToken(squad, 1, TOKENS.hold + 0.1), false);
  releaseToken(squad, 2, TOKENS.hold + 0.1);
  assert.equal(requestToken(squad, 1, TOKENS.hold + TOKENS.cooldown), true);
  assert.equal(squad.tokens.size, 2);
  const late = createSquad(a, createPlanner(a), { level: 7 });
  assert.deepEqual([1, 2, 3, 4].map((id) => requestToken(late, id, 0)), [true, true, true, false]);
});

test("one special wind-up at a time", () => {
  const a = yard();
  const squad = createSquad(a, createPlanner(a));
  assert.equal(requestSpecial(squad, 1, 0), "started");
  assert.equal(requestSpecial(squad, 2, 0.5), null);
  assert.equal(requestSpecial(squad, 1, 0.5), "held");
  assert.equal(requestSpecial(squad, 2, TOKENS.windup), "started");
});

test("the stall ladder replans at 1.5 s, then reverses and turns for 0.6 s", () => {
  const stall = createStall();
  const tank = { id: 7, x: 0, y: 0 };
  const events = [];
  const states = [];
  for (let step = 0; step <= 240; step += 1) states.push(trackStall(stall, tank, true, step * SIM.dt, events));
  const first = states.indexOf(1);
  const second = states.indexOf(2);
  assert.ok(Math.abs(first * SIM.dt - STALL.window) <= SIM.dt);
  assert.ok(Math.abs((second - first) * SIM.dt - STALL.escalate) <= SIM.dt);
  let reversing = 0;
  for (let k = second; states[k] === 2; k += 1) reversing += 1;
  assert.ok(Math.abs(reversing * SIM.dt - STALL.reverse) <= SIM.dt);
  assert.deepEqual(events.slice(0, 2).map((e) => [e.type, e.id, e.level]), [["enemy-stalled", 7, 1], ["enemy-stalled", 7, 2]]);
  tank.x = STALL.progress;
  const moving = createStall();
  for (let step = 0; step <= 240; step += 1) {
    tank.x = step * 0.05;
    assert.equal(trackStall(moving, tank, true, step * SIM.dt, null), 0);
  }
  assert.equal(trackStall(createStall(), tank, false, 0, null), 0);
});

test("steering deflects from tanks and walls sideways and never turns the route around", () => {
  const a = yard({ solids: [block({ material: "rock", height: "full", shape: box(0, 3, 6, 1) })] });
  const planner = createPlanner(a);
  const self = tankIn(planner, 1, "enemy", "basic", 0, 0);
  const rng = createSeededRng(11);
  const out = { x: 0, y: 0 };
  for (let k = 0; k < 400; k += 1) {
    const others = [self];
    for (let n = 0; n < 4; n += 1) {
      const other = tankIn(planner, n + 2, "enemy", "basic", (rng() * 2 - 1) * 3, (rng() * 2 - 1) * 3);
      if (Math.hypot(other.x, other.y) > 1.9) others.push(other);
    }
    const angle = rng() * 2 * Math.PI;
    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    const throttle = steer(planner.world, self, others, dir, out);
    assert.ok(Math.abs(Math.hypot(out.x, out.y) - 1) < 1e-9);
    assert.ok(out.x * dir.x + out.y * dir.y > 0, `case ${k} keeps the route ahead`);
    assert.ok(throttle >= 0 && throttle <= 1);
  }
});

test("a Sapper targets the masonry chunk the player hides behind, and a barrel whose blast holds the player", () => {
  const a = yard({
    solids: [wall({ material: "masonry", height: "full", path: polyline([[-6, 0], [6, 0]]) })],
    props: [barrel(10, 8)],
  });
  const planner = createPlanner(a);
  const squad = createSquad(a, planner);
  const sapper = tankIn(planner, 1, "enemy", "sapper", 1, -6);
  const player = tankIn(planner, 0, "player", "player", 0.5, 2);
  const target = sapperTarget(squad, sapper, player);
  assert.equal(target.kind, "chunk");
  const chunk = a.chunks[target.id];
  const [ax, ay] = chunk.a;
  const [bx, by] = chunk.b;
  const cross = (bx - ax) * (2 - ay) - (by - ay) * (0.5 - ax);
  const cross0 = (bx - ax) * (-6 - ay) - (by - ay) * (1 - ax);
  assert.ok(cross * cross0 < 0 && Math.min(ax, bx) <= 0.75 && Math.max(ax, bx) >= 0.75, `chunk ${target.id} lies on the line`);
  const brain = createBrain(sapper, "sapper", createSeededRng(1));
  thinkSquad(squad, [brain], [player, sapper], player, 0, 0, []);
  assert.deepEqual(brain.order.point, target.point);
  assert.equal(brain.order.fire, true);

  player.x = 10 + PROPS.barrel.blast - 1;
  player.y = 9;
  sapper.x = 10;
  sapper.y = -2;
  const near = sapperTarget(squad, sapper, player);
  assert.equal(near.kind, "barrel");
  assert.deepEqual(near.point, [10, 8]);
  player.x = 10 + PROPS.barrel.blast + 1;
  assert.notEqual(sapperTarget(squad, sapper, player)?.kind, "barrel");
});

test("the rear arc is the stern's 45° either side", () => {
  const victim = { x: 0, y: 0, fx: 0, fy: 1 };
  assert.equal(inRearArc(victim, 0, -5), true);
  assert.equal(inRearArc(victim, 3, -3.1), true);
  assert.equal(inRearArc(victim, 3, -2.9), false);
  assert.equal(inRearArc(victim, 0, 5), false);
});

test("a short proving-ground sweep holds the invariants and prints the same table twice", () => {
  const options = { seeds: 6, seconds: 30, seedBase: 41 };
  const a = formatArenaSweep(runArenaSweep(options));
  const b = formatArenaSweep(runArenaSweep(options));
  assert.equal(a, b);
  console.log(a);
  for (const bot of ["idle", "defender", "hunter"]) {
    for (let seed = 41; seed < 47; seed += 1) {
      const r = runArenaRound({ seed, bot, seconds: 30 });
      assert.ok(r.maxStall <= ARENA_SIM.stallLimit, `${bot} seed ${seed} stall ${r.maxStall}`);
      assert.equal(r.outside, 0);
      assert.ok(r.maxOverlap <= ARENA_SIM.overlapSlack, `${bot} seed ${seed} overlap ${r.maxOverlap}`);
      assert.ok(r.tokenMax <= r.cap && r.tokenOver === 0);
      assert.equal(r.specialOver, 0);
      assert.equal(r.glintOver, 0);
      assert.equal(r.units.length, ARENA_SIM.enemies);
    }
  }
});
