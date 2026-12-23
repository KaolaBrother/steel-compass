import {
  ammoDump,
  arc,
  arena,
  block,
  box,
  circle,
  gate,
  objective,
  plateau,
  polygon,
  polyline,
  wall,
} from "../arena/spec.mjs";
import { polar, rampOn, round } from "./shapes.mjs";

const GATE = [-14, -26];

function gallery(a, b, from, to, depth, ramps, hoist, perch) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l = Math.hypot(ex, ey);
  const ux = ex / l;
  const uy = ey / l;
  const at = (s, d) => [round(a[0] + ux * s - uy * d), round(a[1] + uy * s + ux * d)];
  const back = [at(from, -0.5), at(to, -0.5)];
  const front = [at(to, depth), at(from, depth)];
  return {
    shape: [back[0], back[1], front[0], front[1]],
    ramps: ramps.map(([t0, t1]) => rampOn(front[0], front[1], t0, t1, 4)),
    hoist: at(from + (to - from) * hoist, 1.2),
    perch: at(from + (to - from) * perch, depth / 2),
  };
}

export const GALLERIES = Object.freeze({
  west: gallery([-17, 24], [-34, 10], 2, 19, 7.5, [[0.06, 0.36], [0.64, 0.95]], 0.5, 0.35),
  east: gallery([25, -16], [38, 1], 2, 18, 7, [[0.05, 0.36], [0.64, 0.95]], 0.45, 0.25),
});
const WEST = GALLERIES.west;
const EAST = GALLERIES.east;

export const COLONNADE = Object.freeze([4, 20, 36, 52, 68, 84, 100, 116].map((a) => Object.freeze(polar(GATE, 20, a))));
export const PILLAR_RADIUS = 0.55;
export const WINCH_SP = 170;

export const WINCH_HOUSES = Object.freeze([
  Object.freeze({ name: "西绞盘房", at: Object.freeze([-22, -14]), facing: Object.freeze([1, 0.55]) }),
  Object.freeze({ name: "东绞盘房", at: Object.freeze([2, -18]), facing: Object.freeze([0.2, 1]) }),
]);

export const STAGE_07 = arena({
  level: 7,
  name: "钢铁城门 · Citadel Gate",
  biome: "citadel",
  look: "forecourt",
  landmark: "the curved colonnade of steel pillars before the citadel gate",
  tacticalIdea: "a winch house's front is a wall — go round it through the colonnade, and let a pillar take the missile meant for you",
  size: { w: 76, h: 66 },
  outline: polygon([[4, 33], [25, 33], [36, 22], [38, 1], [25, -16], [14, -28], [-4, -33], [-25, -33], [-36, -23], [-38, -5], [-34, 10], [-17, 24]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(WEST.shape) }),
    ...WEST.ramps,
    plateau({ tier: 1, shape: polygon(EAST.shape) }),
    ...EAST.ramps,
  ],
  solids: [
    ...COLONNADE.map(([x, y]) => block({ material: "steel", height: "full", shape: circle(x, y, PILLAR_RADIUS) })),
    wall({ material: "masonry", height: "full", path: arc(...GATE, 30, 38, 56) }),
    wall({ material: "masonry", height: "full", path: arc(...GATE, 27, 66, 80) }),
    wall({ material: "sandbag", height: "low", path: polyline([[1, 17], [4.5, 15], [8, 15]]) }),
    block({ material: "steel", height: "full", shape: box(-1, 21, 3.4, 2.2, 35) }),
    block({ material: "timber", height: "full", shape: box(-4, 18, 3.6, 1.6, -20) }),
    block({ material: "steel", height: "full", shape: box(20, 9, 3.6, 2.2, 10) }),
    block({ material: "timber", height: "full", shape: box(23, 12, 3.4, 1.8, -50) }),
    block({ material: "steel", height: "full", shape: box(26, 21, 3.4, 2.2, -25) }),
    block({ material: "timber", height: "full", shape: box(2.5, 28, 3.8, 1.8, 24) }),
    block({ material: "masonry", height: "full", shape: box(15, -11, 4, 1.7, -40) }),
    block({ material: "timber", height: "full", shape: box(-28.5, -1, 3.6, 1.8, 62) }),
  ],
  props: [ammoDump(...WEST.hoist, 40), ammoDump(...EAST.hoist, -50), ammoDump(-26, -19, 62), ammoDump(-3, -23.5, 10)],
  lamps: [[-19, -20], [-6, -19], [-18, -1], [4, -8], [-8, 8], [18, 4], [8, 20], [26, 26]],
  markers: {
    start: [9, 27.5],
    beacon: null,
    gates: [gate("north", GATE), gate("west-postern", [-31, -8]), gate("east-postern", [9, -24]), gate("sally", [31.8, 6.6])],
    perches: [WEST.perch, EAST.perch],
    supply: [[2, 8]],
    objectives: WINCH_HOUSES.map((w) => objective(w.name, w.at, { facing: w.facing, form: "winch" })),
    convoy: [],
  },
  boss: { gate: "north", floor: circle(-9.5, -16, 7) },
});

export const STAGE_07_MEDALS = Object.freeze([
  Object.freeze({ id: "unbroken", name: "无损", desc: "破袭阶段不损失一辆坦克", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "breach", status: "won" }) }), Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: 0 }) })]) }),
  Object.freeze({ id: "gallery-gun", name: "高台", desc: "从高台击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "high" }) }) }),
  Object.freeze({ id: "hoist-blast", name: "吊仓", desc: "用连锁爆炸摧毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
  Object.freeze({ id: "return-to-sender", name: "拒收", desc: "引一枚导弹撞上墙", hint: "跟着你飞的东西，不会绕墙", secret: true, check: Object.freeze({ event: Object.freeze({ type: "missile-wall-impact" }) }) }),
]);

export const STAGE_07_ENCOUNTER = Object.freeze({
  id: "stage-07",
  name: "钢铁城门 · 破绞盘 · 导弹元帅",
  arena: STAGE_07,
  level: 7,
  par: 175,
  medals: STAGE_07_MEDALS,
  aces: 0.12,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "breach", points: WINCH_HOUSES.map((w) => ({ name: w.name, at: [...w.at], facing: [...w.facing], sp: WINCH_SP, form: "winch", armor: "heavy" })) },
      cap: 6,
      beats: [
        { id: "gate-guard", gates: ["north", "east-postern"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gallery-guns", gates: ["west-postern", "sally"], trigger: { at: 12 }, units: [{ unit: "rail", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "sortie", gates: ["north"], trigger: { at: 24 }, units: [{ unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
        { id: "mortar-line", gates: ["east-postern"], trigger: { at: 36 }, units: [{ unit: "mortar", sp: 4 }, { unit: "drone-truck", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "relief", gates: ["north", "west-postern"], trigger: { at: 48 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "last-stand", gates: ["north", "sally", "east-postern"], trigger: { at: 60 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "postern", gates: ["west-postern", "east-postern"], trigger: { progress: 0.5 }, units: [{ unit: "copter", sp: 7 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "arcade", gates: ["north", "sally"], trigger: { at: 72 }, units: [{ unit: "drone-truck", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "crossing", gates: ["sally", "west-postern"], trigger: { at: 84 }, units: [{ unit: "rail", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gate-rush", gates: ["east-postern", "north"], trigger: { at: 96 }, units: [{ unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "reserve", gates: ["sally", "east-postern"], trigger: { at: 108 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "marshal" },
      beats: [],
    },
  ],
});
