import {
  arc,
  arena,
  barrel,
  block,
  box,
  circle,
  gate,
  objective,
  pipeline,
  plateau,
  polygon,
  polyline,
  ramp,
  sandstorm,
  surface,
  wall,
} from "../arena/spec.mjs";

const WEST = [[-25, -12], [-17, -20.8], [-15, -16], [-12, -9], [-13, 0], [-24, 3]];
const EAST = [[14.5, -9], [19, -14], [24, -12.5], [24, 1], [16, 2]];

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

export const BUNKER_SP = 18;

export const BUNKERS = Object.freeze([
  Object.freeze({ name: "西碉堡", at: Object.freeze([-6, -7]), facing: Object.freeze([-0.15, 1]) }),
  Object.freeze({ name: "中碉堡", at: Object.freeze([1.5, -9]), facing: Object.freeze([0, 1]) }),
  Object.freeze({ name: "东碉堡", at: Object.freeze([7.5, -7.8]), facing: Object.freeze([-0.1, 1]) }),
]);

export const STAGE_03 = arena({
  level: 3,
  name: "碉堡弧线 · Bunker Arc",
  biome: "desert",
  landmark: "the arc of steel bunkers across the pass between the two dunes",
  tacticalIdea: "a bunker's front is immune — skim a shell along the pass wall into its rear door, or cross the dune behind it",
  size: { w: 50, h: 46 },
  outline: polygon([[-25, -12], [-15, -23], [9, -23], [13, -20], [25, -20], [25, 6], [19, 23], [-13, 23], [-15, 21], [-25, 21]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(WEST) }),
    rampOn(WEST[4], WEST[5], 0.04, 0.44, 5),
    rampOn(WEST[4], WEST[5], 0.58, 0.96, 5),
    plateau({ tier: 1, shape: polygon(EAST) }),
    rampOn(EAST[4], EAST[0], 0.2, 0.74, 5),
    rampOn(EAST[3], EAST[4], 0.2, 0.7, 5),
    surface({ kind: "sand", shape: polygon([[-25, 7], [-13, 5], [-6, 12], [-4, 23], [-25, 20]]) }),
    surface({ kind: "sand", shape: polygon([[13, 7], [19, 13], [17, 23], [8, 23], [9, 12]]) }),
    surface({ kind: "road", shape: polygon([[-1, 23], [3, 23], [4, -2], [0, -2]]) }),
  ],
  solids: [
    wall({ material: "steel", height: "full", path: polyline([[-9.18, -12.32], [-7.62, -11.08]]) }),
    wall({ material: "steel", height: "full", path: polyline([[11.64, -11.74], [9.96, -10.66]]) }),
    wall({ material: "masonry", height: "full", path: arc(1, 6, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(1, 6, 5.5, 200, 255) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-17, 13], [-14, 15], [-11, 15]]) }),
    block({ material: "rock", height: "full", shape: circle(-4, -17, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(15.5, -19, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(-21, 14, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(7, 15.5, 1.3) }),
    block({ material: "steel", height: "full", shape: box(-6, 9.5, 3, 2.2, 20) }),
    block({ material: "rock", height: "full", shape: circle(-21, 0, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(-8, 17, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(17, 9, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(-1, -13, 1.2) }),
    block({ material: "rock", height: "full", shape: circle(-19.5, -7, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(12, 4.5, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(9.5, 20.5, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(-4, -19, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(-17.5, -11.5, 1.2) }),
    block({ material: "rock", height: "full", shape: circle(-3, 17, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(-6.5, 21, 1.3) }),
    block({ material: "steel", height: "full", shape: box(-7, 11, 2.6, 2, -25) }),
    block({ material: "rock", height: "full", shape: circle(3, 13, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(7.5, 7.5, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(3.5, -20.5, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(6.5, -21.8, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(-10, 19.5, 1.5) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4.9, -7.3], [-1.6, -8.4], [0.4, -8.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[2.6, -8.9], [4.6, -8.6], [6.4, -8.0]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4, -3.5], [-1.5, -2]]) }),
    block({ material: "masonry", height: "full", shape: box(-9, -1, 3.8, 1.4, 74) }),
    block({ material: "timber", height: "full", shape: box(5, -2, 3.6, 1.6, -18) }),
    block({ material: "timber", height: "full", shape: box(-14, 9, 3, 1.4, -23) }),
    block({ material: "masonry", height: "full", shape: box(12, 12, 3.5, 1.6, 44) }),
    block({ material: "timber", height: "full", shape: box(16, 12, 3, 1.5, 24) }),
  ],
  props: [
    pipeline({ path: polyline([[-15, -16.6], [-8, -15.5], [3, -15], [8, -16.5]]), buried: [[4.5, 10.5], [15.5, 20]] }),
    barrel(5.5, -12.5),
    barrel(-9, 13),
    barrel(15, 16.5),
  ],
  lamps: [[-6, -4], [8, -4], [1, 2], [-17, -6], [18, 0], [-3, 16], [10, 18], [1, -18]],
  weather: sandstorm({ heading: [1, 0.35], first: 4 }),
  markers: {
    start: [2, 19],
    beacon: [1, 6],
    gates: [gate("north", [-1, -21]), gate("northwest", [-12, -20.5]), gate("northeast", [20, -18])],
    perches: [[-17, -3], [21, -9]],
    supply: [[-6, 2]],
    objectives: BUNKERS.map((b) => objective(b.name, b.at, { facing: b.facing })),
    convoy: [],
  },
});

export const STAGE_03_MEDALS = Object.freeze([
  Object.freeze({ id: "rear-door", name: "破门", desc: "让跳弹从背面击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "shell", zone: "rear", bounced: true, sp: Object.freeze({ lte: 0 }) }) }) }),
  Object.freeze({ id: "under-the-shells", name: "避炮", desc: "通关且不被敌方炮击溅射到", check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "tank-hit", target: 0, cause: "splash", source: "enemy" }) })]) }),
  Object.freeze({ id: "fire-line", name: "火线", desc: "用输油管的大火烧毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "fire", faction: "enemy", sp: Object.freeze({ lte: 0 }) }) }) }),
  Object.freeze({ id: "borrowed-guns", name: "借刀", desc: "让敌方炮击炸毁一辆敌车", hint: "敌人的炮弹，也不认自己人", secret: true, check: Object.freeze({ event: Object.freeze({ type: "tank-hit", source: "field", faction: "enemy", sp: Object.freeze({ lte: 0 }) }) }) }),
]);

export const STAGE_03_ENCOUNTER = Object.freeze({
  id: "stage-03",
  name: "碉堡弧线 · 破碉堡，守山口",
  arena: STAGE_03,
  level: 3,
  par: 110,
  medals: STAGE_03_MEDALS,
  aces: 0.09,
  events: Object.freeze(["airdrop", "shelling", "bombers"]),
  phases: [
    {
      objective: { kind: "breach", points: BUNKERS.map((b) => ({ name: b.name, at: [...b.at], facing: [...b.facing], sp: BUNKER_SP })) },
      cap: 5,
      beats: [
        { id: "pickets", gates: ["north", "northeast"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "mortar-line", gates: ["northwest"], trigger: { at: 12 }, units: [{ unit: "mortar", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "counter", gates: ["north", "northeast"], trigger: { progress: 0.34 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "relief", gates: ["northwest", "north"], trigger: { progress: 0.67 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "defend" },
      cap: 5,
      beats: [
        { id: "first-wave", gates: ["north", "northwest"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "barrage", gates: ["northeast"], trigger: { at: 15 }, units: [{ unit: "aegis", sp: 6 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "flank", gates: ["northwest"], trigger: { at: 30 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "beacon-ward" }] },
        { id: "push", gates: ["north", "northeast"], trigger: { at: 45 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "last-push", gates: ["northwest", "north", "northeast"], trigger: { left: 3 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "sand-column", gates: ["northwest", "north"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "ridge-line", gates: ["northeast", "north"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "pass-guard", gates: ["northwest", "northeast"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "dune-rush", gates: ["north", "northwest"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "rear-guard", gates: ["northwest", "northeast", "north"], trigger: { left: 3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
