import {
  arc,
  arena,
  ammoDump,
  barrel,
  block,
  box,
  circle,
  crucible,
  gate,
  polygon,
  polyline,
  turntable,
  wall,
} from "../arena/spec.mjs";

const HUB = [11, 3];
const AXIS = [2, 1];

function housings([cx, cy], [ax, ay], { gap = 2.6, reach = 9, hub = 5 } = {}) {
  const l = Math.hypot(ax, ay);
  const ux = ax / l;
  const uy = ay / l;
  const vx = -uy;
  const vy = ux;
  const c = hub * Math.SQRT1_2 + 0.1;
  const at = (u, v) => [cx + ux * u + vx * v, cy + uy * u + vy * v];
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([su, sv]) => block({
    material: "steel",
    height: "full",
    shape: polygon([at(su * gap, sv * (2 * c - gap)), at(su * (2 * c - gap), sv * gap), at(su * reach, sv * gap), at(su * reach, sv * reach * 0.55), at(su * gap, sv * reach * 0.55)]),
  }));
}

export const CITADEL_PROVING = arena({
  level: 8,
  name: "铸城试车场 · Citadel Proving Ground",
  biome: "citadel",
  look: "foundry",
  landmark: "the turntable on the crossing of the two conveyor lanes",
  tacticalIdea: "turn the floor under the enemy — swing a lane shut or a stern round — and cross the crucible channel only between pours",
  size: { w: 58, h: 46 },
  outline: polygon([[-28, -20], [-8, -23], [10, -21], [27, -15], [28, 6], [20, 22], [-2, 23], [-22, 19], [-29, 4]]),
  terrain: [],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-13, -12, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(-13, -12, 2.3, 0, 360) }),
    ...housings(HUB, AXIS),
    block({ material: "steel", height: "full", shape: circle(-3, 12, 1.1) }),
    block({ material: "steel", height: "full", shape: circle(3, -10, 1.1) }),
    block({ material: "steel", height: "full", shape: box(-21, -3, 4, 2.4, 30) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-6, -4], [-2, -2.5], [2, -3]]) }),
    block({ material: "steel", height: "full", shape: box(17, 15, 7, 4, -25) }),
    block({ material: "steel", height: "full", shape: box(-10, 19.5, 6, 3.5, 11) }),
    block({ material: "steel", height: "full", shape: box(14, -10.5, 5, 3, 25) }),
    block({ material: "steel", height: "full", shape: box(5, -19.5, 8, 4, 6) }),
    block({ material: "steel", height: "full", shape: box(1.5, 4, 5, 3, 20) }),
    block({ material: "steel", height: "full", shape: box(-25, -11, 6.5, 4, 0) }),
    block({ material: "steel", height: "full", shape: box(-17, 3.5, 5, 3, -25) }),
    block({ material: "steel", height: "full", shape: box(9, -7, 4, 2.5, -30) }),
    block({ material: "steel", height: "full", shape: box(6, 12, 5, 3, 35) }),
    block({ material: "steel", height: "full", shape: box(-24, -3, 5, 3, 35) }),
    block({ material: "steel", height: "full", shape: box(-1, 14.5, 5, 2.5, -10) }),
  ],
  props: [
    turntable({ at: HUB, post: [4.5, -3], axis: AXIS, period: 14 }),
    crucible({ at: [-20, 14], path: polyline([[-18, 12], [-11, 7], [-4, 4]]), first: 15, period: 30 }),
    barrel(-7, 9),
    barrel(20, -8),
    ammoDump(-24, 9, 20),
  ],
  cover: [],
  lamps: [[-20, 10], [-10, 3.5], [4, 14], [16, -6], [22, 8], [-6, -16], [-22, -8], [6, -16]],
  markers: {
    start: [-3, -17],
    beacon: [-13, -12],
    gates: [gate("north", [0, 20]), gate("east", [24.5, -5]), gate("west", [-27, 4])],
    perches: [],
    supply: [[-1, -8]],
    objectives: [],
    convoy: [],
  },
});

export const CITADEL_PROVING_STAGE = Object.freeze({
  id: "citadel-proving",
  name: "铸城试车场 · 两段演习",
  arena: CITADEL_PROVING,
  level: 8,
  par: 150,
  phases: [
    {
      objective: { kind: "defend" },
      cap: 3,
      beats: [
        { id: "probe", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }, { unit: "basic", role: "assault" }, { unit: "fast" }] },
        { id: "push", gates: ["west", "east"], trigger: { left: 1 }, units: [{ unit: "power", role: "assault" }, { unit: "basic", role: "hunter", carrier: "repair" }, { unit: "armor" }] },
        { id: "late", gates: ["north", "west"], trigger: { at: 40 }, units: [{ unit: "basic", role: "assault" }, { unit: "power", role: "hunter" }] },
      ],
    },
    {
      objective: { kind: "hunt", escape: { gate: "north", after: 45 } },
      beats: [
        { id: "mark", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "armor", role: "hunter", mark: true }, { unit: "basic", role: "hunter" }] },
        { id: "screen", gates: ["north", "west"], trigger: { at: 6 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault", carrier: "shield" }] },
      ],
    },
  ],
});
