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
  sandstorm,
  surface,
  wall,
} from "../arena/spec.mjs";
import { rampOn } from "./shapes.mjs";

const WEST = [[-37, -12], [-29, -24], [-24, -19], [-19, -9], [-20, 3], [-37, 6]];
const EAST = [[21, -10], [27, -18], [37, -14], [37, 4], [23, 5]];

export const BUNKER_SP = 18;

export const BUNKERS = Object.freeze([
  Object.freeze({ name: "西碉堡", at: Object.freeze([-9, -9]), facing: Object.freeze([-0.15, 1]) }),
  Object.freeze({ name: "中碉堡", at: Object.freeze([1, -12]), facing: Object.freeze([0, 1]) }),
  Object.freeze({ name: "东碉堡", at: Object.freeze([11, -10]), facing: Object.freeze([-0.1, 1]) }),
]);

function rearPlate([x, y], a, b) {
  return wall({ material: "steel", height: "full", path: polyline([[x + a[0], y + a[1]], [x + b[0], y + b[1]]]) });
}

export const STAGE_03 = arena({
  level: 3,
  name: "碉堡弧线 · Bunker Arc",
  biome: "desert",
  landmark: "the arc of steel bunkers across the pass between the two dunes",
  tacticalIdea: "a bunker's front is immune — skim a shell along the pass wall into its rear door, or cross the dune behind it",
  size: { w: 76, h: 64 },
  outline: polygon([[-37, -14], [-26, -30], [12, -32], [20, -28], [37, -27], [38, 8], [29, 29], [-16, 31], [-22, 27], [-37, 25]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(WEST) }),
    rampOn(WEST[4], WEST[5], 0.06, 0.42, 5),
    rampOn(WEST[3], WEST[4], 0.22, 0.78, 5),
    plateau({ tier: 1, shape: polygon(EAST) }),
    rampOn(EAST[4], EAST[0], 0.24, 0.72, 5),
    rampOn(EAST[3], EAST[4], 0.3, 0.72, 5),
    surface({ kind: "sand", shape: polygon([[-37, 12], [-20, 9], [-10, 17], [-8, 31], [-37, 26]]) }),
    surface({ kind: "sand", shape: polygon([[20, 12], [30, 17], [27, 30], [12, 30], [14, 17]]) }),
    surface({ kind: "road", shape: polygon([[-1, 31], [4, 31], [5, -3], [0, -3]]) }),
  ],
  solids: [
    rearPlate(BUNKERS[0].at, [-3.18, -5.32], [-1.62, -4.08]),
    rearPlate(BUNKERS[2].at, [4.14, -3.94], [2.46, -2.86]),
    wall({ material: "masonry", height: "full", path: arc(1, 11, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(1, 11, 8, 200, 242) }),
    wall({ material: "sandbag", height: "low", path: polyline([[4, 4], [7.5, 5], [9.5, 8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-7, -9.6], [-3.4, -11.2]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[5.2, -11.4], [9, -10.4]]) }),
    block({ material: "rock", height: "full", shape: circle(-6, -22, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(-8.6, -20.4, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(12, -22, 1.7) }),
    block({ material: "rock", height: "full", shape: circle(-30, -6, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(30, -4, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(-28, 14, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(-25.4, 16, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(24, 21, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(26.6, 19, 1.3) }),
    block({ material: "steel", height: "full", shape: box(-13, 8, 3.4, 2.2, 20) }),
    block({ material: "timber", height: "full", shape: box(-15.5, 11, 3, 1.6, -40) }),
    block({ material: "masonry", height: "full", shape: box(15, 8.5, 3.6, 1.8, 44) }),
    block({ material: "timber", height: "full", shape: box(18.5, 11, 3, 1.6, -15) }),
    block({ material: "timber", height: "full", shape: box(-9, 24, 3.6, 1.8, 18) }),
    block({ material: "masonry", height: "full", shape: box(-14, -2.5, 3.8, 1.5, 74) }),
  ],
  props: [
    pipeline({ path: polyline([[-19, -18.5], [-9, -17], [4, -17], [13, -18.6]]), buried: [[4.5, 11], [19, 24]] }),
    barrel(6, -15),
    barrel(-12, 14),
    barrel(20, 16),
  ],
  lamps: [[-9, -5], [11, -6], [1, 3], [-26, -4], [28, 0], [-6, 21], [14, 22], [1, -23]],
  weather: sandstorm({ heading: [1, 0.35], first: 4 }),
  markers: {
    start: [3, 23],
    beacon: [1, 11],
    gates: [gate("north", [2, -25.5]), gate("northwest", [-19, -24.5]), gate("northeast", [28, -22.5])],
    perches: [[-26, -4], [29, -8]],
    supply: [[-6, 4]],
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
