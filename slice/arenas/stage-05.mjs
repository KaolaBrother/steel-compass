import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  canopy,
  circle,
  fogBank,
  gate,
  objective,
  polygon,
  polyline,
  sluice,
  surface,
  tree,
  wall,
  water,
} from "../arena/spec.mjs";

const MOAT_OUT = [7, -6.5];
const MOAT_IN = [3, -3.2];
const WARD = [4, -4.5];

function at(centre, azimuth, radius) {
  const r = (azimuth * Math.PI) / 180;
  return [centre[0] + Math.cos(r) * radius, centre[1] + Math.sin(r) * radius];
}

function moatRadius(azimuth) {
  return 13.6 + 1.5 * Math.cos(((3 * azimuth + 30) * Math.PI) / 180);
}

function channel(cOut, cIn, rOut, rIn, o0, o1, i0, i1, step = 5) {
  const pts = [];
  for (let a = o0; a <= o1; a += step) pts.push(at(cOut, a, typeof rOut === "function" ? rOut(a) : rOut));
  for (let a = i1; a >= i0; a -= step) pts.push(at(cIn, a, rIn));
  return pts;
}

const GATE_FACING = [0.5, -0.87];

const BATTERY_W = objective("西炮台", [5.6, -10.3], { facing: GATE_FACING, sp: 12 });
const BATTERY_E = objective("东炮台", [8.6, -8.4], { facing: GATE_FACING, sp: 12 });
const KEEP = objective("主堡", [4, -3.8], { radius: 3.4, seconds: 46 });
const OUTER_WALL = objective("外墙", [8.5, 3], { seconds: 48 });

export const STAGE_05 = arena({
  level: 5,
  name: "河畔星堡 · Star Fort",
  biome: "river",
  look: "fort",
  landmark: "the sluice wheel that drains the star moat",
  tacticalIdea: "the causeway is the guns' field; drain the moat and go in under the walls",
  size: { w: 56, h: 46 },
  outline: polygon([[-36, -19], [-8, -25], [14, -26], [28, -11], [27, 9], [15, 22], [-12, 24], [-30, 18], [-36, 8]]),
  terrain: [
    water({ shape: polygon(channel(MOAT_OUT, MOAT_IN, moatRadius, 10.3, 322, 410, 322, 410)), depth: "deep", name: "moat-east" }),
    water({ shape: polygon(channel(MOAT_OUT, MOAT_IN, moatRadius, 10.3, 92, 278, 92, 282)), depth: "deep", name: "moat" }),
    water({ shape: polygon([[-34, -20], [-16, -21], [-12, -17], [-10, -14], [-13, -11], [-16, -8], [-21, -5], [-34, -3]]), depth: "deep", name: "pond" }),
    surface({ kind: "mud", shape: polygon(channel(MOAT_OUT, MOAT_IN, (a) => moatRadius(a) + 0.3, 10.0, 55, 425, 55, 425)) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(WARD[0], WARD[1], 8.3, -42, 24) }),
    wall({ material: "masonry", height: "full", path: arc(WARD[0], WARD[1], 8.3, 26, 50) }),
    wall({ material: "masonry", height: "full", path: arc(WARD[0], WARD[1], 8.3, 90, 148) }),
    wall({ material: "masonry", height: "full", path: arc(WARD[0], WARD[1], 8.3, 158, 252) }),
    wall({ material: "masonry", height: "full", path: arc(WARD[0], WARD[1], 8.3, 258, 280) }),
    block({ material: "rock", height: "full", shape: box(13.7, 0.2, 4.4, 2.8, 26) }),
    block({ material: "rock", height: "full", shape: box(0.3, 5.7, 4.4, 2.8, 110) }),
    block({ material: "rock", height: "full", shape: box(-5.6, 0.4, 4.4, 2.8, 153) }),
    block({ material: "rock", height: "full", shape: box(1.2, -14.9, 4.4, 2.8, 255) }),
    block({ material: "rock", height: "full", shape: box(8.5, -1.2, 2.2, 2.0, -20) }),
    block({ material: "rock", height: "full", shape: circle(-16, -6, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(-21, -4, 2.0) }),
    block({ material: "rock", height: "full", shape: circle(8, 13, 2.4) }),
    block({ material: "rock", height: "full", shape: circle(-9, 16, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(18, -12, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(-2.2, -7.2, 1.1) }),
    block({ material: "rock", height: "full", shape: polygon([[21, 6], [26, 5], [27, 11], [24, 15], [19, 13]]) }),
    block({ material: "rock", height: "full", shape: polygon([[-26, 6], [-19, 5], [-15, 9], [-18, 14], [-25, 14]]) }),
    block({ material: "timber", height: "full", shape: box(-13, 3, 3, 1.2, 20) }),
    block({ material: "timber", height: "full", shape: box(-5, 9, 2.6, 1.2, -35) }),
    wall({ material: "masonry", height: "full", path: polyline([[5.44, -12.68], [5.14, -13.27]]) }),
    wall({ material: "masonry", height: "full", path: polyline([[10.62, -9.6], [10.89, -9.82]]) }),
    wall({ material: "masonry", height: "full", path: polyline([[9.34, 1.86], [9.62, 4.69]]) }),
    wall({ material: "masonry", height: "full", path: polyline([[4.0, 3.8], [2.64, 7.09]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4, -15], [-1, -16], [2, -15.5]]) }),
    block({ material: "timber", height: "full", shape: box(-12, -3, 3.5, 1.5, 72) }),
    block({ material: "masonry", height: "full", shape: box(1, 12, 4, 1.6, 23) }),
    block({ material: "timber", height: "full", shape: box(-10, 9, 4, 1.6, -62) }),
  ],
  props: [
    sluice({ at: [20.5, -2.5], drains: ["moat", "moat-east"], gate: polyline([[12.9, -0.5], [19.6, -3.0]]) }),
    barrel(0, -3),
    barrel(2, -9.5),
    barrel(1.0, -14.5),
    tree({ at: [1, -19], falls: [[0.5, 0.85]], becomes: "wall" }),
    tree({ at: [12, 16], falls: [[-0.6, -0.8]], becomes: "low-cover" }),
    ammoDump(-1, -2, 30),
  ],
  cover: [canopy(circle(-16, -4, 3)), fogBank(polygon([[12, 8], [19, 7], [20, 13], [13, 14]]))],
  lamps: [[-2, -17], [12, -21], [19, -3], [12, 10], [-12, -4], [7, -6]],
  markers: {
    start: [15, -21],
    beacon: null,
    gates: [gate("west", [-24, 0]), gate("east", [24, 3]), gate("south", [2, 19])],
    perches: [[-14, -16]],
    supply: [[-8, -18], [5, -2]],
    objectives: [BATTERY_W, BATTERY_E, KEEP],
    convoy: [],
  },
});

export const STAGE_05_MEDALS = Object.freeze([
  Object.freeze({ id: "open-sluice", name: "扳闸", desc: "扳动水闸放干河水", check: Object.freeze({ event: Object.freeze({ type: "prop-triggered", kind: "sluice", state: "draining" }) }) }),
  Object.freeze({ id: "refilled", name: "回水", desc: "让回灌的河水淹毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "drown", faction: "enemy" }) }) }),
  Object.freeze({ id: "rear-post", name: "袭背", desc: "从背后击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "rear" }) }) }),
  Object.freeze({ id: "powder-keg", name: "殉爆", desc: "用连锁爆炸炸毁一辆坦克", hint: "炮台边上堆的东西，比你的炮更响", secret: true, check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
]);

export const STAGE_05_ENCOUNTER = Object.freeze({
  id: "stage-05",
  name: "河畔星堡 · 抽濠破垒",
  arena: STAGE_05,
  level: 5,
  par: 165,
  medals: STAGE_05_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "breach", points: [BATTERY_W, BATTERY_E] },
      cap: 5,
      beats: [
        { id: "watch", gates: ["west", "south"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "sally", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }, { unit: "fast", sp: 2 }] },
        { id: "battery-guard", gates: ["east", "south"], trigger: { left: 3 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "aegis", sp: 6 }, { unit: "mortar", sp: 4, carrier: "heavy-shell" }] },
        { id: "relief", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "sortie", gates: ["south", "east"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hold", zones: [KEEP, OUTER_WALL] },
      cap: 5,
      beats: [
        { id: "storm", gates: ["east", "west"], trigger: { at: 0 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "press", gates: ["south"], trigger: { left: 3 }, units: [{ unit: "sapper", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "press-b", gates: ["west"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2, carrier: "freeze" }, { unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "last", gates: ["south"], trigger: { left: 3 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "keep-guard", gates: ["west", "south"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "outer-guard", gates: ["east", "west"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "parapet", gates: ["south", "west"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "flank", gates: ["east", "south"], trigger: { left: 3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "wall-rush", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gate-rush", gates: ["south", "east"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
