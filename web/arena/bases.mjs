import { Mesh, MeshBasicMaterial, MeshStandardMaterial } from "@vrpai/sdk";
import { LANES } from "../../slice/tuning.mjs";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { createBuilder, toGeometry } from "./mesh-builder.mjs";
import { SIDE_LOOK, isBase } from "./sides.mjs";
import { facingYaw } from "./tank-view.mjs";

export const BASE_LOOK = Object.freeze({
  slab: Object.freeze([0.2, 0.19, 0.17]),
  wall: Object.freeze([0.44, 0.41, 0.36]),
  wallDark: Object.freeze([0.27, 0.25, 0.22]),
  roof: Object.freeze([0.34, 0.32, 0.28]),
  steel: Object.freeze([0.1, 0.11, 0.12]),
  slit: Object.freeze([0.03, 0.03, 0.035]),
  lamp: Object.freeze([1.6, 1.25, 0.62]),
  mark: Object.freeze([0.9, 0.9, 0.86]),
  sandbag: Object.freeze([0.5, 0.42, 0.27]),
  char: Object.freeze([0.075, 0.066, 0.058]),
  ash: Object.freeze([0.17, 0.155, 0.14]),
  dome: Object.freeze({ opacity: 0.2, grow: 0.5, drop: 0.45, segments: 20, rings: 5, height: 1.02 }),
  fall: Object.freeze({ seconds: 0.9, depth: 2.6 }),
  recoil: Object.freeze({ seconds: 0.18, depth: 0.24 }),
  smoulder: Object.freeze({ seconds: 9, every: 0.4, hurt: 0.55, weak: 0.28 }),
});

const FORMS = Object.freeze({
  hq: Object.freeze({ turretY: 2.42, turretZ: -0.35, top: 2.5, gun: 1.25, dome: 1.62 }),
  barracks: Object.freeze({ turretY: 1.72, turretZ: -0.75, top: 1.8, gun: 1, dome: 1.62 }),
});

const UP = Object.freeze([0, 1, 0]);
const geometries = new Map();
const materials = new Map();

function cached(store, key, build) {
  if (!store.has(key)) store.set(key, build());
  return store.get(key);
}

function flag(g, x, z, from, to, color, turn, lean = 1) {
  const L = BASE_LOOK;
  g.box(x, from, z, 0.12, to - from, 0.12, 0, L.steel);
  const reach = 1.55 * lean;
  const point = (k, up, sag) => [x + reach * k, to - 0.08 - (1 - up) * 0.62 + sag, z + (1 - up) * 0.86 * turn];
  const [a, b, c, d] = [point(0, 0, 0), point(0.5, 0, 0.1), point(0.5, 1, 0.1), point(0, 1, 0)];
  const [e, f] = [point(1, 0, -0.06), point(1, 1, -0.06)];
  for (const want of [[0, 1, turn], [0, -1, -turn]]) {
    g.quad(a, b, c, d, color, want);
    g.quad(b, e, f, c, color.map((v) => v * 0.8), want);
  }
}

function emblem(g, side, z, y, r, color) {
  if (side === "own") {
    g.fill([[-r, z + r * 0.5], [0, z - r * 0.55], [r, z + r * 0.5], [r, z + r], [0, z], [-r, z + r]], () => y, color);
    return;
  }
  const w = r * 0.24;
  for (const s of [-1, 1]) g.fill([[-r, z + s * (r + -w)], [-r + w, z + s * r], [r, z - s * (r - w)], [r - w, z - s * r]], () => y + (s + 1) * 0.004, color);
}

function sandbags(g, half, z, count) {
  const step = (2 * half) / count;
  for (let i = 0; i < count; i += 1) {
    const x = -half + step * (i + 0.5);
    g.box(x, 0, z, step * 0.94, 0.24, 0.36, 0, BASE_LOOK.sandbag);
    if (i > 0) g.box(x - step / 2, 0.24, z, step * 0.9, 0.2, 0.3, 0, BASE_LOOK.sandbag);
  }
}

function hqBody(side) {
  const L = BASE_LOOK;
  const { length, width } = LANES.hq;
  const tone = SIDE_LOOK[side].rgb;
  const g = createBuilder();
  g.box(0, 0, 0, width + 0.5, 0.16, length + 0.5, 0, L.slab);
  g.box(0, 0.16, 0.1, width - 0.3, 1.3, length - 0.5, 0, L.wall);
  g.box(0, 1.2, 0.1, width - 0.1, 0.3, length - 0.3, 0, tone);
  g.box(0, 1.5, 0.1, width - 0.4, 0.06, length - 0.6, 0, L.roof);
  g.box(0, 1.56, 0.25, 2.3, 0.72, 2.5, 0, L.wallDark);
  g.box(0, 2.28, 0.25, 2.5, 0.12, 2.7, 0, tone);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) g.box(x * (width / 2 - 0.2), 0.16, z * (length / 2 - 0.2) + 0.05, 0.62, 1.62, 0.62, 0, L.wallDark);
    g.box(x * 0.72, 1.84, -1.02, 0.56, 0.2, 0.1, 0, L.lamp);
    g.box(x * (width / 2 - 0.16), 0.62, 0.1, 0.1, 0.26, 2.1, 0, L.slit);
  }
  g.box(0, 0.16, -length / 2 + 0.28, 1.1, 0.86, 0.16, 0, L.slit);
  g.box(0, 1.02, -length / 2 + 0.24, 1.36, 0.12, 0.3, 0, L.lamp);
  g.box(1.3, 1.56, 1.45, 0.16, 1.3, 0.16, 0, L.steel);
  g.box(1.3, 2.7, 1.45, 0.9, 0.1, 0.5, 0.5, L.mark);
  emblem(g, side, 0.85, 2.412, 0.62, L.mark);
  sandbags(g, width / 2 + 0.05, -length / 2 - 0.12, 7);
  const turn = side === "own" ? 1 : -1;
  flag(g, -1.45 * turn, 1.5, 1.5, 4.7, tone, turn, -turn);
  return g;
}

function barracksBody(side) {
  const L = BASE_LOOK;
  const { length, width } = LANES.barracks;
  const tone = SIDE_LOOK[side].rgb;
  const g = createBuilder();
  const w = width / 2 - 0.12;
  const l = length / 2 - 0.12;
  g.box(0, 0, 0, width + 0.4, 0.14, length + 0.4, 0, L.slab);
  g.box(0, 0.14, 0, w * 2, 0.86, l * 2, 0, L.wall);
  const eave = 1;
  const ridge = 1.62;
  const strips = 6;
  for (const s of [-1, 1]) {
    for (let i = 0; i < strips; i += 1) {
      const z0 = -l - 0.1 + ((2 * l + 0.2) * i) / strips;
      const z1 = -l - 0.1 + ((2 * l + 0.2) * (i + 1)) / strips;
      g.quad([s * (w + 0.12), eave, z0], [s * (w + 0.12), eave, z1], [0, ridge, z1], [0, ridge, z0], i === 2 || i === 3 ? L.roof : tone, [s, 1, 0]);
    }
    g.tri([-w, eave, s * l], [w, eave, s * l], [0, ridge, s * l], L.wallDark, [0, 0, s]);
    g.box(s * (w - 0.1), 0.14, 0, 0.36, 0.98, l * 2 + 0.14, 0, L.wallDark);
    g.box(s * 0.92, 0.5, -l - 0.03, 0.34, 0.24, 0.08, 0, L.lamp);
  }
  g.box(0, 0.14, -l - 0.02, 1.16, 0.8, 0.12, 0, L.slit);
  g.box(0, 0.94, -l - 0.06, 1.4, 0.12, 0.24, 0, tone);
  g.box(0, 1.1, -0.75, 1.06, 0.6, 1.06, 0, L.wallDark);
  sandbags(g, width / 2 + 0.1, -length / 2 - 0.34, 5);
  const turn = side === "own" ? 1 : -1;
  flag(g, -w * turn, l + 0.05, 0.14, 3.6, tone, turn, -turn);
  return g;
}

function gunTurret(side, form) {
  const L = BASE_LOOK;
  const k = FORMS[form].gun;
  const tone = SIDE_LOOK[side].rgb;
  const g = createBuilder();
  g.box(0, 0, 0, 0.82 * k, 0.3 * k, 0.86 * k, 0, L.steel);
  g.box(0, 0.3 * k, 0.06 * k, 0.56 * k, 0.1 * k, 0.5 * k, 0, tone);
  g.box(0, 0.08 * k, -0.86 * k, 0.17 * k, 0.17 * k, 1.1 * k, 0, L.steel);
  g.box(0, 0.05 * k, -1.36 * k, 0.24 * k, 0.23 * k, 0.24 * k, 0, L.wallDark);
  return g;
}

function ruinBody(form) {
  const L = BASE_LOOK;
  const { length, width } = LANES[form];
  const g = createBuilder();
  const w = width / 2;
  const l = length / 2;
  g.prism(Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * 2 * Math.PI;
    const r = 1.18 + (((i * 5) % 7) - 3) * 0.045;
    return [Math.cos(a) * r * w, Math.sin(a) * r * l];
  }), 0, 0.05, L.char);
  const lumps = 26;
  for (let i = 0; i < lumps; i += 1) {
    const a = i * 2.3999632;
    const r = Math.sqrt((i + 0.5) / lumps);
    const size = 0.34 + ((i * 7) % 5) * 0.09;
    g.box(Math.cos(a) * r * w, 0.03, Math.sin(a) * r * l, size, 0.12 + ((i * 3) % 4) * 0.06, size * (0.7 + ((i * 5) % 3) * 0.2), a, i % 3 === 0 ? L.wallDark : i % 3 === 1 ? L.ash : L.char);
  }
  for (const [x, z, sx, sz] of [[-w + 0.1, 0.4, 0.26, length * 0.5], [w - 0.1, -0.3, 0.26, length * 0.42], [0.35, l - 0.1, width * 0.5, 0.26]]) g.box(x, 0.05, z, sx, 0.34, sz, 0, L.wallDark);
  g.box(0.2, 0.3, -0.2, 0.12, 0.1, length * 0.7, 0.7, L.steel);
  g.box(-0.5, 0.26, 0.3, 0.12, 0.1, length * 0.5, -0.5, L.steel);
  return g;
}

function domeBody(side) {
  const D = BASE_LOOK.dome;
  const tone = SIDE_LOOK[side].rgb;
  const g = createBuilder();
  const at = (i, j) => {
    const a = (i / D.segments) * 2 * Math.PI;
    const b = (j / D.rings) * (Math.PI / 2);
    return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
  };
  for (let j = 0; j < D.rings; j += 1) {
    for (let i = 0; i < D.segments; i += 1) {
      const p = at(i + 0.5, j + 0.5);
      const gain = (i + j) % 2 === 0 ? 1.15 : 0.8;
      g.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), tone.map((v) => v * gain + 0.04), p);
    }
  }
  for (let i = 0; i < D.segments; i += 1) {
    const [a, b] = [at(i, 0), at(i + 1, 0)];
    g.quad([a[0], 0.02, a[2]], [b[0], 0.02, b[2]], [b[0] * 1.07, 0.02, b[2] * 1.07], [a[0] * 1.07, 0.02, a[2] * 1.07], tone.map((v) => v * 4 + 0.5), UP);
    g.quad([a[0], 0, a[2]], [b[0], 0, b[2]], [b[0], 0.07, b[2]], [a[0], 0.07, a[2]], tone.map((v) => v * 4 + 0.5), a);
  }
  return g;
}

const BUILDERS = Object.freeze({
  body: (side, form) => (form === "hq" ? hqBody(side) : barracksBody(side)),
  turret: gunTurret,
  ruin: (side, form) => ruinBody(form),
  dome: domeBody,
});

export function baseGeometry(part, side, form) {
  return cached(geometries, `${part}:${side}:${form}`, () => toGeometry(BUILDERS[part](side, form)));
}

function solidMaterial() {
  return cached(materials, "solid", () => new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0.06 }));
}

function domeMaterial() {
  return cached(materials, "dome", () => new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: BASE_LOOK.dome.opacity, depthWrite: false }));
}

function smooth(t) {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

export function baseSites(stage) {
  const most = { own: 0, foe: 0 };
  for (const { objective } of stage.phases ?? []) {
    if (objective?.kind !== "push") continue;
    for (const side of ["own", "foe"]) most[side] = Math.max(most[side], objective[side].barracks.length);
  }
  return ["own", "foe"].flatMap((side) => (most[side] === 0 ? [] : [{ side, form: "hq", index: 0 }, ...Array.from({ length: most[side] }, (_, index) => ({ side, form: "barracks", index }))]));
}

export function createBaseViews(scene, { stage, height = () => 0, explosions = null }) {
  const L = BASE_LOOK;

  function part(site, name, shadow) {
    const mesh = new Mesh(baseGeometry(name, site.side, site.form), name === "dome" ? domeMaterial() : solidMaterial());
    mesh.name = `arena:base:${site.side}:${site.form}:${site.index}:${name}`;
    mesh.castShadow = shadow;
    mesh.receiveShadow = name !== "dome";
    if (name === "dome") mesh.renderOrder = 1;
    stow(scene, mesh);
    return mesh;
  }

  const sites = baseSites(stage).map((site) => ({
    ...site,
    body: part(site, "body", true),
    turret: part(site, "turret", true),
    ruin: part(site, "ruin", false),
    dome: part(site, "dome", false),
    id: null,
    at: null,
    state: "away",
    fall: 0,
    guard: 0,
    recoil: 0,
    burn: 0,
    fumeAt: 0,
  }));

  function raise(site, base) {
    const F = FORMS[site.form];
    const size = LANES[site.form];
    const ground = height(base.x, base.y);
    const yaw = facingYaw(base.fx, base.fy);
    Object.assign(site, { id: base.id, at: { x: base.x, y: ground, z: base.y, yaw }, state: "up", fall: 0, recoil: 0, burn: 0, guard: base.invincible === Infinity ? 1 : 0 });
    for (const mesh of [site.body, site.ruin, site.dome]) {
      mesh.position.set(base.x, ground, base.y);
      mesh.rotation.y = yaw;
    }
    site.reach = [(size.width / 2) * F.dome, F.top * L.dome.height * 1.12, (size.length / 2) * F.dome];
    enter(scene, site.body);
    enter(scene, site.turret);
  }

  function aim(site, base) {
    const F = FORMS[site.form];
    const { at } = site;
    const yaw = facingYaw(base.tx, base.ty);
    const back = site.recoil > 0 ? Math.sin(Math.PI * (1 - site.recoil / L.recoil.seconds)) * L.recoil.depth : 0;
    site.turret.rotation.y = yaw;
    site.turret.position.set(
      at.x + Math.sin(at.yaw) * F.turretZ + Math.sin(yaw) * back,
      at.y + F.turretY,
      at.z + Math.cos(at.yaw) * F.turretZ + Math.cos(yaw) * back,
    );
  }

  function shield(site, on, dt) {
    const D = L.dome;
    const next = on ? Math.min(1, site.guard + dt / D.grow) : Math.max(0, site.guard - dt / D.drop);
    const same = next === site.guard && shown(site.dome) === next > 0;
    site.guard = next;
    if (same) return;
    if (next === 0) {
      leave(site.dome);
      return;
    }
    const rise = smooth(next);
    const flare = on ? 1 : 1 + (1 - rise) * 0.35;
    const [x, y, z] = site.reach;
    site.dome.scale.set(x * flare, Math.max(0.01, y * rise), z * flare);
    enter(scene, site.dome);
  }

  function smoulder(site, dt, share) {
    if (!explosions || (share === null ? site.burn <= 0 : share > L.smoulder.hurt)) return;
    site.burn = Math.max(0, site.burn - dt);
    site.fumeAt -= dt;
    if (site.fumeAt > 0) return;
    site.fumeAt = L.smoulder.every;
    const { x, y, z } = site.at;
    const lift = share === null ? 0.4 : FORMS[site.form].top;
    explosions.fume(x + 0.5, y + lift, z + 0.4, 1.3);
    if (share === null || share < L.smoulder.weak) explosions.flame(x + 0.5, y + lift - 0.1, z + 0.4, 1.15);
  }

  function fell(site) {
    site.state = "ruin";
    site.fall = L.fall.seconds;
    site.burn = L.smoulder.seconds;
    site.fumeAt = 0;
    leave(site.turret);
    enter(scene, site.ruin);
  }

  function sink(site, dt) {
    if (site.fall <= 0) return;
    site.fall = Math.max(0, site.fall - dt);
    const k = 1 - site.fall / L.fall.seconds;
    site.body.position.y = site.at.y - k * k * L.fall.depth;
    if (site.fall === 0) leave(site.body);
  }

  function put(site) {
    for (const mesh of [site.body, site.turret, site.ruin, site.dome]) leave(mesh);
    Object.assign(site, { id: null, state: "away", fall: 0, guard: 0, recoil: 0, burn: 0 });
  }

  return {
    sites,
    frame({ dt = 0, bases = [], events = [] }) {
      const seen = { "own:hq": 0, "own:barracks": 0, "foe:hq": 0, "foe:barracks": 0 };
      const held = new Set();
      for (const base of bases) {
        if (!isBase(base)) continue;
        const key = `${base.base}:${base.form}`;
        const index = seen[key];
        seen[key] += 1;
        const site = sites.find((s) => s.side === base.base && s.form === base.form && s.index === index);
        if (!site) continue;
        held.add(site);
        const alive = base.sp > 0;
        if (site.id !== base.id) {
          raise(site, base);
          if (!alive) {
            fell(site);
            site.fall = 0;
            site.burn = 0;
            leave(site.body);
          }
        }
        if (site.state === "up" && !alive) fell(site);
        shield(site, alive && base.invincible === Infinity, dt);
        sink(site, dt);
        if (alive) {
          if (events.some((e) => e.type === "shot-fired" && e.owner === base.id)) site.recoil = L.recoil.seconds;
          else site.recoil = Math.max(0, site.recoil - dt);
          aim(site, base);
        }
        smoulder(site, dt, alive ? base.sp / base.spMax : null);
      }
      for (const site of sites) if (site.state !== "away" && !held.has(site)) put(site);
    },
    clear() {
      for (const site of sites) put(site);
    },
    snapshot() {
      return sites.map((site) => ({ side: site.side, form: site.form, index: site.index, state: site.state, body: shown(site.body), turret: shown(site.turret), ruin: shown(site.ruin), dome: shown(site.dome) }));
    },
  };
}
