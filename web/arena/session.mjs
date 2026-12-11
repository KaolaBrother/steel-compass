import { arenaMarkers, arenaView, createArenaSlice, stageRevision, stepArenaSlice } from "../../slice/game-slice.mjs";
import { rayShape, rayTankHitbox } from "../../slice/ballistics.mjs";
import { choiceOf, supportBusy } from "../../slice/loadout.mjs";
import { queryCircle } from "../../slice/geom.mjs";
import { FIRE, GUNS, PICKUP, SHELL, SIM, UPGRADES } from "../../slice/tuning.mjs";
import { CARDS } from "../../slice/upgrades.mjs";
import { stormClock, stormCuts } from "../../slice/weather.mjs";
import { collapseClock, crucibleClock, tideClock } from "../../slice/world-props.mjs";

export const ARENA_SESSION = Object.freeze({
  playerKind: "vanguard",
  aimReach: FIRE.range,
  muzzle: 1.4,
  label: "信标",
  supplyLabel: "补给",
  targetLabel: "目标",
  bossLabels: Object.freeze({ warden: "桥头守卫", marshal: "导弹元帅", crown: "城堡王冠" }),
  convoyLabel: "车队",
  gunboatLabel: "炮艇",
  shellingLabel: "炮击",
  strongpointLabel: "据点",
  zoneLabel: "区域",
  blockedNote: "受阻",
  contestedNote: "争夺中",
  supportName: "导弹齐射",
  mineName: "地雷",
  stormLabel: "沙暴",
  stormComingLabel: "沙暴将至",
  pourLabel: "浇注",
  pourComingLabel: "浇注将至",
  ebbLabel: "退潮将至",
  floodLabel: "涨潮将至",
  collapseLabel: "城墙将塌",
  collapseComingLabel: "危墙",
});

function worldClock(sim, band, state) {
  const storm = stormClock(sim.ctx.compiled.weather?.storm ?? null, band, state.time);
  if (storm) return { kind: "storm", label: storm.passing ? ARENA_SESSION.stormLabel : ARENA_SESSION.stormComingLabel, seconds: storm.seconds, total: storm.total };
  const props = sim.ctx.compiled.props;
  const time = state.world.step * SIM.dt;
  const crucible = props.find((q) => q.kind === "crucible");
  if (crucible) {
    const pour = crucibleClock(crucible, state.world.props[crucible.id], time);
    return { kind: "pour", label: pour.pouring ? ARENA_SESSION.pourLabel : ARENA_SESSION.pourComingLabel, seconds: pour.seconds, total: pour.total };
  }
  const fall = collapseClock(sim.ctx.compiled, state.world, time);
  const collapse = fall && { kind: "collapse", label: fall.warning ? ARENA_SESSION.collapseLabel : ARENA_SESSION.collapseComingLabel, seconds: fall.seconds, total: fall.total };
  if (collapse && fall.warning) return collapse;
  const tide = props.find((q) => q.kind === "tide");
  if (tide) {
    const t = tideClock(tide, state.world.props[tide.id], time);
    return { kind: "tide", label: t.open ? ARENA_SESSION.floodLabel : ARENA_SESSION.ebbLabel, seconds: t.seconds, total: t.total };
  }
  return collapse ?? null;
}

export function viewKindOf(tank) {
  if (tank.convoy === true) return "convoy";
  if (tank.strongpoint === true) return tank.form ?? tank.unit;
  return tank.faction === "player" ? tank.hull ?? ARENA_SESSION.playerKind : tank.unit;
}

export function capturePoses(sim) {
  const { state } = sim;
  const out = [];
  const tanks = state.alive ? [state.player, ...state.enemies] : [...state.enemies];
  if (state.convoy) tanks.push(state.convoy);
  if (state.gunboat && state.gunboat.sp > 0) tanks.push(state.gunboat);
  tanks.push(...state.strongpoints.filter((s) => s.sp > 0));
  for (const t of tanks) {
    if (t.hidden === true) continue;
    out.push({ id: t.id, kind: viewKindOf(t), faction: t.faction, x: t.x, y: t.y, h: t.h, fx: t.fx, fy: t.fy, tx: t.tx, ty: t.ty, vx: t.vx, vy: t.vy });
  }
  return out;
}

function sameSessionStage(a, b) {
  if (a === b) return true;
  if (!a || !b || a.id !== b.id) return false;
  const am = a.mutators?.ids ?? [];
  const bm = b.mutators?.ids ?? [];
  return am.length === bm.length && am.every((id) => bm.includes(id)) && stageRevision(a) === stageRevision(b);
}

export function sessionFromSim(sim) {
  const opening = sim.events.splice(0, sim.events.length);
  return {
    stage: sim.stage,
    sim,
    seed: sim.state.seed,
    opening,
    step(action) {
      return stepArenaSlice(sim, action);
    },
    view: () => arenaView(sim),
    markers: () => arenaMarkers(sim),
    poses: () => capturePoses(sim),
  };
}

export function createArenaSession(stage, { seed = 1, loadout = null, phase = 0, difficulty = null, sim: restored = null } = {}) {
  if (restored !== null && !sameSessionStage(restored.stage, stage)) throw new Error("restored arena session belongs to another stage");
  return sessionFromSim(restored ?? createArenaSlice(stage, { seed, loadout, phase, difficulty }));
}

const hit = { s: 0, nx: 0, ny: 0 };
const near = [];

export function aimStop(sim, reach = ARENA_SESSION.aimReach) {
  const { ctx, state } = sim;
  const p = state.player;
  const ux = p.tx;
  const uy = p.ty;
  const ox = p.x + ux * ARENA_SESSION.muzzle;
  const oy = p.y + uy * ARENA_SESSION.muzzle;
  let best = reach;
  const world = ctx.world;
  queryCircle(world.hash, ox + (ux * reach) / 2, oy + (uy * reach) / 2, reach / 2 + 0.05, near);
  for (const i of near) {
    const solid = ctx.arena.solids[i];
    if (solid.material === "water" || solid.height === "none") continue;
    if (solid.height === "low" && p.tier > ctx.ballistics.base[i]) continue;
    if (solid.material === "cliff") continue;
    if (!ctx.isActive(i)) continue;
    if (rayShape(hit, world.shapes[i], ox, oy, ux, uy, best, SHELL.radius) && hit.s < best) best = hit.s;
  }
  for (const t of state.enemies) {
    if (t.hidden === true) continue;
    if (rayTankHitbox(hit, t, ox, oy, ux, uy, best, SHELL.radius) && hit.s < best) best = hit.s;
  }
  for (const t of state.gunboat ? [...state.strongpoints, state.gunboat] : state.strongpoints) {
    if (!(t.sp > 0)) continue;
    if (rayTankHitbox(hit, t, ox, oy, ux, uy, best, SHELL.radius) && hit.s < best) best = hit.s;
  }
  return { from: { x: ox, y: oy }, to: { x: ox + ux * best, y: oy + uy * best }, distance: best };
}

function enemiesLeft(state) {
  return state.enemies.length + state.director.queue.length;
}

export function hudInput(sim, { stageLabel, level, glints = null }) {
  const { state } = sim;
  const p = state.player;
  const gun = GUNS[p.gun];
  const total = gun.reload * (p.mods?.reload ?? 1);
  const entities = [];
  const markers = [];
  const band = state.world.storm ?? null;
  for (const t of state.enemies) {
    if (t.hidden === true) continue;
    if (stormCuts(band, p.x, p.y, t.x, t.y)) continue;
    const marked = state.objective.kind === "hunt" && (state.objective.targets?.includes(t.id) ?? state.objective.target === t.id);
    const entity = { id: t.id, x: t.x, y: t.y, kind: marked ? "objective" : "threat" };
    if (glints?.has(t.id) === true) entity.pulse = true;
    entities.push(entity);
    if (marked) markers.push({ x: t.x, y: t.y, kind: "objective", label: ARENA_SESSION.bossLabels[t.boss] ?? ARENA_SESSION.targetLabel });
  }
  if (state.objective.kind === "defend" && state.beacon) {
    entities.push({ x: state.beacon.x, y: state.beacon.y, kind: "objective" });
    markers.push({ x: state.beacon.x, y: state.beacon.y, kind: "objective", label: ARENA_SESSION.label });
  }
  if (state.convoy) {
    entities.push({ x: state.convoy.x, y: state.convoy.y, kind: "objective" });
    markers.push({ x: state.convoy.x, y: state.convoy.y, kind: "objective", label: ARENA_SESSION.convoyLabel });
    const end = state.objective.kind === "escort" ? state.objective.path[state.objective.path.length - 1] : null;
    if (end) markers.push({ x: end[0], y: end[1], kind: "objective", label: ARENA_SESSION.targetLabel });
  }
  const boat = state.gunboat;
  if (boat && boat.sp > 0) {
    entities.push({ id: boat.id, x: boat.x, y: boat.y, kind: "objective" });
    markers.push({ x: boat.x, y: boat.y, kind: "objective", label: ARENA_SESSION.gunboatLabel });
    if (boat.mark) markers.push({ x: boat.mark.x, y: boat.mark.y, kind: "threat", label: ARENA_SESSION.shellingLabel });
  }
  if (state.rain?.mark) markers.push({ x: state.rain.mark.x, y: state.rain.mark.y, kind: "threat", label: ARENA_SESSION.shellingLabel });
  for (const s of state.strongpoints) {
    if (!(s.sp > 0)) continue;
    entities.push({ x: s.x, y: s.y, kind: "objective" });
    markers.push({ x: s.x, y: s.y, kind: "objective", label: s.name ?? ARENA_SESSION.strongpointLabel });
  }
  if (state.objective.kind === "hold") {
    const zone = state.objective.zones[state.objective.index];
    if (zone) {
      entities.push({ x: zone.at[0], y: zone.at[1], kind: "objective" });
      markers.push({ x: zone.at[0], y: zone.at[1], kind: "objective", label: zone.name ?? ARENA_SESSION.zoneLabel });
    }
  }
  for (const pickup of state.pickups.pickups) entities.push({ x: pickup.x, y: pickup.y, kind: "pickup" });
  const drop = state.upgrades.drop;
  if (drop && drop.phase === "ground") {
    entities.push({ x: drop.x, y: drop.y, kind: "pickup", priority: 25 });
    markers.push({ x: drop.x, y: drop.y, kind: "pickup", label: ARENA_SESSION.supplyLabel });
  }
  const objective = {
    kind: state.objective.kind,
    phase: { index: state.phase + 1, count: sim.stage.phases.length },
    progress: Math.min(1, Math.max(0, state.objective.progress)),
  };
  if (state.objective.kind === "defend" && state.beacon) {
    objective.sp = Math.max(0, state.beacon.sp);
    objective.spMax = state.beacon.spMax;
  }
  if (state.objective.kind === "escort" && state.convoy) {
    objective.sp = Math.max(0, state.convoy.sp);
    objective.spMax = state.convoy.spMax;
    if (state.objective.waiting === true) objective.note = ARENA_SESSION.blockedNote;
  }
  if (state.objective.kind === "breach") {
    objective.sp = Math.max(0, state.objective.sp);
    objective.spMax = state.objective.spMax;
  }
  if (state.objective.kind === "hold" && state.objective.contested === true) objective.note = ARENA_SESSION.contestedNote;
  const boss = state.duel && state.duel.boss !== null ? state.enemies.find((t) => t.id === state.duel.boss) ?? null : null;
  if (boss) {
    objective.sp = Math.max(0, boss.sp);
    objective.spMax = boss.spMax;
    objective.label = ARENA_SESSION.bossLabels[boss.boss] ?? ARENA_SESSION.targetLabel;
  }
  const charges = state.pickups.supportCharges;
  const support = choiceOf("support", state.loadout.support);
  const buttons = [
    { key: "support", name: support?.name ?? ARENA_SESSION.supportName, icon: support?.icon ?? "missile", charges, maxCharges: Math.max(PICKUP.supportChargeMax, charges, 1), usable: charges > 0 && !supportBusy(state) },
  ];
  const mines = state.upgrades.mineCharges;
  if (mines > 0 || state.upgrades.picked.includes("mines")) {
    buttons.push({ key: "ability", name: ARENA_SESSION.mineName, icon: "shell", charges: mines, maxCharges: Math.max(UPGRADES.mines.charges, mines, 1), usable: mines > 0 });
  }
  const momentum = state.upgrades.momentum;
  return {
    stage: level,
    stageLabel,
    lives: state.pickups.lives,
    enemies: enemiesLeft(state),
    score: state.score,
    chain: momentum.chain.multiplier,
    overdrive: momentum.overdrive.active ? { seconds: 1 } : null,
    structure: { sp: Math.max(0, state.alive ? p.sp : 0), spMax: p.spMax },
    reload: { remaining: Math.max(0, state.playerFc.reload), total },
    aim: state.alive ? aimStop(sim) : null,
    entities,
    markers,
    objective,
    buttons,
    clock: worldClock(sim, band, state),
  };
}

export function offeredCards(drop) {
  return (drop?.cards ?? []).map((i) => CARDS[i].id);
}

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function unit3(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function cross3(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

export function cameraBasis({ position, target, fov, aspect }) {
  const forward = unit3(sub(target, position));
  const right = unit3(cross3(forward, { x: 0, y: 1, z: 0 }));
  const up = cross3(right, forward);
  const tanY = Math.tan((fov * Math.PI) / 360);
  return { position, forward, right, up, tanY, tanX: tanY * aspect };
}

export function worldToScreen(basis, x, y, h, viewport) {
  const rel = sub({ x, y: h, z: y }, basis.position);
  const depth = dot3(rel, basis.forward);
  const d = depth > 0.1 ? depth : 0.1;
  const ndcX = dot3(rel, basis.right) / (d * basis.tanX);
  const ndcY = dot3(rel, basis.up) / (d * basis.tanY);
  return { x: ((ndcX + 1) * viewport.w) / 2, y: ((1 - ndcY) * viewport.h) / 2 };
}

export function screenToGround(basis, sx, sy, viewport, ground = 0) {
  const ndcX = (sx / viewport.w) * 2 - 1;
  const ndcY = 1 - (sy / viewport.h) * 2;
  const dir = {
    x: basis.forward.x + basis.right.x * ndcX * basis.tanX + basis.up.x * ndcY * basis.tanY,
    y: basis.forward.y + basis.right.y * ndcX * basis.tanX + basis.up.y * ndcY * basis.tanY,
    z: basis.forward.z + basis.right.z * ndcX * basis.tanX + basis.up.z * ndcY * basis.tanY,
  };
  if (!(dir.y < -1e-6)) return null;
  const t = (ground - basis.position.y) / dir.y;
  return { x: basis.position.x + dir.x * t, y: basis.position.z + dir.z * t };
}
