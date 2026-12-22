import { Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { turretInGap } from "../../slice/crown.mjs";
import { CROWN } from "../../slice/tuning.mjs";
import { enter, leave, shown as visible, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";
import { crownCorners, facingYaw } from "./tank-view.mjs";

export const CROWN_LOOK = Object.freeze({
  collar: Object.freeze({ radius: 3.0, thick: 0.16, base: 1.0, top: 1.9, segments: 40, post: 0.34, color: Object.freeze([0.42, 0.36, 0.3]), band: Object.freeze([0.79, 0.64, 0.16]), drop: 0.9, sink: 1.6 }),
  turret: Object.freeze({ y: 1.22, radius: 0.42, height: 0.36, barrel: 0.9, color: Object.freeze([0.3, 0.26, 0.23]), dark: Object.freeze([0.08, 0.08, 0.09]) }),
  core: Object.freeze({ y: 1.34, z: 1.66, w: 1.3, h: 0.48 }),
  beam: Object.freeze({ width: Object.freeze({ warn: 0.22, burn: 0.6 }), height: CROWN.sweep.height, color: Object.freeze([1, 0.3, 0.12]) }),
  idle: Object.freeze({ emissive: 0x000000, glow: 0 }),
  exposed: Object.freeze({ emissive: 0xffc21f, glow: 1.6 }),
  aiming: Object.freeze({ emissive: 0xff3a12, glow: Object.freeze([1, 3.4]) }),
  shut: Object.freeze({ emissive: 0x5a1208, glow: 0.35 }),
  open: Object.freeze({ emissive: 0xffa020, glow: Object.freeze([2, 4.6]) }),
  warn: Object.freeze({ emissive: 0xff3a12, glow: Object.freeze([0.8, 2.6]), opacity: Object.freeze([0.35, 0.75]) }),
  burn: Object.freeze({ emissive: 0xfff0b0, glow: 6, opacity: 0.95 }),
  pulse: 12,
});

const UP = [0, 1, 0];

export function collarGeometry(L = CROWN_LOOK.collar) {
  const g = createBuilder();
  const gap = ((360 - CROWN.collar.span) / 2) * (Math.PI / 180);
  const n = L.segments;
  const ro = L.radius;
  const ri = L.radius - L.thick;
  const at = (b, r, y) => [Math.sin(b) * r, y, -Math.cos(b) * r];
  for (let k = 0; k < n; k += 1) {
    const b0 = gap + ((2 * Math.PI - 2 * gap) * k) / n;
    const b1 = gap + ((2 * Math.PI - 2 * gap) * (k + 1)) / n;
    const mid = (b0 + b1) / 2;
    const out = [Math.sin(mid), 0, -Math.cos(mid)];
    const inn = [-out[0], 0, -out[2]];
    g.quad(at(b0, ro, L.base), at(b1, ro, L.base), at(b1, ro, L.top), at(b0, ro, L.top), L.color, out);
    g.quad(at(b1, ri, L.base), at(b0, ri, L.base), at(b0, ri, L.top), at(b1, ri, L.top), L.color, inn);
    g.quad(at(b0, ri, L.top), at(b0, ro, L.top), at(b1, ro, L.top), at(b1, ri, L.top), L.band, UP);
  }
  for (const b of [gap, 2 * Math.PI - gap]) {
    const [x, , z] = at(b, L.radius - L.thick / 2, 0);
    g.box(x, L.base, z, L.post, L.top - L.base + 0.25, L.post, -b, L.band);
  }
  return toGeometry(g);
}

export function cornerTurretGeometry(L = CROWN_LOOK.turret) {
  const g = createBuilder();
  const n = 10;
  const ring = [];
  for (let k = 0; k < n; k += 1) ring.push([Math.cos((2 * Math.PI * k) / n) * L.radius, Math.sin((2 * Math.PI * k) / n) * L.radius]);
  g.prism(ring, 0, L.height, L.color);
  g.box(0, L.height * 0.35, -L.barrel / 2 - L.radius * 0.6, 0.14, 0.14, L.barrel, 0, L.dark);
  return toGeometry(g);
}

export function coreGeometry(L = CROWN_LOOK.core) {
  const g = createBuilder();
  const w = L.w / 2;
  g.quad([-w, -L.h / 2, 0], [w, -L.h / 2, 0], [w, L.h / 2, 0], [-w, L.h / 2, 0], [1, 1, 1], [0, 0, 1]);
  return toGeometry(g);
}

export function beamGeometry(L = CROWN_LOOK.beam) {
  const g = createBuilder();
  g.quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 0, 1], [-0.5, 0, 1], L.color, UP);
  return toGeometry(g);
}

export function crownViewState(boss) {
  const c = boss?.crown ?? null;
  if (!c) return null;
  const a = c.attack;
  let beam = null;
  if (a?.kind === "sweep") {
    const angle = a.stage === "warn" ? a.from : a.angle;
    const length = a.stage === "sweep" && a.end ? Math.hypot(a.end[0] - boss.x, a.end[1] - boss.y) : CROWN.sweep.range;
    beam = { mode: a.stage === "warn" ? "warn" : "burn", angle, length, k: a.stage === "warn" ? Math.min(1, a.t / a.aim) : 1 };
  }
  const aiming = a?.kind === "salvo" && a.stage === "aim" ? a.shots.map((s) => s.turret) : [];
  const gap = boss.gap;
  return {
    collar: gap !== undefined,
    heading: gap !== undefined ? [gap.x, gap.y] : null,
    turrets: c.turrets.map((q) => ({ index: q.index, lost: q.lost })),
    exposed: gap !== undefined ? c.turrets.filter((q) => !q.lost && turretInGap(boss, q.index)).map((q) => q.index) : [],
    aiming,
    core: boss.weak.rear > 1,
    beam,
  };
}

export function createCrownView(scene, { height = () => 0, L = CROWN_LOOK } = {}) {
  const root = new Group();
  root.name = "fx:arena:crown";
  const slope = new Group();
  slope.name = "fx:arena:crown:slope";
  root.add(slope);
  const body = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.28 });
  const exposed = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: L.exposed.emissive, emissiveIntensity: L.exposed.glow, roughness: 0.5, metalness: 0.3 });
  const aimed = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: L.aiming.emissive, emissiveIntensity: L.aiming.glow[0], roughness: 0.5, metalness: 0.3 });
  const coreMaterial = new MeshStandardMaterial({ color: 0x1a0a06, emissive: L.shut.emissive, emissiveIntensity: L.shut.glow, roughness: 0.4, metalness: 0 });
  const beamMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: L.warn.emissive, emissiveIntensity: L.warn.glow[0], transparent: true, opacity: L.warn.opacity[0], depthWrite: false, roughness: 0.9, metalness: 0 });
  const collar = new Mesh(collarGeometry(L.collar), body);
  collar.name = "fx:arena:crown:collar";
  collar.castShadow = true;
  collar.receiveShadow = true;
  slope.add(collar);
  const turretShape = cornerTurretGeometry(L.turret);
  const corners = crownCorners();
  const turrets = corners.map(([x, z], index) => {
    const mesh = new Mesh(turretShape, body);
    mesh.name = `fx:arena:crown:turret:${index}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, L.turret.y, z);
    slope.add(mesh);
    return { mesh, tone: "idle" };
  });
  const core = new Mesh(coreGeometry(L.core), coreMaterial);
  core.name = "fx:arena:crown:core";
  core.castShadow = false;
  core.receiveShadow = false;
  core.position.set(0, L.core.y, L.core.z);
  slope.add(core);
  const beam = new Mesh(beamGeometry(L.beam), beamMaterial);
  beam.name = "fx:arena:crown:beam";
  beam.castShadow = false;
  beam.receiveShadow = false;
  const stats = { drops: 0, lost: 0, warns: 0, burns: 0, opens: 0 };
  let shown = false;
  let drop = null;
  let beamMode = null;
  let coreTone = "shut";
  let last = null;

  function hide() {
    leave(root);
    leave(beam);
    shown = false;
    beamMode = null;
  }

  function tone(entry, next) {
    if (entry.tone === next) return;
    entry.tone = next;
    entry.mesh.material = next === "exposed" ? exposed : next === "aiming" ? aimed : body;
  }

  function syncCollar(state, yaw, time) {
    if (state.collar) {
      drop = null;
      enter(slope, collar);
      collar.position.y = 0;
      collar.rotation.y = facingYaw(state.heading[0], state.heading[1]) - yaw;
      return;
    }
    if (!visible(collar)) return;
    if (drop === null) {
      drop = time;
      stats.drops += 1;
    }
    const k = (time - drop) / L.collar.drop;
    if (k >= 1) {
      leave(collar);
      return;
    }
    collar.position.y = -L.collar.sink * k * k;
  }

  function syncBeam(boss, state, time) {
    if (!state.beam) {
      if (leave(beam)) beamMode = null;
      return;
    }
    const b = state.beam;
    const ux = Math.cos(b.angle);
    const uy = Math.sin(b.angle);
    beam.position.set(boss.x, height(boss.x, boss.y) + L.beam.height, boss.y);
    beam.rotation.y = Math.atan2(ux, uy);
    beam.scale.set(L.beam.width[b.mode], 1, Math.max(0.01, b.length));
    enter(scene, beam);
    if (b.mode !== beamMode) {
      if (b.mode === "warn") stats.warns += 1;
      else stats.burns += 1;
      beamMaterial.emissive = b.mode === "warn" ? L.warn.emissive : L.burn.emissive;
      beamMode = b.mode;
    }
    if (b.mode === "warn") {
      const beat = 0.5 + 0.5 * Math.sin(time * L.pulse);
      const k = b.k * (0.55 + 0.45 * beat);
      beamMaterial.emissiveIntensity = L.warn.glow[0] + (L.warn.glow[1] - L.warn.glow[0]) * k;
      beamMaterial.opacity = L.warn.opacity[0] + (L.warn.opacity[1] - L.warn.opacity[0]) * k;
    } else {
      beamMaterial.emissiveIntensity = L.burn.glow;
      beamMaterial.opacity = L.burn.opacity;
    }
  }

  function syncCore(state, time) {
    if (state.core) {
      if (coreTone !== "open") {
        coreMaterial.emissive = L.open.emissive;
        stats.opens += 1;
      }
      coreTone = "open";
      const beat = 0.5 + 0.5 * Math.sin(time * L.pulse * 0.5);
      coreMaterial.emissiveIntensity = L.open.glow[0] + (L.open.glow[1] - L.open.glow[0]) * beat;
      return;
    }
    if (coreTone !== "shut") coreMaterial.emissive = L.shut.emissive;
    coreTone = "shut";
    coreMaterial.emissiveIntensity = L.shut.glow;
  }

  return {
    prepare() {
      stow(scene, root);
      stow(scene, beam);
    },
    sync(boss, view, time) {
      const state = crownViewState(boss);
      if (!state || !view || !view.inScene) {
        if (shown) hide();
        last = null;
        return null;
      }
      if (!shown) {
        enter(scene, root);
        shown = true;
      }
      const p = view.root.position;
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = view.root.rotation.y;
      slope.rotation.x = view.slope.rotation.x;
      slope.rotation.z = view.slope.rotation.z;
      syncCollar(state, view.root.rotation.y, time);
      const aimYaw = facingYaw(boss.tx, boss.ty) - view.root.rotation.y;
      const beat = 0.5 + 0.5 * Math.sin(time * L.pulse);
      aimed.emissiveIntensity = L.aiming.glow[0] + (L.aiming.glow[1] - L.aiming.glow[0]) * beat;
      for (const q of state.turrets) {
        const entry = turrets[q.index];
        if (q.lost) {
          if (leave(entry.mesh)) stats.lost += 1;
          continue;
        }
        enter(slope, entry.mesh);
        entry.mesh.rotation.y = aimYaw;
        tone(entry, state.aiming.includes(q.index) ? "aiming" : state.exposed.includes(q.index) ? "exposed" : "idle");
      }
      syncCore(state, time);
      syncBeam(boss, state, time);
      last = state;
      return state;
    },
    clear() {
      hide();
      drop = null;
      enter(slope, collar);
      collar.position.y = 0;
      for (const entry of turrets) {
        enter(slope, entry.mesh);
        tone(entry, "idle");
      }
    },
    get root() {
      return root;
    },
    get meshes() {
      const out = [];
      if (visible(collar)) out.push(collar);
      for (const entry of turrets) if (visible(entry.mesh)) out.push(entry.mesh);
      out.push(core);
      if (visible(beam)) out.push(beam);
      return out;
    },
    get beam() {
      return beam;
    },
    get collar() {
      return collar;
    },
    turret(index) {
      return turrets[index].mesh;
    },
    snapshot() {
      return {
        shown,
        collar: visible(collar),
        turrets: turrets.map((e, index) => (visible(e.mesh) ? index : null)).filter((x) => x !== null),
        exposed: turrets.map((e, index) => (visible(e.mesh) && e.tone === "exposed" ? index : null)).filter((x) => x !== null),
        core: coreTone,
        beam: beamMode,
        beamAngle: last?.beam?.angle ?? null,
        ...stats,
      };
    },
  };
}
