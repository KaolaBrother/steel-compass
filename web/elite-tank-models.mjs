import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { BOSS_AI } from "../slice/game-slice.mjs";
import {
  ATLAS_HULL_UV,
  ATLAS_TURRET_UV,
  annulusGeometry,
  boxPart,
  cappedCylinderGeometry,
  mergeGeometryParts,
  tubeGeometry,
} from "./tank-geometry.mjs";

export const MARSHAL_WARHEADS = 4;
export const BOSS_MODEL_SCALE = 1.25;
export const BOSS_RING_RADII = Object.freeze([1.76, 2.14]);

const RAIL_STRIP_LENGTH = 3.0;
const WARHEAD_X = Object.freeze([-0.66, -0.22, 0.22, 0.66]);

export function railChargeFor(enemy) {
  const attack = enemy?.attack;
  if (!attack || attack.kind !== "rail" || attack.stage !== "aim" || !(attack.duration > 0)) return 0;
  return Math.max(0, Math.min(1, 1 - attack.remaining / attack.duration));
}

export function marshalWarheadsFor(enemy) {
  const cooldown = enemy?.missileCooldown ?? 0;
  if (!(cooldown > 0)) return MARSHAL_WARHEADS;
  const reloaded = Math.floor((1 - cooldown / BOSS_AI.missileFireRate) * MARSHAL_WARHEADS);
  return Math.max(0, Math.min(MARSHAL_WARHEADS - 1, reloaded));
}

function rgb(hex) {
  return Object.freeze([((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]);
}

const materials = new Map();

function sharedMaterial(name, color, emissiveIntensity, roughness = 0.58) {
  if (!materials.has(name)) {
    materials.set(name, new MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity,
      roughness,
      metalness: 0.04,
    }));
  }
  return materials.get(name);
}

const orange = () => sharedMaterial("orange", 0xf0861c, 0.4);
const blue = () => sharedMaterial("blue", 0x3d86f5, 0.4);
const brown = () => sharedMaterial("brown", 0xa86e34, 0.24, 0.72);
const paleSteel = () => sharedMaterial("pale-steel", 0x9aa6b2, 0.12);
const sand = () => sharedMaterial("sand", 0xffe2a8, 0.9);
const emberGlow = () => sharedMaterial("ember", 0xff6a1a, 1.9);
const railCharge = () => sharedMaterial("rail-charge", 0xbff8ff, 2.4);
const gunSteel = () => sharedMaterial("gun-steel", 0xc4d4da, 0.16);
const girderTeal = () => sharedMaterial("girder", 0x66d4c8, 0.34);
const warheadIvory = () => sharedMaterial("warhead", 0xfff0c8, 0.55);
const antennaViolet = () => sharedMaterial("antenna", 0xdcc0ff, 0.5);
const crownGold = () => sharedMaterial("gold", 0xf6be34, 0.42, 0.4);
const rackSteel = () => sharedMaterial("rack", 0x66717e, 0.1);
const ringDark = () => sharedMaterial("ring", 0x07090d, 0, 1);

const geometries = new Map();

function cached(name, build) {
  if (!geometries.has(name)) geometries.set(name, build());
  return geometries.get(name);
}

function box(width, height, depth, x, y, z, extra = {}) {
  return boxPart(width, height, depth, { x, y, z, uvRect: ATLAS_TURRET_UV, ...extra });
}

function hullBox(width, height, depth, x, y, z, extra = {}) {
  return box(width, height, depth, x, y, z, { uvRect: ATLAS_HULL_UV, ...extra });
}

function drum(radiusTop, radiusBottom, height, segments, x, y, z, extra = {}) {
  return {
    geometry: cappedCylinderGeometry(radiusTop, radiusBottom, height, segments),
    x,
    y,
    z,
    uvRect: ATLAS_TURRET_UV,
    ...extra,
  };
}

function tube(outer, inner, height, segments, x, y, z) {
  return { geometry: tubeGeometry(outer, inner, height, segments), x, y, z, uvRect: ATLAS_TURRET_UV };
}

function forwardTube(radius, length, x, y, z) {
  return drum(radius, radius, length, 10, x, y, z, { rx: -Math.PI / 2 });
}

const merged = (...parts) => mergeGeometryParts(parts);

function mortarDesign() {
  return {
    headlamps: true,
    scorchY: 0.5,
    typeRgb: rgb(0xf0861c),
    chassis: () => merged(
      hullBox(1.8, 0.1, 2.05, 0, -0.1, 0),
      hullBox(0.26, 0.55, 2.05, -0.77, 0.2, 0),
      hullBox(0.26, 0.55, 2.05, 0.77, 0.2, 0),
      hullBox(1.8, 0.55, 0.24, 0, 0.2, -0.91),
      hullBox(1.8, 0.55, 0.24, 0, 0.2, 0.91),
    ),
    turret: () => merged(drum(0.62, 0.72, 0.3, 12, 0, 0.2, 0)),
    weapon: () => merged(
      tube(0.78, 0.47, 0.96, 16, 0, 0.72, 0),
      tube(0.86, 0.47, 0.16, 16, 0, 1.16, 0),
    ),
    weaponMaterial: orange,
    muzzle: [0, 1.24, 0],
    extras: [
      {
        name: "MortarBore",
        material: "track",
        geometry: () => merged(box(1.26, 0.08, 1.56, 0, 0.05, 0), drum(0.48, 0.48, 0.1, 16, 0, 0.62, 0)),
      },
      {
        name: "MortarLegs",
        material: paleSteel,
        geometry: () => merged(
          box(0.22, 0.18, 1.02, -1.3, 0.34, 0.74, { ry: -0.9 }),
          box(0.22, 0.18, 1.02, 1.3, 0.34, 0.74, { ry: 0.9 }),
          box(0.5, 0.24, 0.5, -1.72, 0.12, 1.08),
          box(0.5, 0.24, 0.5, 1.72, 0.12, 1.08),
        ),
      },
    ],
  };
}

function railDesign(hull) {
  return {
    headlamps: true,
    scorchY: 0.39,
    typeRgb: rgb(0x3d86f5),
    chassis: () => hull,
    turret: () => merged(box(0.98, 0.34, 0.98, 0, 0.5, 0.3)),
    weapon: () => merged(
      box(0.86, 0.36, 0.56, 0, 0.72, 0.24),
      box(0.18, 0.24, 3.15, -0.28, 0.72, -1.55),
      box(0.18, 0.24, 3.15, 0.28, 0.72, -1.55),
      box(0.28, 0.32, 0.24, -0.3, 0.72, -3.08),
      box(0.28, 0.32, 0.24, 0.3, 0.72, -3.08),
    ),
    weaponMaterial: blue,
    muzzle: [0, 0.72, -3.2],
    extras: [],
    railStrip: [0, 0.82, -0.04],
  };
}

function bulwarkDesign(hull) {
  return {
    headlamps: false,
    scorchY: 0.39,
    typeRgb: rgb(0xa86e34),
    chassis: () => hull,
    turret: () => merged(drum(0.56, 0.56, 0.4, 8, 0, 0.55, -0.15)),
    weapon: () => merged(forwardTube(0.18, 1.2, 0, 0.62, -0.9)),
    weaponMaterial: brown,
    muzzle: [0, 0.62, -1.5],
    extras: [
      {
        name: "BulwarkShield",
        material: brown,
        geometry: () => merged(
          box(2.72, 0.76, 0.3, 0, 0.34, -1.36),
          box(0.62, 0.76, 0.26, -1.6, 0.34, -1.19, { ry: 0.6 }),
          box(0.62, 0.76, 0.26, 1.6, 0.34, -1.19, { ry: -0.6 }),
        ),
      },
      {
        name: "BulwarkEdge",
        material: sand,
        geometry: () => merged(
          box(2.74, 0.1, 0.34, 0, 0.77, -1.36),
          box(0.64, 0.1, 0.3, -1.6, 0.77, -1.19, { ry: 0.6 }),
          box(0.64, 0.1, 0.3, 1.6, 0.77, -1.19, { ry: -0.6 }),
        ),
      },
      {
        name: "EngineGlow",
        material: emberGlow,
        geometry: () => merged(box(1.42, 0.14, 0.82, 0, 0.42, 0.82)),
      },
      {
        name: "EngineGrille",
        material: "track",
        geometry: () => merged(
          ...[-0.54, -0.18, 0.18, 0.54].map((x) => box(0.13, 0.14, 0.9, x, 0.54, 0.82)),
          box(1.6, 0.2, 0.14, 0, 0.52, 0.36),
          box(1.6, 0.2, 0.14, 0, 0.52, 1.28),
          box(0.14, 0.2, 1.0, -0.78, 0.52, 0.82),
          box(0.14, 0.2, 1.0, 0.78, 0.52, 0.82),
        ),
      },
    ],
  };
}

function bossHull(hull) {
  return merged(
    { geometry: hull, uvRect: [0, 0, 1, 1] },
    hullBox(1.66, 0.2, 1.74, 0, 0.4, 0),
    hullBox(0.82, 0.36, 0.52, 0, 0.5, 0.92),
  );
}

function sidePanels() {
  return [
    hullBox(0.44, 0.18, 2.08, -1.04, 0.4, 0),
    hullBox(0.44, 0.18, 2.08, 1.04, 0.4, 0),
  ];
}

function frontPanels() {
  return [
    hullBox(1.56, 0.18, 0.5, 0, 0.5, -0.98),
    hullBox(0.4, 0.46, 0.4, -0.86, 0.4, -0.98),
    hullBox(0.4, 0.46, 0.4, 0.86, 0.4, -0.98),
  ];
}

function bossDesign(hull, design) {
  return {
    headlamps: true,
    scorchY: 0.52,
    boss: true,
    chassis: () => bossHull(hull),
    core: [0, 0.82, 0.94],
    ...design,
  };
}

function guardDesign(hull) {
  return bossDesign(hull, {
    heightScale: 1.118,
    typeRgb: rgb(0x2f7d80),
    turret: () => merged(box(1.46, 0.52, 1.14, 0, 0.74, -0.14)),
    weapon: () => merged(
      forwardTube(0.2, 2.1, -0.44, 0.8, -1.55),
      forwardTube(0.2, 2.1, 0.44, 0.8, -1.55),
      forwardTube(0.3, 0.34, -0.44, 0.8, -2.46),
      forwardTube(0.3, 0.34, 0.44, 0.8, -2.46),
    ),
    weaponMaterial: gunSteel,
    muzzle: [-0.44, 0.8, -2.64],
    panels: [[...sidePanels(), ...frontPanels()]],
    extras: [
      {
        name: "GuardGirder",
        material: girderTeal,
        geometry: () => merged(
          box(0.16, 0.14, 2.3, -1.0, 1.2, 0.05),
          box(0.16, 0.14, 2.3, 1.0, 1.2, 0.05),
          ...[-1.04, 0.06, 0.62].map((z) => box(2.16, 0.12, 0.12, 0, 1.2, z)),
          box(0.09, 0.09, 2.24, 0, 1.2, -0.49, { ry: 1.07 }),
          box(0.09, 0.09, 2.24, 0, 1.2, -0.49, { ry: -1.07 }),
          ...[-1.04, 1.14].flatMap((z) => [-1.0, 1.0].map((x) => box(0.14, 0.86, 0.14, x, 0.76, z))),
        ),
      },
    ],
  });
}

function marshalDesign(hull) {
  return bossDesign(hull, {
    heightScale: 1.117,
    typeRgb: rgb(0x6a3db0),
    turret: () => merged(
      box(1.9, 0.44, 1.4, 0, 0.68, -0.08),
      ...[-0.9, -0.44, 0, 0.44, 0.9].map((x) => box(0.07, 0.14, 1.4, x, 0.96, -0.08)),
      box(1.9, 0.26, 0.12, 0, 1.0, 0.6),
    ),
    weapon: () => merged(forwardTube(0.17, 1.5, 0, 0.6, -1.45), forwardTube(0.24, 0.28, 0, 0.6, -2.1)),
    weaponMaterial: gunSteel,
    muzzle: [0, 0.6, -2.26],
    panels: [[...sidePanels(), ...frontPanels()]],
    warheads: {
      geometry: () => merged(
        forwardTube(0.15, 1.02, 0, 0, 0.1),
        drum(0.02, 0.17, 0.38, 10, 0, 0, -0.6, { rx: -Math.PI / 2 }),
      ),
      positions: WARHEAD_X.map((x) => [x, 1.1, -0.12]),
    },
    extras: [
      {
        name: "CommandAntenna",
        material: antennaViolet,
        geometry: () => merged(
          drum(0.06, 0.08, 1.0, 6, 0.98, 0.98, 0.82),
          box(0.66, 0.07, 0.07, 0.98, 1.3, 0.82),
          box(0.46, 0.07, 0.07, 0.98, 1.48, 0.82),
          box(0.2, 0.2, 0.2, 0.98, 1.58, 0.82),
        ),
      },
    ],
  });
}

function crownDesign(hull) {
  const merlons = Array.from({ length: 8 }, (_, index) => {
    const angle = Math.PI / 8 + (index * Math.PI) / 4;
    return drum(0.03, 0.22, 0.46, 4, Math.sin(angle) * 0.97, 1.22, -0.08 - Math.cos(angle) * 0.97, { ry: -angle });
  });
  return bossDesign(hull, {
    heightScale: 0.978,
    typeRgb: rgb(0xb82430),
    turret: () => merged(drum(0.98, 1.04, 0.48, 16, 0, 0.72, -0.08)),
    weapon: () => merged(
      box(0.66, 0.24, 0.46, 0, 1.06, -0.62),
      box(0.13, 0.18, 2.1, -0.18, 1.06, -1.7),
      box(0.13, 0.18, 2.1, 0.18, 1.06, -1.7),
      box(0.2, 0.24, 0.2, -0.2, 1.06, -2.7),
      box(0.2, 0.24, 0.2, 0.2, 1.06, -2.7),
    ),
    weaponMaterial: gunSteel,
    muzzle: [0, 1.06, -2.8],
    panels: [frontPanels(), sidePanels()],
    extras: [
      {
        name: "CrownTrim",
        material: crownGold,
        geometry: () => merged(tube(1.06, 0.88, 0.14, 16, 0, 0.98, -0.08), ...merlons),
      },
      {
        name: "CrownArms",
        material: rackSteel,
        geometry: () => merged(
          tube(0.34, 0.2, 0.46, 12, -0.4, 1.18, 0.14),
          box(0.6, 0.2, 0.72, 0.44, 1.06, 0.14),
        ),
      },
      {
        name: "CrownBore",
        material: "track",
        geometry: () => merged(drum(0.2, 0.2, 0.08, 12, -0.4, 1.12, 0.14)),
      },
      {
        name: "CrownMissiles",
        material: warheadIvory,
        geometry: () => merged(
          ...[0.26, 0.44, 0.62].flatMap((x) => [
            forwardTube(0.07, 0.5, x, 1.22, 0.2),
            drum(0.01, 0.08, 0.18, 8, x, 1.22, -0.14, { rx: -Math.PI / 2 }),
          ]),
        ),
      },
    ],
  });
}

const DESIGNS = Object.freeze({
  mortar: mortarDesign,
  rail: railDesign,
  bulwark: bulwarkDesign,
  guard: guardDesign,
  marshal: marshalDesign,
  crown: crownDesign,
});

export function eliteDesignFor(kind, hullGeometry) {
  const build = DESIGNS[kind];
  if (!build) return null;
  const design = build(hullGeometry);
  return {
    ...design,
    chassisGeometry: () => cached(`${kind}:chassis`, design.chassis),
    turretGeometry: () => cached(`${kind}:turret`, design.turret),
    weaponGeometry: () => cached(`${kind}:weapon`, design.weapon),
  };
}

function leaf(name, geometry, material, receiveShadow = true) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function removable(parent, build) {
  let mesh = null;
  return {
    mesh: () => mesh,
    set(present) {
      if (present === (mesh !== null)) return false;
      if (present) {
        mesh = build();
        parent.add(mesh);
      } else {
        parent.remove(mesh);
        mesh = null;
      }
      return true;
    },
  };
}

export function attachEliteParts(design, { kind, tag, root, model, turret, trackMaterial, panelMaterial }) {
  for (const extra of design.extras) {
    const material = extra.material === "track" ? trackMaterial : extra.material();
    model.add(leaf(`${extra.name}_${tag}`, cached(`${kind}:${extra.name}`, extra.geometry), material));
  }

  const strip = design.railStrip
    ? removable(turret, () => {
        const geometry = cached(`${kind}:strip`, () => merged(box(0.3, 0.14, 1, 0, 0, -0.5)));
        const mesh = leaf(`RailStrip_${tag}`, geometry, railCharge(), false);
        mesh.position.set(design.railStrip[0], design.railStrip[1], design.railStrip[2]);
        return mesh;
      })
    : null;

  const panels = (design.panels ?? []).map((parts, index) => removable(model, () => {
    const geometry = cached(`${kind}:panels${index}`, () => merged(...parts));
    return leaf(`ArmorPanels_${tag}_${index}`, geometry, panelMaterial);
  }));
  for (const panel of panels) panel.set(true);

  const warheads = (design.warheads?.positions ?? []).map((position, index) => removable(model, () => {
    const geometry = cached(`${kind}:warhead`, design.warheads.geometry);
    const mesh = leaf(`Warhead_${tag}_${index}`, geometry, warheadIvory());
    mesh.position.set(position[0], position[1], position[2]);
    return mesh;
  }));
  for (const warhead of warheads) warhead.set(true);

  let coreMaterial = null;
  if (design.boss) {
    coreMaterial = new MeshStandardMaterial({
      color: 0x3a1f16,
      emissive: 0,
      emissiveIntensity: 0,
      roughness: 0.5,
      metalness: 0.1,
    });
    const core = leaf(
      `WeakCore_${tag}`,
      cached("boss:core", () => merged(drum(0.22, 0.38, 0.32, 8, 0, 0, 0))),
      coreMaterial,
    );
    core.position.set(design.core[0], design.core[1], design.core[2]);
    model.add(core);
    const ringGeometry = cached("boss:ring", () => annulusGeometry(BOSS_RING_RADII[1], BOSS_RING_RADII[0], 32));
    const ring = leaf(`BossRing_${tag}`, ringGeometry, ringDark(), false);
    ring.position.y = 0.03;
    root.add(ring);
  }

  let charge = 0;
  let weak = false;

  function sync(enemy) {
    let changed = false;
    if (strip) {
      const next = railChargeFor(enemy);
      if (next !== charge) {
        charge = next;
        strip.set(next > 0);
        if (next > 0) strip.mesh().scale.z = next * RAIL_STRIP_LENGTH;
        changed = true;
      }
    }
    const phase = enemy?.duel?.phase ?? 0;
    panels.forEach((panel, index) => {
      if (panel.set(index >= phase)) changed = true;
    });
    const loaded = warheads.length > 0 ? marshalWarheadsFor(enemy) : 0;
    warheads.forEach((warhead, index) => {
      if (warhead.set(index < loaded)) changed = true;
    });
    return changed;
  }

  function setWeak(on) {
    const next = Boolean(on);
    if (!coreMaterial || next === weak) return false;
    weak = next;
    coreMaterial.color = next ? 0xfff6c8 : 0x3a1f16;
    coreMaterial.emissive = next ? 0xffc33a : 0;
    coreMaterial.emissiveIntensity = next ? 3.2 : 0;
    return true;
  }

  return { sync, setWeak };
}
