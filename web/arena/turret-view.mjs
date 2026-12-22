import { MeshBasicMaterial, MeshStandardMaterial, Object3D } from "@vrpai/sdk";
import { turretsOf } from "../../slice/turrets.mjs";
import { FX_BATCH, createFxBatch } from "../fx-batch.mjs";
import { flatCardGeometry } from "../fx-cards.mjs";
import { hash } from "./explosions.mjs";
import { circleRing, createBuilder, toGeometry } from "./mesh-builder.mjs";
import { PAINTS } from "./paints.mjs";
import { facingYaw } from "./tank-view.mjs";

const { hull: GOLD, accent: TEAL } = PAINTS[0];
const PLATE = Object.freeze([0.2, 0.22, 0.25]);
const STEEL = Object.freeze([0.32, 0.35, 0.39]);
const DARK = Object.freeze([0.05, 0.05, 0.06]);
const RED = Object.freeze([0.9, 0.12, 0.06]);

export const TURRET_VIEW = Object.freeze({
  cap: 4,
  scale: 1.2,
  pivot: 0.86,
  deploy: Object.freeze({ seconds: 0.55, plate: 0.2, rise: Object.freeze([0.12, 0.38]), barrel: Object.freeze([0.32, 0.55]) }),
  fold: 0.3,
  recoil: Object.freeze({ seconds: 0.16, back: 0.2 }),
  bar: Object.freeze({ width: 2, height: 0.34, rim: 0.07, lift: 2.1, back: 1.35, tilt: (32 * Math.PI) / 180, shell: Object.freeze([0.012, 0.014, 0.018]), full: Object.freeze([0.1, 1.05, 0.85]), low: Object.freeze([1.4, 0.24, 0.06]), warn: 0.35 }),
  dust: Object.freeze({ count: Object.freeze({ high: 8, low: 5 }), life: 0.8, size: Object.freeze([0.3, 1]), speed: 2.6, color0: 0xd9cbb0, color1: 0x9a8f7c }),
  smoke: Object.freeze({ every: 0.28, life: 1.1, size: Object.freeze([0.18, 0.6]), color0: 0x55504a, color1: 0x8a847a }),
});

export function turretBaseGeometry() {
  const b = createBuilder();
  b.prism(circleRing(0, 0, 0.98, 8), 0, 0.14, PLATE);
  for (let k = 0; k < 4; k += 1) {
    const a = ((k + 0.5) * Math.PI) / 2;
    b.box(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, 0.62, 0.2, 0.34, -a, GOLD);
    b.box(Math.cos(a) * 0.95, 0.2, Math.sin(a) * 0.95, 0.4, 0.05, 0.16, -a, TEAL);
  }
  b.prism(circleRing(0, 0, 0.62, 10), 0.14, 0.62, STEEL);
  b.prism(circleRing(0, 0, 0.72, 10), 0.62, 0.8, TEAL);
  return toGeometry(b);
}

export function turretHeadGeometry() {
  const b = createBuilder();
  b.prism(circleRing(0, 0, 0.58, 10), -0.06, 0.08, DARK);
  b.box(0, 0.08, 0.12, 1, 0.52, 1.1, 0, GOLD);
  b.box(0, 0.6, 0.2, 0.7, 0.12, 0.7, 0, TEAL);
  b.box(0, 0.02, -0.5, 1.36, 0.66, 0.14, 0, GOLD);
  b.box(0, 0.28, -0.585, 1.1, 0.12, 0.05, 0, TEAL);
  for (const s of [-1, 1]) {
    b.box(s * 0.66, 0.14, 0.2, 0.3, 0.42, 0.7, 0, STEEL);
    b.box(s * 0.24, 0.24, -1.12, 0.17, 0.17, 1.24, 0, DARK);
    b.box(s * 0.24, 0.2, -1.66, 0.26, 0.25, 0.26, 0, STEEL);
  }
  b.box(0.3, 0.72, 0.42, 0.14, 0.2, 0.14, 0, RED);
  return toGeometry(b);
}

function ease(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function during([from, to], t) {
  return ease((t - from) / (to - from));
}

export function createTurretView(scene, { explosions, height = () => 0 }) {
  const V = TURRET_VIEW;
  const paint = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.2 });
  const bases = createFxBatch(scene, { name: "arena:turret:base", geometry: turretBaseGeometry(), material: paint, cap: V.cap, receiveShadow: true });
  const heads = createFxBatch(scene, { name: "arena:turret:head", geometry: turretHeadGeometry(), material: paint, cap: V.cap, receiveShadow: true });
  for (const batch of [bases, heads]) batch.mesh.castShadow = true;
  const ink = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, depthWrite: false });
  ink.depthTest = false;
  const bars = createFxBatch(scene, { name: "arena:turret:bar", geometry: flatCardGeometry(1, 1), material: ink, cap: V.cap * 2, renderOrder: 6 });
  const node = new Object3D();
  const card = new Object3D();
  card.rotation.x = V.bar.tilt;
  const views = new Map();
  const known = new Set();
  const folding = [];
  const stats = { placed: 0, shots: 0 };
  let seed = 0;

  function dust(x, y) {
    const D = V.dust;
    const n = D.count[explosions.tier()];
    const ground = height(x, y);
    seed += 1;
    for (let i = 0; i < n; i += 1) {
      const a = ((i + hash(seed, i) * 0.6) / n) * Math.PI * 2;
      explosions.spawn("puff", { x: x + Math.cos(a) * 0.8, y: ground + 0.25, z: y + Math.sin(a) * 0.8, vx: Math.cos(a) * D.speed, vy: 0.35, vz: Math.sin(a) * D.speed, life: D.life, s0: D.size[0], s1: D.size[1], color0: D.color0, color1: D.color1, opacity: 0.6, fadeAt: 0.3 });
    }
  }

  function smoke(view, dt) {
    view.smoke -= dt;
    if (view.smoke > 0) return;
    const S = V.smoke;
    view.smoke = S.every;
    seed += 1;
    explosions.spawn("puff", { x: view.x + (hash(seed, 1) - 0.5) * 0.6, y: view.h + 1.4, z: view.y + (hash(seed, 2) - 0.5) * 0.6, vx: 0.2, vy: 1.1, vz: 0, life: S.life, s0: S.size[0], s1: S.size[1], color0: S.color0, color1: S.color1, opacity: 0.55, fadeAt: 0.4 });
  }

  function draw(view) {
    const D = V.deploy;
    const t = view.age;
    const folded = view.fold === null ? 1 : 1 - ease(view.fold / V.fold);
    const k = V.scale;
    const plate = k * (0.25 + 0.75 * ease(t / D.plate)) * folded;
    node.rotation.set(0, view.yaw, 0);
    node.position.set(view.x, view.h, view.y);
    node.scale.set(plate, plate, plate);
    bases.add(node);
    const rise = during(D.rise, t) * folded;
    const kick = Math.max(0, view.kick / V.recoil.seconds) * V.recoil.back;
    node.rotation.set(0, facingYaw(view.tx, view.ty), 0);
    node.position.set(view.x - view.tx * kick, view.h + k * (0.1 + (V.pivot - 0.1) * rise), view.y - view.ty * kick);
    node.scale.set(k * (0.5 + 0.5 * rise), k * (0.3 + 0.7 * rise), k * (0.3 + 0.7 * during(D.barrel, t) * folded));
    heads.add(node);
  }

  function bar(view) {
    const B = V.bar;
    const x = view.x;
    const y = view.h + B.lift;
    const z = view.y - B.back;
    card.position.set(x, y, z);
    card.scale.set(B.width, 1, B.height);
    bars.add(card, B.shell);
    const inner = B.width - 2 * B.rim;
    const w = Math.max(0.01, inner * view.share);
    card.position.set(x + (w - inner) / 2, y, z);
    card.scale.set(w, 1, B.height - 2 * B.rim);
    bars.add(card, view.share <= B.warn ? B.low : B.full);
  }

  function forget(id) {
    const view = views.get(id);
    views.delete(id);
    return view;
  }

  return {
    tag(events) {
      const out = [];
      for (const e of events) {
        if (e.type === "turret-placed") known.add(e.turret);
        const hurt = known.has(e.target);
        const mine = known.has(e.owner);
        if (!hurt && !mine) out.push(e);
        else if (e.type !== "barrel-glint") out.push({ ...e, ...(hurt ? { friend: true, faction: "ally", variant: "turret" } : {}), ...(mine ? { helper: true } : {}) });
      }
      return out;
    },
    frame({ dt = 0, state, events = [] }) {
      const fresh = new Set();
      for (const e of events) {
        if (e.type === "turret-placed") {
          fresh.add(e.turret);
          stats.placed += 1;
          dust(e.x, e.y);
        } else if (e.type === "turret-removed") {
          const view = forget(e.turret);
          if (view) folding.push(Object.assign(view, { fold: 0 }));
          dust(e.x, e.y);
        } else if (e.type === "shot-fired" && views.has(e.owner)) {
          views.get(e.owner).kick = V.recoil.seconds;
          stats.shots += 1;
        }
      }
      const live = turretsOf(state);
      for (const id of [...views.keys()]) if (!live.some((t) => t.id === id)) forget(id);
      for (const t of live) {
        known.add(t.id);
        if (!views.has(t.id)) views.set(t.id, { age: fresh.has(t.id) ? 0 : V.deploy.seconds, x: t.x, y: t.y, h: t.h, yaw: facingYaw(t.fx, t.fy), kick: 0, fold: null, smoke: 0 });
        const view = views.get(t.id);
        view.age += dt;
        view.kick = Math.max(0, view.kick - dt);
        Object.assign(view, { tx: t.tx, ty: t.ty, share: Math.max(0, Math.min(1, t.sp / t.spMax)) });
        if (view.share <= V.bar.warn && dt > 0) smoke(view, dt);
        draw(view);
        bar(view);
      }
      for (let i = folding.length - 1; i >= 0; i -= 1) {
        folding[i].fold += dt;
        if (folding[i].fold >= V.fold) folding.splice(i, 1);
        else draw(folding[i]);
      }
      for (const batch of [bases, heads, bars]) batch.flush();
    },
    clear() {
      views.clear();
      known.clear();
      folding.length = 0;
      for (const batch of [bases, heads, bars]) batch.flush();
    },
    snapshot() {
      return { standing: views.size, folding: folding.length, bars: bars.live / 2, ...stats };
    },
  };
}
