import { MeshBasicMaterial, Object3D } from "@vrpai/sdk";
import { LANES } from "../../slice/tuning.mjs";
import { flatCardGeometry } from "../fx-cards.mjs";
import { FX_BATCH, createFxBatch } from "../fx-batch.mjs";
import { SIDE_LOOK, isBase } from "./sides.mjs";

const PARTS = Object.freeze({ bar: 2, lock: 5 });

export const BARS = Object.freeze({
  tilt: (32 * Math.PI) / 180,
  units: Object.freeze({ cap: 26, width: 2.2, height: 0.36, rim: 0.075, lift: 1.7, back: 1.15 }),
  bases: Object.freeze({ cap: 8, height: 0.46, rim: 0.09, lift: 2.6, back: 1.5, front: 2.6, width: Object.freeze({ hq: 5, barracks: 4 }) }),
  margin: 2,
  grid: 0.04,
  back: Object.freeze([0.012, 0.014, 0.018]),
  lock: Object.freeze([0.85, 0.85, 0.8]),
});

function sideOf(tank) {
  return tank.base ?? (tank.faction === "player" ? "own" : "foe");
}

export function unitBars(state) {
  if (!state.allies) return [];
  const enemies = state.objective.kind === "push" ? state.enemies.filter((t) => t.hidden !== true && !t.boss) : [];
  return [...state.allies.filter((t) => t.fixed !== true), ...enemies].map((t) => ({ id: t.id, side: sideOf(t), share: Math.max(0, Math.min(1, t.sp / t.spMax)) }));
}

export function baseBars(state) {
  return state.strongpoints.filter((s) => isBase(s) && s.sp > 0).map((s) => ({ side: s.base, form: s.form, x: s.x, y: s.y, below: s.fy < 0, share: Math.max(0, s.sp / s.spMax), shield: s.invincible === Infinity }));
}

function createLayer(scene, name, cap) {
  const material = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, depthWrite: false });
  material.depthTest = false;
  const batch = createFxBatch(scene, { name: `arena:bars:${name}`, geometry: flatCardGeometry(1, 1), material, cap, renderOrder: 6 });
  const node = new Object3D();
  node.rotation.x = BARS.tilt;
  batch.mesh.visible = true;
  return {
    batch,
    flush(count) {
      if (count === 0) {
        node.position.set(0, 0, 0);
        node.scale.set(FX_BATCH.speck, 1, FX_BATCH.speck);
        batch.add(node);
      }
      batch.flush();
    },
    quad(x, y, z, across, up, w, h, color) {
      node.position.set(x + across, y + up * Math.sin(BARS.tilt), z - up * Math.cos(BARS.tilt));
      node.scale.set(w, 1, h);
      batch.add(node, color);
    },
  };
}

export function createBars(scene, { height = () => 0, bases = 0 } = {}) {
  const U = BARS.units;
  const B = BARS.bases;
  const units = createLayer(scene, "units", U.cap * PARTS.bar);
  const forts = bases > 0 ? createLayer(scene, "bases", Math.min(bases, B.cap) * (PARTS.bar + PARTS.lock)) : null;
  let drawn = null;
  let shownUnits = null;
  let count = 0;

  const snap = (v) => Math.round(v / BARS.grid) * BARS.grid;

  function bar(layer, x, y, z, width, high, rim, share, tint) {
    layer.quad(x, y, z, 0, 0, width, high, BARS.back);
    const inner = width - 2 * rim;
    const w = Math.max(0.01, inner * share);
    layer.quad(x, y, z, (w - inner) / 2, 0, w, high - 2 * rim, tint);
  }

  function lock(layer, x, y, z) {
    layer.quad(x, y, z, 0, 0, 0.86, 0.98, BARS.back);
    layer.quad(x, y, z, 0, -0.14, 0.56, 0.42, BARS.lock);
    layer.quad(x, y, z, -0.16, 0.2, 0.1, 0.3, BARS.lock);
    layer.quad(x, y, z, 0.16, 0.2, 0.1, 0.3, BARS.lock);
    layer.quad(x, y, z, 0, 0.34, 0.42, 0.1, BARS.lock);
  }

  function drawUnits(list, poses, footprint) {
    const at = new Map(poses.map((p) => [p.id, p]));
    const seen = [];
    for (const { id, side, share } of list) {
      const p = at.get(id);
      if (!p || seen.length >= U.cap) continue;
      if (footprint && (p.x < footprint.minX - BARS.margin || p.x > footprint.maxX + BARS.margin || p.y < footprint.minZ - BARS.margin || p.y > footprint.maxZ + BARS.margin + U.back)) continue;
      seen.push([snap(p.x), snap(p.h + U.lift), snap(p.y - U.back), side, share]);
    }
    const key = seen.flat().join();
    if (key === shownUnits) return;
    shownUnits = key;
    count = seen.length;
    for (const [x, y, z, side, share] of seen) bar(units, x, y, z, U.width, U.height, U.rim, share, SIDE_LOOK[side].bar);
    units.flush(count);
  }

  function drawBases(list) {
    if (!forts) return;
    const key = JSON.stringify(list);
    if (key === drawn) return;
    drawn = key;
    for (const { side, form, x, y, below, share, shield } of list) {
      const width = B.width[form];
      const up = height(x, y) + (below ? 0.3 : B.lift);
      const z = y + (below ? B.front : -B.back) + ((below ? 1 : -1) * LANES[form].length) / 2 - (below ? 1.2 : 0);
      bar(forts, x, up, z, width, B.height, B.rim, share, shield ? SIDE_LOOK[side].dim : SIDE_LOOK[side].bar);
      if (shield) lock(forts, x - width / 2 - 0.2, up, z);
    }
    forts.flush(list.length);
  }

  return {
    frame({ state, poses, footprint = null }) {
      drawUnits(unitBars(state), poses, footprint);
      drawBases(baseBars(state));
    },
    snapshot() {
      return { units: count, bases: forts?.batch.live ?? 0 };
    },
  };
}
