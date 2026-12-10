import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  bridge,
  circle,
  collapse,
  gate,
  polygon,
  polyline,
  tide,
  wall,
  water,
} from "../arena/spec.mjs";

const HUB = [-4, 6];
const RING = 10.5;

function ring(from, to) {
  return wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], RING, from, to) });
}

function section(from, to, side, time) {
  return collapse({ path: arc(HUB[0], HUB[1], RING, from, to), side, time });
}

export const SIEGE_PROVING = arena({
  level: 9,
  name: "围港试车场 · Siege Proving Ground",
  biome: "siege",
  look: "harbour",
  landmark: "the beacon tower inside the breached ring wall, and the sandbar that the tide uncovers",
  tacticalIdea: "cross the sandbar only at low water, and stand clear of a ring section once it starts to groan",
  size: { w: 58, h: 46 },
  outline: polygon([[-28, -22], [-9, -23], [8, -21], [27, -22], [29, -4], [27, 14], [15, 23], [-6, 22], [-25, 18], [-29, 2]]),
  terrain: [
    water({ shape: polygon([[-22, -14.7], [-15, -14], [-15, -10], [-21, -10.6]]), depth: "deep", name: "outer-channel" }),
    water({ shape: polygon([[-15, -14], [-4, -13], [-4, -9], [-15, -10]]), depth: "deep", name: "sandbar" }),
    water({ shape: polygon([[-4, -13], [15, -12], [15, -8], [-4, -9]]), depth: "deep", name: "inner-channel" }),
    water({ shape: polygon([[15, -12], [30, -12.5], [30, 3], [20, 3]]), depth: "deep", name: "basin" }),
    water({ shape: polygon([[15, -8], [15, -12], [20, 3], [17, 3]]), depth: "deep", name: "low-quay" }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], 2.3, 0, 360) }),
    ring(15, 30),
    ring(30, 85),
    ring(85, 100),
    ring(128, 140),
    ring(140, 195),
    ring(195, 205),
    ring(232, 245),
    ring(245, 300),
    ring(300, 335),
    block({ material: "rock", height: "full", shape: circle(24, -6, 2.2) }),
    block({ material: "steel", height: "full", shape: box(-19, 9, 5, 3, 28) }),
    block({ material: "steel", height: "full", shape: box(15, 14, 6, 3, -32) }),
    block({ material: "steel", height: "full", shape: box(-11, -18.5, 4, 2, 8) }),
    block({ material: "rock", height: "full", shape: circle(11, 18.5, 1.4) }),
    block({ material: "steel", height: "full", shape: box(-21, -3, 4.5, 2.5, -20) }),
    wall({ material: "sandbag", height: "low", path: polyline([[12.5, 7], [14, 10], [13.5, 12.5]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-14, 13], [-10, 15], [-6, 14.5]]) }),
    block({ material: "timber", height: "full", shape: box(3, 19, 4, 2, 15) }),
    block({ material: "steel", height: "full", shape: box(21, 6.5, 4, 2.5, 40) }),
  ],
  props: [
    tide({ at: [-9.5, -15.5], bars: ["sandbar"], quays: ["low-quay"] }),
    bridge({ from: [7, -14.8], to: [7, -6.2], width: 4.4 }),
    section(30, 85, -1, 24),
    section(140, 195, 1, 44),
    section(245, 300, -1, 64),
    barrel(-12, 2),
    barrel(12, 11),
    ammoDump(14, -18, 15),
  ],
  cover: [],
  lamps: [[24, -3.4], [-9.5, -17], [7, -17], [-2, -3.5], [12, 4], [-14, 10], [4, 17], [19, -17]],
  markers: {
    start: [-4, -2],
    beacon: [...HUB],
    gates: [gate("north", [-1, 20]), gate("east", [25, 9]), gate("south-west", [-24, -18])],
    perches: [],
    supply: [[3, 0]],
    objectives: [],
    convoy: [],
  },
});

export const SIEGE_PROVING_STAGE = Object.freeze({
  id: "siege-proving",
  name: "围港试车场 · 两段演习",
  arena: SIEGE_PROVING,
  level: 9,
  par: 150,
  phases: [
    {
      objective: { kind: "defend" },
      cap: 3,
      beats: [
        { id: "probe", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }, { unit: "basic", role: "assault" }, { unit: "fast" }] },
        { id: "push", gates: ["south-west", "east"], trigger: { left: 1 }, units: [{ unit: "power", role: "assault" }, { unit: "basic", role: "hunter", carrier: "repair" }, { unit: "armor" }] },
        { id: "late", gates: ["north", "south-west"], trigger: { at: 40 }, units: [{ unit: "basic", role: "assault" }, { unit: "power", role: "hunter" }] },
      ],
    },
    {
      objective: { kind: "hunt", escape: { gate: "north", after: 45 } },
      beats: [
        { id: "mark", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "armor", role: "hunter", mark: true }, { unit: "basic", role: "hunter" }] },
        { id: "screen", gates: ["north", "south-west"], trigger: { at: 6 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault", carrier: "shield" }] },
      ],
    },
  ],
});
