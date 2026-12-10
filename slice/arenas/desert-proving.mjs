import {
  arc,
  arena,
  barrel,
  block,
  box,
  circle,
  gate,
  pipeline,
  plateau,
  polygon,
  polyline,
  ramp,
  sandstorm,
  surface,
  wall,
} from "../arena/spec.mjs";

function along(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function rampOn(a, b, t0, t1, length) {
  const p = along(a, b, t0);
  const q = along(a, b, t1);
  const ex = q[0] - p[0];
  const ey = q[1] - p[1];
  const l = Math.hypot(ex, ey);
  const ox = (ey / l) * length;
  const oy = (-ex / l) * length;
  return ramp({ from: 0, to: 1, quad: [[p[0] + ox, p[1] + oy], [q[0] + ox, q[1] + oy], q, p] });
}

const WEST = [[-22, -19], [-8, -20], [-6, -11], [-15, -6], [-23, -9]];
const EAST = [[13, -2], [22, -8], [24, 8], [17, 13], [11, 6]];

export const DESERT_PROVING = arena({
  level: 3,
  name: "沙丘试车场 · Dune Yard",
  biome: "desert",
  landmark: "the pipeline across the wadi under the bunker arc",
  tacticalIdea: "the storm blinds both sides — cross the wadi inside it, or set the pipeline alight to shut its crossing",
  size: { w: 47, h: 42 },
  outline: polygon([[-24, -21], [7, -21], [9, -10], [23, -9], [23, 21], [-7, 21], [-9, 11], [-24, 10]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(WEST) }),
    rampOn(WEST[1], WEST[2], 0.3, 0.85, 5),
    rampOn(WEST[2], WEST[3], 0.2, 0.7, 5),
    plateau({ tier: 1, shape: polygon(EAST) }),
    rampOn(EAST[4], EAST[0], 0.15, 0.8, 5),
    rampOn(EAST[3], EAST[4], 0.2, 0.75, 5),
    surface({ kind: "sand", shape: polygon([[-24, -21], [7, -21], [8, -12], [-4, -4], [-24, -2]]) }),
    surface({ kind: "sand", shape: polygon([[9, 12], [23, 12], [23, 21], [-7, 21], [-6, 16]]) }),
    surface({ kind: "road", shape: polygon([[-2, -21], [2, -21], [3, 21], [-1, 21]]) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(6, 13, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(6, 13, 6, 190, 260) }),
    block({ material: "steel", height: "full", shape: box(-4, -2, 3, 2.2, 25) }),
    block({ material: "steel", height: "full", shape: box(1, -6.5, 3, 2.2, -5) }),
    block({ material: "steel", height: "full", shape: box(6, -4, 3, 2.2, -35) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-19, 6], [-16, 7.5], [-13, 7.5]]) }),
    block({ material: "rock", height: "full", shape: circle(15.8, 15.6, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(-18, -1, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(-2, 15.5, 1.4) }),
  ],
  props: [
    pipeline({ path: polyline([[-18, 2.5], [-10, 4], [0, 3.5], [8, 6.5]]), buried: [[15.5, 21]] }),
    barrel(-13, 5.6),
    barrel(4.5, 7.2),
    barrel(-6, -7),
  ],
  lamps: [[-15, -14], [17, 0], [-10, 7], [2, -12], [15, 18], [-20, -4], [4, 18], [-3, -19]],
  weather: sandstorm({ heading: [1, 0.45] }),
  markers: {
    start: [14.5, 18],
    beacon: [6, 13],
    gates: [gate("north", [-1, -19]), gate("east", [20.5, -3]), gate("west", [-21.5, 1])],
    perches: [[-14, -14], [18, 2]],
    supply: [[-3, 8]],
    objectives: [],
    convoy: [],
  },
});

export const DESERT_PROVING_STAGE = Object.freeze({
  id: "desert-proving",
  name: "沙丘试车场 · 守信标，猎中坦",
  arena: DESERT_PROVING,
  level: 3,
  par: 150,
  phases: [
    {
      objective: { kind: "defend" },
      cap: 2,
      beats: [
        { id: "scouts", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "hunter" }, { unit: "basic", role: "hunter" }] },
        { id: "column", gates: ["north", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault" }, { unit: "fast" }, { unit: "basic", role: "hunter", carrier: "repair" }] },
        { id: "push", gates: ["west", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault" }, { unit: "basic", role: "hunter" }, { unit: "fast" }] },
      ],
    },
    {
      objective: { kind: "hunt" },
      cap: 3,
      beats: [
        { id: "medium", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "power", role: "hunter", mark: true }] },
        { id: "screen", gates: ["north", "west"], trigger: { at: 20 }, units: [{ unit: "basic", role: "hunter" }, { unit: "fast" }] },
      ],
    },
  ],
});
