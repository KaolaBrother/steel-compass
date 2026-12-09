import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { createWorld, heightAt } from "../../slice/kinematics.mjs";
import { createBuilder, shapeCentre, shapeRing, toGeometry } from "./mesh-builder.mjs";

export const PROP_LOOK = Object.freeze({
  barrel: Object.freeze({ color: Object.freeze([0.74, 0.2, 0.14]), height: 1.1 }),
  "ammo-dump": Object.freeze({ color: Object.freeze([0.36, 0.42, 0.26]), height: 1.0 }),
  topple: Object.freeze({ color: Object.freeze([0.6, 0.55, 0.48]), height: 5.5 }),
  barrier: Object.freeze({ color: Object.freeze([0.85, 0.7, 0.2]), height: 1.3 }),
  bridge: Object.freeze({ color: Object.freeze([0.46, 0.33, 0.21]), height: 0.25 }),
  emplacement: Object.freeze({ color: Object.freeze([0.42, 0.44, 0.4]), height: 1.2 }),
});

let material = null;

function propMaterial() {
  material ??= new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0.05 });
  return material;
}

export function propBuilder(arena, world, prop) {
  const look = PROP_LOOK[prop.kind];
  const g = createBuilder();
  if (prop.kind === "bridge") {
    const [cx, cy] = shapeCentre({ polygon: prop.deck });
    const h = Math.max(heightAt(world, prop.from[0], prop.from[1]), heightAt(world, prop.to[0], prop.to[1])) + 0.12;
    g.prism(prop.deck, h - look.height, h, look.color);
    for (const id of prop.solids) g.prism(shapeRing(arena.solids[id].shape), h, h + 0.6, look.color);
    return { builder: g, at: [cx, cy] };
  }
  for (const id of prop.solids) {
    const shape = arena.solids[id].shape;
    const [cx, cy] = shapeCentre(shape);
    const base = heightAt(world, cx, cy);
    g.prism(shapeRing(shape, 12), base, base + look.height, look.color);
  }
  if (prop.kind === "emplacement") {
    const base = heightAt(world, prop.at[0], prop.at[1]) + look.height;
    const [fx, fy] = prop.facing;
    g.prism(
      shapeRing({ capsule: [prop.at[0], prop.at[1], prop.at[0] + fx * 2, prop.at[1] + fy * 2, 0.14] }),
      base + 0.2,
      base + 0.45,
      look.color,
    );
  }
  const at = prop.at ?? shapeCentre(arena.solids[prop.solids[0]].shape);
  return { builder: g, at };
}

export function createPropMeshes(arena) {
  const world = createWorld(arena);
  return arena.view.props.map((index) => {
    const prop = arena.props[index];
    const { builder } = propBuilder(arena, world, prop);
    const mesh = new Mesh(toGeometry(builder), propMaterial());
    mesh.name = `arena:prop:${prop.id}:${prop.kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  });
}
