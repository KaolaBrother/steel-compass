import {
  arc,
  arena,
  block,
  box,
  bridge,
  canopy,
  circle,
  fogBank,
  gate,
  polygon,
  polyline,
  ravine,
  sluice,
  tree,
  wall,
  water,
} from "../arena/spec.mjs";

export const RIVER_PROVING = arena({
  level: 5,
  name: "河湾试车场 · River Proving Ground",
  biome: "river",
  look: "fort",
  landmark: "the sluice wheel at the head of the mill channel",
  tacticalIdea: "every river toy in one reach: drain the channel to cross where the ford was, ride the current, fell a tree over the ravine",
  size: { w: 58, h: 46 },
  outline: polygon([[-28, -21], [-6, -23], [18, -22], [28, -14], [28, 12], [20, 23], [-4, 23], [-28, 16]]),
  terrain: [
    water({ shape: polygon([[-29, -2.5], [-9, -2.5], [-9, 2.5], [-29, 2.5]]), depth: "deep", name: "mill-channel" }),
    water({ shape: polygon([[-9, -2.5], [9, -2.5], [9, 2.5], [-9, 2.5]]), depth: "deep" }),
    water({ shape: polygon([[9, -2.5], [29, -2.5], [29, 2.5], [9, 2.5]]), depth: "ford", flow: [0.9, 0], name: "lower-ford" }),
    ravine({ shape: polygon([[12, 7], [16, 7], [16, 24], [12, 24]]), name: "gully" }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-15, -15, 6, 20, 110) }),
    wall({ material: "masonry", height: "full", path: polyline([[2, -12], [7, -15], [11, -12]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4, -7], [0, -6], [4, -7]]) }),
    block({ material: "rock", height: "full", shape: box(-14, 11, 8, 4, 8) }),
    block({ material: "rock", height: "full", shape: box(-14, 17.5, 8, 4, -6) }),
    block({ material: "rock", height: "full", shape: circle(22, -9, 1.6) }),
    block({ material: "timber", height: "full", shape: box(6, 9, 3, 1.2, 30) }),
  ],
  props: [
    bridge({ from: [0, -4.5], to: [0, 4.5], width: 4.4 }),
    sluice({ at: [-12, -5], drains: ["mill-channel"], floods: ["lower-ford"], gate: polyline([[-10, -2.7], [-10, 2.7]]) }),
    tree({ at: [10.6, 14], falls: [[1, 0], [0, -1]], becomes: "bridge" }),
    tree({ at: [-14, 15.2], falls: [[0, 1], [0, -1]], becomes: "wall" }),
    tree({ at: [-3, 18], falls: [[1, 0.3], [-1, 0]], becomes: "low-cover" }),
  ],
  cover: [canopy(circle(-4, 11, 3.2)), canopy(circle(5, 17, 2.8)), canopy(circle(22, 16, 3)), fogBank(polygon([[14, -17], [25, -15], [24, -7], [13, -8]]))],
  lamps: [[-20, -8], [-8, -16], [6, -18], [20, -4], [-20, 7], [-2, 6], [8, 20], [24, 8]],
  markers: {
    start: [-20, -15],
    beacon: [-16, -19],
    gates: [gate("north", [2, 21]), gate("north-west", [-25, 13]), gate("east", [26, -10])],
    perches: [],
    supply: [[-6, -10]],
    objectives: [],
    convoy: [],
  },
});

export const RIVER_PROVING_STAGE = Object.freeze({
  id: "river-proving",
  name: "河湾试车场 · 两段演习",
  arena: RIVER_PROVING,
  level: 5,
  par: 150,
  phases: [
    {
      objective: { kind: "defend" },
      cap: 3,
      beats: [
        { id: "probe", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }, { unit: "basic", role: "assault" }, { unit: "fast" }] },
        { id: "push", gates: ["north-west", "east"], trigger: { left: 1 }, units: [{ unit: "power", role: "assault" }, { unit: "basic", role: "hunter", carrier: "repair" }, { unit: "armor" }] },
        { id: "late", gates: ["north", "north-west"], trigger: { at: 40 }, units: [{ unit: "basic", role: "assault" }, { unit: "power", role: "hunter" }] },
      ],
    },
    {
      objective: { kind: "hunt", escape: { gate: "north", after: 45 } },
      beats: [
        { id: "mark", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "power", role: "hunter", mark: true }, { unit: "basic", role: "hunter" }] },
        { id: "screen", gates: ["north", "north-west"], trigger: { at: 6 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault", carrier: "shield" }] },
      ],
    },
  ],
});
