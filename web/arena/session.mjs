import { arenaMarkers, arenaView, createArenaSlice, stageRevision, stepArenaSlice } from "../../slice/game-slice.mjs";
import { levelsOf } from "../../slice/arsenal.mjs";
import { companionTank } from "../../slice/companions.mjs";
import { lakeOf } from "../../slice/hive.mjs";
import { choiceOf, playerBigGun, supportBusy } from "../../slice/loadout.mjs";
import { along } from "../../slice/train.mjs";
import { COMPANIONS, DIFFICULTY, LANES, LOADOUT, PICKUP, SIM, UPGRADES } from "../../slice/tuning.mjs";
import { beaconsOf } from "../../slice/objectives.mjs";
import { CARDS } from "../../slice/upgrades.mjs";
import { stormClock, stormCuts } from "../../slice/weather.mjs";
import { collapseClock, crucibleClock, tideClock } from "../../slice/world-props.mjs";
import { allyKind, isAlly, isBase } from "./sides.mjs";

export const ARENA_SESSION = Object.freeze({
  playerKind: "vanguard",
  label: "信标",
  supplyLabel: "补给",
  targetLabel: "目标",
  bossLabels: Object.freeze({ warden: "桥头守卫", marshal: "导弹元帅", crown: "城堡王冠", train: "装甲列车", hive: "蜂巢" }),
  convoyLabel: "车队",
  haulerLabel: "运输车",
  airdropLabel: "空投",
  gunboatLabel: "炮艇",
  landingLabel: "登陆点",
  shellingLabel: "炮击",
  strongpointLabel: "据点",
  zoneLabel: "区域",
  blockedNote: "受阻",
  contestedNote: "争夺中",
  beaconNote: (sp, spMax) => `信标耐久 ${Math.ceil(sp)}/${spMax}`,
  breakNote: (seconds) => `已完成 · 整备剩 ${seconds} 秒`,
  breakSupplyNote: (seconds) => `已完成 · 整备剩 ${seconds} 秒 · 拿补给选卡可提前`,
  breakCardNote: "已完成 · 选卡进入下一阶段",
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
  outpostLabel: (name) => `${name}据点`,
  leverLabel: "扳道岔",
  trainNotes: Object.freeze({ in: "进站", held: "锅炉暴露", out: "离站" }),
  raid: 17,
  baseLabel: Object.freeze({ own: 1.4, foe: 4.4 }),
  nameLift: 2.6,
  captiveLabel: "队友",
  heldNote: "守军还在",
  closerNote: "再靠近些",
  weakNote: "快撑不住了",
  freeingNote: (share) => `正在救 ${Math.floor(share * 10) * 10}%`,
  weak: 0.3,
  truckLabel: "卡车",
  exitLabel: "出口",
  truckNear: 12,
  roadNote: (down, count, left) => `拦下 ${down}/${count} · ${left > 0 ? `还能放 ${left} 辆` : "不能再放"}`,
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
  if (isAlly(tank)) return allyKind(tank.companion ?? tank.unit);
  if (tank.strongpoint === true) return tank.form ?? tank.unit;
  return tank.faction === "player" ? tank.hull ?? ARENA_SESSION.playerKind : tank.unit;
}

export function capturePoses(sim) {
  const { state } = sim;
  const out = [];
  const tanks = state.alive ? [state.player, ...state.enemies] : [...state.enemies];
  if (state.allies) tanks.push(...state.allies.filter((t) => t.fixed !== true));
  if (state.convoy) tanks.push(state.convoy);
  if (state.gunboat && state.gunboat.sp > 0) tanks.push(state.gunboat);
  tanks.push(...state.strongpoints.filter((s) => s.sp > 0 && !isBase(s)));
  for (const t of tanks) {
    if (t.hidden === true) continue;
    out.push({ id: t.id, kind: viewKindOf(t), faction: t.faction, x: t.x, y: t.y, h: t.h + (t.air ?? 0), fx: t.fx, fy: t.fy, tx: t.tx, ty: t.ty, vx: t.vx, vy: t.vy, ...(t.air > 0 ? { air: t.air } : {}) });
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

export function createArenaSession(stage, { seed = 1, loadout = null, phase = 0, difficulty = DIFFICULTY.default, levels = null, build = [], rank = 1, sim: restored = null } = {}) {
  if (restored !== null && !sameSessionStage(restored.stage, stage)) throw new Error("restored arena session belongs to another stage");
  return sessionFromSim(restored ?? createArenaSlice(stage, { seed, loadout, phase, difficulty, levels, build, rank }));
}

function enemiesLeft(state) {
  return state.enemies.filter((t) => t.unit !== "hauler" && t.unit !== "truck" && t.swarm !== true).length + state.director.queue.length;
}

function shielded(base) {
  return base.invincible === Infinity;
}

export function laneField(sim) {
  const { state } = sim;
  if (!state.allies) return null;
  const band = state.world.storm ?? null;
  const p = state.player;
  return {
    allies: state.allies.filter((t) => t.fixed !== true).map((t) => ({ x: t.x, y: t.y })),
    troops: state.objective.kind !== "push" ? [] : state.enemies.filter((t) => t.troop === true && t.hidden !== true && !stormCuts(band, p.x, p.y, t.x, t.y)).map((t) => ({ x: t.x, y: t.y })),
    bases: state.strongpoints.filter(isBase).map((s) => ({ x: s.x, y: s.y, side: s.base, form: s.form, name: s.name, live: s.sp > 0, shield: shielded(s) })),
    posts: arenaMarkers(sim).outposts?.map(({ name, at, live, owner, fill, contested }) => ({ name, x: at[0], y: at[1], live, owner, fill, contested })) ?? [],
  };
}

function raided(state, base) {
  return state.enemies.some((t) => Math.hypot(t.x - base.x, t.y - base.y) < ARENA_SESSION.raid);
}

function addLaneCues(state, field, entities, markers) {
  const p = state.player;
  let goal = null;
  for (const base of field.bases) {
    if (!base.live || base.shield) continue;
    const raid = base.side === "own" && raided(state, base);
    if (base.side === "own" && !raid) continue;
    if (raid) entities.push({ x: base.x, y: base.y, kind: "own", pulse: true });
    else if (goal === null || Math.hypot(base.x - p.x, base.y - p.y) < Math.hypot(goal.x - p.x, goal.y - p.y)) goal = base;
    markers.push({ x: base.x, y: base.y - ARENA_SESSION.baseLabel[base.side], kind: base.side, label: base.name });
  }
  if (goal) entities.push({ x: goal.x, y: goal.y, kind: "foe" });
  for (const post of field.posts) {
    if (!post.live) continue;
    const kind = post.owner ?? "neutral";
    if (post.owner !== "own" || post.contested) entities.push({ x: post.x, y: post.y, kind, pulse: post.owner === "own" });
    markers.push({ x: post.x, y: post.y, kind, label: ARENA_SESSION.outpostLabel(post.name) });
  }
}

export function railField(sim, boss) {
  const rail = sim.stage.arena?.boss?.rail ?? null;
  if (rail === null) return null;
  const w = boss?.boss === "train" ? boss.train : null;
  const cars = w === null ? [] : w.cars.map((car) => ({ ...car, tank: sim.state.enemies.find((t) => t.id === car.id) ?? null }));
  return {
    lines: [rail.entry, [...rail.loop, rail.loop[0]]],
    spurs: rail.spurs.map((spur, k) => {
      const lever = w?.levers?.[k] ?? null;
      return { path: spur.path, x: spur.lever[0], y: spur.lever[1], thrown: lever?.thrown === true, ready: lever !== null && lever.lock <= 0 && w.route === null && boss.sp > 0 };
    }),
    train: w === null ? [] : [boss, ...cars.flatMap(({ tank }) => (tank ? [tank] : []))].map(({ x, y }) => ({ x, y })),
    cars: cars.map(({ unit, id, lost, tank }) => ({ unit, fill: lost ? 0 : tank ? Math.max(0, tank.sp) / tank.spMax : id === null ? 1 : 0 })),
    note: ARENA_SESSION.trainNotes[w?.route?.stage] ?? null,
  };
}

function addRailCues(state, rail, entities, markers) {
  const p = state.player;
  const usable = rail.spurs.filter((spur) => spur.ready && !spur.thrown);
  if (usable.length < rail.spurs.length) return;
  const near = usable.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a));
  entities.push({ x: near.x, y: near.y, kind: "neutral", priority: 15 });
  for (const spur of usable) markers.push({ x: spur.x, y: spur.y, kind: "neutral", label: ARENA_SESSION.leverLabel });
}

export function captiveStates(state) {
  if (state.objective.kind !== "rescue") return [];
  const p = state.alive ? state.player : null;
  return state.objective.captives.flatMap((c) => {
    const tank = c.freed ? undefined : state.allies?.find((t) => t.id === c.id && t.sp > 0);
    if (tank === undefined) return [];
    const share = tank.sp / tank.spMax;
    const inside = p !== null && Math.hypot(p.x - c.at[0], p.y - c.at[1]) <= c.radius;
    return [{ id: c.id, name: c.name ?? ARENA_SESSION.captiveLabel, x: tank.x, y: tank.y, radius: c.radius, sp: tank.sp, spMax: tank.spMax, contested: c.contested, inside, fill: c.fill / c.seconds, weak: share < ARENA_SESSION.weak }];
  });
}

function captiveNote(captive) {
  if (captive.contested) return ARENA_SESSION.heldNote;
  if (captive.inside) return ARENA_SESSION.freeingNote(captive.fill);
  return captive.weak ? ARENA_SESSION.weakNote : ARENA_SESSION.closerNote;
}

function addRescueCues(state, entities, markers) {
  const captives = captiveStates(state);
  for (const c of captives) {
    const y = c.y - ARENA_SESSION.nameLift;
    entities.push({ x: c.x, y, kind: "objective", priority: 35, pulse: c.weak });
    markers.push({ x: c.x, y, kind: c.contested || c.weak ? "captive-held" : "captive", label: `${c.name} · ${captiveNote(c)}` });
  }
  for (const t of state.allies ?? []) {
    if (t.name && t.captive !== true && t.sp > 0) markers.push({ x: t.x, y: t.y - ARENA_SESSION.nameLift, kind: "ally", label: t.name });
  }
  const [first] = captives;
  return first ? { sp: first.sp, spMax: first.spMax, note: captiveNote(first) } : {};
}

function addInterceptCues(state, entities, markers) {
  const { objective } = state;
  const exit = objective.path[objective.path.length - 1];
  for (const id of objective.trucks) {
    const t = state.enemies.find((e) => e.id === id && e.sp > 0);
    if (!t) continue;
    const near = Math.hypot(t.x - exit[0], t.y - exit[1]) < ARENA_SESSION.truckNear;
    entities.push({ id, x: t.x, y: t.y, kind: "objective", priority: 35, pulse: near });
    markers.push({ x: t.x, y: t.y, kind: "objective", label: ARENA_SESSION.truckLabel });
  }
  markers.push({ x: exit[0], y: exit[1], kind: "exit", label: ARENA_SESSION.exitLabel });
  return { note: ARENA_SESSION.roadNote(objective.down, objective.count, Math.max(0, objective.limit - objective.escaped)) };
}

function landingAhead(sim, boss) {
  const a = boss.hive?.attack ?? null;
  if (a?.kind !== "land" || a.stage === "ashore") return null;
  const { name, track } = lakeOf(sim.ctx).landings[a.landing];
  const [x, y] = along(track, track.length / 2);
  return { x, y, name };
}

function waveClock(state) {
  const { lanes } = state;
  if (!lanes) return null;
  return { kind: "wave", seconds: Math.max(0, lanes.next - lanes.clock), total: Math.max(LANES.first, state.objective.interval) };
}

function companionChip(state) {
  const { companion } = state;
  if (!companion) return null;
  const tank = companionTank(state);
  const { name, icon } = COMPANIONS.crew[companion.who];
  const share = tank === null ? 0 : Math.min(1, Math.max(0, tank.sp / tank.spMax));
  return { who: companion.who, name, icon, order: companion.order, share, back: tank === null ? Math.max(1, Math.ceil(companion.backAt - state.time)) : null };
}

export function hudInput(sim, { stageLabel, level, glints = null }) {
  const { state } = sim;
  const p = state.player;
  const entities = [];
  const markers = [];
  const band = state.world.storm ?? null;
  const field = laneField(sim);
  const push = state.objective.kind === "push";
  for (const t of state.enemies) {
    if (t.hidden === true || t.swarm === true || (push && t.troop === true)) continue;
    if (state.objective.trucks?.includes(t.id)) continue;
    if (stormCuts(band, p.x, p.y, t.x, t.y)) continue;
    const marked = state.objective.kind === "hunt" && (state.objective.targets?.includes(t.id) ?? state.objective.target === t.id);
    const entity = { id: t.id, x: t.x, y: t.y, kind: marked ? "objective" : "threat" };
    if (glints?.has(t.id) === true) entity.pulse = true;
    entities.push(entity);
    if (marked) markers.push({ x: t.x, y: t.y, kind: "objective", label: ARENA_SESSION.bossLabels[t.boss] ?? ARENA_SESSION.targetLabel });
    if (t.unit === "hauler") markers.push({ x: t.x, y: t.y, kind: "pickup", label: ARENA_SESSION.haulerLabel });
  }
  if (state.objective.kind === "defend") {
    beaconsOf(state).forEach((beacon, side) => {
      entities.push({ x: beacon.x, y: beacon.y, kind: "objective" });
      markers.push({ x: beacon.x, y: beacon.y, kind: "objective", label: state.objective.names?.[side] ?? ARENA_SESSION.label });
    });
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
    if (!(s.sp > 0) || isBase(s)) continue;
    entities.push({ x: s.x, y: s.y, kind: "objective" });
    markers.push({ x: s.x, y: s.y, kind: "objective", label: s.name ?? ARENA_SESSION.strongpointLabel });
  }
  if (field) addLaneCues(state, field, entities, markers);
  const mission = { ...addRescueCues(state, entities, markers), ...(state.objective.kind === "intercept" ? addInterceptCues(state, entities, markers) : {}) };
  if (state.objective.kind === "hold") {
    const zone = state.objective.zones[state.objective.index];
    if (zone) {
      entities.push({ x: zone.at[0], y: zone.at[1], kind: "objective" });
      markers.push({ x: zone.at[0], y: zone.at[1], kind: "objective", label: zone.name ?? ARENA_SESSION.zoneLabel });
    }
  }
  const live = state.field?.live ?? null;
  if (live?.kind === "airdrop") {
    entities.push({ x: live.x, y: live.y, kind: "pickup", priority: 25 });
    markers.push({ x: live.x, y: live.y, kind: "pickup", label: ARENA_SESSION.airdropLabel });
  }
  if (live?.kind === "shelling" && live.mark !== null) markers.push({ x: live.mark.x, y: live.mark.y, kind: "threat", label: ARENA_SESSION.shellingLabel });
  for (const pickup of state.pickups.pickups) entities.push({ x: pickup.x, y: pickup.y, kind: "pickup" });
  if (state.companion?.id === null && state.companion.warned && state.companion.backAt > state.time) {
    const [x, y] = sim.ctx.compiled.markers.start;
    markers.push({ x, y, kind: "own", label: COMPANIONS.crew[state.companion.who].name });
  }
  const drop = state.upgrades.drop;
  if (drop && drop.phase === "ground") {
    entities.push({ x: drop.x, y: drop.y, kind: "pickup", priority: 25 });
    markers.push({ x: drop.x, y: drop.y, kind: "pickup", label: ARENA_SESSION.supplyLabel });
  }
  const objective = {
    kind: state.objective.kind,
    phase: { index: state.phase + 1, count: sim.stage.phases.length },
    progress: Math.min(1, Math.max(0, state.objective.progress)),
    ...mission,
  };
  if (state.objective.twin) {
    objective.pair = beaconsOf(state).map((beacon, side) => ({ name: state.objective.names[side], ratio: Math.max(0, beacon.sp) / beacon.spMax, pressed: state.squad.target === beacon }));
  } else if (state.objective.kind === "defend" && state.beacon) {
    objective.sp = Math.max(0, state.beacon.sp);
    objective.spMax = state.beacon.spMax;
    objective.progress = objective.sp / objective.spMax;
    objective.note = ARENA_SESSION.beaconNote(objective.sp, objective.spMax);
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
  if (push) {
    objective.tug = {
      own: Math.max(0, state.objective.home) / state.objective.homeMax,
      foe: Math.max(0, state.objective.sp) / state.objective.spMax,
      posts: state.lanes?.outposts.map(({ owner, fill, contested }) => ({ owner, fill, contested })) ?? [],
    };
  }
  if (state.objective.kind === "hold" && state.objective.contested === true) objective.note = ARENA_SESSION.contestedNote;
  const boss = state.duel && state.duel.boss !== null ? state.enemies.find((t) => t.id === state.duel.boss) ?? null : null;
  if (boss) {
    objective.sp = Math.max(0, boss.sp);
    objective.spMax = boss.spMax;
    objective.label = ARENA_SESSION.bossLabels[boss.boss] ?? ARENA_SESSION.targetLabel;
    const beach = landingAhead(sim, boss);
    if (beach) {
      entities.push({ x: beach.x, y: beach.y, kind: "objective" });
      markers.push({ x: beach.x, y: beach.y, kind: "threat", label: `${ARENA_SESSION.landingLabel} · ${beach.name}` });
    }
  }
  const rail = railField(sim, boss);
  if (rail && rail.train.length > 0) {
    objective.cars = rail.cars;
    if (rail.note !== null) objective.note = rail.note;
    addRailCues(state, rail, entities, markers);
  }
  if (state.intermission !== null) {
    const seconds = Math.max(0, Math.ceil(state.intermission.until - state.time));
    if (drop?.phase === "offer") objective.note = ARENA_SESSION.breakCardNote;
    else objective.note = drop?.phase === "ground" ? ARENA_SESSION.breakSupplyNote(seconds) : ARENA_SESSION.breakNote(seconds);
  }
  const charges = state.pickups.supportCharges;
  const support = choiceOf("support", state.loadout.support);
  const lv = levelsOf(state);
  const big = playerBigGun(state);
  const gun = choiceOf("gun", state.loadout.gun);
  const drone = choiceOf("drone", state.loadout.drone ?? LOADOUT.start.drone);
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
    enemies: push ? null : enemiesLeft(state),
    score: state.score,
    chain: momentum.chain.multiplier,
    overdrive: momentum.overdrive.active ? { seconds: 1 } : null,
    structure: { sp: Math.max(0, state.alive ? p.sp : 0), spMax: p.spMax },
    big: { charges: state.bigGun.charges, max: big.max, remaining: Math.max(0, big.recharge - state.bigGun.timer), total: big.recharge, icon: gun?.icon ?? "shell", name: gun?.name ?? null, level: lv.big },
    drone: { icon: drone?.icon ?? "drone", name: drone?.name ?? null, level: lv.drone, count: state.drones.length },
    companion: companionChip(state),
    entities,
    markers,
    objective,
    buttons,
    clock: worldClock(sim, band, state) ?? waveClock(state),
    ...(field ? { field } : {}),
    ...(rail ? { rail } : {}),
    ...(state.objective.kind === "intercept" ? { road: state.objective.path } : {}),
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
