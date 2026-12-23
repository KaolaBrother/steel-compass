import assert from "node:assert/strict";
import test from "node:test";

import { arc, arena, gate, polygon, polyline, wall } from "./arena/spec.mjs";
import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { LEGACY_STAGE_IDS, registeredStage } from "./arenas/registry.mjs";
import { gapHeading } from "./crown.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { armTank, fireShell } from "./ballistics.mjs";
import { createTank } from "./kinematics.mjs";
import { towerOf } from "./launch-tower.mjs";
import { LOADOUT_CHOICES, LOADOUT_SLOTS, fortifyTargets, isUnlocked, lobPose, loadoutUnlocks, normalizeLoadout } from "./loadout.mjs";
import { syncWorldProps } from "./world-props.mjs";
import { ARENA_VIEW, BIG_GUN, GUNS, HULLS, LOADOUT, MOMENTUM, PICKUP, SIM, SUPPORT, UNITS, UNLOCKS, UPGRADES } from "./tuning.mjs";

const DT = SIM.dt;
const steps = (seconds) => Math.round(seconds / DT);

function yard({ solids = [], beacon = [-24, 14] } = {}) {
  return arena({
    level: 1,
    name: "loadout yard",
    biome: "courtyard",
    landmark: "an open yard with one wall",
    tacticalIdea: "measure one weapon at a time",
    size: { w: 60, h: 40 },
    outline: polygon([[-30, -20], [30, -20], [30, 20], [-30, 20]]),
    terrain: [],
    solids,
    props: [],
    cover: [],
    lamps: [],
    markers: { start: [-10, 0], beacon, gates: [gate("far", [26, 16])], perches: [], supply: [] },
  });
}

function stageOf(spec, id = "loadout-yard") {
  return Object.freeze({
    id,
    name: "loadout yard",
    arena: spec,
    level: 1,
    par: 100,
    phases: [{ objective: { kind: "defend" }, cap: 3, beats: [{ id: "later", gates: ["far"], trigger: { at: 999 }, units: [{ unit: "basic" }] }] }],
  });
}

const OPEN = stageOf(yard());
const WALLED = stageOf(yard({ solids: [wall({ material: "masonry", height: "full", path: polyline([[-2, -6], [-2, 6]]) })] }), "loadout-walled");
const RINGED = stageOf(yard({ beacon: [12, 0], solids: [wall({ material: "masonry", height: "full", path: arc(12, 0, 1.6, 0, 360) }), wall({ material: "masonry", height: "full", path: polyline([[-20, -10], [-20, 10]]) })] }), "loadout-ringed");

function sim(stage, loadout, seed = 3, build = []) {
  const s = createArenaSlice(stage, { seed, loadout, build });
  s.state.player.invincible = 0;
  s.state.player.invincibleSource = null;
  return s;
}

function grounded(s) {
  for (const drone of s.state.drones) drone.reload = Infinity;
  return s;
}

function face(tank, x, y) {
  const l = Math.hypot(x, y);
  tank.fx = x / l;
  tank.fy = y / l;
  tank.tx = tank.fx;
  tank.ty = tank.fy;
}

function dummy(s, unit, x, y, fx = 0, fy = 1) {
  const { ctx, state } = s;
  const tank = armTank(createTank(ctx.world, { id: state.nextId, faction: "enemy", hull: UNITS[unit].hull, x, y, fx, fy }), unit);
  state.nextId += 1;
  state.enemies.push(tank);
  return tank;
}

function run(s, action, n) {
  const log = [];
  for (let k = 0; k < n && s.state.outcome === null; k += 1) {
    const events = stepArenaSlice(s, typeof action === "function" ? action(k) : action);
    for (const e of events) log.push({ step: k, ...e });
  }
  return log;
}

test("the starting loadout is the Vanguard with the cannon and the missile strike, as v9's player", () => {
  assert.deepEqual(LOADOUT.start, { hull: "vanguard", gun: "cannon", support: "missiles", drone: "gun" });
  const s = createArenaSlice(OPEN, { seed: 1 });
  const p = s.state.player;
  assert.deepEqual(s.state.loadout, { hull: "vanguard", gun: "cannon", support: "missiles" });
  assert.equal(p.hull, UNITS.player.hull);
  assert.equal(p.gun, UNITS.player.gun);
  assert.equal(p.sp, UNITS.player.sp);
  assert.equal(p.armor, UNITS.player.armor);
  assert.equal(p.frontArmor, undefined);
  for (const slot of LOADOUT_SLOTS) {
    for (const choice of LOADOUT_CHOICES[slot]) {
      assert.ok(UNLOCKS[slot][choice.id], `${slot} ${choice.id} has a price`);
      assert.match(choice.name, /[一-鿿]/);
      assert.match(choice.desc, /[一-鿿]/);
    }
    assert.deepEqual(LOADOUT_CHOICES[slot].map((c) => c.id).sort(), Object.keys(UNLOCKS[slot]).sort());
  }
});

test("the Scout is fast and light: 8.5 m/s, a 480°/s turret and 6 SP", () => {
  const s = sim(OPEN, { hull: "scout" });
  const p = s.state.player;
  assert.equal(p.sp, LOADOUT.hulls.scout.sp);
  assert.equal(p.sp, 6);
  face(p, 1, 0);
  run(s, { move: { x: 127, y: 0 } }, steps(2));
  assert.ok(Math.abs(p.drive - HULLS.scout.topSpeed) < 1e-6, `drive ${p.drive}`);
  assert.equal(HULLS.scout.topSpeed, 8.5);
  const slew = (loadout) => {
    const t = sim(OPEN, loadout);
    const q = t.state.player;
    face(q, 0, 1);
    dummy(t, "armor", q.x + 0.01, q.y - 12, 1, 0);
    let k = 0;
    while (q.ty > -0.9999 && k < 200) {
      stepArenaSlice(t, {});
      k += 1;
    }
    return k * DT;
  };
  const scout = slew({ hull: "scout" });
  const vanguard = slew({ hull: "vanguard" });
  assert.ok(Math.abs(scout - 180 / 480) < 2 * DT, `scout half turn ${scout}`);
  assert.ok(Math.abs(vanguard - 180 / 400) < 2 * DT, `vanguard half turn ${vanguard}`);
});

test("the Bastion's front is one armour class higher: a frontal shell bounces where the Vanguard takes damage", () => {
  const hit = (loadout, from) => {
    const s = grounded(sim(OPEN, loadout));
    const p = s.state.player;
    face(p, 1, 0);
    const shooter = dummy(s, "basic", p.x + from[0] * 8, p.y + from[1] * 8, -from[0], -from[1]);
    fireShell(s.state.shells, shooter, [], { dx: -from[0], dy: -from[1] });
    const log = run(s, {}, steps(1));
    return { log: log.filter((e) => e.type === "armour-hit" && e.target === p.id), sp: p.sp, spMax: p.spMax };
  };
  const front = hit({ hull: "bastion" }, [1, 0]);
  assert.equal(front.spMax, 12);
  assert.equal(front.log.length, 1);
  assert.equal(front.log[0].zone, "front");
  assert.equal(front.log[0].multiplier, 0);
  assert.equal(front.sp, 12);
  const side = hit({ hull: "bastion" }, [0, 1]);
  assert.equal(side.log[0].zone, "side");
  assert.ok(side.sp < 12);
  const vanguard = hit({ hull: "vanguard" }, [1, 0]);
  assert.equal(vanguard.log[0].zone, "front");
  assert.equal(vanguard.log[0].multiplier, 0.5);
  assert.ok(vanguard.sp < vanguard.spMax);
  const s = sim(OPEN, { hull: "bastion" });
  face(s.state.player, 1, 0);
  run(s, { move: { x: 127, y: 0 } }, steps(2));
  assert.ok(Math.abs(s.state.player.drive - 5) < 1e-6);
});

test("the Autocannon spends its big-cannon charges four rounds a second", () => {
  const s = sim(OPEN, { gun: "autocannon" });
  const p = s.state.player;
  face(p, 1, 0);
  dummy(s, "armor", p.x + 12, p.y, -1, 0);
  const log = run(s, { fire: true, aim: { x: 127, y: 0 } }, steps(3));
  const shots = log.filter((e) => e.type === "shot-fired" && e.owner === p.id && e.kind === "big").map((e) => e.step * DT);
  assert.equal(shots.length, BIG_GUN.max);
  for (let k = 1; k < shots.length; k += 1) assert.ok(Math.abs(shots[k] - shots[k - 1] - GUNS.autocannon.reload) < 1.5 * DT);
  assert.ok(GUNS.autocannon.damage < GUNS.cannon.damage);
  assert.equal(1 / GUNS.autocannon.reload, 4);
});

test("the Howitzer's shell clears a full wall and bursts on the aim point; the cannon's stops on the wall", () => {
  const lob = sim(WALLED, { gun: "howitzer" });
  const p = lob.state.player;
  face(p, 1, 0);
  const target = dummy(lob, "basic", 4, 0, 0, 1);
  const shots = [];
  const log = run(lob, (k) => {
    const want = k === 0 ? { fire: true, aim: { x: 127, y: 0 }, aimPoint: { x: 4, y: 0 } } : {};
    if (lob.state.lobs.length > 0) shots.push(lobPose(lob.state.lobs[0]));
    return want;
  }, steps(2));
  assert.equal(log.filter((e) => e.type === "wall-hit" && e.owner === p.id).length, 0, "nothing of the lob touches the wall");
  const impact = log.find((e) => e.type === "mortar-impact" && e.gun === "howitzer");
  assert.ok(impact, "the shell lands");
  assert.ok(Math.abs(impact.x - 4) < 1e-9 && Math.abs(impact.y) < 1e-9, "on the aim point");
  assert.ok(Math.abs(impact.step * DT - 14 / GUNS.howitzer.speed) < 2 * DT, `after its flight ${impact.step * DT}`);
  const overWall = shots.find((pose) => Math.abs(pose.x - -2) < 0.3);
  assert.ok(overWall.h > ARENA_VIEW.heights.full, `the arc clears the wall: ${overWall.h}`);
  assert.ok(log.some((e) => e.type === "tank-hit" && e.target === target.id && e.cause === "splash" && e.damage > 0));
  const direct = sim(WALLED, { gun: "cannon" });
  face(direct.state.player, 1, 0);
  const other = dummy(direct, "basic", 4, 0, 0, 1);
  const shell = run(direct, (k) => (k === 0 ? { fire: true, aim: { x: 127, y: 0 } } : {}), steps(2));
  assert.ok(shell.some((e) => e.type === "wall-hit" && e.material === "masonry"));
  assert.equal(other.sp, UNITS.basic.sp);
});

test("the Railgun charges for 0.8 s, then pierces masonry and exactly one tank", () => {
  const s = sim(WALLED, { gun: "railgun" });
  const p = s.state.player;
  face(p, 1, 0);
  const row = [2, 5, 8].map((x) => dummy(s, "armor", x, 0, 0, 1));
  const log = run(s, (k) => (k === 0 ? { fire: true, aim: { x: 127, y: 0 } } : {}), steps(1.5));
  const charge = log.find((e) => e.type === "rail-charge-started");
  const beam = log.find((e) => e.type === "shot-fired" && e.beam === true && e.owner === p.id);
  assert.ok(charge && beam);
  assert.ok(Math.abs((beam.step - charge.step) * DT - GUNS.railgun.charge) < 1.5 * DT, `charge ${(beam.step - charge.step) * DT}`);
  assert.ok(log.some((e) => e.type === "wall-hit" && e.material === "masonry" && e.pierced === true && e.owner === p.id));
  const struck = log.filter((e) => e.type === "tank-hit" && e.cause === "beam").map((e) => e.target);
  assert.deepEqual(struck, [row[0].id, row[1].id]);
  assert.equal(row[2].sp, UNITS.armor.sp);
  assert.ok(row[0].sp < UNITS.armor.sp && row[1].sp < UNITS.armor.sp);
  assert.ok(Math.abs(beam.end.x - row[1].x) < 1.2, "the beam stops on the second tank");
});

test("a trigger while the Railgun charges does not restart the charge, so a reload shorter than the charge still fires", () => {
  const s = sim(OPEN, { gun: "railgun" });
  const p = s.state.player;
  face(p, 1, 0);
  p.rapidFire = true;
  s.state.pickups.activeBonuses.push({ type: "rapid-fire", timer: 10 });
  s.state.upgrades.momentum.overdrive = { active: true, until: 99 };
  assert.ok(GUNS.railgun.reload * PICKUP.rapidFireReload * MOMENTUM.overdrive.reload < GUNS.railgun.charge);
  const log = run(s, { fire: true, aim: { x: 127, y: 0 } }, steps(3));
  const charges = log.filter((e) => e.type === "rail-charge-started");
  const beams = log.filter((e) => e.type === "shot-fired" && e.beam === true && e.owner === p.id);
  assert.ok(beams.length >= 2, `beams ${beams.length}`);
  assert.equal(charges.length - beams.length <= 1, true);
  for (const beam of beams) {
    const charge = charges.find((c) => c.shot === beam.shell);
    assert.ok(charge && Math.abs((beam.step - charge.step) * DT - GUNS.railgun.charge) < 1.5 * DT);
  }
});

function bossFight(level, gun) {
  const stage = registeredStage(LEGACY_STAGE_IDS[level]).stage;
  const s = createArenaSlice(stage, { seed: 1, phase: stage.phases.length - 1, loadout: { ...LOADOUT.start, gun } });
  s.state.player.invincible = Infinity;
  s.state.player.invincibleSource = null;
  for (let k = 0; k < steps(30) && s.state.duel.stage !== "fight"; k += 1) stepArenaSlice(s, {});
  assert.equal(s.state.duel.stage, "fight", `stage ${level}: the duel starts`);
  return s;
}

function bombard(s, bearing, seconds) {
  const { state } = s;
  const boss = state.enemies.find((t) => t.id === state.duel.boss);
  const p = state.player;
  const out = { dealt: 0, plate: 0, events: [] };
  for (let k = 0; k < steps(seconds) && state.outcome === null; k += 1) {
    const [ux, uy] = bearing(boss);
    Object.assign(p, { x: boss.x + ux * 7, y: boss.y + uy * 7, vx: 0, vy: 0, drive: 0, tx: -ux, ty: -uy });
    const aim = { x: Math.round(-ux * 127), y: Math.round(-uy * 127) };
    for (const e of stepArenaSlice(s, { move: { x: 0, y: 0 }, aim, aimPoint: { x: boss.x, y: boss.y }, assist: false, fire: true })) {
      if (e.target !== boss.id || e.owner !== p.id) continue;
      if (e.type === "tank-hit") out.dealt += e.damage;
      if (e.type === "armour-hit" && e.damage === 0) out.plate += 1;
      out.events.push(e);
    }
  }
  return out;
}

test("every gun is turned by a boss's plate and hurts it through its weak point: the Warden's grille, the Marshal's stern, the Crown's gap", () => {
  const front = (boss) => [boss.fx, boss.fy];
  const stern = (boss) => [-boss.fx, -boss.fy];
  const closed = (boss) => gapHeading(boss).map((v) => -v);
  const table = [
    [4, front, stern],
    [7, front, stern],
    [10, closed, gapHeading],
  ];
  for (const [level, plate, weak] of table) {
    for (const gun of LOADOUT.guns) {
      const s = bossFight(level, gun);
      const boss = s.state.enemies.find((t) => t.id === s.state.duel.boss);
      const sp = boss.sp;
      const turned = bombard(s, plate, 5);
      assert.equal(turned.dealt, 0, `stage ${level}: the ${gun} does nothing to the plate`);
      assert.ok(turned.plate > 0, `stage ${level}: the ${gun} reached the plate`);
      assert.equal(boss.sp, sp);
      const hurt = bombard(s, weak, 5);
      assert.ok(hurt.dealt > 0, `stage ${level}: the ${gun} hurts the weak point`);
      assert.ok(boss.sp < sp, `stage ${level}: the ${gun} took ${sp - boss.sp} SP`);
      if (level === 10) assert.ok(boss.crown.turrets.some((q) => q.sp < q.max), `the ${gun} reached a corner turret`);
    }
  }
});

test("a heavy-shell pickup lets the Railgun's beam through front armour and is spent shot by shot", () => {
  const s = grounded(sim(OPEN, { hull: "vanguard", gun: "railgun", support: "missiles" }));
  const p = s.state.player;
  face(p, 1, 0);
  const heavy = dummy(s, "armor", p.x + 10, p.y, -1, 0);
  const shot = () => run(s, (k) => ({ move: { x: 0, y: 0 }, aim: { x: 127, y: 0 }, assist: false, fire: k === 0 }), steps(GUNS.railgun.charge + GUNS.railgun.reload) + 2).filter((e) => e.type === "armour-hit" && e.target === heavy.id);
  const plain = shot();
  assert.deepEqual(plain.map((e) => [e.zone, e.damage]), [["front", 0]], "a Heavy's front turns the beam");
  s.state.pickups.heavyShell = PICKUP.heavyShellCount;
  const pierced = shot();
  assert.deepEqual(pierced.map((e) => [e.zone, e.multiplier]), [["front", 0.75]], "a heavy shell reads the side plate");
  assert.equal(s.state.pickups.heavyShell, PICKUP.heavyShellCount - 1);
});

test("Fortify raises the masonry around the nearest objective and hardens it for its time", () => {
  const s = sim(RINGED, { support: "fortify" });
  const { ctx, state } = s;
  const { anchor, chunks } = fortifyTargets(s);
  assert.deepEqual(anchor, [12, 0]);
  assert.ok(chunks.length >= 4);
  const ring = new Set(chunks);
  const far = ctx.compiled.chunks.filter((c) => !ring.has(c.id));
  assert.ok(far.length > 0);
  state.world.chunks[chunks[0]].state = "cleared";
  state.world.chunks[chunks[1]].state = "rubble";
  syncWorldProps(ctx.props, state.world);
  state.pickups.supportCharges = 1;
  const log = run(s, { support: true }, 1);
  assert.ok(log.some((e) => e.type === "fortify-started"));
  assert.ok(log.some((e) => e.type === "wall-kind-changed" && e.kind === "steel"));
  assert.deepEqual(log.filter((e) => e.type === "chunk-raised").map((e) => e.chunk).sort((a, b) => a - b), [chunks[0], chunks[1]].sort((a, b) => a - b));
  for (const id of chunks) {
    assert.equal(state.world.chunks[id].state, "whole");
    assert.equal(ctx.arena.solids[ctx.compiled.chunks[id].solid].material, "steel");
  }
  for (const c of far) assert.equal(ctx.arena.solids[c.solid].material, "masonry");
  const shooter = dummy(s, "power", 4, 0, 1, 0);
  fireShell(state.shells, shooter, [], { dx: 1, dy: 0 });
  const hits = run(s, {}, steps(1));
  assert.ok(hits.some((e) => e.type === "wall-hit" && ring.has(e.chunk) && e.material === "steel"));
  for (const id of chunks) assert.equal(state.world.chunks[id].state, "whole", "a fortified chunk takes no damage");
  const rest = run(s, {}, steps(SUPPORT.fortify.seconds));
  assert.ok(rest.some((e) => e.type === "wall-kind-changed" && e.kind === "masonry"));
  for (const id of chunks) assert.equal(ctx.arena.solids[ctx.compiled.chunks[id].solid].material, "masonry");
});

test("Air support flies a bomber along the line to the target and bombs it, sparing the player", () => {
  const s = sim(OPEN, { support: "air" });
  const p = s.state.player;
  face(p, 1, 0);
  const group = [dummy(s, "armor", 2, 0), dummy(s, "armor", 3, 3), dummy(s, "armor", 3, -3)];
  s.state.pickups.supportCharges = 1;
  const log = run(s, (k) => (k === 0 ? { support: true } : {}), steps(12));
  const called = log.find((e) => e.type === "air-support-called");
  assert.ok(called);
  assert.ok(log.some((e) => e.type === "air-support-complete"));
  const blasts = log.filter((e) => e.type === "bomb-exploded");
  assert.ok(blasts.length >= 5);
  for (const b of blasts) {
    const off = Math.abs((b.position.x - called.x) * -called.heading.y + (b.position.z - called.y) * called.heading.x);
    assert.ok(off < 2, `bomb ${off} m off the line`);
  }
  assert.ok(group.some((t) => t.sp < UNITS.armor.sp));
  assert.equal(p.sp, p.spMax);
  assert.equal(s.state.air, null);
});

test("Fortify mends the tank, and works beside the player when no objective has walls", () => {
  const s = sim(WALLED, { support: "fortify" });
  const { state } = s;
  const p = state.player;
  const { anchor, chunks } = fortifyTargets(s);
  assert.ok(chunks.length > 0, "the wall near the player stands in for the bare beacon");
  assert.equal(anchor[0], -2);
  p.sp = p.spMax - 5;
  state.pickups.supportCharges = 1;
  const [started] = run(s, { support: true }, 1).filter((e) => e.type === "fortify-started");
  assert.equal(started.mend, SUPPORT.fortify.mend);
  assert.equal(p.sp, p.spMax - 5 + SUPPORT.fortify.mend);
  assert.equal(state.pickups.supportCharges, 0);
  const bare = sim(OPEN, { support: "fortify" });
  bare.state.pickups.supportCharges = 1;
  assert.equal(run(bare, { support: true }, 1).some((e) => e.type === "fortify-started"), false, "nothing to raise and nothing to mend");
  assert.equal(bare.state.pickups.supportCharges, 1, "so no charge is spent");
});

test("Air support aims at the thickest crowd, not at the lone tank nearby", () => {
  const s = sim(OPEN, { support: "air" });
  dummy(s, "armor", -10, 8);
  for (const y of [-3, 0, 3]) dummy(s, "armor", 14, y);
  s.state.pickups.supportCharges = 1;
  const called = run(s, { support: true }, 1).find((e) => e.type === "air-support-called");
  assert.equal(called.x, 14);
});

const TOWER = towerOf(OPEN, createArenaSlice(OPEN, { seed: 1 }).ctx.compiled);
const launches = (log) => log.filter((e) => e.type === "missile-launched");

test("the strike flies from the launch tower beside the base, ten missiles in a quick salvo", () => {
  const s = sim(OPEN, {});
  dummy(s, "armor", 0, 6);
  s.state.pickups.supportCharges = 1;
  const seconds = SUPPORT.lead + (SUPPORT.count - 1) * SUPPORT.interval;
  const log = run(s, (k) => ({ support: k === 0 }), steps(seconds) + 2);
  const started = log.find((e) => e.type === "missile-strike-started");
  assert.deepEqual([started.x, started.y, started.max], [TOWER.x, TOWER.y, SUPPORT.count]);
  assert.equal(s.state.pickups.supportCharges, 0);
  assert.equal(launches(log).length, SUPPORT.count);
  assert.ok(seconds < 3);
  for (const e of launches(log)) {
    assert.deepEqual([e.x, e.y, e.altitude, e.tower], [TOWER.x, TOWER.y, TOWER.h + SUPPORT.tower.height, true]);
  }
  assert.ok(Math.abs(launches(log)[0].at - started.at - SUPPORT.lead) < 2 * DT);
  assert.ok(log.some((e) => e.type === "missile-strike-complete"));
});

test("a started salvo goes on after the player's tank is destroyed", () => {
  const s = sim(OPEN, {});
  dummy(s, "armor", 0, 6);
  s.state.pickups.supportCharges = 1;
  const before = run(s, { support: true }, steps(SUPPORT.lead + SUPPORT.interval));
  assert.ok(launches(before).length > 0 && launches(before).length < SUPPORT.count);
  s.state.player.sp = 0.5;
  fireShell(s.state.shells, dummy(s, "basic", -6, 0, -1, 0), [], { dx: -1, dy: 0 });
  const after = run(s, {}, steps(SUPPORT.count * SUPPORT.interval));
  assert.ok(after.some((e) => e.type === "tank-destroyed" && e.target === s.state.player.id));
  assert.equal(launches(before).length + launches(after).length, SUPPORT.count);
});

test("the tower shoots first at what stands nearest the beacon, spreads the salvo and turns off the dead", () => {
  const s = sim(OPEN, {});
  const far = dummy(s, "armor", 20, -10);
  const near = dummy(s, "armor", -14, 12);
  near.sp = 100;
  s.state.pickups.supportCharges = 1;
  const log = run(s, (k) => ({ support: k === 0 }), steps(SUPPORT.lead + (SUPPORT.count - 1) * SUPPORT.interval) + 2);
  const order = launches(log).map((e) => e.target);
  const each = SUPPORT.share / SUPPORT.damage;
  assert.deepEqual(order.slice(0, each), Array(each).fill(near.id));
  assert.ok(order.includes(far.id), "the rest goes to the next enemy");
  near.sp = 0;
  run(s, {}, 1);
  assert.ok(s.state.missiles.missiles.length > 0);
  assert.ok(s.state.missiles.missiles.every((m) => m.target === far));
});

test("值守发射 fires by itself, costs no charge, waits for an enemy and gets faster and bigger with each level", () => {
  const { first, wait, count } = UPGRADES.towerWatch;
  for (const level of [1, 2, 3]) {
    const s = sim(OPEN, {}, 3, Array(level).fill("tower-watch"));
    s.state.pickups.supportCharges = 1;
    s.state.player.invincible = Infinity;
    stepArenaSlice(s, {});
    const [scout] = s.state.enemies;
    Object.assign(scout, { sp: 1e6, invincible: Infinity });
    assert.equal(run(s, {}, steps(first + 2)).some((e) => e.type === "tower-watch-fired"), false, "nothing to hit, no launch");
    scout.invincible = 0;
    const log = run(s, {}, steps(wait[level - 1] + SUPPORT.lead + 4));
    const fired = log.filter((e) => e.type === "tower-watch-fired");
    assert.deepEqual(fired.map((e) => [e.count, e.level]), [[count[level - 1], level], [count[level - 1], level]]);
    const gap = fired[1].at - fired[0].at;
    assert.ok(gap >= wait[level - 1] && gap < wait[level - 1] + 2, `level ${level} fires every ${gap} s`);
    assert.ok(launches(log).length >= count[level - 1]);
    assert.ok(launches(log).every((e) => e.x === TOWER.x && e.y === TOWER.y));
    assert.equal(s.state.pickups.supportCharges, 1);
  }
  assert.ok(wait[0] > wait[1] && wait[1] > wait[2]);
  assert.ok(count[0] < count[1] && count[1] < count[2]);
  assert.equal(sim(OPEN, {}).state.watch, undefined, "a run without the card carries no timer");
});

test("a save from before the tower changes smoke to missiles", () => {
  const s = sim(OPEN, {});
  s.state.loadout.support = "smoke";
  s.state.world.smoke = [{ id: 1, x: 0, y: 0, radius: 3.5, until: 9 }];
  s.state.world.nextSmoke = 2;
  const back = hydrateArenaSnapshot(captureArenaSnapshot(s), { stages: [OPEN] });
  assert.equal(back.state.loadout.support, "missiles");
  assert.equal(back.state.world.smoke, undefined);
  assert.equal(back.state.world.nextSmoke, undefined);
  dummy(back, "armor", 0, 6);
  back.state.pickups.supportCharges = 1;
  assert.ok(run(back, { support: true }, 1).some((e) => e.type === "missile-strike-started"));
  assert.equal(normalizeLoadout({ support: "smoke" }).support, "missiles");
});

test("unlocks are derived from stars through the one table, and a locked choice falls back to the start", () => {
  const at5 = loadoutUnlocks(5);
  assert.equal(at5.gun.autocannon.unlocked, true);
  assert.equal(at5.hull.scout.unlocked, false);
  assert.equal(at5.hull.scout.price, UNLOCKS.hull.scout.stars);
  const cheaper = { ...UNLOCKS, hull: { ...UNLOCKS.hull, scout: { stars: 3 } } };
  assert.equal(loadoutUnlocks(5, cheaper).hull.scout.unlocked, true);
  assert.deepEqual(normalizeLoadout({ hull: "bastion", gun: "railgun", support: "air" }, { stars: 13 }), { hull: "vanguard", gun: "cannon", drone: "gun", support: "air" });
  assert.deepEqual(normalizeLoadout({ hull: "bastion", gun: "railgun", support: "air" }, { stars: 18 }), { hull: "bastion", gun: "railgun", drone: "gun", support: "air" });
  assert.deepEqual(normalizeLoadout({ drone: "laser" }, { stars: 8 }).drone, "gun");
  assert.deepEqual(normalizeLoadout({ drone: "laser" }, { stars: 9 }).drone, "laser");
  assert.deepEqual(normalizeLoadout({ hull: "tiger", gun: 7 }), LOADOUT.start);
  const all = loadoutUnlocks(Infinity);
  assert.ok(LOADOUT_SLOTS.every((slot) => Object.values(all[slot]).every((entry) => entry.unlocked)), "the unlock-all view opens every choice");
  assert.equal(isUnlocked("gun", "railgun", Infinity), true);
});

test("a loadout run saves mid-flight, hydrates and replays to the same hash", () => {
  for (const loadout of [{ gun: "howitzer", support: "air" }, { gun: "railgun", support: "missiles" }, { hull: "bastion", support: "fortify" }, { gun: "grenade", drone: "micro" }, { gun: "rocket", drone: "laser" }]) {
    const stage = loadout.support === "fortify" ? RINGED : OPEN;
    const make = () => {
      const s = sim(stage, loadout, 9);
      face(s.state.player, 1, 0);
      dummy(s, "armor", 2, 0);
      dummy(s, "armor", 4, 3);
      s.state.pickups.supportCharges = 1;
      return s;
    };
    const actions = Array.from({ length: steps(4) }, (_, k) => (k === 0 ? { support: true } : k === 3 ? { fire: true, aim: { x: 127, y: 0 }, aimPoint: { x: 6, y: 0 } } : {}));
    const whole = make();
    for (const a of actions) stepArenaSlice(whole, a);
    const cut = steps(0.5);
    const part = make();
    for (const a of actions.slice(0, cut)) stepArenaSlice(part, a);
    const snap = JSON.parse(JSON.stringify(captureArenaSnapshot(part)));
    assert.deepEqual(snap.loadout, part.state.loadout);
    const back = hydrateArenaSnapshot(snap, { stages: [stage] });
    assert.equal(arenaHash(back), arenaHash(part));
    for (const a of actions.slice(cut)) stepArenaSlice(back, a);
    assert.equal(arenaHash(back), arenaHash(whole), JSON.stringify(loadout));
  }
});
