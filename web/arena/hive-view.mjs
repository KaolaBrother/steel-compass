import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { along, measure } from "../../slice/train.mjs";
import { HIVE } from "../../slice/tuning.mjs";
import { flatCardGeometry } from "../fx-cards.mjs";
import { createFxBatch } from "../fx-batch.mjs";
import { enter, leave, shown as visible, stow } from "../fx-park.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";
import { facingYaw } from "./tank-view.mjs";

export const SWARM_KIND = "wasp";

export const HIVE_LOOK = Object.freeze({
  hatch: Object.freeze({ z: 0.35, half: 0.86, pit: 0.94, door: 1.06, slide: 0.8, seconds: 0.35, dark: Object.freeze([0.05, 0.04, 0.05]), leaf: Object.freeze([0.66, 0.24, 0.24]), stripe: Object.freeze([0.94, 0.66, 0.11]) }),
  fan: Object.freeze({ x: 0.8, y: 1.44, z: 2.42, radius: 0.5, blades: 5, spin: 14, hub: 0.12 }),
  stern: Object.freeze({ y: 0.915, from: 1.52, to: 1.98, half: 1.2, slats: 4, back: 2.66, low: 0.5, high: 0.84 }),
  shut: Object.freeze({ emissive: 0x3a1206, glow: 0.4 }),
  warn: Object.freeze({ emissive: 0xff3a12, glow: Object.freeze([0.8, 4]) }),
  open: Object.freeze({ emissive: 0xffb020, glow: Object.freeze([2.4, 5]) }),
  rear: Object.freeze({ emissive: 0xffc21f, glow: Object.freeze([1.4, 3.4]) }),
  idle: Object.freeze({ emissive: 0x401a08, glow: 0.5 }),
  wake: Object.freeze({ lift: 0.075, stern: 2.3, length: 7.4, rows: 5, half: 1.3, spread: 3.1, bow: 1.1, thick: 0.62, color: Object.freeze([0.86, 0.95, 1]), opacity: 0.5, full: HIVE.swim.speed, least: 0.12, order: 1 }),
  landing: Object.freeze({ lift: 0.07, rail: 0.16, step: 2.6, chevron: 0.55, width: HIVE.width, color: Object.freeze([1, 0.5, 0.14]), emissive: 0xff7a1a, glow: Object.freeze([0.9, 3]), opacity: Object.freeze([0.35, 0.8]), quiet: 0.22 }),
  wasp: Object.freeze({ hover: 1.9, rise: 1.1, lift: 2.4, low: 0.55, bob: 0.09, rate: 5, tilt: 0.16, nose: 0.55, body: Object.freeze([0.93, 0.6, 0.1]), band: Object.freeze([0.09, 0.07, 0.08]), sting: Object.freeze([1, 0.22, 0.1]), rotor: Object.freeze([0.62, 0.68, 0.74]), emissive: 0xff5a10, glow: 0.35 }),
  line: Object.freeze({ width: 0.2, lift: 0.1, mark: Object.freeze([1, 0.55, 0.12]), dive: Object.freeze([1, 0.12, 0.05]), opacity: 0.85 }),
  pulse: 12,
});

const CAP = Math.max(...HIVE.hatch.count);
const UP = [0, 1, 0];

export function pitGeometry(L = HIVE_LOOK.hatch) {
  const g = createBuilder();
  const r = 0.21;
  const dx = r * Math.sqrt(3);
  const dz = r * 1.5;
  const rows = Math.floor((L.half - r) / dz);
  for (let row = -rows; row <= rows; row += 1) {
    const shift = row % 2 === 0 ? 0 : dx / 2;
    for (let k = -3; k <= 3; k += 1) {
      const x = k * dx + shift;
      if (Math.abs(x) > L.half - dx / 2) continue;
      const ring = circleRing(x, row * dz, r * 0.86, 6).map(([px, pz]) => [x + (pz - row * dz), row * dz + (px - x)]);
      g.fill(ring, () => 0, [1, 1, 1]);
    }
  }
  return toGeometry(g);
}

export function doorGeometry(L = HIVE_LOOK.hatch) {
  const g = createBuilder();
  const w = L.half;
  g.box(0, 0, 0, w, 0.09, L.half * 2, 0, L.leaf);
  for (const z of [-0.55, 0, 0.55]) g.box(0, 0.09, z * L.half, w * 0.94, 0.012, 0.13, 0, L.stripe);
  return toGeometry(g);
}

export function fanGeometry(L = HIVE_LOOK.fan) {
  const g = createBuilder();
  for (let k = 0; k < L.blades; k += 1) {
    const a = (2 * Math.PI * k) / L.blades;
    const at = (t, r) => [Math.cos(a + t) * r, Math.sin(a + t) * r, 0];
    g.quad(at(-0.5, L.hub), at(0.5, L.hub), at(0.3, L.radius), at(-0.2, L.radius), [1, 1, 1], [0, 0, 1]);
  }
  return toGeometry(g);
}

export function sternGeometry(L = HIVE_LOOK.stern) {
  const g = createBuilder();
  const step = (L.to - L.from) / L.slats;
  for (let k = 0; k < L.slats; k += 1) {
    const z = L.from + k * step;
    g.quad([-L.half, L.y, z], [L.half, L.y, z], [L.half, L.y, z + step * 0.6], [-L.half, L.y, z + step * 0.6], [1, 1, 1], UP);
  }
  g.quad([-L.half, L.low, L.back], [L.half, L.low, L.back], [L.half, L.high, L.back], [-L.half, L.high, L.back], [1, 1, 1], [0, 0, 1]);
  return toGeometry(g);
}

export function wakeGeometry(L = HIVE_LOOK.wake) {
  const g = createBuilder();
  const band = (points, thick) => {
    for (let k = 0; k + 1 < points.length; k += 1) {
      const [x0, z0] = points[k];
      const [x1, z1] = points[k + 1];
      const a = thick(k / (points.length - 1));
      const b = thick((k + 1) / (points.length - 1));
      g.quad([x0, 0, z0], [x1, 0, z1], [x1, 0, z1 + b], [x0, 0, z0 + a], L.color, UP);
    }
  };
  for (let row = 0; row < L.rows; row += 1) {
    const t = row / (L.rows - 1);
    const half = L.half + (L.spread - L.half) * t;
    const z = 0.3 + (L.length - 0.3) * t;
    const arc = Array.from({ length: 13 }, (_, k) => {
      const u = -1 + k / 6;
      return [u * half, z - (1 - u * u) * L.bow * (0.5 + 0.5 * t)];
    });
    for (const [from, to] of [[0, 5], [7, 12]]) band(arc.slice(from, to + 1), (k) => L.thick * (1 - 0.6 * t) * Math.sin(Math.PI * (0.12 + 0.76 * k)));
  }
  for (const s of [-1, 1]) for (let k = 0; k < 6; k += 1) {
    const z0 = -4.3 + k * 0.75;
    const w = 0.12 + 0.05 * k;
    g.quad([s * 1.6, 0, z0], [s * (1.78 + w * 0.6), 0, z0], [s * (1.78 + w), 0, z0 + 0.75], [s * 1.6, 0, z0 + 0.75], L.color, UP);
  }
  return toGeometry(g);
}

export function landingGeometry(path, dry, height = () => 0, L = HIVE_LOOK.landing) {
  const g = createBuilder();
  const track = measure(path, false);
  const h = L.width / 2;
  const frame = (s) => {
    const [x, y] = along(track, s);
    const [ax, ay] = along(track, Math.min(track.length, s + 0.3));
    const [bx, by] = along(track, Math.max(0, s - 0.3));
    const l = Math.hypot(ax - bx, ay - by) || 1;
    return { x, y, ux: (ax - bx) / l, uy: (ay - by) / l };
  };
  const at = (f, side, ahead = 0) => {
    const x = f.x + f.ux * ahead - f.uy * side;
    const y = f.y + f.uy * ahead + f.ux * side;
    return [x, height(x, y) + L.lift, y];
  };
  const step = 0.8;
  for (let s = 0; s + step <= track.length; s += step) {
    const a = frame(s);
    const b = frame(s + step);
    if (!dry(a.x, a.y) || !dry(b.x, b.y)) continue;
    for (const side of [-1, 1]) g.quad(at(a, side * h), at(b, side * h), at(b, side * (h - L.rail)), at(a, side * (h - L.rail)), L.color, UP);
  }
  for (let s = L.step / 2; s < track.length; s += L.step) {
    const f = frame(s);
    if (!dry(f.x, f.y)) continue;
    for (const side of [-1, 1]) g.quad(at(f, side * h * 0.62, -0.5), at(f, side * h * 0.62, -0.5 + L.chevron), at(f, 0, 0.3 + L.chevron), at(f, 0, 0.3), L.color, UP);
  }
  return toGeometry(g);
}

export function waspGeometry(L = HIVE_LOOK.wasp) {
  const g = createBuilder();
  g.box(0, -0.14, -0.3, 0.3, 0.26, 0.3, 0, L.band);
  g.box(0, -0.17, 0, 0.4, 0.34, 0.24, 0, L.body);
  g.box(0, -0.16, 0.2, 0.36, 0.3, 0.16, 0, L.band);
  g.box(0, -0.14, 0.38, 0.28, 0.24, 0.2, 0, L.body);
  g.box(0, -0.06, -0.62, 0.09, 0.09, 0.36, 0, L.sting);
  for (const [x, z] of [[-0.52, -0.2], [0.52, -0.2], [-0.46, 0.3], [0.46, 0.3]]) {
    g.box(x / 2, 0.02, z * 0.8, Math.abs(x), 0.06, 0.07, 0, L.band);
    g.prism(circleRing(x, z, 0.27, 10), 0.09, 0.115, L.rotor);
  }
  return toGeometry(g);
}

export function hiveViewState(boss) {
  const h = boss?.hive ?? null;
  if (!h) return null;
  const a = h.attack;
  const warn = a?.kind === "swarm" && a.stage === "warn";
  return {
    hatch: h.open ? "open" : warn ? "warn" : "shut",
    urgency: warn ? Math.min(1, a.t / a.aim) : 0,
    ashore: h.ashore,
    wake: h.ashore ? 0 : Math.min(1, h.speed / HIVE_LOOK.wake.full),
    landing: a?.kind === "land" ? { index: a.landing, live: a.stage !== "ashore" } : null,
  };
}

export function waspLift(w, L = HIVE_LOOK.wasp) {
  if (w.stage === "rise") return L.rise + (L.hover - L.rise) * Math.min(1, w.t / HIVE.wasp.rise);
  if (w.stage === "mark") return L.hover + (L.lift - L.hover) * Math.min(1, w.t / HIVE.wasp.mark);
  if (w.stage !== "dive") return L.hover;
  const flown = HIVE.wasp.dive * w.t;
  return L.lift + (L.low - L.lift) * Math.min(1, flown / Math.max(0.01, flown + w.left - HIVE.wasp.over));
}

export function createHiveView(scene, { height = () => 0, lake = null, dry = () => true, L = HIVE_LOOK } = {}) {
  const root = new Group();
  root.name = "fx:arena:hive";
  const slope = new Group();
  slope.name = "fx:arena:hive:slope";
  root.add(slope);
  const pitMaterial = new MeshStandardMaterial({ color: 0x2a1006, emissive: L.shut.emissive, emissiveIntensity: L.shut.glow, roughness: 0.5, metalness: 0 });
  const doorMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.66, metalness: 0.2 });
  const fanMaterial = new MeshStandardMaterial({ color: 0x241510, emissive: L.idle.emissive, emissiveIntensity: L.idle.glow, roughness: 0.5, metalness: 0.2 });
  const wakeMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: L.wake.opacity, depthWrite: false, roughness: 0.6, metalness: 0 });
  const landingMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: L.landing.emissive, emissiveIntensity: L.landing.glow[0], transparent: true, opacity: L.landing.opacity[0], depthWrite: false, roughness: 0.9, metalness: 0 });

  function part(parent, geometry, material, name, order = 0) {
    const mesh = new Mesh(geometry, material);
    mesh.name = `fx:arena:hive:${name}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (order !== 0) mesh.renderOrder = order;
    parent?.add(mesh);
    return mesh;
  }

  const pit = part(slope, pitGeometry(L.hatch), pitMaterial, "pit");
  pit.position.set(0, L.hatch.pit, L.hatch.z);
  const leaf = doorGeometry(L.hatch);
  const doors = [-1, 1].map((side) => {
    const mesh = part(slope, leaf, doorMaterial, `door:${side < 0 ? "left" : "right"}`);
    mesh.position.set((side * L.hatch.half) / 2, L.hatch.door, L.hatch.z);
    return { mesh, side };
  });
  const blades = fanGeometry(L.fan);
  const fans = [-1, 1].map((side) => {
    const mesh = part(slope, blades, fanMaterial, `fan:${side < 0 ? "left" : "right"}`);
    mesh.position.set(side * L.fan.x, L.fan.y, L.fan.z);
    return { mesh, side };
  });
  part(slope, sternGeometry(L.stern), fanMaterial, "stern");
  const wake = part(null, wakeGeometry(L.wake), wakeMaterial, "wake", L.wake.order);
  const strips = (lake?.landings ?? []).map(({ path }, k) => part(null, landingGeometry(path, dry, height, L.landing), landingMaterial, `landing:${k}`));
  const node = new Object3D();
  const stats = { signals: 0, opens: 0, landings: 0, dives: 0 };
  let batch = null;
  let lines = null;
  let slid = 0;
  let clock = null;
  let hatch = "shut";
  let rear = false;
  let strip = null;
  let shown = false;
  let wasps = new Set();
  let diving = new Set();

  function setHatch(next, urgency, time) {
    if (next !== hatch) {
      if (next === "warn") stats.signals += 1;
      if (next === "open") stats.opens += 1;
      hatch = next;
      pitMaterial.emissive = L[next].emissive;
      if (next === "shut") pitMaterial.emissiveIntensity = L.shut.glow;
    }
    if (next === "shut") return;
    const beat = 0.5 + 0.5 * Math.sin(time * L.pulse * (next === "warn" ? 1 + urgency : 0.5));
    const [lo, hi] = L[next].glow;
    pitMaterial.emissiveIntensity = lo + (hi - lo) * (next === "warn" ? (0.4 + 0.6 * urgency) * beat : beat);
  }

  function slide(goal, dt) {
    const step = dt / L.hatch.seconds;
    const next = slid < goal ? Math.min(goal, slid + step) : Math.max(goal, slid - step);
    if (next === slid) return;
    slid = next;
    for (const { mesh, side } of doors) mesh.position.x = side * (L.hatch.half / 2 + L.hatch.slide * slid);
  }

  function setRear(on, time) {
    if (on !== rear) {
      rear = on;
      const tone = on ? L.rear : L.idle;
      fanMaterial.emissive = tone.emissive;
      if (!on) fanMaterial.emissiveIntensity = L.idle.glow;
    }
    if (!on) return;
    const [lo, hi] = L.rear.glow;
    fanMaterial.emissiveIntensity = lo + (hi - lo) * (0.5 + 0.5 * Math.sin(time * L.pulse * 0.5));
  }

  function syncWake(state, p, yaw) {
    if (state.wake < L.wake.least) {
      leave(wake);
      return;
    }
    wake.position.set(p.x + Math.sin(yaw) * L.wake.stern, height(p.x, p.z) + L.wake.lift, p.z + Math.cos(yaw) * L.wake.stern);
    wake.rotation.y = yaw;
    wake.scale.set(1, 1, 0.45 + 0.55 * state.wake);
    enter(scene, wake);
  }

  function syncLanding(state, time) {
    const next = state.landing === null ? null : strips[state.landing.index] ?? null;
    if (next !== strip) {
      leaveStrip();
      strip = next;
      if (strip !== null) {
        stats.landings += 1;
        enter(scene, strip);
      }
    }
    if (strip === null) return;
    const beat = state.landing.live ? 0.5 + 0.5 * Math.sin(time * L.pulse * 0.6) : L.landing.quiet;
    landingMaterial.emissiveIntensity = L.landing.glow[0] + (L.landing.glow[1] - L.landing.glow[0]) * beat;
    landingMaterial.opacity = L.landing.opacity[0] + (L.landing.opacity[1] - L.landing.opacity[0]) * beat;
  }

  function leaveStrip() {
    if (strip !== null) leave(strip);
    strip = null;
  }

  function line(x, y, tx, ty, tint) {
    const dx = tx - x;
    const dy = ty - y;
    const l = Math.hypot(dx, dy);
    if (l < 0.05) return;
    node.position.set(x + dx / 2, height(x + dx / 2, y + dy / 2) + L.line.lift, y + dy / 2);
    node.rotation.set(0, Math.atan2(dx, dy), 0);
    node.scale.set(L.line.width, 1, l);
    lines.add(node, tint);
  }

  function syncSwarm(boss, poses, player, time) {
    const live = new Set();
    const down = new Set();
    for (const w of boss?.hive?.swarm ?? []) {
      const p = poses.get(w.id);
      if (!p) continue;
      live.add(w.id);
      const y = height(p.x, p.y) + waspLift(w, L.wasp) + (w.stage === "dive" ? 0 : Math.sin(time * L.wasp.rate + w.n * 1.7) * L.wasp.bob);
      node.position.set(p.x, y, p.y);
      node.rotation.set(w.stage === "dive" ? -L.wasp.nose : w.stage === "mark" ? L.wasp.tilt : -L.wasp.tilt, facingYaw(p.fx, p.fy), 0, "YXZ");
      node.scale.set(1, 1, 1);
      batch.add(node);
      if (w.stage === "mark" && player) line(p.x, p.y, player.x, player.y, L.line.mark);
      if (w.stage === "dive") {
        down.add(w.id);
        if (!diving.has(w.id)) stats.dives += 1;
        line(p.x, p.y, w.aim[0], w.aim[1], L.line.dive);
      }
    }
    if (live.size > 0 || batch.live > 0) batch.flush();
    lines.flush();
    wasps = live;
    diving = down;
  }

  function hide() {
    leave(root);
    leave(wake);
    leaveStrip();
    shown = false;
  }

  function prepare() {
    stow(scene, root);
    stow(scene, wake);
    for (const mesh of strips) stow(scene, mesh);
    const waspMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: L.wasp.emissive, emissiveIntensity: L.wasp.glow, roughness: 0.5, metalness: 0.2 });
    batch ??= createFxBatch(scene, { name: "fx:arena:hive:swarm", geometry: waspGeometry(L.wasp), material: waspMaterial, cap: CAP });
    lines ??= createFxBatch(scene, { name: "fx:arena:hive:dives", geometry: flatCardGeometry(1, 1), material: new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: L.line.opacity, depthWrite: false }), cap: CAP, renderOrder: 2 });
  }

  return {
    prepare,
    sync(boss, view, { time, poses = [], player = null }) {
      const state = hiveViewState(boss);
      if (batch !== null) syncSwarm(state ? boss : null, new Map(poses.map((p) => [p.id, p])), player, time);
      if (!state || !view || !view.inScene) {
        if (shown) hide();
        clock = null;
        return null;
      }
      const dt = clock === null ? 0 : Math.max(0, time - clock);
      clock = time;
      if (!shown) {
        enter(scene, root);
        shown = true;
      }
      const p = view.root.position;
      const yaw = view.root.rotation.y;
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = yaw;
      slope.rotation.x = view.slope.rotation.x;
      slope.rotation.z = view.slope.rotation.z;
      setHatch(state.hatch, state.urgency, time);
      slide(state.hatch === "open" ? 1 : state.hatch === "warn" ? 0.18 * state.urgency : 0, dt);
      setRear(state.ashore, time);
      for (const { mesh, side } of fans) mesh.rotation.z = (side * time * L.fan.spin) % (2 * Math.PI);
      syncWake(state, p, yaw);
      syncLanding(state, time);
      return state;
    },
    has: (id) => wasps.has(id),
    clear() {
      hide();
      clock = null;
      slid = 1;
      slide(0, L.hatch.seconds);
      wasps = new Set();
      diving = new Set();
      batch?.flush();
      lines?.flush();
    },
    get root() {
      return root;
    },
    get swarm() {
      return batch?.mesh ?? null;
    },
    get strips() {
      return strips;
    },
    snapshot() {
      return { shown, hatch, slid, rear, wake: visible(wake), landing: strip === null ? null : strips.indexOf(strip), wasps: wasps.size, lines: lines?.live ?? 0, ...stats };
    },
  };
}
