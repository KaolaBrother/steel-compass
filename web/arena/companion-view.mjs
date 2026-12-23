import { MeshBasicMaterial, MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { createFxBatch } from "../fx-batch.mjs";
import { BARS } from "./bars.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";

const UP = Object.freeze([0, 1, 0]);
const WHITE = Object.freeze([1, 1, 1]);
const INK = Object.freeze([0.012, 0.03, 0.06]);
const SKY = Object.freeze([0.16, 0.7, 1.1]);
const GOLD = Object.freeze([1.1, 0.62, 0.08]);
const LEMON = Object.freeze([1.2, 0.95, 0.06]);

export const COMPANION_VIEW = Object.freeze({
  cap: 4,
  mark: Object.freeze({ half: 1.95, arm: 0.95, band: 0.3, lift: 0.12, color: 0xffe23a, glow: 1.5, land: 0.28, from: 1.9 }),
  sign: Object.freeze({ radius: 0.62, gap: 0.2, over: 0.95, aim: 0.8 }),
  mend: Object.freeze({ cap: 9, count: 3, seconds: 1.1, spread: 0.9, rise: 2, size: 0.62, lift: 1.1, color: 0x4dff8a, glow: 2.2, ring: Object.freeze({ from: 0.7, to: 2.1 }) }),
});

export function companionMarkGeometry(M = COMPANION_VIEW.mark) {
  const g = createBuilder();
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const flat = (x0, y0, x1, y1) => g.quad([sx * x0, 0, sy * y0], [sx * x1, 0, sy * y0], [sx * x1, 0, sy * y1], [sx * x0, 0, sy * y1], WHITE, UP);
    flat(M.half - M.arm, M.half - M.band, M.half, M.half);
    flat(M.half - M.band, M.half - M.arm, M.half, M.half - M.band);
  }
  return toGeometry(g);
}

function signGeometry(rim, draw) {
  const g = createBuilder();
  g.fill(circleRing(0, 0, 1, 20), () => 0, rim);
  g.fill(circleRing(0, 0, 0.84, 20), () => 0, INK);
  draw((points) => g.fill(points, () => 0, rim));
  return toGeometry(g);
}

export function companionSignGeometry(order) {
  if (order === "aim") {
    return signGeometry(LEMON, (fill) => {
      for (const [c, d] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const at = (r, w) => [c * r - d * w, d * r + c * w];
        fill([at(0.3, -0.1), at(0.9, -0.1), at(0.9, 0.1), at(0.3, 0.1)]);
      }
      fill(circleRing(0, 0, 0.17, 10));
    });
  }
  if (order === "hold") {
    return signGeometry(GOLD, (fill) => {
      fill([[-0.36, -0.6], [-0.2, -0.6], [-0.2, 0.6], [-0.36, 0.6]]);
      fill([[-0.2, -0.56], [0.56, -0.24], [-0.2, 0.1]]);
    });
  }
  return signGeometry(SKY, (fill) => {
    for (const y of [-0.42, 0.12]) {
      fill([[0, y - 0.1], [0, y + 0.18], [-0.46, y + 0.58], [-0.46, y + 0.3]]);
      fill([[0, y - 0.1], [0.46, y + 0.3], [0.46, y + 0.58], [0, y + 0.18]]);
    }
  });
}

export function companionPlusGeometry() {
  const g = createBuilder();
  for (const [w, h] of [[0.5, 0.17], [0.17, 0.5]]) g.fill([[-w, -h], [w, -h], [w, h], [-w, h]], () => 0, WHITE);
  return toGeometry(g);
}

export function companionRingGeometry() {
  const g = createBuilder();
  const steps = 28;
  for (let k = 0; k < steps; k += 1) {
    const [a, b] = [(k / steps) * 2 * Math.PI, ((k + 1) / steps) * 2 * Math.PI];
    g.quad([Math.cos(a), 0, Math.sin(a)], [Math.cos(b), 0, Math.sin(b)], [0.86 * Math.cos(b), 0, 0.86 * Math.sin(b)], [0.86 * Math.cos(a), 0, 0.86 * Math.sin(a)], WHITE, UP);
  }
  return toGeometry(g);
}

function glowing({ color, glow }) {
  return new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, transparent: true, opacity: 0.96, depthWrite: false, roughness: 0.6, metalness: 0 });
}

export function createCompanionView(scene, { height = () => 0 } = {}) {
  const V = COMPANION_VIEW;
  const mark = createFxBatch(scene, { name: "arena:companion:mark", geometry: companionMarkGeometry(), material: glowing(V.mark), cap: V.cap, renderOrder: 5 });
  const signs = Object.fromEntries(["follow", "hold", "aim"].map((order) => {
    const material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.96, depthWrite: false });
    material.depthTest = false;
    return [order, createFxBatch(scene, { name: `arena:companion:${order}`, geometry: companionSignGeometry(order), material, cap: V.cap, renderOrder: 7 })];
  }));
  const pluses = createFxBatch(scene, { name: "arena:companion:plus", geometry: companionPlusGeometry(), material: glowing(V.mend), cap: V.mend.cap, renderOrder: 6 });
  const rings = createFxBatch(scene, { name: "arena:companion:ring", geometry: companionRingGeometry(), material: glowing(V.mend), cap: V.cap, renderOrder: 5 });
  const batches = [mark, signs.follow, signs.hold, signs.aim, pluses, rings];
  const node = new Object3D();
  const card = new Object3D();
  card.rotation.x = BARS.tilt;
  const mends = [];
  const stats = { marks: 0, mends: 0 };
  let marked = null;
  let markAge = 0;

  function drawMark(id, at, dt) {
    if (id !== marked) {
      marked = id;
      markAge = 0;
      if (id !== null) stats.marks += 1;
    }
    markAge += dt;
    const p = id === null ? undefined : at.get(id);
    if (!p) return;
    const M = V.mark;
    const landing = Math.min(1, markAge / M.land);
    const size = M.from + (1 - M.from) * landing;
    node.position.set(p.x, (p.air > 0 ? p.h : height(p.x, p.y)) + M.lift, p.y);
    node.scale.set(size, 1, size);
    mark.add(node);
    const { lift, back } = BARS.units;
    card.position.set(p.x, p.h + lift, p.y - back - V.sign.over);
    card.scale.set(V.sign.aim * size, 1, V.sign.aim * size);
    signs.aim.add(card);
  }

  function drawSign(companion, at) {
    const p = companion.id === null ? undefined : at.get(companion.id);
    if (!p) return;
    const { width, lift, back } = BARS.units;
    card.position.set(p.x - width / 2 - V.sign.gap - V.sign.radius, p.h + lift, p.y - back);
    card.scale.set(V.sign.radius, 1, V.sign.radius);
    signs[companion.order].add(card);
  }

  function drawMends(at, dt) {
    const M = V.mend;
    for (let i = mends.length - 1; i >= 0; i -= 1) {
      const mend = mends[i];
      mend.age += dt;
      if (mend.age >= M.seconds) {
        mends.splice(i, 1);
        continue;
      }
      const p = at.get(mend.id) ?? mend;
      const ground = height(p.x, p.y);
      const k = mend.age / M.seconds;
      const reach = M.ring.from + (M.ring.to - M.ring.from) * Math.sqrt(k);
      node.position.set(p.x, ground + 0.14, p.y);
      node.scale.set(reach, 1, reach);
      rings.add(node);
      for (let j = 0; j < M.count; j += 1) {
        const own = Math.min(1, Math.max(0, k * 1.5 - j * 0.22));
        if (own <= 0 || own >= 1) continue;
        const a = mend.turn + (j / M.count) * 2 * Math.PI;
        const size = M.size * Math.sin(Math.PI * Math.min(1, 0.15 + own * 0.85));
        card.position.set(p.x + Math.cos(a) * M.spread, ground + M.lift + M.rise * own, p.y + Math.sin(a) * M.spread);
        card.scale.set(size, 1, size);
        pluses.add(card);
      }
    }
  }

  return {
    frame({ dt = 0, state, poses = [], events = [] }) {
      const { companion } = state;
      if (!companion) return;
      const at = new Map(poses.map((p) => [p.id, p]));
      for (const e of events) {
        if (e.type !== "companion-mended") continue;
        stats.mends += 1;
        if (mends.length >= V.mend.cap / V.mend.count) mends.shift();
        mends.push({ id: e.target, x: e.x, y: e.y, age: 0, turn: stats.mends * 1.7 });
      }
      drawMark(companion.mark?.id ?? null, at, dt);
      drawSign(companion, at);
      drawMends(at, dt);
      for (const batch of batches) batch.flush();
    },
    clear() {
      mends.length = 0;
      marked = null;
      for (const batch of batches) batch.flush();
    },
    snapshot() {
      return { mark: mark.live, follow: signs.follow.live, hold: signs.hold.live, aim: signs.aim.live, plus: pluses.live, ring: rings.live, ...stats };
    },
  };
}
