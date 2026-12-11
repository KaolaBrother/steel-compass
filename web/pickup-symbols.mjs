import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "@vrpai/sdk";
export const PICKUP_VISUALS = Object.freeze({
  shield: Object.freeze({ symbol: "shield", color: 0xffcc00 }),
  "rapid-fire": Object.freeze({ symbol: "rapid-fire", color: 0x8080ff }),
  "support-charge": Object.freeze({ symbol: "missile", color: 0xff0000 }),
  freeze: Object.freeze({ symbol: "snowflake", color: 0x00ccff }),
  "extra-life": Object.freeze({ symbol: "heart", color: 0x00ff00 }),
  "heavy-shell": Object.freeze({ symbol: "stacked-shells", color: 0xffaa33 }),
  "beacon-ward": Object.freeze({ symbol: "beacon-battlement", color: 0x66ffcc }),
  repair: Object.freeze({ symbol: "fortify", color: 0x7fd4ff }),
});

const geometries = new Map();
const materials = new Map();
const cores = new Map();

function cachedGeometry(key, create) {
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = create();
    geometries.set(key, geometry);
  }
  return geometry;
}

function symbolMaterial(type) {
  let material = materials.get(type);
  if (!material) {
    const color = PICKUP_VISUALS[type]?.color ?? 0xffffff;
    material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2, roughness: 0.25 });
    materials.set(type, material);
  }
  return material;
}

function coreMaterial(type) {
  let material = cores.get(type);
  if (!material) {
    const color = PICKUP_VISUALS[type]?.color ?? 0xffffff;
    material = new MeshStandardMaterial({
      color: 0xd0d4da,
      emissive: color,
      emissiveIntensity: 0.45,
      metalness: 0.45,
      roughness: 0.25,
    });
    cores.set(type, material);
  }
  return material;
}

export function createPickupGlyph(type, key = "") {
  const material = symbolMaterial(type);
  const group = new Group();
  group.name = `PickupGlyph_${type}${key ? `_${key}` : ""}`;
  const add = (geometry, x = 0, y = 0, z = 0, rz = 0, mat = material) => {
    const mesh = new Mesh(geometry, mat);
    mesh.name = `${group.name}:${group.children.length}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.position.set(x, y, z);
    if (rz) mesh.rotation.z = rz;
    group.add(mesh);
  };
  switch (type) {
    case "shield":
      add(cachedGeometry("glyph:inv:outer", () => new SphereGeometry(0.3, 16, 12)));
      add(cachedGeometry("glyph:inv:inner", () => new SphereGeometry(0.25, 16, 12)), 0, 0, -0.1, 0, coreMaterial(type));
      break;
    case "rapid-fire": {
      const stroke = cachedGeometry("glyph:rapid:stroke", () => new BoxGeometry(0.12, 0.34, 0.1));
      add(stroke, 0.04, 0.13, 0, -Math.PI / 5);
      add(cachedGeometry("glyph:rapid:waist", () => new BoxGeometry(0.3, 0.1, 0.1)));
      add(stroke, -0.04, -0.13, 0, -Math.PI / 5);
      break;
    }
    case "support-charge": {
      const fin = cachedGeometry("glyph:strike:fin", () => new BoxGeometry(0.2, 0.1, 0.05));
      add(cachedGeometry("glyph:strike:body", () => new CylinderGeometry(0.1, 0.1, 0.5, 12)));
      add(cachedGeometry("glyph:strike:head", () => new SphereGeometry(0.1, 12, 8)), 0, 0.25, 0);
      add(fin, 0.1, -0.15, 0);
      add(fin, -0.1, -0.15, 0);
      break;
    }
    case "freeze": {
      const bar = cachedGeometry("glyph:freeze:bar", () => new BoxGeometry(0.5, 0.05, 0.05));
      add(cachedGeometry("glyph:freeze:core", () => new SphereGeometry(0.05, 10, 8)));
      add(bar);
      add(bar, 0, 0, 0, Math.PI / 3);
      add(bar, 0, 0, 0, (2 * Math.PI) / 3);
      break;
    }
    case "extra-life": {
      const lobe = cachedGeometry("glyph:life:lobe", () => new SphereGeometry(0.2, 12, 10));
      add(lobe, -0.1, 0.1, 0);
      add(lobe, 0.1, 0.1, 0);
      add(cachedGeometry("glyph:life:base", () => new BoxGeometry(0.4, 0.4, 0.1)), 0, -0.1, 0, Math.PI / 4);
      break;
    }
    case "repair": {
      const bar = cachedGeometry("glyph:repair:bar", () => new BoxGeometry(0.12, 0.5, 0.08));
      const jaw = cachedGeometry("glyph:repair:jaw", () => new CylinderGeometry(0.16, 0.16, 0.08, 10));
      add(bar);
      add(jaw, 0, 0.28, 0);
      add(jaw, 0, -0.28, 0);
      break;
    }
    case "heavy-shell": {
      const casing = cachedGeometry("glyph:shell:casing", () => new CylinderGeometry(0.1, 0.12, 0.34, 10));
      add(casing, -0.15, -0.14, 0);
      add(casing, 0.15, -0.14, 0);
      add(casing, 0, 0.18, 0);
      break;
    }
    case "beacon-ward": {
      add(cachedGeometry("glyph:ward:base", () => new BoxGeometry(0.56, 0.14, 0.12)), 0, -0.19, 0);
      const merlon = cachedGeometry("glyph:ward:merlon", () => new BoxGeometry(0.14, 0.22, 0.12));
      add(merlon, -0.19, 0.03, 0);
      add(merlon, 0, 0.03, 0);
      add(merlon, 0.19, 0.03, 0);
      const wing = cachedGeometry("glyph:ward:wing", () => new BoxGeometry(0.22, 0.07, 0.1));
      add(cachedGeometry("glyph:ward:body", () => new BoxGeometry(0.09, 0.18, 0.1)), 0, 0.26, 0);
      add(wing, -0.14, 0.32, 0, -Math.PI / 7);
      add(wing, 0.14, 0.32, 0, Math.PI / 7);
      break;
    }
    default:
      break;
  }
  return group;
}
