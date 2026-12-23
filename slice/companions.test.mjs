import assert from "node:assert/strict";
import test from "node:test";

import { menaceOf } from "./ai/troops.mjs";
import { arena, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { ARENA_REGISTRY } from "./arenas/registry.mjs";
import { armTank, armourClassOf, fireShell, zoneMultiplier } from "./ballistics.mjs";
import { COMPANION_IDS, companionGate, companionStaysOut, companionTank, openCompanions } from "./companions.mjs";
import { takeOff } from "./copters.mjs";
import { LANE_STAGE } from "./fixtures/lane-stage.mjs";
import { INTERCEPT_STAGE, RESCUE_STAGE } from "./fixtures/mission-stages.mjs";
import { createArenaSlice, normalizeAction, stepArenaSlice } from "./game-slice.mjs";
import { createGauntlet, gauntletDay } from "./gauntlet.mjs";
import { createTank } from "./kinematics.mjs";
import { lineDistance } from "./launch-tower.mjs";
import { LOADOUT_CHOICES, LOADOUT_SLOTS, normalizeLoadout } from "./loadout.mjs";
import { packActions, recordArenaRun, replayArena } from "./replay.mjs";
import { createStageBot } from "./sim-harness.mjs";
import { COMPANIONS, COPTER, GUNS, LOADOUT, SIM, TANK, UNITS } from "./tuning.mjs";
import { placeTurret, turretsOf } from "./turrets.mjs";

const IDLE = Object.freeze({ move: { x: 0, y: 0 }, aim: null, assist: false, fire: false });
const AWAKE = Object.freeze({ ...IDLE, aim: Object.freeze({ x: 0, y: -127 }) });
const LATER = [{ id: "later", gates: ["far"], trigger: { at: 9999 }, units: [{ unit: "basic" }] }];

const OPEN = Object.freeze({
  id: "companion-yard",
  name: "companion yard",
  arena: arena({
    level: 1,
    name: "companion yard",
    biome: "courtyard",
    landmark: "an open yard",
    tacticalIdea: "two tanks are more than one",
    size: { w: 60, h: 44 },
    outline: polygon([[-30, -22], [30, -22], [30, 22], [-30, 22]]),
    terrain: [],
    solids: [],
    props: [],
    cover: [],
    lamps: [],
    markers: { start: [0, 12], beacon: [-24, 16], gates: [gate("far", [26, -18])], perches: [], supply: [] },
  }),
  level: 1,
  par: 100,
  phases: [{ objective: { kind: "defend" }, cap: 3, beats: LATER }],
});

function start(who, stage = OPEN, options = {}) {
  const sim = createArenaSlice(stage, { seed: 5, loadout: { companion: who }, ...options });
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  for (const drone of sim.state.drones) drone.reload = Infinity;
  if (stage === OPEN) foe(sim, "basic", 28, -20, { hidden: true, invincible: Infinity });
  return sim;
}

function run(sim, seconds, action = IDLE) {
  const events = [];
  const steps = Math.round(seconds / SIM.dt);
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) events.push(...stepArenaSlice(sim, typeof action === "function" ? action(sim, k) : action));
  return events;
}

function command(sim) {
  return [...stepArenaSlice(sim, { ...IDLE, command: true }), ...stepArenaSlice(sim, IDLE)];
}

function turn(sim, x, y) {
  const { player } = sim.state;
  Object.assign(player, { fx: x, fy: y, tx: x, ty: y });
}

function foe(sim, unit, x, y, extra = {}) {
  const { ctx, state } = sim;
  const tank = armTank(createTank(ctx.world, { id: state.nextId, faction: "enemy", hull: UNITS[unit].hull, x, y, fx: 0, fy: 1 }), unit);
  state.nextId += 1;
  Object.assign(tank, { reload: Infinity, invincible: 0 }, extra);
  state.enemies.push(tank);
  return tank;
}

function strike(sim, tank) {
  const { state } = sim;
  tank.sp = 0.01;
  const { fx, fy } = tank;
  const enemy = foe(sim, "power", tank.x - 5 * fx, tank.y - 5 * fy, { sp: 500, spMax: 500 });
  fireShell(state.shells, enemy, [], { dx: fx, dy: fy });
  const events = run(sim, 1.5);
  state.enemies.splice(state.enemies.indexOf(enemy), 1);
  return events;
}

function of(events, type) {
  return events.filter((e) => e.type === type);
}

function gap(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

test("each companion drives in beside the player with its own tank, and only when chosen", () => {
  for (const who of COMPANION_IDS) {
    const sim = start(who);
    const crew = COMPANIONS.crew[who];
    const tank = companionTank(sim.state);
    assert.deepEqual([tank.unit, tank.sp, tank.spMax, tank.faction, tank.companion], [crew.unit, crew.sp, crew.sp, "player", who]);
    assert.equal(sim.state.companion.order, "follow");
    assert.equal(of(sim.events, "companion-joined")[0].who, who);
    assert.equal(sim.state.allies.length, 1);
  }
  const alone = createArenaSlice(OPEN, { seed: 5, loadout: { hull: "light" } });
  assert.equal("companion" in alone.state, false);
  assert.equal("companion" in alone.state.loadout, false);
  assert.equal("allies" in alone.state, false);
});

test("following keeps near the player, beside or behind the gun and never in its line", () => {
  for (const who of COMPANION_IDS) {
    const sim = start(who);
    for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0], [Math.SQRT1_2, -Math.SQRT1_2]]) {
      turn(sim, x, y);
      run(sim, 6, () => ({ ...IDLE, aim: { x: sim.state.player.x + 20 * x, y: sim.state.player.y + 20 * y } }));
      const { player } = sim.state;
      const tank = companionTank(sim.state);
      const d = gap(tank, player);
      const ahead = ((tank.x - player.x) * player.tx + (tank.y - player.y) * player.ty) / d;
      assert.ok(d >= 2 * TANK.radius && d <= COMPANIONS.follow.far + COMPANIONS.stand, `${who} stands ${d.toFixed(1)} m away`);
      assert.ok(ahead < Math.cos(Math.PI / 6), `${who} stands ${ahead.toFixed(2)} into the line of fire`);
    }
  }
});

test("following catches up with a player who drives off, and never pushes a parked one", () => {
  for (const who of COMPANION_IDS) {
    const sim = start(who);
    const { player } = sim.state;
    const from = { x: player.x, y: player.y };
    run(sim, 8);
    assert.ok(gap(player, from) < 1e-9, `${who} moved the parked player by ${gap(player, from)}`);
    run(sim, 6, { ...IDLE, move: { x: 127, y: 0 } });
    assert.ok(gap(player, from) > COMPANIONS.follow.far + COMPANIONS.stand);
    run(sim, 4);
    assert.ok(gap(companionTank(sim.state), player) <= COMPANIONS.follow.far + COMPANIONS.stand, `${who} fell behind`);
  }
});

test("a companion in the way is moved aside by the player, and the player is not slowed", () => {
  const drive = (blocked) => {
    const sim = start("anvil");
    const { player } = sim.state;
    const tank = companionTank(sim.state);
    command(sim);
    sim.state.companion.spot = null;
    Object.assign(tank, blocked ? { x: player.x + 2.6, y: player.y } : { x: player.x, y: player.y - 12 });
    sim.state.companion.at = [tank.x, tank.y];
    run(sim, 1.5, { ...IDLE, move: { x: 127, y: 0 } });
    return player.x;
  };
  assert.ok(Math.abs(drive(true) - drive(false)) < 0.15, `${drive(true)} m against ${drive(false)} m`);
});

test("one command holds the place, the next one follows again, and a held key counts once", () => {
  const sim = start("wrench");
  const { player } = sim.state;
  run(sim, 2);
  const at = [player.x, player.y];
  const held = run(sim, 1, { ...IDLE, command: true });
  assert.deepEqual(of(held, "companion-order").map((e) => e.order), ["hold"]);
  assert.deepEqual(sim.state.companion.at, at);
  run(sim, 7, { ...IDLE, move: { x: 127, y: 0 } });
  const tank = companionTank(sim.state);
  assert.ok(gap(player, tank) > COMPANIONS.follow.far + 5, "the player is gone");
  assert.ok(Math.hypot(tank.x - at[0], tank.y - at[1]) < 5, "the companion stays where the order was given");
  assert.deepEqual(of(command(sim), "companion-order").map((e) => e.order), ["follow"]);
  run(sim, 8);
  assert.ok(gap(player, tank) <= COMPANIONS.follow.far + COMPANIONS.stand);
  assert.equal(normalizeAction({ command: "yes" }).command, undefined);
  assert.equal(normalizeAction({ command: true }).command, true);
});

test("a companion told to hold on a road stands beside it", () => {
  for (const [stage, road] of [[INTERCEPT_STAGE, INTERCEPT_STAGE.phases[0].objective.path], [LANE_STAGE, LANE_STAGE.phases[0].objective.lanes[0].path]]) {
    const sim = start("anvil", stage, { lives: 5 });
    const { player } = sim.state;
    const k = Math.floor(road.length / 2);
    Object.assign(player, { x: (road[k][0] + road[k - 1][0]) / 2, y: (road[k][1] + road[k - 1][1]) / 2, vx: 0, vy: 0 });
    assert.ok(lineDistance(road, player.x, player.y) < 0.5);
    command(sim);
    const { spot } = sim.state.companion;
    assert.ok(lineDistance(road, ...spot) >= COMPANIONS.road, `${stage.id} parks at ${spot}`);
    assert.ok(Math.hypot(spot[0] - player.x, spot[1] - player.y) < 9);
  }
});

test("a companion does not stop a convoy", () => {
  const drive = (loadout) => {
    const stage = ARENA_REGISTRY.find((e) => e.stage.phases[0].objective.kind === "escort").stage;
    const sim = createArenaSlice(stage, { seed: 5, loadout });
    sim.state.director.fired.fill(true);
    const { convoy, player } = sim.state;
    if (loadout) {
      const tank = companionTank(sim.state);
      command(sim);
      Object.assign(tank, { x: convoy.x + convoy.fx * 3, y: convoy.y + convoy.fy * 3 });
    }
    player.invincible = Infinity;
    const from = { x: convoy.x, y: convoy.y };
    run(sim, 6);
    return gap(convoy, from);
  };
  const free = drive(null);
  assert.ok(free > 0);
  assert.ok(drive({ companion: "anvil" }) >= free - 0.5, "the convoy drives on");
});

test("the sparrow marks what she looks at, one at a time, and lets go after some seconds", () => {
  const sim = start("sparrow");
  const { state } = sim;
  const first = foe(sim, "basic", 4, -4, { sp: 500, spMax: 500 });
  const events = run(sim, 4);
  assert.deepEqual([...new Set(of(events, "target-marked").map((e) => e.enemy))], [first.id]);
  assert.equal(first.spotted, COMPANIONS.mark.damage);
  const second = foe(sim, "mortar", 8, -4, { sp: 500, spMax: 500 });
  run(sim, 4);
  assert.equal(state.companion.mark.id, second.id, "the mortar is the worse one");
  assert.equal(first.spotted, undefined, "one mark at a time");
  assert.equal([first, second].filter((t) => t.spotted).length, 1);
  state.enemies.splice(state.enemies.indexOf(second), 1);
  first.hidden = true;
  run(sim, SIM.dt);
  assert.equal(state.companion.mark, null, "a fallen target keeps no mark");
  first.hidden = false;
  run(sim, 4);
  assert.equal(state.companion.mark.id, first.id);
  first.hidden = true;
  run(sim, COMPANIONS.mark.seconds - 1);
  assert.equal(state.companion.mark.id, first.id, "the mark stays for some seconds");
  run(sim, 1.5);
  assert.equal(state.companion.mark, null, "then it runs out");
  assert.equal("spotted" in first, false);
});

test("a marked enemy takes a quarter more damage from the player", () => {
  const hit = (marked) => {
    const sim = start("wrench");
    const { state } = sim;
    companionTank(state).reload = Infinity;
    const enemy = foe(sim, "basic", 0, 0, { sp: 500, spMax: 500 });
    if (marked) enemy.spotted = COMPANIONS.mark.damage;
    fireShell(state.shells, state.player, [], { dx: 0, dy: -1 });
    run(sim, 1);
    return enemy.spMax - enemy.sp;
  };
  const plain = hit(false);
  assert.ok(plain > 0);
  assert.ok(Math.abs(hit(true) / plain - 1.25) < 1e-6, `${hit(true)} against ${plain}`);
});

test("specialists, elites and heavies come before plain tanks, and a building is never marked", () => {
  const basic = menaceOf({ unit: "basic" });
  for (const unit of ["mortar", "mender", "aegis", "rail", "armor", "transport", "command"]) assert.ok(menaceOf({ unit }) > basic + COMPANIONS.mark.keep, unit);
  assert.ok(menaceOf({ unit: "basic", ace: 0 }) > basic + COMPANIONS.mark.keep);
  assert.ok(menaceOf({ unit: "armor", boss: true }) > menaceOf({ unit: "armor" }));
  const sim = start("sparrow", LANE_STAGE);
  const base = sim.state.strongpoints.find((s) => s.base !== "own" && s.sp > 0);
  sim.state.enemies.length = 0;
  Object.assign(sim.state.player, { x: base.x, y: base.y + 12 });
  Object.assign(companionTank(sim.state), { x: base.x + 4, y: base.y + 10 });
  const events = run(sim, 6);
  assert.ok(of(events, "target-marked").every((e) => e.enemy !== base.id));
});

test("the wrench repairs a player who is out of the fight, slowly, and not from afar", () => {
  const sim = start("wrench");
  const { state } = sim;
  const { player } = state;
  run(sim, 2);
  player.sp = 1;
  state.upgrades.drone.lastHit = state.time;
  const early = run(sim, COMPANIONS.mend.wait - 0.5);
  assert.equal(of(early, "companion-mended").length, 0, "the last hit is too fresh");
  const { interval } = COMPANIONS.mend;
  const events = run(sim, 2 * interval.player + 1, AWAKE);
  const mends = of(events, "companion-mended");
  assert.ok(mends.length >= 2 && mends.every((e) => e.kind === "player" && e.amount <= COMPANIONS.mend.sp));
  assert.ok(mends[1].at - mends[0].at >= interval.player - 1e-6);
  player.sp = player.spMax;
  assert.equal(of(run(sim, interval.player + 1, AWAKE), "companion-mended").length, 0, "a whole tank needs nothing");
  player.sp = 1;
  command(sim);
  const tank = companionTank(state);
  Object.assign(player, { x: -20, y: -16 });
  assert.ok(gap(tank, player) > COMPANIONS.mend.reach);
  assert.equal(of(run(sim, interval.player + 1, AWAKE), "companion-mended").length, 0, "too far away");
});

test("a repair pickup gives more than the wrench does in half a minute", () => {
  assert.ok((30 / COMPANIONS.mend.interval.player) * COMPANIONS.mend.sp < 3);
});

test("the wrench also repairs the beacon, turrets and allied troops, but not himself or an enemy", () => {
  const sim = start("wrench", OPEN, { loadout: { companion: "wrench", support: "turret" } });
  const { state } = sim;
  Object.assign(state.player, { x: -20, y: 13 });
  Object.assign(companionTank(state), { x: -21, y: 10 });
  command(sim);
  run(sim, 1);
  state.beacon.sp -= 3;
  assert.deepEqual([...new Set(of(run(sim, COMPANIONS.mend.interval.beacon + 1, AWAKE), "companion-mended").map((e) => e.kind))], ["beacon"]);
  state.beacon.sp = state.beacon.spMax;
  state.pickups.supportCharges = 1;
  assert.ok(placeTurret(sim, []));
  const [turret] = turretsOf(state);
  turret.sp = 1;
  const enemy = foe(sim, "basic", -16, 6, { sp: 1 });
  enemy.hidden = true;
  const tank = companionTank(state);
  tank.sp = 2;
  const mended = of(run(sim, 2 * COMPANIONS.mend.interval.ally + 1, AWAKE), "companion-mended");
  assert.ok(mended.length >= 2);
  assert.ok(mended.every((e) => e.kind === "ally" && e.target === turret.id));
  assert.equal(tank.sp, 2);
  assert.equal(enemy.sp, 1);
});

test("enemies near the anvil aim at him, and those farther off keep to the player", () => {
  const { draw } = COMPANIONS.crew.anvil;
  const stage = { ...OPEN, id: "companion-draw", phases: [{ ...OPEN.phases[0], beats: [{ ...LATER[0], trigger: { at: 0 } }] }] };
  const aims = (who, distance) => {
    const sim = start(who, stage);
    const { state } = sim;
    const ally = companionTank(state);
    command(sim);
    run(sim, 1);
    const events = run(sim, 10, () => {
      Object.assign(state.player, { x: -4, y: 4 });
      Object.assign(ally, { x: 4, y: 4, sp: ally.spMax, reload: Infinity });
      Object.assign(state.companion, { at: [4, 4], spot: [4, 4] });
      state.troops[0].order.at = [4, 4];
      for (const enemy of state.enemies) Object.assign(enemy, { x: 0, y: 4 - distance, invincible: 60 });
      return IDLE;
    });
    const glints = of(events, "barrel-glint").filter((e) => e.owner !== ally.id);
    assert.ok(glints.length > 0);
    return glints.filter((e) => e.target === ally.id).length / glints.length;
  };
  assert.equal(aims("anvil", draw - 3), 1);
  assert.equal(aims("wrench", draw - 3), 0);
  assert.equal(aims("anvil", draw + 3), 0);
});

test("the anvil has the strongest front and the most armour of them all", () => {
  const { anvil, ...others } = COMPANIONS.crew;
  assert.ok(Object.values(others).every(({ sp }) => anvil.sp > sp));
  const front = (who) => {
    const tank = companionTank(start(who).state);
    return zoneMultiplier(tank, armourClassOf(tank, "front"), "front");
  };
  assert.ok(["sparrow", "wrench", "swift"].every((who) => front("anvil") < front(who)), COMPANION_IDS.map(front).join());
});

const WALLED = Object.freeze({
  ...OPEN,
  arena: arena({ ...OPEN.arena, solids: [wall({ material: "steel", height: "full", path: polyline([[-12, 0], [12, 0]]) })] }),
});

test("the swift flies low over open ground, rises over a wall and pushes nobody", () => {
  const sim = start("swift", WALLED);
  const { player } = sim.state;
  run(sim, 3);
  const tank = companionTank(sim.state);
  assert.ok(Math.abs(tank.air - COPTER.air.low) < 0.05, `${tank.air} m over the ground beside the player`);
  Object.assign(player, { x: 0, y: -14 });
  let over = 0;
  run(sim, 6, () => {
    if (Math.abs(tank.y) < 0.4) over = tank.air;
    return AWAKE;
  });
  assert.ok(over > COPTER.air.over, `${over} m over the wall`);
  assert.ok(gap(tank, player) < COMPANIONS.follow.far + COMPANIONS.stand);
  const from = { x: player.x, y: player.y };
  Object.assign(tank, { x: player.x, y: player.y });
  run(sim, 0.2);
  assert.ok(gap(player, from) < 1e-9);
});

test("the swift shoots what flies before anything else, over a wall as well, and nothing on the ground behind one", () => {
  const sim = start("swift", WALLED);
  foe(sim, "basic", 4, -4, { sp: 99, spMax: 99 });
  const tank = companionTank(sim.state);
  const troop = sim.state.troops.find((t) => t.id === tank.id);
  const quiet = run(sim, 4, AWAKE);
  assert.equal(troop.target, null, "the wall hides the tank");
  assert.equal(of(quiet, "shot-fired").filter((e) => e.owner === tank.id).length, 0);
  foe(sim, "basic", 5, 10, { sp: 99, spMax: 99 });
  run(sim, 1, AWAKE);
  assert.notEqual(troop.target, null);
  const copter = takeOff(foe(sim, "copter", 6, -4));
  const log = run(sim, 14, AWAKE);
  assert.ok(of(log, "tank-destroyed").some((e) => e.target === copter.id && e.owner === tank.id), "she brings the helicopter down");
});

test("a shell hits the swift while she stands low and passes below her while she is high", () => {
  for (const [air, hits] of [[COPTER.air.low, 1], [COPTER.air.cruise, 0]]) {
    const sim = start("swift");
    run(sim, 3);
    const tank = companionTank(sim.state);
    tank.air = air;
    const shooter = foe(sim, "basic", tank.x + 4, tank.y);
    fireShell(sim.state.shells, shooter, [], { dx: -1, dy: 0 });
    const log = run(sim, 0.45, () => {
      tank.air = air;
      return IDLE;
    });
    assert.equal(of(log, "tank-hit").filter((e) => e.target === tank.id).length, hits, `${air} m`);
  }
});

test("a fallen companion warns, comes back after its time from the base, and is never an ally lost", () => {
  for (const who of COMPANION_IDS) {
    const sim = start(who);
    const { state } = sim;
    run(sim, 2);
    const lives = state.pickups.lives;
    const events = strike(sim, companionTank(state));
    const [down] = of(events, "companion-down");
    assert.ok(down, `${who} fell`);
    assert.equal(of(events, "ally-destroyed").length, 0);
    assert.equal(companionTank(state), null);
    const back = run(sim, COMPANIONS.back + 1);
    const [warning] = of(back, "companion-returning");
    const [joined] = of(back, "companion-joined");
    assert.ok(Math.abs(warning.at - down.at - (COMPANIONS.back - COMPANIONS.warn)) < 0.05);
    assert.ok(Math.abs(joined.at - down.at - COMPANIONS.back) < 0.05);
    const [bx, by] = OPEN.arena.markers.beacon;
    assert.ok(Math.hypot(warning.x - bx, warning.y - by) < 1e-9);
    assert.ok(Math.hypot(joined.x - bx, joined.y - by) < 6);
    assert.equal(companionTank(state).sp, COMPANIONS.crew[who].sp);
    assert.equal(state.pickups.lives, lives);
    assert.equal(state.outcome, null);
  }
});

test("the return is from the own headquarters in a lane battle, and from the start where there is no base", () => {
  for (const [stage, [bx, by]] of [[LANE_STAGE, LANE_STAGE.phases[0].objective.own.hq.at], [INTERCEPT_STAGE, INTERCEPT_STAGE.arena.markers.start]]) {
    const sim = start("anvil", stage);
    run(sim, 2);
    const events = [...strike(sim, companionTank(sim.state)), ...run(sim, COMPANIONS.back + 1)];
    const [joined] = of(events, "companion-joined");
    assert.ok(Math.hypot(joined.x - bx, joined.y - by) < 8, `${stage.id}: ${joined.x},${joined.y}`);
  }
});

test("a companion's shell does its share of the gun's damage", () => {
  const sim = start("sparrow");
  const { state } = sim;
  const tank = companionTank(state);
  foe(sim, "armor", tank.x + 6, tank.y - 8);
  const damage = new Set();
  run(sim, 6, () => {
    for (const s of state.shells.shells) if (s.owner === tank.id) damage.add(s.damage);
    return AWAKE;
  });
  assert.deepEqual([...damage], [GUNS[tank.gun].damage * COMPANIONS.damage]);
});

test("an order given while the companion is away is kept for its return", () => {
  const sim = start("sparrow");
  const { state } = sim;
  run(sim, 1);
  strike(sim, companionTank(state));
  assert.equal(state.companion.id, null);
  command(sim);
  const { at } = state.companion;
  Object.assign(state.player, { x: 22, y: -10 });
  run(sim, COMPANIONS.back + 6);
  const back = companionTank(state);
  assert.equal(state.companion.order, "hold");
  assert.ok(Math.hypot(back.x - at[0], back.y - at[1]) < 5);
});

test("the player's shells do not hurt a companion", () => {
  for (const who of COMPANION_IDS) {
    const sim = start(who);
    const { state } = sim;
    run(sim, 1);
    const tank = companionTank(state);
    command(sim);
    Object.assign(tank, { x: state.player.x, y: state.player.y - 6 });
    state.companion.at = [tank.x, tank.y];
    const events = run(sim, 4, () => ({ ...IDLE, aim: { x: tank.x, y: tank.y }, fire: true }));
    assert.ok(of(events, "shot-fired").some((e) => e.owner === state.player.id));
    assert.equal(tank.sp, tank.spMax, who);
  }
});

test("a companion rests while the player does nothing, and fights on at the first input", () => {
  for (const who of COMPANION_IDS) {
    const sim = start(who);
    const { state } = sim;
    foe(sim, "basic", 2, 2, { sp: 9999, spMax: 9999 });
    state.player.sp = 1;
    const mine = (events) => events.filter((e) => (e.type === "shot-fired" && e.owner === state.companion.id) || e.type === "companion-mended").length;
    assert.ok(mine(run(sim, COMPANIONS.rest - 1)) > 0, `${who} fights at first`);
    run(sim, 4);
    assert.equal(mine(run(sim, 20)), 0, `${who} rests`);
    assert.equal(state.companion.mark ?? null, null);
    run(sim, SIM.dt, AWAKE);
    assert.ok(mine(run(sim, COMPANIONS.rest - 1)) > 0, `${who} fights again`);
  }
});

test("a player who does nothing still loses with any companion", () => {
  for (const id of ["stage-01", "stage-05"]) {
    const { stage } = ARENA_REGISTRY.find((e) => e.stage.id === id);
    for (const who of COMPANION_IDS) {
      const sim = createArenaSlice(stage, { seed: 11, loadout: { companion: who } });
      run(sim, 600);
      assert.equal(sim.state.outcome, "game-over", `${id} with ${who}`);
    }
  }
});

test("a stage that frees a character offers no companion of that name", () => {
  const [phase] = RESCUE_STAGE.phases;
  const with_ = (name) => ({ ...RESCUE_STAGE, id: `frees-${name}`, phases: [{ ...phase, objective: { ...phase.objective, captives: [{ ...phase.objective.captives[0], name }] } }] });
  for (const who of COMPANION_IDS) {
    const stage = with_(COMPANIONS.crew[who].name);
    for (const other of COMPANION_IDS) {
      assert.equal(companionStaysOut(stage, other), other === who);
      const sim = createArenaSlice(stage, { seed: 5, loadout: { companion: other } });
      assert.equal("companion" in sim.state, other !== who);
      assert.equal("companion" in sim.state.loadout, other !== who);
    }
  }
  const south = ARENA_REGISTRY.find((e) => e.stage.id === "south-gate");
  if (south) assert.deepEqual(COMPANION_IDS.filter((who) => companionStaysOut(south.stage, who)), ["sparrow"]);
});

test("a companion opens once the stage before its own is cleared, and never while that stage is missing", () => {
  const line = (...ids) => ids.map((id, k) => ({ number: k + 1, stage: { id } }));
  const full = line("a", "b", "south-gate", "c", "d", "stage-03", "e", "oasis", "f", "old-dam");
  assert.deepEqual(openCompanions([], full), []);
  assert.deepEqual(openCompanions(["a"], full), []);
  assert.deepEqual(openCompanions(["a", "b"], full), ["sparrow"]);
  assert.deepEqual(openCompanions(["b", "d"], full), ["sparrow", "wrench"]);
  assert.deepEqual(openCompanions(["b", "d", "e"], full), ["sparrow", "wrench", "anvil"]);
  assert.deepEqual(COMPANION_IDS.map((who) => companionGate(who, full).number), [2, 5, 7, 9]);
  assert.deepEqual(openCompanions(["f"], full), ["swift"]);
  const short = line("a", "south-gate", "stage-03");
  assert.equal(companionGate("anvil", short), null);
  assert.deepEqual(openCompanions(["a", "south-gate", "stage-03"], short), ["sparrow", "wrench"]);
});

test("the choice is stored with the loadout, and unknown, locked or missing ones mean nobody", () => {
  assert.deepEqual(LOADOUT_CHOICES.companion.map((c) => c.id), ["none", ...COMPANION_IDS]);
  assert.equal(LOADOUT_SLOTS.includes("companion"), false);
  const plain = { ...LOADOUT.start };
  for (const value of [null, {}, { companion: "none" }, { companion: "fox" }, { companion: "toString" }, { companion: 3 }]) assert.deepEqual(normalizeLoadout(value), plain);
  assert.deepEqual(normalizeLoadout({ companion: "wrench" }), { ...plain, companion: "wrench" });
  assert.deepEqual(normalizeLoadout({ companion: "wrench" }, { companions: ["sparrow"] }), plain);
  assert.deepEqual(normalizeLoadout({ companion: "sparrow" }, { companions: ["sparrow"] }), { ...plain, companion: "sparrow" });
});

test("a run without a companion is the same run to the last bit, also with the command pressed", () => {
  const { stage } = ARENA_REGISTRY.find((e) => e.stage.id === "stage-01");
  const drive = (loadout, extra = {}) => {
    const sim = createArenaSlice(stage, { seed: 7, loadout });
    const bot = createStageBot("stage");
    const hashes = [];
    for (let k = 0; k < 1800; k += 1) {
      stepArenaSlice(sim, { ...bot(sim), ...extra });
      if (k % 300 === 299) hashes.push(arenaHash(sim));
    }
    return hashes;
  };
  const bare = drive(null);
  assert.deepEqual(drive({ companion: "none" }), bare);
  assert.deepEqual(drive(null, { command: true }), bare);
});

test("a run with a companion survives a snapshot in the middle, and one saved without a companion still loads", () => {
  const { stage } = ARENA_REGISTRY.find((e) => e.stage.id === "stage-01");
  for (const who of COMPANION_IDS) {
    const sim = createArenaSlice(stage, { seed: 9, loadout: { companion: who } });
    const bot = createStageBot("stage");
    const act = (s, k) => ({ ...bot(s), command: k % 400 === 0 });
    for (let k = 0; k < 1500; k += 1) stepArenaSlice(sim, act(sim, k));
    companionTank(sim.state) ?? assert.fail("the companion is there");
    const copy = hydrateArenaSnapshot(JSON.parse(JSON.stringify(captureArenaSnapshot(sim))));
    assert.equal(arenaHash(copy), arenaHash(sim));
    for (let k = 1500; k < 2100; k += 1) {
      const action = act(sim, k);
      stepArenaSlice(sim, action);
      stepArenaSlice(copy, action);
    }
    assert.equal(arenaHash(copy), arenaHash(sim), who);
  }
  const old = JSON.parse(JSON.stringify(captureArenaSnapshot(createArenaSlice(stage, { seed: 9 }))));
  assert.equal(hydrateArenaSnapshot(old).state.companion, undefined);
});

test("a replay keeps the companion and the orders", () => {
  const { stage } = ARENA_REGISTRY.find((e) => e.stage.id === "stage-01");
  const actions = Array.from({ length: 900 }, (_, k) => ({ ...IDLE, move: { x: k % 240 < 120 ? 127 : -127, y: 0 }, command: k % 300 === 40 }));
  const record = recordArenaRun(stage, { seed: 4, loadout: { companion: "sparrow" } }, actions);
  assert.equal(record.loadout.companion, "sparrow");
  assert.ok(packActions(actions).some(([, a]) => a.command === true));
  const again = replayArena(JSON.parse(JSON.stringify(record)));
  assert.ok(again.matches);
  assert.equal(again.events.filter((e) => e.type === "companion-order").length, 3);
});

test("the expedition takes the companion along on every stage", () => {
  const registry = ARENA_REGISTRY.filter((e) => ["stage-01", "stage-02"].includes(e.stage.id));
  const run_ = createGauntlet({ day: gauntletDay("2026-12-22"), registry });
  const sim = run_.begin({ loadout: { companion: "wrench" } });
  assert.equal(companionTank(sim.state).companion, "wrench");
});
