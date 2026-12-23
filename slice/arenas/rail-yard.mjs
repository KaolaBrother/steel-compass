import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  circle,
  freight,
  gate,
  objective,
  plateau,
  polygon,
  polyline,
  surface,
  wall,
} from "../arena/spec.mjs";
import { lane, rampOn, round } from "./shapes.mjs";

const EDGE = 43;
const SLOPE = -0.12;
const TILT = (Math.atan(SLOPE) * 180) / Math.PI;

const rail = (y) => [[-EDGE, round(y - SLOPE * EDGE)], [EDGE, round(y + SLOPE * EDGE)]];
const back = (y) => [...rail(y)].reverse();
const line = (points) => polyline(points.map((p) => [...p]));
const wagon = (y, x, length, material = "steel") => block({ material, height: "full", shape: box(x, round(y + SLOPE * x), length, 2.2, TILT) });

export const TRACKS = Object.freeze({ south: 10.5, middle: -4, north: -13.5 });
export const SIDINGS = Object.freeze({ south: 5.4, middle: 1.2, north: -8.8 });

export const YARD_ROAD = Object.freeze([[34, -21], [16, -20.5], [-4, -18.5], [-13, -14], [-15.8, 5], [-17, 14], [-22, 20], [-38, 23.5]]);

export const WORKS = Object.freeze([
  Object.freeze({ name: "西装卸台", at: Object.freeze([-25, -24]), facing: Object.freeze([0.75, 0.66]) }),
  Object.freeze({ name: "东装卸台", at: Object.freeze([24, -26.5]), facing: Object.freeze([-0.6, 0.8]) }),
]);
export const WORKS_SP = 150;

const HUMP = { a: [15, 21.5], b: [-2, 19.5] };

export const RAIL_YARD = arena({
  level: 8,
  name: "编组站 · Rail Yard",
  biome: "citadel",
  look: "foundry",
  landmark: "the marshalling yard's parallel tracks under the control tower on the hump",
  tacticalIdea: "a goods train is a wall that comes and goes — hide behind it, or let it cut the column in two",
  size: { w: 86, h: 66 },
  outline: polygon([[-43, -22], [-36, -32], [-12, -33], [8, -31.5], [33, -33], [43, -24], [43, 21], [35, 31], [12, 33], [-18, 32], [-36, 30], [-43, 21]]),
  terrain: [
    ...YARD_ROAD.slice(1).map((p, k) => surface({ kind: "road", shape: lane(YARD_ROAD[k], p, 6) })),
    surface({ kind: "road", shape: lane([22, 26], [20, -19], 5) }),
    plateau({ tier: 1, shape: polygon([HUMP.a, HUMP.b, [-1.2, 26.2], [14.2, 28.2]]) }),
    rampOn([15, 21.5], [14.2, 28.2], 0.1, 0.9, 4.5),
    rampOn([-1.2, 26.2], [-2, 19.5], 0.1, 0.9, 4.5),
  ],
  solids: [
    wagon(SIDINGS.south, -34, 8),
    wagon(SIDINGS.south, -6, 7, "timber"),
    wagon(SIDINGS.south, 2, 7),
    wagon(SIDINGS.south, 35.5, 8, "timber"),
    wagon(SIDINGS.middle, -26, 8, "timber"),
    wagon(SIDINGS.middle, 7, 7),
    wagon(SIDINGS.middle, 25.5, 6),
    wagon(SIDINGS.north, -29, 7),
    wagon(SIDINGS.north, 2, 7, "timber"),
    wagon(SIDINGS.north, 33, 7),
    block({ material: "masonry", height: "full", shape: box(6.6, 24.6, 3.4, 3, -7) }),
    block({ material: "masonry", height: "full", shape: box(-33, -15, 5, 2.4, 24) }),
    block({ material: "steel", height: "full", shape: box(9, -25, 5, 2.4, -14) }),
    block({ material: "timber", height: "full", shape: box(-15, -25.5, 4, 2, 32) }),
    block({ material: "masonry", height: "full", shape: box(33, 18, 5, 2.4, 40) }),
    block({ material: "timber", height: "full", shape: box(-28, 28, 4, 2, -28) }),
    block({ material: "steel", height: "full", shape: circle(-8.4, 27.4, 1.2) }),
    wall({ material: "masonry", height: "full", path: arc(-25, -24, 7, 70, 118) }),
    wall({ material: "masonry", height: "full", path: arc(24, -26.5, 6.5, 150, 205) }),
    wall({ material: "sandbag", height: "low", path: line([[-10, 16.4], [-6.6, 15], [-3, 15.4]]) }),
    wall({ material: "sandbag", height: "low", path: line([[25, 13.4], [28.4, 11.8], [31.6, 12.2]]) }),
  ],
  props: [
    freight({ path: line(rail(TRACKS.south)), sidings: [line(rail(SIDINGS.south)), line(rail(SIDINGS.middle))], length: 34, speed: 6.5, period: 32, first: 16 }),
    freight({ path: line(back(TRACKS.middle)), length: 22, speed: 10, period: 23, first: 9 }),
    freight({ path: line(rail(TRACKS.north)), sidings: [line(rail(SIDINGS.north))], length: 30, speed: 7.5, period: 29, first: 22 }),
    ammoDump(-20.4, 4.8, TILT),
    ammoDump(14.6, -10.6, TILT),
    barrel(-36, 12.6),
    barrel(23.4, -1.6),
    barrel(24.2, -2.6),
    barrel(-8, -22.6),
  ],
  lamps: [[-19, -20], [4, -22], [-12.5, 8.8], [19, 4.8], [-24, 17.5], [10, 16], [30, 24], [-31, -3.1]],
  markers: {
    start: [20, 25],
    beacon: null,
    gates: [gate("west", [-37, -21]), gate("north", [-3, -27]), gate("east", [37, -21])],
    perches: [[2, 22.6]],
    supply: [[-9.5, 1.6]],
    objectives: WORKS.map((w) => objective(w.name, w.at, { facing: w.facing, form: "winch" })),
    convoy: YARD_ROAD.map((p) => [...p]),
  },
});

export const RAIL_YARD_MEDALS = Object.freeze([
  Object.freeze({ id: "cut-supply", name: "断粮", desc: "66 秒内截下整支车队，一辆不放走", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "intercept", status: "won", at: Object.freeze({ lte: 66 }) }) }), Object.freeze({ absent: Object.freeze({ type: "truck-escaped" }) })]) }),
  Object.freeze({ id: "wagon-blast", name: "车皮连爆", desc: "用弹药垛或油桶的爆炸摧毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
  Object.freeze({ id: "clean-works", name: "干净利落", desc: "破装卸台时不损失一辆坦克", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "breach", status: "won" }) }), Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: 1 }) })]) }),
  Object.freeze({ id: "goods-train", name: "车不等人", desc: "让火车撞毁一辆敌方坦克", hint: "有一种车从不刹车", secret: true, check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "crush", faction: "enemy" }) }) }),
]);

const basic = (extra = {}) => ({ unit: "basic", role: "assault", sp: 2, ...extra });
const hunter = (extra = {}) => ({ unit: "basic", role: "hunter", sp: 2, ...extra });
const fast = { unit: "fast", sp: 2 };
const ram = { unit: "ram", sp: 2 };
const mortar = { unit: "mortar", sp: 4 };
const rails = { unit: "rail", sp: 4 };
const aegis = { unit: "aegis", sp: 6 };
const mender = { unit: "mender", sp: 4 };

export const RAIL_YARD_ENCOUNTER = Object.freeze({
  id: "rail-yard",
  name: "编组站 · 截车队 · 破装卸台",
  arena: RAIL_YARD,
  level: 8,
  par: 185,
  medals: RAIL_YARD_MEDALS,
  aces: 0.12,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "intercept", path: YARD_ROAD.map((p) => [...p]), guard: [-8.5, 1.4], count: 7, limit: 2, first: 8, gap: 9 },
      cap: 4,
      beats: [
        { id: "yard-guard", gates: ["north", "west"], trigger: { at: 0 }, units: [basic(), hunter(), basic()] },
        { id: "outriders", gates: ["east"], trigger: { at: 12 }, units: [fast, basic(), fast] },
        { id: "column-guard", gates: ["north", "east"], trigger: { at: 24 }, units: [ram, basic({ carrier: "support-charge" }), hunter()] },
        { id: "rear-guard", gates: ["west", "north"], trigger: { at: 38 }, units: [mortar, basic(), fast] },
        { id: "flank-guard", gates: ["west", "east"], trigger: { at: 52 }, units: [basic({ carrier: "repair" }), fast, hunter()] },
      ],
    },
    {
      objective: { kind: "breach", points: WORKS.map((w) => ({ name: w.name, at: [...w.at], facing: [...w.facing], sp: WORKS_SP, form: "winch", armor: "heavy" })) },
      cap: 5,
      beats: [
        { id: "switchmen", gates: ["north"], trigger: { at: 0 }, units: [basic(), hunter(), basic()] },
        { id: "yard-guns", gates: ["west", "east"], trigger: { at: 10 }, units: [rails, basic({ carrier: "repair" }), aegis] },
        { id: "shunters", gates: ["east", "north"], trigger: { at: 24 }, units: [ram, fast, basic()] },
        { id: "west-works", gates: ["west"], trigger: { at: 38 }, units: [mortar, basic({ carrier: "shield" }), hunter()] },
        { id: "second-shift", gates: ["north", "west"], trigger: { progress: 0.5 }, units: [mender, { unit: "copter", sp: 8 }, basic({ carrier: "heavy-shell" })] },
        { id: "late-train", gates: ["east"], trigger: { at: 54 }, units: [fast, fast, hunter({ carrier: "repair" })] },
        { id: "night-crew", gates: ["north", "east"], trigger: { at: 70 }, units: [mortar, basic(), hunter()] },
        { id: "reserve", gates: ["west", "north"], trigger: { at: 86 }, units: [ram, basic(), fast] },
      ],
    },
  ],
});
