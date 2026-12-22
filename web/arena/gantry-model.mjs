import { createBuilder } from "./mesh-builder.mjs";

export const GANTRY_LOOK = Object.freeze({
  steel: Object.freeze([0.8, 0.55, 0.12]),
  brace: Object.freeze([0.5, 0.34, 0.1]),
  foot: Object.freeze([0.3, 0.31, 0.34]),
  cab: Object.freeze([0.2, 0.3, 0.36]),
  roof: Object.freeze([0.84, 0.82, 0.76]),
  weight: Object.freeze([0.24, 0.24, 0.27]),
  hook: Object.freeze([0.12, 0.12, 0.13]),
  leg: 0.24,
  spread: 0.58,
  bay: 1.25,
  counter: 2.2,
  drop: 2.4,
});

export function gantryBody(length, [ax, ay]) {
  const L = GANTRY_LOOK;
  const g = createBuilder();
  const reach = Math.hypot(ax, ay);
  const [ux, uy] = [ax / reach, ay / reach];
  const yaw = Math.atan2(-uy, ux);
  const along = (d, y, size, color, side = 0) => g.box(ux * d - uy * side, y, uy * d + ux * side, size[0], size[1], size[2], yaw, color);
  const top = length - 1.3;
  g.box(0, 0, 0, 1.9, 0.4, 1.9, 0, L.foot);
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(x * L.spread, 0.4, z * L.spread, L.leg, top - 0.4, L.leg, 0, L.steel);
  for (let y = 0.4 + L.bay; y < top - 0.3; y += L.bay) {
    for (const s of [-1, 1]) {
      g.box(0, y, s * L.spread, 2 * L.spread, 0.14, 0.14, 0, L.brace);
      g.box(s * L.spread, y, 0, 0.14, 0.14, 2 * L.spread, 0, L.brace);
    }
  }
  g.box(0, top, 0, 1.6, 1, 1.6, yaw, L.cab);
  g.box(0, top + 1, 0, 1.8, 0.16, 1.8, yaw, L.roof);
  for (const side of [-0.42, 0.42]) along((reach - L.counter) / 2, top + 1.16, [reach + L.counter, 0.24, 0.2], L.steel, side);
  for (let d = 1.2; d < reach; d += L.bay) along(d, top + 1.2, [0.14, 0.14, 0.84], L.brace);
  along(-L.counter + 0.5, top + 0.5, [1, 0.9, 1.3], L.weight);
  along(reach - 0.7, top + 0.98, [0.8, 0.5, 1.2], L.foot);
  along(reach - 0.7, top + 0.98 - L.drop, [0.07, L.drop, 0.07], L.hook);
  along(reach - 0.7, top + 0.7 - L.drop, [0.5, 0.36, 0.5], L.steel);
  return g;
}
