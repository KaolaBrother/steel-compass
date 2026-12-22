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
  ramp,
  wall,
} from "../arena/spec.mjs";

const GATE = [-12, -20.5];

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

function gallery(a, b, from, to, depth, ramps, hoist, perch) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l = Math.hypot(ex, ey);
  const ux = ex / l;
  const uy = ey / l;
  const at = (s, d) => [Math.round((a[0] + ux * s - uy * d) * 100) / 100, Math.round((a[1] + uy * s + ux * d) * 100) / 100];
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
  west: gallery([-10, 16], [-22, 6], 2, 14.6, 7, [[0.1, 0.44], [0.6, 0.96]], 0.5, 0.35),
  east: gallery([17, -10], [25, 0], 0.5, 11.8, 6.5, [[0.04, 0.46], [0.54, 0.96]], 0.45, 0.25),
});
const WEST = GALLERIES.west;
const EAST = GALLERIES.east;

function onRing(r, degrees) {
  const a = (degrees * Math.PI) / 180;
  return [Math.round((GATE[0] + Math.cos(a) * r) * 100) / 100, Math.round((GATE[1] + Math.sin(a) * r) * 100) / 100];
}

export const COLONNADE = Object.freeze([10, 26.7, 43.3, 60, 76.7, 93.3, 110].map((a) => Object.freeze(onRing(16, a))));
export const PILLAR_RADIUS = 0.55;
export const WINCH_SP = 170;

export const WINCH_HOUSES = Object.freeze([
  Object.freeze({ name: "西绞盘房", at: Object.freeze([-17.5, -9.5]), facing: Object.freeze([1, 0.55]) }),
  Object.freeze({ name: "东绞盘房", at: Object.freeze([0.5, -14.5]), facing: Object.freeze([0.2, 1]) }),
]);

export const STAGE_07 = arena({
  level: 7,
  name: "钢铁城门 · Citadel Gate",
  biome: "citadel",
  look: "forecourt",
  landmark: "the curved colonnade of steel pillars before the citadel gate",
  tacticalIdea: "a winch house's front is a wall — go round it through the colonnade, and let a pillar take the missile meant for you",
  size: { w: 52, h: 48 },
  outline: polygon([[4, 23], [17, 23], [25, 14], [25, 0], [17, -10], [8, -18], [-4, -23], [-16, -22.5], [-24, -15], [-26, -4], [-22, 6], [-10, 16]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(WEST.shape) }),
    ...WEST.ramps,
    plateau({ tier: 1, shape: polygon(EAST.shape) }),
    ...EAST.ramps,
  ],
  solids: [
    ...COLONNADE.map(([x, y]) => block({ material: "steel", height: "full", shape: circle(x, y, PILLAR_RADIUS) })),
    wall({ material: "masonry", height: "full", path: arc(GATE[0], GATE[1], 24, 40, 62) }),
    wall({ material: "masonry", height: "full", path: arc(GATE[0], GATE[1], 21.5, 66, 82) }),
    wall({ material: "sandbag", height: "low", path: polyline([[2, 13], [5, 11], [8, 11]]) }),
    block({ material: "steel", height: "full", shape: box(3, 17, 3, 2.2, 35) }),
    block({ material: "steel", height: "full", shape: box(9.6, 1, 3.2, 2, -10) }),
    block({ material: "steel", height: "full", shape: box(13.8, 7.8, 3.2, 2.2, 10) }),
    block({ material: "steel", height: "full", shape: box(17.5, 12.5, 3, 2.2, -25) }),
    block({ material: "timber", height: "full", shape: box(14, 18, 3.5, 1.8, 36) }),
    block({ material: "timber", height: "full", shape: box(-4, 11, 3.6, 1.6, 31) }),
    block({ material: "masonry", height: "full", shape: box(7, -9, 4, 1.6, -20) }),
  ],
  props: [
    ammoDump(...WEST.hoist, 40),
    ammoDump(...EAST.hoist, -50),
  ],
  lamps: [[-16, -16], [-4, -15], [-14, -4], [2, -6], [-6, 6], [14, 6], [6, 16], [18, 16]],
  markers: {
    start: [10, 19],
    beacon: null,
    gates: [gate("north", GATE), gate("west-postern", [-24, -5]), gate("east-postern", [10.5, -12]), gate("sally", [22.4, 6])],
    perches: [WEST.perch, EAST.perch],
    supply: [[2, 4]],
    objectives: WINCH_HOUSES.map((w) => objective(w.name, w.at, { facing: w.facing, form: "winch" })),
    convoy: [],
  },
  boss: { gate: "north", floor: circle(-8, -13.5, 6.3) },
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
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "breach", points: WINCH_HOUSES.map((w) => ({ name: w.name, at: [...w.at], facing: [...w.facing], sp: WINCH_SP, form: "winch", armor: "heavy" })) },
      cap: 6,
      beats: [
        { id: "gate-guard", gates: ["north", "east-postern"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gallery-guns", gates: ["west-postern", "sally"], trigger: { at: 12 }, units: [{ unit: "rail", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "sortie", gates: ["north"], trigger: { at: 24 }, units: [{ unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
        { id: "mortar-line", gates: ["east-postern"], trigger: { at: 36 }, units: [{ unit: "mortar", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "relief", gates: ["north", "west-postern"], trigger: { at: 48 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "last-stand", gates: ["north", "sally", "east-postern"], trigger: { at: 60 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "postern", gates: ["west-postern", "east-postern"], trigger: { progress: 0.5 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "arcade", gates: ["north", "sally"], trigger: { at: 72 }, units: [{ unit: "mortar", sp: 4 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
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
