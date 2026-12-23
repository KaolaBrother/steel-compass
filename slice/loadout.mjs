import { bigWeapon, levelsOf } from "./arsenal.mjs";
import { raisedArmour, splash } from "./ballistics.mjs";
import { arenaBomberBounds, createArenaBomberPass, isBomberPassComplete, stepArenaBomberPass } from "./bomber-pass.mjs";
import { heightAt } from "./kinematics.mjs";
import { homeOf, towerOf } from "./launch-tower.mjs";
import { beaconsOf } from "./objectives.mjs";
import { launchHomingMissile } from "./missiles.mjs";
import { drawHeavyShell } from "./pickups.mjs";
import { fireRailBeam } from "./special-attacks.mjs";
import { BIG_GUN, COMPANIONS, FIRE, GUNS, HULLS, LOADOUT, SIM, SUPPORT, UNLOCKS, UPGRADES } from "./tuning.mjs";
import { placeTurret, refitTurrets } from "./turrets.mjs";
import { cardLevel } from "./upgrades.mjs";
import { fortifyChunks } from "./world-props.mjs";

const EPS = 1e-9;

export const LOADOUT_SLOTS = Object.freeze(["hull", "gun", "drone", "support"]);

export const LOADOUT_CHOICES = Object.freeze({
  hull: Object.freeze([
    Object.freeze({ id: "vanguard", icon: "tank", name: "先锋", en: "Vanguard", desc: "8 耐久 · 6.5 米/秒 · 均衡" }),
    Object.freeze({ id: "scout", icon: "speed", name: "轻骑", en: "Scout", desc: "6 耐久 · 8.5 米/秒 · 炮塔转得快" }),
    Object.freeze({ id: "bastion", icon: "front-shield", name: "堡垒", en: "Bastion", desc: "12 耐久 · 5 米/秒 · 正面装甲高一级" }),
  ]),
  gun: Object.freeze([
    Object.freeze({ id: "cannon", icon: "shell", name: "主炮", en: "Cannon", desc: "标准炮弹，可跳弹" }),
    Object.freeze({ id: "autocannon", icon: "rapid-fire", name: "速射炮", en: "Autocannon", desc: "每秒四发 · 单发伤害低" }),
    Object.freeze({ id: "howitzer", icon: "lob", name: "榴弹炮", en: "Howitzer", desc: "越过掩体与高台落到瞄准点 · 溅射 · 装填慢" }),
    Object.freeze({ id: "railgun", icon: "beam", name: "磁轨炮", en: "Railgun", desc: "蓄能 0.8 秒 · 贯穿砖墙与一辆坦克" }),
    Object.freeze({ id: "rocket", icon: "rocket", name: "火箭炮", en: "Rocket", desc: "飞得慢 · 命中处溅射 2.5 米" }),
    Object.freeze({ id: "grenade", icon: "grenade", name: "手榴弹", en: "Grenade", desc: "抛到 12 米内的点击处 · 范围 3 米 · 打到掩体后面" }),
  ]),
  drone: Object.freeze([
    Object.freeze({ id: "gun", icon: "drone", name: "机炮", en: "Drone gun", desc: "自动打最近的敌方坦克" }),
    Object.freeze({ id: "laser", icon: "laser", name: "激光", en: "Laser", desc: "光束瞬间命中 · 间隔短 · 要看得见目标" }),
    Object.freeze({ id: "micro", icon: "missile", name: "极速小导弹", en: "Micro-missiles", desc: "一次三枚追踪小导弹 · 越过掩体" }),
  ]),
  support: Object.freeze([
    Object.freeze({ id: "missiles", name: "导弹齐射", en: "Missile strike", icon: "missile", desc: "基地发射塔连射十枚追踪导弹" }),
    Object.freeze({ id: "air", name: "空袭", en: "Air support", icon: "bomber", desc: "轰炸机一路投弹 · 炸向敌人最密处" }),
    Object.freeze({ id: "fortify", name: "工事", en: "Fortify", icon: "fortify", desc: "附近砖墙复原并加固 · 坦克修复 2 点" }),
    Object.freeze({ id: "turret", name: "自动炮台", en: "Turret", icon: "turret", desc: "车前放一座炮台自动开火 · 最多两座" }),
  ]),
  companion: Object.freeze([
    Object.freeze({ id: "none", icon: "arrow", name: "独自出战", en: "Alone", vehicle: "", desc: "不带伙伴" }),
    Object.freeze({ id: "sparrow", icon: COMPANIONS.crew.sparrow.icon, name: COMPANIONS.crew.sparrow.name, en: "Sparrow", vehicle: "轻型快车", desc: "盯住危险的敌人 · 被标记的多受四分之一伤害" }),
    Object.freeze({ id: "wrench", icon: COMPANIONS.crew.wrench.icon, name: COMPANIONS.crew.wrench.name, en: "Wrench", vehicle: "中型工程车", desc: "停火一会儿就来修你 · 也修信标、炮台和友军" }),
    Object.freeze({ id: "anvil", icon: COMPANIONS.crew.anvil.icon, name: COMPANIONS.crew.anvil.name, en: "Anvil", vehicle: "重型坦克", desc: "正面很硬 · 附近的敌人先打他" }),
    Object.freeze({ id: "swift", icon: COMPANIONS.crew.swift.icon, name: COMPANIONS.crew.swift.name, en: "Swift", vehicle: "救援直升机", desc: "先打无人机和直升机 · 飞过墙和水" }),
  ]),
});

const SLOT_IDS = Object.freeze({
  hull: Object.freeze(Object.keys(LOADOUT.hulls)),
  gun: LOADOUT.guns,
  support: LOADOUT.supports,
  drone: LOADOUT.drones,
});

export function choiceOf(slot, id) {
  return LOADOUT_CHOICES[slot]?.find((c) => c.id === id) ?? null;
}

export function unlockPrice(slot, id, table = UNLOCKS) {
  return table[slot]?.[id]?.stars ?? null;
}

export function loadoutUnlocks(stars, table = UNLOCKS, companions = null) {
  const out = {};
  for (const slot of LOADOUT_SLOTS) {
    out[slot] = {};
    for (const id of SLOT_IDS[slot]) {
      out[slot][id] = { price: unlockPrice(slot, id, table), by: table[slot]?.[id]?.by ?? null, unlocked: isUnlocked(slot, id, stars, table, companions) };
    }
  }
  return out;
}

function starCount(stars) {
  return typeof stars === "number" && stars > 0 ? stars : 0;
}

export function isUnlocked(slot, id, stars, table = UNLOCKS, companions = null) {
  const by = table[slot]?.[id]?.by;
  if (by !== undefined) return companions === null || companions.includes(by) || companions.includes(id);
  const price = unlockPrice(slot, id, table);
  return price !== null && starCount(stars) >= price;
}

export function normalizeLoadout(value, { stars = Infinity, table = UNLOCKS, companions = null } = {}) {
  const out = {};
  for (const slot of LOADOUT_SLOTS) {
    const id = value && typeof value === "object" ? value[slot] : undefined;
    const known = SLOT_IDS[slot].includes(id);
    out[slot] = known && (stars === Infinity || isUnlocked(slot, id, stars, table, companions)) ? id : LOADOUT.start[slot];
  }
  const who = value && typeof value === "object" ? value.companion : undefined;
  if (typeof who === "string" && Object.hasOwn(COMPANIONS.crew, who) && (companions === null || companions.includes(who))) out.companion = who;
  return out;
}

export function equipLoadout(tank, loadout) {
  const row = LOADOUT.hulls[loadout.hull];
  if (!row || !HULLS[loadout.hull]) throw new Error(`unknown hull ${loadout.hull}`);
  if (!GUNS[loadout.gun]) throw new Error(`unknown gun ${loadout.gun}`);
  tank.hull = loadout.hull;
  tank.sp = row.sp;
  tank.spMax = row.sp;
  tank.armor = row.armor;
  tank.gun = loadout.gun;
  if (row.frontUp > 0) tank.frontArmor = raisedArmour(row.armor, row.frontUp);
  return tank;
}

function unitVector(x, y, fx, fy) {
  const l = Math.sqrt(x * x + y * y);
  return l > EPS ? [x / l, y / l] : [fx, fy];
}

function enemyById(state, id) {
  return id === null || id === undefined ? null : state.enemies.find((t) => t.id === id && t.sp > 0) ?? null;
}

export function lobAimPoint(sim, action) {
  const { state } = sim;
  const p = state.player;
  const gun = GUNS[p.gun]?.arc ? GUNS[p.gun] : GUNS.howitzer;
  let tx;
  let ty;
  const target = action?.aim ? null : enemyById(state, state.playerFc.target);
  if (action?.aimPoint) {
    tx = action.aimPoint.x;
    ty = action.aimPoint.y;
  } else if (target) {
    const d = Math.sqrt((target.x - p.x) * (target.x - p.x) + (target.y - p.y) * (target.y - p.y));
    const lead = Math.min(d / gun.speed, FIRE.leadCap);
    tx = target.x + (target.vx ?? 0) * lead;
    ty = target.y + (target.vy ?? 0) * lead;
  } else {
    tx = p.x + p.tx * gun.reach;
    ty = p.y + p.ty * gun.reach;
  }
  const [ux, uy] = unitVector(tx - p.x, ty - p.y, p.tx, p.ty);
  const raw = Math.sqrt((tx - p.x) * (tx - p.x) + (ty - p.y) * (ty - p.y));
  const far = gun.maxRange ?? FIRE.range;
  const d = raw < gun.minRange ? gun.minRange : raw > far ? far : raw;
  return { x: p.x + ux * d, y: p.y + uy * d };
}

function launchLob(sim, action, events, at, damage) {
  const { ctx, state } = sim;
  const p = state.player;
  const gun = GUNS[p.gun];
  const point = lobAimPoint(sim, action);
  const dx = point.x - p.x;
  const dy = point.y - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const id = state.shells.nextShellId;
  state.shells.nextShellId += 1;
  const lob = {
    id,
    owner: p.id,
    faction: p.faction,
    x0: p.x,
    y0: p.y,
    h0: p.h,
    x1: point.x,
    y1: point.y,
    h1: heightAt(ctx.world, point.x, point.y),
    t: 0,
    duration: d / gun.speed,
    damage,
    blast: gun.blast,
    ...(p.gun !== "howitzer" ? { gun: p.gun } : {}),
  };
  state.lobs.push(lob);
  events.push({
    type: "shot-fired",
    at,
    shell: id,
    x: p.x,
    y: p.y,
    heading: { x: dx / d, y: dy / d },
    source: p.faction,
    owner: p.id,
    lob: true,
    to: { x: point.x, y: point.y },
    flight: lob.duration,
    kind: p.gun === "howitzer" ? "big" : p.gun,
  });
  return lob;
}

export function lobPose(lob) {
  const u = lob.duration > 0 ? Math.min(1, lob.t / lob.duration) : 1;
  const dx = lob.x1 - lob.x0;
  const dy = lob.y1 - lob.y0;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  return {
    id: lob.id,
    x: lob.x0 + dx * u,
    y: lob.y0 + dy * u,
    h: lob.h0 + (lob.h1 - lob.h0) * u + 4 * GUNS[lob.gun ?? "howitzer"].apex * u * (1 - u),
    dx: dx / l,
    dy: dy / l,
    faction: lob.faction,
    ...(lob.gun ? { kind: lob.gun } : {}),
  };
}

function stepLobs(sim, targets, events, at) {
  const { ctx, state } = sim;
  let kept = 0;
  for (const lob of state.lobs) {
    lob.t += SIM.dt;
    if (lob.t < lob.duration - EPS) {
      state.lobs[kept] = lob;
      kept += 1;
      continue;
    }
    const hits = splash(ctx.ballistics, targets, lob.x1, lob.y1, lob.blast, lob.damage, events, {
      at,
      source: lob.faction,
      owner: lob.owner,
      spare: lob.faction,
      active: ctx.isActive,
      from: [lob.x0, lob.y0],
    });
    events.push({ type: "mortar-impact", at, enemy: null, owner: lob.owner, gun: lob.gun ?? "howitzer", shell: lob.id, x: lob.x1, y: lob.y1, hits, blast: lob.blast, damage: lob.damage, source: lob.faction });
  }
  state.lobs.length = kept;
}

function startCharge(sim, events, at) {
  const { state } = sim;
  const id = state.shells.nextShellId;
  state.shells.nextShellId += 1;
  state.charge = { shot: id, t: 0, duration: GUNS.railgun.charge };
  events.push({ type: "rail-charge-started", at, owner: state.player.id, shot: id, x: state.player.x, y: state.player.y, duration: GUNS.railgun.charge });
  return state.charge;
}

function stepCharge(sim, targets, events, at) {
  const { ctx, state } = sim;
  const charge = state.charge;
  if (charge === null) return;
  if (!state.alive) {
    state.charge = null;
    return;
  }
  charge.t += SIM.dt;
  if (charge.t < charge.duration - EPS) return;
  state.charge = null;
  const p = state.player;
  fireRailBeam(ctx.ballistics, p, { x: p.tx, y: p.ty }, targets, events, {
    at,
    shot: charge.shot,
    h: p.h,
    originTier: p.tier,
    active: ctx.isActive,
    pierce: GUNS.railgun.pierce,
    damage: bigWeapon(levelsOf(state).big).damage,
    pierceFront: drawHeavyShell(state.pickups),
    flank: p.mods?.flank,
  });
}

export function firePlayerGun(sim, action, events, at, weapon, fireShellFn) {
  const gun = sim.state.player.gun;
  if (GUNS[gun].arc === true) return launchLob(sim, action, events, at, weapon.damage);
  if (gun === "railgun") return sim.state.charge === null ? startCharge(sim, events, at) : null;
  return fireShellFn(weapon.damage);
}

export function playerBigGun(state) {
  const weapon = bigWeapon(levelsOf(state).big);
  const { picked } = state.upgrades;
  const stand = state.player.stand === true ? cardLevel(picked, "last-stand") : 0;
  return {
    ...weapon,
    max: weapon.max + cardLevel(picked, "spare-rack") * UPGRADES.spareRack.shots,
    recharge: weapon.recharge * (stand > 0 ? UPGRADES.lastStand.reload[stand - 1] : 1),
  };
}

export function createBigGun(max = BIG_GUN.max) {
  return { charges: max, timer: 0 };
}

export function stepBigGun(big, weapon = BIG_GUN) {
  if (big.charges >= weapon.max) {
    big.timer = 0;
    return;
  }
  big.timer += SIM.dt;
  if (big.timer < weapon.recharge - EPS) return;
  big.timer = 0;
  big.charges += 1;
}

export function stepPlayerGun(sim, targets, events, at) {
  stepLobs(sim, targets, events, at);
  stepCharge(sim, targets, events, at);
}

function liveTargets(state) {
  return state.enemies.filter((t) => t.sp > 0 && t.swarm !== true);
}

function salvoPoints(sim) {
  const { ctx, state } = sim;
  const { kind, markers } = state.objective;
  const home = homeOf(ctx.stage, ctx.compiled.markers);
  if (kind === "push" || markers.length === 0) return [home];
  return kind === "escort" ? [markers[0]] : markers;
}

function salvoTarget(sim) {
  const { state } = sim;
  const targets = liveTargets(state).filter((t) => t.invincible !== Infinity && t.hidden !== true);
  if (targets.length === 0) return null;
  const points = salvoPoints(sim);
  const rows = targets.map((tank) => {
    let near = Infinity;
    for (const [x, y] of points) near = Math.min(near, (tank.x - x) * (tank.x - x) + (tank.y - y) * (tank.y - y));
    let due = 0;
    for (const m of state.missiles.missiles) if (m.tower === true && m.target === tank) due += m.damage / (tank.tough ?? 1);
    return { tank, near, due };
  });
  rows.sort((a, b) => a.near - b.near || a.tank.id - b.tank.id);
  const open = rows.find((r) => r.due < Math.min(r.tank.sp, SUPPORT.share));
  return (open ?? rows.reduce((best, r) => (r.due < best.due ? r : best))).tank;
}

function launchTowerMissile(sim, events, damage, extra) {
  const { ctx, state } = sim;
  const target = salvoTarget(sim);
  if (target === null) return false;
  const tower = towerOf(ctx.stage, ctx.compiled);
  const missile = launchHomingMissile(state.missiles, {
    position: { x: tower.x, y: tower.y, altitude: tower.h + SUPPORT.tower.height },
    target,
    damage,
    source: state.player,
    speed: SUPPORT.speed,
    initialHeight: tower.h + SUPPORT.tower.height + SUPPORT.loft.apex,
    turnRate: SUPPORT.loft.turn,
    loft: SUPPORT.loft,
  });
  missile.tower = true;
  events.push({
    type: "missile-launched",
    at: state.time,
    id: missile.id,
    x: missile.x,
    y: missile.y,
    altitude: missile.altitude,
    damage: missile.damage,
    target: target.id,
    targetPresent: true,
    tower: true,
    ...extra,
  });
  return true;
}

function launchStrikeMissile(sim, events) {
  const { state } = sim;
  const { strike } = state;
  if (!launchTowerMissile(sim, events, SUPPORT.damage, { strike: true, strikeLaunched: strike.launched + 1, strikeMax: strike.max })) return;
  strike.launched += 1;
  if (strike.launched >= strike.max) {
    state.strike = null;
    events.push({ type: "missile-strike-complete", at: state.time, launched: strike.launched });
  }
}

function startStrike(sim, events) {
  const { ctx, state } = sim;
  const { x, y } = towerOf(ctx.stage, ctx.compiled);
  state.strike = { timer: SUPPORT.interval - SUPPORT.lead, launched: 0, max: SUPPORT.count };
  events.push({ type: "missile-strike-started", at: state.time, max: SUPPORT.count, x, y });
  return true;
}

function stepStrike(sim, events) {
  const strike = sim.state.strike;
  if (strike === null) return;
  strike.timer += SIM.dt;
  if (strike.timer >= SUPPORT.interval - EPS) {
    strike.timer = 0;
    launchStrikeMissile(sim, events);
  }
}

function steerSalvo(sim) {
  for (const missile of sim.state.missiles.missiles) {
    if (missile.tower === true && !(missile.target.sp > 0)) missile.target = salvoTarget(sim) ?? missile.target;
  }
}

function stepWatch(sim, events) {
  const { ctx, state } = sim;
  const level = cardLevel(state.upgrades.picked, "tower-watch");
  if (level === 0) return;
  const { first, damage, wait, count } = UPGRADES.towerWatch;
  const watch = (state.watch ??= { next: state.time + first, left: 0 });
  if (state.time < watch.next - EPS) return;
  if (watch.left === 0) {
    if (salvoTarget(sim) === null) return;
    const { x, y } = towerOf(ctx.stage, ctx.compiled);
    watch.left = count[level - 1];
    watch.next = state.time + SUPPORT.lead;
    events.push({ type: "tower-watch-fired", at: state.time, count: watch.left, level, x, y });
    return;
  }
  watch.left = launchTowerMissile(sim, events, damage, { watch: true }) ? watch.left - 1 : 0;
  watch.next = state.time + (watch.left > 0 ? SUPPORT.interval : wait[level - 1]);
}

export function crowdOf(foes, reach) {
  let best = null;
  let most = 0;
  for (const t of foes) {
    const n = foes.filter((o) => (o.x - t.x) * (o.x - t.x) + (o.y - t.y) * (o.y - t.y) <= reach * reach).length;
    if (n > most) {
      most = n;
      best = t;
    }
  }
  return best;
}

function airTarget(sim) {
  const { state } = sim;
  const p = state.player;
  const { reach, crowd, lead } = SUPPORT.air;
  const seen = liveTargets(state).filter((t) => t.hidden !== true);
  const near = seen.filter((t) => (t.x - p.x) * (t.x - p.x) + (t.y - p.y) * (t.y - p.y) <= FIRE.range * FIRE.range);
  const locked = enemyById(state, state.playerFc.target);
  const foes = near.length > 0 ? near : seen;
  const target = crowdOf(locked ? [locked, ...foes.filter((t) => t !== locked)] : foes, crowd);
  if (target === null) return { x: p.x + p.tx * reach, y: p.y + p.ty * reach };
  return { x: target.x + (target.vx ?? 0) * lead, y: target.y + (target.vy ?? 0) * lead };
}

export function callAir(sim, target, events) {
  const { ctx, state } = sim;
  const p = state.player;
  const [ux, uy] = unitVector(target.x - p.x, target.y - p.y, p.tx, p.ty);
  const b = arenaBomberBounds(ctx.arena);
  let back = Infinity;
  if (ux > EPS) back = Math.min(back, (target.x - b.minX) / ux);
  else if (ux < -EPS) back = Math.min(back, (target.x - b.maxX) / ux);
  if (uy > EPS) back = Math.min(back, (target.y - b.minZ) / uy);
  else if (uy < -EPS) back = Math.min(back, (target.y - b.maxZ) / uy);
  const { margin, speed, fallTime, bombInterval, explosionRadius, damage } = SUPPORT.air;
  const span = Math.max(0, back) + margin;
  const approach = [[target.x - ux * span, target.y - uy * span], [target.x, target.y]];
  const seed = Math.floor(ctx.random() * 4294967296) >>> 0;
  state.air = createArenaBomberPass(ctx.arena, { approach, seed, speed, fallTime, bombInterval, explosionRadius, damage });
  events.push({ type: "air-support-called", at: state.time, x: target.x, y: target.y, heading: { x: ux, y: uy } });
}

function startAir(sim, events) {
  callAir(sim, airTarget(sim), events);
  return true;
}

function stepAir(sim, targets, events) {
  const { ctx, state } = sim;
  if (state.air === null) return;
  const out = stepArenaBomberPass({ ballistics: ctx.ballistics }, state.air, SIM.dt, targets, {
    owner: state.player.id,
    source: "player",
    spare: "player",
    active: ctx.isActive,
  });
  for (const e of out) events.push({ ...e, at: state.time });
  if (isBomberPassComplete(state.air)) {
    state.air = null;
    events.push({ type: "air-support-complete", at: state.time });
  }
}

function nearestTo(p, points) {
  let best = null;
  let bestD = Infinity;
  for (const at of points) {
    const d = (at[0] - p.x) * (at[0] - p.x) + (at[1] - p.y) * (at[1] - p.y);
    if (d < bestD) {
      bestD = d;
      best = at;
    }
  }
  return best;
}

export function fortifyTargets(sim) {
  const { ctx, state } = sim;
  const { chunks: all, markers } = ctx.compiled;
  const r = SUPPORT.fortify.radius;
  const middle = (c) => [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
  const beside = (at) => all.filter((c) => {
    const [x, y] = middle(c);
    return (x - at[0]) * (x - at[0]) + (y - at[1]) * (y - at[1]) <= r * r;
  }).map((c) => c.id);
  const marks = state.objective.kind === "defend" && state.beacon ? beaconsOf(state).map((b) => [b.x, b.y]) : (markers.objectives ?? []).map((o) => o.at);
  const walled = marks.filter((at) => beside(at).length > 0);
  const anchor = nearestTo(state.player, walled.length > 0 ? walled : all.map(middle));
  return { anchor, chunks: anchor === null ? [] : beside(anchor) };
}

function startFortify(sim, events) {
  const { ctx, state } = sim;
  const p = state.player;
  const { anchor, chunks } = fortifyTargets(sim);
  const until = state.time + SUPPORT.fortify.seconds;
  const tanks = [p, ...state.enemies];
  const walls = chunks.length > 0 && fortifyChunks(ctx.props, state.world, chunks, until, tanks, events, state.time);
  const mend = Math.min(SUPPORT.fortify.mend, p.spMax - p.sp);
  if (!walls && !(mend > 0)) return false;
  p.sp += mend;
  const [x, y] = walls ? anchor : [p.x, p.y];
  events.push({ type: "fortify-started", at: state.time, x, y, chunks: walls ? chunks : [], until, mend });
  return true;
}

export function supportBusy(state) {
  const kind = state.loadout.support;
  if (kind === "missiles") return state.strike !== null;
  if (kind === "air") return state.air !== null;
  return false;
}

function shockCall({ state }, events) {
  const level = cardLevel(state.upgrades.picked, "shock-call");
  if (level === 0) return;
  const { reach, seconds, boss } = UPGRADES.shockCall;
  const p = state.player;
  const radius = reach[level - 1];
  let count = 0;
  for (const t of liveTargets(state)) {
    if (Math.hypot(t.x - p.x, t.y - p.y) > radius + EPS) continue;
    t.frozen = true;
    t.frozenTimer = Math.max(t.frozenTimer ?? 0, seconds[level - 1] * (t.boss ? boss : 1));
    count += 1;
  }
  events.push({ type: "shock-wave", at: state.time, x: p.x, y: p.y, radius, count });
}

export function startSupport(sim, events) {
  const { state } = sim;
  if (!state.alive || state.pickups.supportCharges <= 0 || supportBusy(state)) return false;
  const kind = state.loadout.support;
  const started = kind === "missiles" ? startStrike(sim, events)
    : kind === "air" ? startAir(sim, events)
      : kind === "turret" ? placeTurret(sim, events)
        : startFortify(sim, events);
  if (!started) return false;
  state.pickups.supportCharges -= 1;
  shockCall(sim, events);
  return true;
}

export function stepSupports(sim, targets, events) {
  stepStrike(sim, events);
  stepWatch(sim, events);
  steerSalvo(sim);
  stepAir(sim, targets, events);
  refitTurrets(sim.state);
}
