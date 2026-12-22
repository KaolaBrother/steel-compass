import { arena, block, box, circle, gate, polygon, polyline, wall } from "../arena/spec.mjs";

const block4 = (x, y, w, h, a = 0) => block({ material: "masonry", height: "full", shape: box(x, y, w, h, a) });

export const LANE_ARENA = arena({
  level: 1,
  name: "双路试验场 · Two Lanes",
  biome: "city",
  landmark: "the long ruin between the two roads",
  tacticalIdea: "two roads, two outposts; tip one and the other follows",
  size: { w: 72, h: 80 },
  outline: polygon([[-36, -40], [36, -40], [36, 40], [-36, 40]]),
  terrain: [],
  solids: [
    block4(0, -10, 7, 5),
    block4(0, 0, 8, 4),
    block4(0, 10, 7, 5),
    block({ material: "rock", height: "full", shape: circle(-29, -6, 2) }),
    block({ material: "rock", height: "full", shape: circle(29, 6, 2) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-20, 6], [-15, 6.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[15, -6.6], [20, -6]]) }),
  ],
  props: [],
  cover: [],
  lamps: [],
  markers: {
    start: [0, 26],
    beacon: null,
    gates: [gate("north", [0, -32])],
    perches: [],
    supply: [],
    objectives: [],
    convoy: [],
  },
});

const WEST = { name: "西路", path: [[-15, 24], [-18, 12], [-17, 0], [-18, -12], [-15, -24]], outpost: [-17, 0] };
const EAST = { name: "东路", path: [[15, 24], [18, 12], [17, 0], [18, -12], [15, -24]], outpost: [17, 0] };

export const LANE_STAGE = Object.freeze({
  id: "lane-trial",
  name: "双路试验场",
  arena: LANE_ARENA,
  level: 3,
  par: 300,
  phases: [
    {
      objective: {
        kind: "push",
        lanes: [WEST, EAST],
        own: { hq: { name: "指挥部", at: [0, 33] }, barracks: [{ name: "西兵营", at: [-15, 28] }, { name: "东兵营", at: [15, 28] }] },
        foe: { hq: { name: "敌指挥部", at: [0, -25] }, barracks: [{ name: "敌西兵营", at: [-15, -28] }, { name: "敌东兵营", at: [15, -28] }] },
        squads: [["basic", "basic"], ["basic", "basic"], ["basic", "power"], ["power", "basic"], ["power", "power"]],
      },
      cap: 3,
      beats: [
        { id: "guard", gates: ["north"], trigger: { at: 20 }, units: [{ unit: "basic", role: "hunter" }, { unit: "fast" }] },
        { id: "press", gates: ["north"], trigger: { at: 80 }, units: [{ unit: "power", role: "assault" }, { unit: "mortar" }, { unit: "basic", role: "hunter" }] },
        { id: "late", gates: ["north"], trigger: { at: 150 }, units: [{ unit: "armor" }, { unit: "power", role: "assault" }] },
      ],
    },
  ],
});
