import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  circle,
  gate,
  objective,
  plateau,
  polygon,
  polyline,
  ravine,
  surface,
  topple,
  wall,
} from "../arena/spec.mjs";
import { band, lane, polar, rampOn, round } from "./shapes.mjs";

export const CITY = Object.freeze([-6, -94]);
export const WALL = 90;
export const DITCH = Object.freeze({ inner: 96.6, outer: 100.2 });

const at = (r, a) => polar(CITY, r, a);
const facing = (a) => [round(Math.cos((a * Math.PI) / 180)), round(Math.sin((a * Math.PI) / 180))];
const rampart = (from, to) => [WALL - 0.62, WALL, WALL + 0.62].map((r) => wall({ material: "masonry", height: "full", path: arc(...CITY, r, from, to) }));
const keep = (a, width, depth) => block({ material: "masonry", height: "full", shape: box(...at(WALL, a), width, depth, a - 90) });
const ditch = (from, to) => ravine({ shape: band(CITY, DITCH.inner, DITCH.outer, from, to, 3) });

export const BREACHES = Object.freeze({
  west: Object.freeze(at(WALL, 98.8)),
  east: Object.freeze(at(WALL, 73.8)),
});

export const WALL_GUNS = Object.freeze([
  Object.freeze({ name: "西炮楼", at: Object.freeze(at(WALL, 94.9)), facing: Object.freeze(facing(101)) }),
  Object.freeze({ name: "东炮楼", at: Object.freeze(at(WALL, 69.8)), facing: Object.freeze(facing(76)) }),
]);
export const WALL_GUN_SP = 150;

export const YARD = Object.freeze([
  Object.freeze({ name: "内城弹药库", at: Object.freeze([-22, -21]), facing: Object.freeze([0.5, 0.87]) }),
  Object.freeze({ name: "守军大营", at: Object.freeze([10, -24]), facing: Object.freeze([-0.35, 0.94]) }),
]);
export const YARD_SP = 280;

export const SIEGE_TOWER = Object.freeze(at(103.2, 85));

const DECK = { a: at(80.5, 79), b: at(80.5, 87), c: at(WALL, 87), d: at(WALL, 79) };

export const OUTER_WALL = arena({
  level: 8,
  name: "外城墙 · Outer Wall",
  biome: "citadel",
  look: "forecourt",
  landmark: "the long curved city wall with its shut gatehouse, two breaches and the siege tower before the ditch",
  tacticalIdea: "each breach is held by one wall gun — silence it and the squads waiting at the ditch storm through with you",
  size: { w: 84, h: 66 },
  outline: polygon([[-42, -20], [-37, -31], [-18, -33], [10, -33], [37, -33], [42, -27], [42, 16], [36, 26], [10, 29], [-20, 29], [-36, 26], [-42, 14]]),
  terrain: [
    surface({ kind: "road", shape: lane([-24.4, 28], at(99, 102.4), 6) }),
    surface({ kind: "road", shape: lane(at(99, 102.4), BREACHES.west, 6) }),
    surface({ kind: "road", shape: lane(BREACHES.west, [-21, -17], 6) }),
    surface({ kind: "road", shape: lane([24.3, 27], at(99, 70.6), 6) }),
    surface({ kind: "road", shape: lane(at(99, 70.6), BREACHES.east, 6) }),
    surface({ kind: "road", shape: lane(BREACHES.east, [11, -20], 6) }),
    ditch(104, 118),
    ditch(72.2, 100.8),
    ditch(56, 69),
    plateau({ tier: 1, shape: polygon([DECK.a, DECK.b, DECK.c, DECK.d]) }),
    rampOn(DECK.a, DECK.d, 0.12, 0.88, 4.5),
    rampOn(DECK.c, DECK.b, 0.12, 0.88, 4.5),
  ],
  solids: [
    ...rampart(104, 116),
    ...rampart(92.1, 93.2),
    ...rampart(78.3, 87.9),
    ...rampart(54, 68),
    keep(90, 6, 4),
    keep(102.7, 3.6, 3.4),
    keep(77, 3.6, 3.4),
    block({ material: "timber", height: "full", shape: box(-28, 9.4, 5.6, 1.6, 10) }),
    block({ material: "timber", height: "full", shape: box(22, 8, 5.6, 1.6, -14) }),
    block({ material: "rock", height: "full", shape: circle(-12, 14, 1.6) }),
    block({ material: "masonry", height: "full", shape: box(11, 17, 4.6, 2.2, 32) }),
    block({ material: "steel", height: "full", shape: box(34, 14, 4.4, 2.2, -38) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-18, 21], [-14.6, 19.6], [-11, 20]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[0, 13.4], [3.4, 12.2], [6.8, 12.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[10, 24.6], [13.2, 23], [16.4, 23.4]]) }),
    wall({ material: "masonry", height: "full", path: arc(...WALL_GUNS[0].at, 7.6, 248, 306) }),
    block({ material: "timber", height: "full", shape: box(-31.5, -16.5, 4.4, 2, 52) }),
    block({ material: "steel", height: "full", shape: box(-5, -27, 4.6, 2.2, 18) }),
    wall({ material: "masonry", height: "full", path: arc(...WALL_GUNS[1].at, 7.6, 254, 312) }),
  ],
  props: [
    topple({ form: "tower", at: [...SIEGE_TOWER], falls: [facing(85).map((v) => -v), [0.95, 0.3]], becomes: "bridge" }),
    ammoDump(-15.4, -23.4, 28),
    ammoDump(16.6, -21.6, -20),
    ammoDump(-33, -9.6, 20),
    barrel(-27.6, -7.6),
    barrel(27.4, -12.6),
    barrel(28.6, -13.2),
    barrel(3, -19),
  ],
  lamps: [[-31.4, 12], [-14, 23.4], [6, 21], [29, 18], [-16, -10], [15, -14], [-28, -24], [3, -28]],
  markers: {
    start: [-4, 18.6],
    beacon: null,
    gates: [gate("northwest", [-32, -24.5]), gate("north", [2, -28.5]), gate("northeast", [32, -26])],
    perches: [at(84, 83)],
    supply: [[-13, -9]],
    objectives: [...WALL_GUNS, ...YARD].map((w) => objective(w.name, w.at, { facing: w.facing, form: "battery" })),
    convoy: [],
  },
});

export const OUTER_WALL_MEDALS = Object.freeze([
  Object.freeze({ id: "first-breach", name: "先登", desc: "45 秒内打掉两座炮楼", check: Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "breach", status: "won", at: Object.freeze({ lte: 45 }) }) }) }),
  Object.freeze({ id: "main-force", name: "护住主力", desc: "通关时没有损失一辆重炮友军", check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "ally-destroyed", unit: "power" }) })]) }),
  Object.freeze({ id: "third-road", name: "第三条路", desc: "推倒攻城塔，在壕沟上搭一座桥", check: Object.freeze({ event: Object.freeze({ type: "prop-settled", kind: "topple", dir: 0 }) }) }),
  Object.freeze({ id: "tower-fall", name: "泰山压顶", desc: "用倒下的攻城塔砸毁一辆坦克", hint: "攻城塔不只会架桥", secret: true, check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
]);

const basic = (extra = {}) => ({ unit: "basic", role: "assault", sp: 2, ...extra });
const hunter = (extra = {}) => ({ unit: "basic", role: "hunter", sp: 2, ...extra });
const power = { unit: "power", role: "hunter", sp: 6 };
const fast = { unit: "fast", sp: 2 };
const ram = { unit: "ram", sp: 2 };
const mortar = { unit: "mortar", sp: 4 };
const rails = { unit: "rail", sp: 4 };
const aegis = { unit: "aegis", sp: 6 };
const mender = { unit: "mender", sp: 4 };

const CAMPS = Object.freeze({
  west: Object.freeze({ name: "西豁口", gun: WALL_GUNS[0].name, from: Object.freeze([-25, 24]), wait: Object.freeze([-28, 13.4]) }),
  east: Object.freeze({ name: "东豁口", gun: WALL_GUNS[1].name, from: Object.freeze([25, 23]), wait: Object.freeze([23, 12.4]) }),
});
const SQUADS = Object.freeze([Object.freeze(["power", "basic", "basic"]), Object.freeze(["power", "fast", "basic"])]);

export const OUTER_WALL_ENCOUNTER = Object.freeze({
  id: "outer-wall",
  name: "外城墙 · 打炮楼 · 随大军破城",
  arena: OUTER_WALL,
  level: 8,
  par: 190,
  medals: OUTER_WALL_MEDALS,
  aces: 0.12,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "breach", points: WALL_GUNS.map((w) => ({ name: w.name, at: [...w.at], facing: [...w.facing], sp: WALL_GUN_SP, form: "battery", armor: "heavy", gun: "heavy" })) },
      waves: {
        first: 2,
        every: 16,
        cap: 6,
        sp: 8,
        squads: SQUADS,
        routes: [
          { ...CAMPS.west, path: [[...BREACHES.west], [24, -15]] },
          { ...CAMPS.east, path: [[...BREACHES.east], [-13, -10]] },
        ],
      },
      cap: 3,
      beats: [
        { id: "wall-guard", gates: ["northeast", "north"], trigger: { at: 0 }, units: [hunter(), hunter({ carrier: "repair" }), hunter()] },
        { id: "east-watch", gates: ["northeast"], trigger: { at: 21 }, units: [fast, hunter(), hunter()] },
        { id: "wall-sally", gates: ["north"], trigger: { at: 42 }, units: [power, hunter({ carrier: "support-charge" }), hunter()] },
        { id: "gap-fill", gates: ["northwest", "north"], trigger: { progress: 0.5 }, units: [ram, hunter(), hunter({ carrier: "repair" })] },
        { id: "west-watch", gates: ["northwest", "north"], trigger: { at: 63 }, units: [power, hunter({ carrier: "shield" }), fast] },
        { id: "gap-rams", gates: ["northeast", "northwest"], trigger: { at: 84 }, units: [ram, hunter(), hunter()] },
        { id: "gap-rush", gates: ["north"], trigger: { at: 104 }, units: [fast, fast, hunter()] },
        { id: "night-sally", gates: ["northeast", "northwest"], trigger: { at: 124 }, units: [ram, hunter(), hunter()] },
        { id: "long-watch", gates: ["northeast", "north"], trigger: { at: 144 }, units: [fast, hunter(), ram] },
        { id: "counter-blow", gates: ["northeast"], trigger: { at: 164 }, units: [fast, fast, { unit: "copter", sp: 8 }] },
        { id: "second-blow", gates: ["northeast", "north"], trigger: { at: 184 }, units: [hunter(), fast, hunter()] },
      ],
    },
    {
      objective: { kind: "breach", points: YARD.map((w) => ({ name: w.name, at: [...w.at], facing: [...w.facing], sp: YARD_SP, form: "winch", armor: "structure" })) },
      waves: {
        first: 4,
        every: 16,
        cap: 6,
        sp: 8,
        squads: SQUADS,
        routes: [
          { ...CAMPS.west, path: [[...BREACHES.west], [-19, -17], [4, -21]] },
          { ...CAMPS.east, path: [[...BREACHES.east], [10, -19], [-16, -19]] },
        ],
      },
      cap: 3,
      beats: [
        { id: "yard-guard", gates: ["north", "northeast"], trigger: { at: 0 }, units: [basic(), aegis, basic()] },
        { id: "yard-flank", gates: ["northeast"], trigger: { at: 18 }, units: [ram, hunter({ carrier: "repair" }), basic()] },
        { id: "yard-mortars", gates: ["north", "northeast"], trigger: { at: 36 }, units: [mortar, { unit: "drone-truck", sp: 6 }, hunter()] },
        { id: "relief", gates: ["northwest", "north"], trigger: { progress: 0.5 }, units: [mender, basic({ carrier: "heavy-shell" }), hunter()] },
        { id: "camp-guns", gates: ["northeast", "north"], trigger: { at: 56 }, units: [rails, basic(), fast] },
        { id: "last-watch", gates: ["northwest", "north"], trigger: { at: 75 }, units: [ram, hunter(), basic()] },
        { id: "reserve", gates: ["northeast", "northwest"], trigger: { at: 94 }, units: [{ unit: "copter", sp: 8 }, fast, hunter()] },
      ],
    },
  ],
});
