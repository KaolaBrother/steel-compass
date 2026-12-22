import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { HIVE, MARSHAL, WARDEN } from "../../slice/tuning.mjs";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";

export const DUEL_LINE_LOOK = Object.freeze({
  lift: 0.08,
  muzzle: 1.6,
  pulse: 10,
  aim: Object.freeze({ width: 0.24, dashes: 14, fill: 0.62, color: Object.freeze([1, 0.3, 0.12]), emissive: 0xff3a12, glow: Object.freeze([1.2, 3.6]), opacity: Object.freeze([0.5, 0.95]) }),
  charge: Object.freeze({ rail: 0.08, chevrons: 7, chevron: 0.05, color: Object.freeze([1, 0.66, 0.16]), emissive: 0xff9a1a, glow: Object.freeze([1.4, 4]), opacity: Object.freeze([0.42, 0.9]) }),
});

const UP = [0, 1, 0];

export function aimLineGeometry(L = DUEL_LINE_LOOK.aim) {
  const g = createBuilder();
  const step = 1 / L.dashes;
  for (let k = 0; k < L.dashes; k += 1) {
    const z0 = k * step;
    const z1 = z0 + step * L.fill;
    g.quad([-0.5, 0, z0], [0.5, 0, z0], [0.5, 0, z1], [-0.5, 0, z1], L.color, UP);
  }
  return toGeometry(g);
}

export function chargeLineGeometry(L = DUEL_LINE_LOOK.charge) {
  const g = createBuilder();
  const r = L.rail;
  g.quad([-0.5, 0, 0], [-0.5 + r, 0, 0], [-0.5 + r, 0, 1], [-0.5, 0, 1], L.color, UP);
  g.quad([0.5 - r, 0, 0], [0.5, 0, 0], [0.5, 0, 1], [0.5 - r, 0, 1], L.color, UP);
  for (let k = 0; k < L.chevrons; k += 1) {
    const z = (k + 0.5) / L.chevrons;
    const tip = z + 0.5 / L.chevrons;
    const w = L.chevron;
    g.quad([-0.38, 0, z], [-0.38, 0, z + w], [0, 0, tip + w], [0, 0, tip], L.color, UP);
    g.quad([0, 0, tip], [0, 0, tip + w], [0.38, 0, z + w], [0.38, 0, z], L.color, UP);
  }
  return toGeometry(g);
}

function lineMesh(name, geometry, look) {
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: look.emissive, emissiveIntensity: look.glow[0], transparent: true, opacity: look.opacity[0], depthWrite: false, roughness: 0.9, metalness: 0 });
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, material };
}

function lay(mesh, height, x, y, dx, dy, width, length, lift) {
  mesh.position.set(x, height(x, y) + lift, y);
  mesh.rotation.y = Math.atan2(dx, dy);
  mesh.scale.set(width, 1, Math.max(0.01, length));
}

function shade(material, look, urgency, locked, time, pulse) {
  const beat = 0.5 + 0.5 * Math.sin(time * pulse);
  const k = locked ? Math.max(0.75, beat) : Math.min(1, urgency) * (0.6 + 0.4 * beat);
  material.emissiveIntensity = look.glow[0] + (look.glow[1] - look.glow[0]) * k;
  material.opacity = look.opacity[0] + (look.opacity[1] - look.opacity[0]) * k;
}

export function duelLineState(boss) {
  const a = boss?.warden?.attack ?? boss?.marshal?.attack ?? boss?.hive?.attack ?? null;
  if (!a) return null;
  if ((a.kind === "shot" || a.kind === "double") && a.stage === "aim") {
    const [dx, dy] = a.lock ?? [boss.tx, boss.ty];
    const range = boss.hive ? HIVE.sight : boss.marshal ? MARSHAL.range : WARDEN.range;
    const muzzle = boss.hive ? HIVE.length / 2 : DUEL_LINE_LOOK.muzzle;
    return { kind: "aim", x: boss.x + dx * muzzle, y: boss.y + dy * muzzle, dx, dy, length: range, urgency: a.t / a.aim, locked: a.lock !== null };
  }
  if (a.kind === "charge" && (a.stage === "aim" || a.stage === "run") && a.line) {
    const { x0, y0, x1, y1, length } = a.line;
    const dx = length > 0 ? (x1 - x0) / length : boss.fx;
    const dy = length > 0 ? (y1 - y0) / length : boss.fy;
    return { kind: "charge", x: x0, y: y0, dx, dy, length, urgency: a.stage === "run" ? 1 : a.t / a.aim, locked: a.lock !== null };
  }
  return null;
}

export function createDuelLines(scene, { height = () => 0, L = DUEL_LINE_LOOK } = {}) {
  let aim = null;
  let charge = null;
  const stats = { aims: 0, charges: 0 };
  let last = { aim: false, charge: false };

  function show(entry, on) {
    if (!entry) return;
    if (on) enter(scene, entry.mesh);
    else leave(entry.mesh);
  }

  function hide() {
    show(aim, false);
    show(charge, false);
    last = { aim: false, charge: false };
  }

  const aimLine = () => (aim ??= lineMesh("fx:arena:warden-aim", aimLineGeometry(L.aim), L.aim));
  const chargeLine = () => (charge ??= lineMesh("fx:arena:warden-charge", chargeLineGeometry(L.charge), L.charge));

  return {
    prepare() {
      stow(scene, aimLine().mesh);
      stow(scene, chargeLine().mesh);
    },
    sync(boss, time) {
      const line = duelLineState(boss);
      const wantAim = line?.kind === "aim";
      const wantCharge = line?.kind === "charge";
      if (wantAim) {
        aimLine();
        if (!last.aim) stats.aims += 1;
        lay(aim.mesh, height, line.x, line.y, line.dx, line.dy, L.aim.width, line.length, L.lift);
        shade(aim.material, L.aim, line.urgency, line.locked, time, L.pulse);
      }
      if (wantCharge) {
        chargeLine();
        if (!last.charge) stats.charges += 1;
        lay(charge.mesh, height, line.x, line.y, line.dx, line.dy, WARDEN.charge.width, line.length, L.lift);
        shade(charge.material, L.charge, line.urgency, line.locked, time, L.pulse);
      }
      show(aim, wantAim);
      show(charge, wantCharge);
      last = { aim: wantAim, charge: wantCharge };
      return line;
    },
    clear: hide,
    get meshes() {
      return [aim?.mesh ?? null, charge?.mesh ?? null].filter(Boolean);
    },
    snapshot() {
      const live = (e) => shown(e?.mesh);
      return { aims: stats.aims, charges: stats.charges, aim: live(aim), charge: live(charge) };
    },
  };
}
