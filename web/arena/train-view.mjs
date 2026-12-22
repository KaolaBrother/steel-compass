import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt, staticPenetration, tierAt } from "../../slice/kinematics.mjs";
import { measureRail, trackAt } from "../../slice/train.mjs";
import { SIM, TRAIN } from "../../slice/tuning.mjs";
import { createFxBatch } from "../fx-batch.mjs";
import { flatRingGeometry } from "../fx-cards.mjs";
import { enter, leave, shown as visible, stow } from "../fx-park.mjs";
import { facingYaw } from "./tank-view.mjs";
import { TRAIN_LOOK, TRAIN_NOSE, TRAIN_VIEW_KINDS, beamGeometry, bladeGeometry, doorGeometry, flapGeometry, frameGeometry, glowGeometry, lightsGeometry, markGeometry, railGeometry, rodGeometry, signalGeometry, worksGeometry } from "./train-models.mjs";

export const TRAIN_FX = Object.freeze({
  signal: Object.freeze({
    main: Object.freeze({ color: 0x5a1a12, emissive: 0xff3a1c, glow: 1.5 }),
    siding: Object.freeze({ color: 0x1c5a34, emissive: 0x3dff8a, glow: 2 }),
    locked: Object.freeze({ color: 0x8a8f96, emissive: 0x9aa4b0, glow: 0.22 }),
  }),
  throwRate: 3.2,
  ring: Object.freeze({ lift: 0.1, band: 0.24, ready: 0xffda45, busy: 0xff6a4a, set: 0x49ff9a, opacity: 0.85, fill: 0.34 }),
  boiler: Object.freeze({ shut: Object.freeze({ emissive: 0x5a1208, glow: 0.3 }), open: Object.freeze({ emissive: 0xff8a18, glow: Object.freeze([2.2, 5]) }), pulse: 6 }),
  flap: Object.freeze({ open: 1.5, rate: 3.4 }),
  door: Object.freeze({ slide: 1.28, open: 2.2, rate: 3 }),
  warn: Object.freeze({ emissive: 0xff3a12, glow: 2.6, opacity: 0.85, cap: 11, step: 1.3, seconds: 2.6, least: 6.5, slow: 0.4, wave: 7 }),
  beam: Object.freeze({ color: 0xffd9a0, opacity: 0.2 }),
  smoke: Object.freeze({ high: 0.16, medium: 0.26, low: 0.5, scale: 1.2 }),
  steam: Object.freeze({ high: 0.12, medium: 0.2, low: 0.4, scale: 1.1 }),
  toss: Object.freeze({ seconds: 0.6, lift: 1.15, roll: 0.45, aside: 1.1 }),
  wreck: Object.freeze({ slide: 0.75, side: 3.5, hop: 1.5, roll: 1.42, lift: 1.05, burn: 11, sink: 1.8, depth: 2.4, char: 0x8d8278, flame: 0.12, fume: 0.24, low: 2 }),
  near: 12,
});

export const TRAIN_TOP = (TRAIN.speed + TRAIN.gain * TRAIN.cars.length) * TRAIN.rush;

export function isTrainCar(kind) {
  return kind === "gun-car" || kind === "troop-car";
}

export function trackPose(rail, route, s) {
  const [x, y] = trackAt(rail, route, s);
  const [ax, ay] = trackAt(rail, route, s + 0.8);
  const [bx, by] = trackAt(rail, route, Math.max(0, s - 0.8));
  const d = Math.hypot(ax - bx, ay - by) || 1;
  return { x, y, fx: (ax - bx) / d, fy: (ay - by) / d };
}

function routeAhead(rail, w, reach) {
  if (w.route !== null || w.levers === null) return w.route;
  let best = null;
  rail.spurs.forEach((spur, k) => {
    if (!w.levers[k].thrown) return;
    const base = rail.entry.length + spur.fork;
    const at = base + Math.max(0, Math.ceil((w.s - base) / rail.loop.length)) * rail.loop.length;
    if (at < w.s + reach && (best === null || at < best.at)) best = { spur: k, at, stage: "in" };
  });
  return best;
}

export function warningMarks(rail, w, time = 0, F = TRAIN_FX.warn) {
  if (Math.abs(w.speed) < F.slow) return [];
  const back = w.speed < 0;
  const tail = back ? Math.max(0, ...w.cars.filter((c) => !c.lost && c.id !== null).map((c) => c.offset)) : 0;
  const nose = back ? w.s - tail - TRAIN.length / 2 : w.s + TRAIN_NOSE;
  const reach = Math.min(F.cap * F.step, Math.max(F.least, Math.abs(w.speed) * F.seconds));
  const route = back ? w.route : routeAhead(rail, w, reach + TRAIN_NOSE);
  const end = route !== null && route.stage === "in" ? route.at + rail.spurs[route.spur].track.length : Infinity;
  const out = [];
  for (let k = 0; k < F.cap; k += 1) {
    const d = (k + 0.5) * F.step;
    const s = back ? nose - d : nose + d;
    if (d > reach || s > end || s < 0) break;
    const p = trackPose(rail, route, s);
    const beat = 0.5 + 0.5 * Math.sin(time * F.wave - k * 0.9);
    out.push({ ...p, back, scale: (0.72 + 0.28 * beat) * (1 - 0.35 * (d / reach)) });
  }
  return out;
}

export function trainViewState(boss) {
  const w = boss?.train ?? null;
  if (w === null) return null;
  const stage = w.route?.stage ?? null;
  return {
    stage,
    bare: stage === "held",
    moving: Math.abs(w.speed) > 0.05,
    back: w.speed < 0,
    levers: w.levers === null ? null : w.levers.map((l) => ({ thrown: l.thrown, fill: l.fill, ready: l.lock <= 0 && w.route === null && boss.sp > 0 })),
    lost: w.cars.filter((c) => c.lost).length,
  };
}

function approach(from, to, step) {
  return from < to ? Math.min(to, from + step) : Math.max(to, from - step);
}

export function createTrainView(scene, { arena, rail: spec, height = () => 0, pool, explosions, F = TRAIN_FX, L = TRAIN_LOOK }) {
  const rail = measureRail(spec);
  const world = createWorld(arena);
  const open = (x, y) => staticPenetration(world, { x, y, body: 1.6, tier: tierAt(world, x, y) }) === 0;
  const steel = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.25 });
  const ground = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0.02 });
  const signals = Object.fromEntries(Object.entries(F.signal).map(([key, { color, emissive, glow }]) => [key, new MeshStandardMaterial({ color, vertexColors: true, emissive, emissiveIntensity: glow, roughness: 0.6, metalness: 0.1 })]));
  const flat = (color, opacity) => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const rings = { ready: flat(F.ring.ready, F.ring.opacity), busy: flat(F.ring.busy, F.ring.opacity), set: flat(F.ring.set, F.ring.opacity) };
  const make = (name, geometry, material, shadow = false, receive = shadow) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `arena:train:${name}`;
    mesh.castShadow = shadow;
    mesh.receiveShadow = receive;
    return mesh;
  };
  const track = make("rails", railGeometry(spec, height), ground, false, true);
  const works = make("works", worksGeometry(spec, height), ground, true);
  const blade = bladeGeometry();
  const signal = signalGeometry();
  const ringShape = flatRingGeometry(1, 1 - F.ring.band / TRAIN.lever.radius, 40);
  const levers = rail.spurs.map((spur, k) => {
    const [x, y] = spur.lever;
    const at = trackPose(rail, null, rail.entry.length + spur.fork + 1e-3);
    const main = trackPose(rail, null, rail.entry.length + spur.fork + 2);
    const side = trackPose(rail, { spur: k, at: 0 }, 2.2);
    const entry = {
      x,
      y,
      blade: make(`blade:${k}`, blade, signals.locked, false, false),
      signal: make(`signal:${k}`, signal, signals.locked, true),
      ring: make(`ring:${k}`, ringShape, rings.ready),
      headings: [facingYaw(main.fx, main.fy), facingYaw(side.fx, side.fy)],
      turn: 0,
      tone: "locked",
    };
    entry.blade.position.set(at.x, height(at.x, at.y), at.y);
    entry.signal.position.set(x, height(x, y) + L.lever.head, y);
    entry.ring.position.set(x, height(x, y) + F.ring.lift, y);
    entry.ring.scale.set(TRAIN.lever.radius, 1, TRAIN.lever.radius);
    return entry;
  });
  const fill = make("fill", flatRingGeometry(1, 0.02, 40), flat(F.ring.ready, F.ring.fill));
  const zone = make("zone", flatRingGeometry(1, 1 - 0.3 / 4, 48), rings.ready);
  const kit = new Group();
  kit.name = "arena:train:kit";
  const slope = new Group();
  slope.name = "arena:train:kit:slope";
  kit.add(slope);
  const boiler = new MeshStandardMaterial({ color: 0x1a0a06, emissive: F.boiler.shut.emissive, emissiveIntensity: F.boiler.shut.glow, roughness: 0.4, metalness: 0 });
  const glow = make("boiler", glowGeometry(), boiler);
  const flap = flapGeometry();
  const flaps = [1, -1].map((side) => {
    const mesh = make(`flap:${side > 0 ? "right" : "left"}`, flap, steel, true);
    mesh.position.set(side * L.flap.hinge, L.flap.y, (L.boiler.from + L.boiler.to) / 2);
    mesh.rotation.y = side > 0 ? 0 : Math.PI;
    return mesh;
  });
  const rods = make("rods", rodGeometry(), steel);
  const lights = make("lights", lightsGeometry(), new MeshStandardMaterial({ color: 0x2a1c08, emissive: 0xffc46a, emissiveIntensity: 3, roughness: 0.5, metalness: 0 }));
  const beam = make("beam", beamGeometry(), flat(F.beam.color, F.beam.opacity));
  for (const mesh of [glow, ...flaps, rods, lights, beam]) slope.add(mesh);
  const coach = new Group();
  coach.name = "arena:train:coach";
  const doors = make("doors", doorGeometry(), steel, true);
  coach.add(doors);
  const frameShape = frameGeometry();
  const frames = TRAIN.cars.map((_, k) => make(`frame:${k}`, frameShape, ground, true));
  const marks = createFxBatch(scene, {
    name: "arena:train:warning",
    geometry: markGeometry(),
    material: new MeshStandardMaterial({ color: 0x3a0a04, emissive: F.warn.emissive, emissiveIntensity: F.warn.glow, transparent: true, opacity: F.warn.opacity, depthWrite: false, roughness: 0.9, metalness: 0 }),
    cap: F.warn.cap,
  });
  const pen = new Group();
  const statics = [track, works, ...levers.flatMap((l) => [l.blade, l.signal])];
  for (const mesh of statics) enter(scene, mesh);
  const wrecks = TRAIN.cars.map((_, k) => ({ index: k, view: null, material: new MeshStandardMaterial({ color: F.wreck.char, roughness: 0.96, metalness: 0.04 }) }));
  const tossed = new Map();
  const last = new Map();
  const stats = { thrown: 0, wrecks: 0, unloads: 0, opens: 0, rams: 0 };
  let flapTurn = 0;
  let doorSlide = 0;
  let doorsUntil = -Infinity;
  let smokeAt = 0;
  let steamAt = 0;
  let held = false;
  let running = false;
  let state = null;

  function show(mesh, on) {
    if (on) enter(scene, mesh);
    else leave(mesh);
  }

  function syncLever(entry, l, dt) {
    const want = l?.thrown === true ? 1 : 0;
    entry.turn = approach(entry.turn, want, dt * F.throwRate);
    const [a, b] = entry.headings;
    const yaw = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * entry.turn;
    entry.blade.rotation.y = yaw;
    entry.signal.rotation.y = yaw;
    const tone = l === null ? "locked" : l.thrown ? "siding" : l.ready ? "main" : "locked";
    if (tone !== entry.tone) {
      entry.tone = tone;
      entry.signal.material = signals[tone];
      entry.blade.material = signals[tone];
    }
    const ready = l !== null && l.ready;
    show(entry.ring, ready);
    if (ready) entry.ring.material = l.thrown ? rings.set : rings.ready;
  }

  function syncFill(at) {
    show(fill, at !== null && at.fill > 0.01);
    if (at === null || at.fill <= 0.01) return;
    const r = at.radius * Math.sqrt(at.fill);
    fill.position.set(at.x, height(at.x, at.y) + F.ring.lift - 0.02, at.y);
    fill.scale.set(r, 1, r);
  }

  function syncZone(objective, zones) {
    const live = objective?.kind === "hold" ? zones?.findIndex((z) => z.state === "active" || z.state === "contested") ?? -1 : -1;
    const spot = live < 0 ? null : objective.zones?.[live] ?? null;
    show(zone, spot !== null);
    if (spot === null) return null;
    const [x, y] = spot.at;
    zone.position.set(x, height(x, y) + F.ring.lift, y);
    zone.scale.set(spot.radius, 1, spot.radius);
    zone.material = zones[live].state === "contested" ? rings.busy : rings.ready;
    return { x, y, radius: spot.radius - 0.3, fill: zones[live].fill };
  }

  function follow(group, inner, view) {
    const p = view.root.position;
    group.position.set(p.x, p.y, p.z);
    group.rotation.y = view.root.rotation.y;
    if (inner) {
      inner.rotation.x = view.slope.rotation.x;
      inner.rotation.z = view.slope.rotation.z;
    }
  }

  function offset(p, right, ahead) {
    return { x: p.x + p.fx * ahead - p.fy * right, y: p.y + p.fy * ahead + p.fx * right };
  }

  function syncEngine(boss, view, s, time, dt) {
    show(kit, view !== null);
    if (view === null) return;
    follow(kit, slope, view);
    flapTurn = approach(flapTurn, state.bare ? 1 : 0, dt * F.flap.rate);
    flaps.forEach((mesh, k) => {
      mesh.rotation.z = -F.flap.open * flapTurn;
      mesh.rotation.y = k === 0 ? 0 : Math.PI;
    });
    const B = F.boiler;
    if (state.bare !== held) {
      held = state.bare;
      if (held) stats.opens += 1;
      boiler.emissive = held ? B.open.emissive : B.shut.emissive;
    }
    const beat = 0.5 + 0.5 * Math.sin(time * B.pulse);
    boiler.emissiveIntensity = held ? B.open.glow[0] + (B.open.glow[1] - B.open.glow[0]) * beat : B.shut.glow;
    const turn = s / L.wheel.r;
    rods.position.set(0, L.wheel.y + Math.sin(turn) * L.wheel.crank, -Math.cos(turn) * L.wheel.crank);
    if (state.back || state.bare) leave(beam);
    else enter(slope, beam);
    if (!(dt > 0)) return;
    const pose = { x: kit.position.x, y: kit.position.z, fx: -Math.sin(kit.rotation.y), fy: -Math.cos(kit.rotation.y) };
    const level = explosions.level();
    if (time >= smokeAt) {
      smokeAt = time + F.smoke[level] * (state.moving ? 1 : 2);
      const top = offset(pose, 0, 1.42);
      explosions.fume(top.x, kit.position.y + 3.1, top.y, F.smoke.scale);
    }
    if (state.bare && time >= steamAt) {
      steamAt = time + F.steam[level];
      const side = Math.floor(time * 7) % 2 === 0 ? 1 : -1;
      const jet = offset(pose, side * 1.2, 0.2 + Math.sin(time * 5));
      explosions.puff(jet.x, kit.position.y + 1.7, jet.y, F.steam.scale);
    }
  }

  function syncCoach(view, time, dt) {
    show(coach, view !== null);
    if (view === null) return;
    follow(coach, null, view);
    doorSlide = approach(doorSlide, time < doorsUntil ? 1 : 0, dt * F.door.rate);
    doors.position.z = doorSlide * F.door.slide;
  }

  function syncFrames(w, s) {
    frames.forEach((mesh, k) => {
      const lost = w !== null && w.cars[k].lost;
      show(mesh, lost);
      if (!lost) return;
      const p = trackPose(rail, w.route, s - w.cars[k].offset);
      mesh.position.set(p.x, height(p.x, p.y), p.y);
      mesh.rotation.y = facingYaw(p.fx, p.fy);
    });
  }

  function syncMarks(w, time) {
    if (w !== null) {
      for (const m of warningMarks(rail, w, time)) {
        pen.position.set(m.x, height(m.x, m.y), m.y);
        pen.rotation.y = facingYaw(m.back ? -m.fx : m.fx, m.back ? -m.fy : m.fy);
        pen.scale.set(m.scale, 1, m.scale);
        marks.add(pen);
      }
    }
    marks.flush();
  }

  function derail(kind, pose) {
    const slot = wrecks.find((x) => x.view === null);
    if (!slot || !pose) return false;
    const view = pool.borrow(kind, `train-wreck:${slot.index}`);
    if (!view) return false;
    const [cx, cy] = [spec.loop.reduce((n, p) => n + p[0], 0) / spec.loop.length, spec.loop.reduce((n, p) => n + p[1], 0) / spec.loop.length];
    const right = { x: -pose.fy, y: pose.fx };
    const outer = (pose.x - cx) * right.x + (pose.y - cy) * right.y >= 0 ? 1 : -1;
    const spot = (side) => ({ x: pose.x + right.x * side * F.wreck.side, y: pose.y + right.y * side * F.wreck.side });
    const clear = (side) => open(spot(side).x, spot(side).y);
    const side = clear(outer) || !clear(-outer) ? outer : -outer;
    view.pose({ ...pose, vx: 0, vy: 0 });
    view.dress(slot.material);
    Object.assign(slot, { view, kind, age: 0, side, from: { x: pose.x, y: pose.y }, to: spot(side), flameAt: 0, fumeAt: 0, down: false });
    stats.wrecks += 1;
    return true;
  }

  function endWreck(slot) {
    pool.giveBack(slot.view);
    slot.view = null;
  }

  function stepWrecks(dt) {
    const W = F.wreck;
    for (const slot of wrecks) {
      if (slot.view === null) continue;
      slot.age += dt;
      const sinking = slot.age - W.burn;
      if (sinking >= W.sink) {
        endWreck(slot);
        continue;
      }
      const k = Math.min(1, slot.age / W.slide);
      const e = 1 - (1 - k) * (1 - k);
      const x = slot.from.x + (slot.to.x - slot.from.x) * e;
      const y = slot.from.y + (slot.to.y - slot.from.y) * e;
      const { root, slope: hull } = slot.view;
      const drop = sinking > 0 ? (sinking / W.sink) ** 2 * W.depth : 0;
      root.position.set(x, height(x, y) + Math.sin(Math.PI * k) * W.hop + W.lift * Math.sin(W.roll * e) - drop, y);
      hull.rotation.x = 0;
      hull.rotation.z = -slot.side * W.roll * e;
      if (k >= 1 && !slot.down) {
        slot.down = true;
        explosions.dust(x, y, 1.6);
      }
      if (sinking > 0) continue;
      const wide = explosions.level() === "low" ? W.low : 1;
      if (slot.age >= slot.flameAt) {
        slot.flameAt = slot.age + W.flame * wide;
        explosions.flame(x, height(x, y) + 1.1, y, 1.1);
      }
      if (slot.age >= slot.fumeAt) {
        slot.fumeAt = slot.age + W.fume * wide;
        explosions.fume(x, height(x, y) + 1.9, y, 1.1);
      }
    }
  }

  function toss(viewOf, time) {
    const T = F.toss;
    for (const [id, hit] of tossed) {
      const k = (time - hit.at) / T.seconds;
      const view = k < 1 && k >= 0 ? viewOf(id) : null;
      if (!view) {
        tossed.delete(id);
        continue;
      }
      const arc = Math.sin(Math.PI * k);
      view.root.position.x += hit.x * T.aside * arc;
      view.root.position.y += T.lift * arc;
      view.root.position.z += hit.y * T.aside * arc;
      view.slope.rotation.z += hit.side * T.roll * arc;
    }
  }

  function note(events, time) {
    for (const e of events) {
      if (e.type === "switch-thrown") stats.thrown += 1;
      if (e.type === "train-unloaded") {
        stats.unloads += 1;
        doorsUntil = time + F.door.open;
      }
      if (e.type === "train-rammed") {
        stats.rams += 1;
        const nose = last.get(e.enemy);
        const right = nose ? { x: -nose.fy, y: nose.fx } : { x: 0, y: 0 };
        const side = nose && (e.x - nose.x) * right.x + (e.y - nose.y) * right.y >= 0 ? -1 : 1;
        tossed.set(e.target, { at: time, side, x: -side * right.x, y: -side * right.y });
        explosions.dust(e.x, e.y, 1.3);
      }
      if (e.type === "car-destroyed") derail(e.unit, last.get(e.car));
      if (e.type === "duel-escort-removed" && isTrainCar(e.variant) && derail(e.variant, last.get(e.enemy))) explosions.blast(e.x, e.y, height(e.x, e.y) + 0.9, 2.2);
    }
  }

  return {
    rail,
    prepare() {
      for (const mesh of [kit, coach, zone, fill, ...frames, ...levers.map((l) => l.ring)]) stow(scene, mesh);
    },
    frame({ boss = null, poses = [], events = [], objective = null, zones = null, time = 0, alpha = 1, dt = 0, viewOf = () => null }) {
      const w = boss?.boss === "train" ? boss.train : null;
      state = trainViewState(w === null ? null : boss);
      note(events, time);
      last.clear();
      for (const p of poses) if (TRAIN_VIEW_KINDS.includes(p.kind)) last.set(p.id, p);
      const s = w === null ? 0 : w.s - w.speed * SIM.dt * (1 - alpha);
      const hold = syncZone(objective, zones);
      levers.forEach((entry, k) => syncLever(entry, state?.levers?.[k] ?? null, dt));
      const busy = state?.levers?.findIndex((l) => l.ready && l.fill > 0) ?? -1;
      syncFill(hold ?? (busy < 0 ? null : { x: levers[busy].x, y: levers[busy].y, radius: TRAIN.lever.radius - F.ring.band, fill: state.levers[busy].fill }));
      if (w !== null || running) {
        const seat = w === null ? null : viewOf(boss.id);
        syncEngine(boss, seat && visible(seat.root) ? seat : null, s, time, dt);
        const car = w?.cars.find((c) => c.unit === "troop-car" && !c.lost && c.id !== null) ?? null;
        const cab = car === null ? null : viewOf(car.id);
        syncCoach(cab && visible(cab.root) ? cab : null, time, dt);
        syncFrames(w, s);
        syncMarks(w, time);
        running = w !== null;
      }
      toss(viewOf, time);
      stepWrecks(dt);
      return state;
    },
    near(x, y) {
      if (state === null || !state.moving) return null;
      let best = null;
      for (const p of last.values()) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (best === null || d < best.d) best = { x: p.x, y: p.y, d };
      }
      return best === null ? null : { x: best.x, y: best.y, level: Math.max(0, 1 - best.d / F.near) };
    },
    clear() {
      for (const slot of wrecks) if (slot.view !== null) endWreck(slot);
      for (const mesh of [kit, coach, zone, fill, ...frames, ...levers.map((l) => l.ring)]) leave(mesh);
      marks.flush();
      tossed.clear();
      last.clear();
      state = null;
      running = false;
      flapTurn = 0;
      doorSlide = 0;
      doorsUntil = -Infinity;
      smokeAt = 0;
      steamAt = 0;
      for (const entry of levers) syncLever(entry, null, 10);
    },
    get meshes() {
      return [...statics, zone, fill, ...levers.map((l) => l.ring), glow, ...flaps, rods, lights, beam, doors, ...frames, marks.mesh];
    },
    get kit() {
      return kit;
    },
    flaps,
    doors,
    frames,
    levers,
    wrecks,
    snapshot() {
      return {
        state,
        tones: levers.map((l) => l.tone),
        flaps: flapTurn,
        doors: doorSlide,
        marks: marks.live,
        frames: frames.filter(visible).length,
        derailed: wrecks.filter((x) => x.view !== null).map((x) => ({ kind: x.kind, x: x.to.x, y: x.to.y })),
        ...stats,
      };
    },
  };
}
