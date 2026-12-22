import { arena, block, box, circle, gate, polygon, polyline, wall } from "../arena/spec.mjs";

export const MISSION_ARENA = arena({
  level: 1,
  name: "任务试验场 · Mission Yard",
  biome: "desert",
  landmark: "the broken wall across the yard",
  tacticalIdea: "one road crosses the yard; the camp lies behind the wall",
  size: { w: 76, h: 64 },
  outline: polygon([[-38, -32], [38, -32], [38, 32], [-38, 32]]),
  terrain: [],
  solids: [
    block({ material: "rock", height: "full", shape: circle(-20, 6, 2.2) }),
    block({ material: "rock", height: "full", shape: circle(16, 10, 2) }),
    block({ material: "masonry", height: "full", shape: box(-4, 2, 6, 2, 10) }),
    block({ material: "masonry", height: "full", shape: box(12, -2, 5, 2, -20) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-10, 14], [-5, 14.6]]) }),
  ],
  props: [],
  cover: [],
  lamps: [],
  markers: {
    start: [0, 25],
    beacon: null,
    gates: [gate("north-west", [-20, -24]), gate("north-east", [20, -24])],
    perches: [],
    supply: [[0, 18]],
    objectives: [],
    convoy: [],
  },
});

const GUARDS = [
  { id: "ring", gates: ["north-west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
  { id: "lead", gates: ["north-east"], trigger: { left: 1 }, units: [{ unit: "command" }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "power", role: "hunter", sp: 6 }] },
  { id: "carry", gates: ["north-west", "north-east"], trigger: { left: 1 }, units: [{ unit: "transport" }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
  { id: "tail", gates: ["north-east"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
  { id: "last", gates: ["north-west"], trigger: { left: 2 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
];

export const RESCUE_STAGE = Object.freeze({
  id: "rescue-trial",
  name: "救援试验场",
  arena: MISSION_ARENA,
  level: 2,
  par: 120,
  phases: [{ objective: { kind: "rescue", captives: [{ name: "麻雀", unit: "fast", at: [-12, -8] }] }, cap: 4, beats: GUARDS }],
});

export const INTERCEPT_STAGE = Object.freeze({
  id: "intercept-trial",
  name: "拦截试验场",
  arena: MISSION_ARENA,
  level: 2,
  par: 120,
  phases: [{ objective: { kind: "intercept", path: [[-33, -14], [-14, -13], [6, -12], [22, -13], [33.5, -14]], count: 6, limit: 2 }, cap: 4, beats: GUARDS }],
});
