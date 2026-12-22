import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { ACE_TRAITS } from "../../slice/aces.mjs";
import { ACES, FIELD } from "../../slice/tuning.mjs";
import { enter, leave, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";
import { SHELLING_LOOK, createShellingMark, shellingRingGeometry } from "./shelling.mjs";

const WHITE = Object.freeze([1, 1, 1]);
const UP = Object.freeze([0, 1, 0]);

export const FIELD_FX = Object.freeze({
  ace: Object.freeze({
    cap: ACES.active,
    lift: 0.1,
    radius: 1.85,
    band: 0.3,
    dashes: 6,
    fill: 0.68,
    glyph: 3.15,
    size: 1.4,
    spin: 1.1,
    glow: 1.1,
    opacity: 1,
    colors: Object.freeze({ plated: 0x1f7dff, frenzied: 0xff1450, mending: 0x12d850 }),
  }),
  airdrop: Object.freeze({ speed: 4, lift: 0.6, sway: 0.16, ring: 1.6, glow: 1.8, color: 0x46f08a }),
});

function dashedRing(g, A) {
  const steps = 5;
  for (let d = 0; d < A.dashes; d += 1) {
    const from = (d / A.dashes) * 2 * Math.PI;
    const span = ((2 * Math.PI) / A.dashes) * A.fill;
    for (let k = 0; k < steps; k += 1) {
      const a = from + (span * k) / steps;
      const b = from + (span * (k + 1)) / steps;
      const r = A.radius;
      const q = r - A.band;
      g.quad([r * Math.cos(a), 0, r * Math.sin(a)], [r * Math.cos(b), 0, r * Math.sin(b)], [q * Math.cos(b), 0, q * Math.sin(b)], [q * Math.cos(a), 0, q * Math.sin(a)], WHITE, UP);
    }
  }
}

function spike(g, x, y, z, r, h) {
  const top = [x, y + h, z];
  const low = [x, y - h * 0.45, z];
  const rim = [[x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r]];
  for (let k = 0; k < 4; k += 1) {
    const a = rim[k];
    const b = rim[(k + 1) % 4];
    const out = [(a[0] + b[0]) / 2 - x, 0, (a[2] + b[2]) / 2 - z];
    g.tri(a, b, top, WHITE, [out[0], r, out[2]]);
    g.tri(a, b, low, WHITE, [out[0], -r, out[2]]);
  }
}

function plate(g, y, r, h) {
  const ring = Array.from({ length: 6 }, (_, k) => [r * Math.cos((k / 6) * 2 * Math.PI), r * Math.sin((k / 6) * 2 * Math.PI)]);
  g.prism(ring, y, y + h, WHITE);
}

const GLYPHS = Object.freeze({
  plated(g, y, k) {
    plate(g, y - 0.3 * k, 0.72 * k, 0.2 * k);
    plate(g, y + 0.08 * k, 0.5 * k, 0.2 * k);
  },
  frenzied(g, y, k) {
    spike(g, 0, y, 0, 0.3 * k, 0.85 * k);
    spike(g, 0.5 * k, y - 0.1 * k, 0, 0.2 * k, 0.5 * k);
    spike(g, -0.5 * k, y - 0.1 * k, 0, 0.2 * k, 0.5 * k);
  },
  mending(g, y, k) {
    g.box(0, y, 0, 1.3 * k, 0.3 * k, 0.42 * k, 0, WHITE);
    g.box(0, y, 0, 0.42 * k, 0.3 * k, 1.3 * k, 0, WHITE);
  },
});

export function aceMarkGeometry(trait, A = FIELD_FX.ace) {
  const g = createBuilder();
  dashedRing(g, A);
  GLYPHS[trait](g, A.glyph, A.size);
  return toGeometry(g);
}

export function airdropGeometry() {
  const g = createBuilder();
  const crate = [0.56, 0.4, 0.2];
  const strap = [0.86, 0.9, 0.86];
  g.box(0, 0, 0, 1.15, 0.95, 1.15, 0, crate);
  g.box(0, 0.02, 0, 1.2, 0.98, 0.22, 0, strap);
  g.box(0, 0.02, 0, 0.22, 0.98, 1.2, 0, strap);
  const sides = 10;
  const rings = [[1.75, 2.5], [1.45, 3.05], [0.8, 3.4], [0, 3.52]];
  for (let k = 0; k < sides; k += 1) {
    const a = (k / sides) * 2 * Math.PI;
    const b = ((k + 1) / sides) * 2 * Math.PI;
    const color = k % 2 === 0 ? [0.93, 0.94, 0.9] : [0.24, 0.72, 0.42];
    for (let i = 0; i + 1 < rings.length; i += 1) {
      const [r0, y0] = rings[i];
      const [r1, y1] = rings[i + 1];
      const out = [Math.cos((a + b) / 2), 0.8, Math.sin((a + b) / 2)];
      g.quad([r0 * Math.cos(a), y0, r0 * Math.sin(a)], [r0 * Math.cos(b), y0, r0 * Math.sin(b)], [r1 * Math.cos(b), y1, r1 * Math.sin(b)], [r1 * Math.cos(a), y1, r1 * Math.sin(a)], color, out);
    }
    if (k % 3 === 0) {
      const w = 0.035;
      const x = rings[0][0] * Math.cos(a);
      const z = rings[0][0] * Math.sin(a);
      g.quad([0, 0.45, 0], [w, 0.45, w], [x + w, rings[0][1], z + w], [x, rings[0][1], z], strap, UP);
    }
  }
  return toGeometry(g);
}

function fxMesh(geometry, material, name) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function createFieldFx(scene, { height = () => 0, F = FIELD_FX } = {}) {
  const geometries = new Map();
  const aces = [];
  const shelling = createShellingMark(scene, { height, name: "field", radius: FIELD.shelling.blast, warn: FIELD.shelling.warn });
  const stats = { aces: 0, airdrops: 0 };
  let drop = null;

  function aceSlot(trait) {
    if (aces.filter((a) => a.id !== null).length >= F.ace.cap) return null;
    const idle = aces.find((a) => a.id === null && a.trait === trait);
    if (idle) return idle;
    if (!geometries.has(trait)) geometries.set(trait, aceMarkGeometry(trait, F.ace));
    const color = F.ace.colors[trait];
    const material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: F.ace.glow, transparent: true, opacity: F.ace.opacity, depthWrite: false, roughness: 0.6, metalness: 0 });
    const slot = { id: null, trait, material, mesh: fxMesh(geometries.get(trait), material, `fx:arena:ace:${aces.length}`) };
    aces.push(slot);
    return slot;
  }

  function dropAce(slot) {
    slot.id = null;
    leave(slot.mesh);
  }

  function syncAces(enemies, at, time) {
    const live = enemies.filter((t) => t.ace !== undefined && t.sp > 0 && t.hidden !== true);
    for (const slot of aces) if (slot.id !== null && !live.some((t) => t.id === slot.id)) dropAce(slot);
    for (const tank of live) {
      let slot = aces.find((a) => a.id === tank.id);
      if (!slot) {
        slot = aceSlot(tank.ace);
        if (!slot) break;
        slot.id = tank.id;
        stats.aces += 1;
        enter(scene, slot.mesh);
      }
      const p = at.get(tank.id) ?? tank;
      slot.mesh.position.set(p.x, height(p.x, p.y) + F.ace.lift, p.y);
      slot.mesh.rotation.y = time * F.ace.spin;
    }
  }

  function buildDrop() {
    const box = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7, metalness: 0.05 });
    const glow = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: F.airdrop.color, emissiveIntensity: F.airdrop.glow, transparent: true, opacity: 0.85, depthWrite: false, roughness: 0.9, metalness: 0 });
    return {
      crate: fxMesh(airdropGeometry(), box, "fx:arena:airdrop"),
      ring: fxMesh(shellingRingGeometry({ ...SHELLING_LOOK, color: [0.3, 1, 0.55], cross: 0 }), glow, "fx:arena:airdrop-ring"),
      until: null,
    };
  }

  function hideDrop() {
    if (drop === null || drop.until === null) return;
    drop.until = null;
    leave(drop.crate);
    leave(drop.ring);
  }

  function syncDrop(live, time) {
    if (live === null) {
      hideDrop();
      return;
    }
    const D = F.airdrop;
    drop ??= buildDrop();
    const ground = height(live.x, live.y);
    if (drop.until !== live.until) {
      drop.until = live.until;
      stats.airdrops += 1;
      drop.ring.position.set(live.x, ground + SHELLING_LOOK.lift, live.y);
      drop.ring.scale.set(D.ring, 1, D.ring);
      enter(scene, drop.crate);
      enter(scene, drop.ring);
    }
    const left = Math.max(0, live.until - time);
    drop.crate.position.set(live.x, ground + D.lift + left * D.speed, live.y);
    drop.crate.rotation.set(D.sway * Math.sin(time * 2.1) * Math.min(1, left), time * 0.5, 0);
  }

  return {
    prepare() {
      drop = buildDrop();
      stow(scene, drop.crate);
      stow(scene, drop.ring);
      for (const trait of ACE_TRAITS) stow(scene, aceSlot(trait).mesh);
      shelling.prepare();
    },
    frame({ time, field = null, enemies = [], poses = [] }) {
      const live = field?.live ?? null;
      syncAces(enemies, new Map(poses.map((p) => [p.id, p])), time);
      syncDrop(live?.kind === "airdrop" ? live : null, time);
      shelling.sync(live?.kind === "shelling" ? live.mark : null, time);
    },
    clear() {
      for (const slot of aces) dropAce(slot);
      hideDrop();
      shelling.clear();
    },
    snapshot() {
      return { aces: aces.filter((a) => a.id !== null).map((a) => a.trait), airdrop: drop !== null && drop.until !== null, shelling: shelling.snapshot(), pool: aces.length, started: { ...stats } };
    },
  };
}
