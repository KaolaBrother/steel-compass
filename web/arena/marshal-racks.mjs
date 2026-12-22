import { Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { MARSHAL } from "../../slice/tuning.mjs";
import { enter, leave, shown as visible, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";

export const MARSHAL_RACK_LOOK = Object.freeze({
  pivot: Object.freeze({ x: 0.63, y: 0.99, z: 1.34 }),
  size: Object.freeze({ w: 0.56, h: 0.4, d: 1.16 }),
  raise: 0.5,
  hatch: 1.75,
  cells: 2,
  inset: 0.07,
  body: Object.freeze([0.19, 0.21, 0.24]),
  band: Object.freeze([0.85, 0.54, 0.11]),
  hatchColor: Object.freeze([0.27, 0.3, 0.34]),
  idle: Object.freeze({ emissive: 0x5a1a0a, glow: 0.25 }),
  warn: Object.freeze({ emissive: 0xff3214, glow: Object.freeze([0.8, 4]) }),
  open: Object.freeze({ emissive: 0xffb31f, glow: Object.freeze([2, 4.5]) }),
  pulse: 12,
});

const WHITE = [1, 1, 1];

export function rackBodyGeometry(L = MARSHAL_RACK_LOOK) {
  const { w, h, d } = L.size;
  const g = createBuilder();
  g.box(0, 0, -d / 2, w, h, d, 0, L.body);
  g.box(0, h, -d / 2, w + 0.02, 0.03, 0.12, 0, L.band);
  g.box(0, h, -d + 0.08, w + 0.02, 0.03, 0.08, 0, L.band);
  return toGeometry(g);
}

function cellGrid(g, z, facing, L) {
  const { w, h } = L.size;
  const n = L.cells;
  const cw = (w - L.inset * (n + 1)) / n;
  const ch = (h - L.inset * (n + 1)) / n;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const x0 = -w / 2 + L.inset + i * (cw + L.inset);
      const y0 = L.inset + j * (ch + L.inset);
      g.quad([x0, y0, z], [x0 + cw, y0, z], [x0 + cw, y0 + ch, z], [x0, y0 + ch, z], WHITE, [0, 0, facing]);
    }
  }
}

export function rackGlowGeometry(L = MARSHAL_RACK_LOOK) {
  const g = createBuilder();
  cellGrid(g, -L.size.d - 0.006, -1, L);
  cellGrid(g, 0.006, 1, L);
  return toGeometry(g);
}

export function rackHatchGeometry(L = MARSHAL_RACK_LOOK) {
  const { w, h } = L.size;
  const g = createBuilder();
  g.box(0, 0, 0.035, w - 0.02, h - 0.02, 0.04, 0, L.hatchColor);
  return toGeometry(g);
}

export function marshalRackState(boss) {
  const m = boss?.marshal ?? null;
  if (!m) return null;
  const a = m.attack;
  let mode = "idle";
  let k = 0;
  if (a?.kind === "volley") {
    if (a.stage === "warn") {
      mode = "warn";
      k = Math.min(1, a.t / a.aim);
    } else if (a.stage === "launch") {
      mode = "launch";
      k = 1;
    } else if (a.stage === "open") {
      mode = "open";
      k = Math.min(1, a.t / MARSHAL.racks.open);
    }
  }
  return { mode, k, racks: m.racks.map((r) => ({ side: r.side, lost: r.lost })) };
}

export function rackPose(state, L = MARSHAL_RACK_LOOK) {
  if (!state) return { raise: 0, hatch: 0 };
  if (state.mode === "warn") return { raise: L.raise * Math.min(1, state.k * 1.5), hatch: 0 };
  if (state.mode === "launch") return { raise: L.raise, hatch: 0 };
  if (state.mode === "open") {
    const opening = Math.min(1, state.k * 5);
    const closing = state.k > 0.85 ? (1 - state.k) / 0.15 : 1;
    return { raise: L.raise * Math.max(0, 1 - state.k * 4), hatch: L.hatch * Math.min(opening, closing) };
  }
  return { raise: 0, hatch: 0 };
}

export function createMarshalRacks(scene, { L = MARSHAL_RACK_LOOK } = {}) {
  const root = new Group();
  root.name = "fx:arena:marshal-racks";
  const slope = new Group();
  slope.name = "fx:arena:marshal-racks:slope";
  root.add(slope);
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.3 });
  const glow = new MeshStandardMaterial({ color: 0x1a1a1a, emissive: L.idle.emissive, emissiveIntensity: L.idle.glow, roughness: 0.4, metalness: 0 });
  const body = rackBodyGeometry(L);
  const cells = rackGlowGeometry(L);
  const lid = rackHatchGeometry(L);
  const racks = new Map();
  for (const side of ["left", "right"]) {
    const s = side === "left" ? 1 : -1;
    const pivot = new Group();
    pivot.name = `fx:arena:marshal-rack:${side}`;
    pivot.position.set(s * L.pivot.x, L.pivot.y, L.pivot.z);
    const shell = new Mesh(body, material);
    shell.name = `fx:arena:marshal-rack:${side}:body`;
    shell.castShadow = true;
    shell.receiveShadow = true;
    const face = new Mesh(cells, glow);
    face.name = `fx:arena:marshal-rack:${side}:cells`;
    face.castShadow = false;
    face.receiveShadow = false;
    const hatch = new Mesh(lid, material);
    hatch.name = `fx:arena:marshal-rack:${side}:hatch`;
    hatch.castShadow = true;
    hatch.receiveShadow = true;
    pivot.add(shell);
    pivot.add(face);
    pivot.add(hatch);
    slope.add(pivot);
    racks.set(side, { pivot, hatch });
  }
  const stats = { warns: 0, opens: 0, lost: 0 };
  let last = "idle";
  let shown = false;
  let tone = "idle";

  function hide() {
    leave(root);
    shown = false;
    last = "idle";
  }

  function paint(state, time) {
    const beat = 0.5 + 0.5 * Math.sin(time * L.pulse);
    if (state.mode === "warn" || state.mode === "launch") {
      if (tone !== "warn") glow.emissive = L.warn.emissive;
      tone = "warn";
      const k = state.mode === "launch" ? 1 : state.k * (0.55 + 0.45 * beat);
      glow.emissiveIntensity = L.warn.glow[0] + (L.warn.glow[1] - L.warn.glow[0]) * k;
    } else if (state.mode === "open") {
      if (tone !== "open") glow.emissive = L.open.emissive;
      tone = "open";
      glow.emissiveIntensity = L.open.glow[0] + (L.open.glow[1] - L.open.glow[0]) * beat;
    } else {
      if (tone !== "idle") glow.emissive = L.idle.emissive;
      tone = "idle";
      glow.emissiveIntensity = L.idle.glow;
    }
  }

  return {
    prepare() {
      stow(scene, root);
    },
    sync(boss, view, time) {
      const state = marshalRackState(boss);
      if (!state || !view || !view.inScene) {
        if (shown) hide();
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
      const pose = rackPose(state, L);
      for (const r of state.racks) {
        const entry = racks.get(r.side);
        if (r.lost) {
          if (leave(entry.pivot)) stats.lost += 1;
          continue;
        }
        enter(slope, entry.pivot);
        entry.pivot.rotation.x = pose.raise;
        entry.hatch.rotation.x = pose.hatch;
      }
      paint(state, time);
      if (state.mode === "warn" && last !== "warn") stats.warns += 1;
      if (state.mode === "open" && last !== "open") stats.opens += 1;
      last = state.mode;
      return { ...state, ...pose };
    },
    clear() {
      hide();
      for (const entry of racks.values()) enter(slope, entry.pivot);
    },
    get root() {
      return root;
    },
    get meshes() {
      const out = [];
      for (const entry of racks.values()) if (visible(entry.pivot)) out.push(...entry.pivot.children);
      return out;
    },
    snapshot() {
      const live = [...racks.entries()].filter(([, e]) => visible(e.pivot)).map(([side]) => side);
      return { shown, racks: live, mode: last, tone, warns: stats.warns, opens: stats.opens, lost: stats.lost };
    },
  };
}
