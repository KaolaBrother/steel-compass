import { ammoDump, arc, arena, awning, barrel, block, box, gate, plateau, polygon, polyline, surface, topple, wall } from "../arena/spec.mjs";
import { lane, rampOn } from "./shapes.mjs";

export const STREETS = Object.freeze({
  west: Object.freeze([[-25, 25], [-27, 13], [-24, 1], [-27, -12], [-26.6, -23]]),
  avenue: Object.freeze([[0, 24], [-1, 13], [-1, 2.6], [1, -12], [2, -23]]),
  east: Object.freeze([[26, 24], [24, 12], [28, -1], [25, -13], [27, -24]]),
});
export const OUTPOSTS = Object.freeze({ west: Object.freeze([-24, 1]), avenue: Object.freeze([-1, 2.6]), east: Object.freeze([28, -1]) });
export const FOE_BARRACKS_SP = 180;
export const FOE_HQ_SP = 300;
export const FOE_CAMPS = Object.freeze(["敌西兵营", "敌大道兵营", "敌东兵营"]);
export const GANTRY = Object.freeze([7.6, -0.8]);

const DOCK = { a: [11, -4.6], b: [19.4, -3.8], c: [18.8, 5], d: [10.4, 4.2] };
const road = (path, width) => path.slice(1).map((p, k) => surface({ kind: "road", shape: lane(path[k], p, width) }));

export const ARSENAL_AVENUE = arena({
  level: 8,
  name: "兵工厂大道 · Arsenal Avenue",
  biome: "citadel",
  look: "forecourt",
  landmark: "the gantry crane over the middle outpost, with the workshops on both sides of the avenue",
  tacticalIdea: "three roads, one crane — bring it down on the column that comes for the middle outpost, then help the street where the camp is weakest",
  size: { w: 78, h: 72 },
  outline: polygon([[-38, -22], [-31, -34], [-8, -36], [14, -36], [32, -34], [39, -21], [39, 18], [33, 32], [12, 36], [-14, 36], [-32, 33], [-39, 20]]),
  terrain: [
    ...road(STREETS.west, 6.5),
    ...road(STREETS.avenue, 9),
    ...road(STREETS.east, 6.5),
    surface({ kind: "road", shape: lane([-24, 11.4], [-3, 10.6], 5) }),
    surface({ kind: "road", shape: lane([2, 11], [23, 11.8], 5) }),
    surface({ kind: "road", shape: lane([-24, -9.4], [-2, -8.8], 5) }),
    surface({ kind: "road", shape: lane([3, -10], [23, -10.8], 5) }),
    plateau({ tier: 1, shape: polygon([DOCK.a, DOCK.b, DOCK.c, DOCK.d]) }),
    rampOn(DOCK.a, DOCK.b, 0.2, 0.75, 4),
    rampOn(DOCK.c, DOCK.d, 0.25, 0.8, 4),
  ],
  solids: [
    block({ material: "masonry", height: "full", shape: box(-13.4, 19.4, 9, 6, 5) }),
    block({ material: "masonry", height: "full", shape: box(-13, 1.4, 7.4, 8, -4) }),
    block({ material: "masonry", height: "full", shape: box(-15, -19.6, 9, 6.4, 6) }),
    block({ material: "masonry", height: "full", shape: box(14.4, 20.6, 8, 6, -6) }),
    block({ material: "masonry", height: "full", shape: box(16.4, -20.4, 8.6, 6.4, -7) }),
    block({ material: "steel", height: "full", shape: box(-34, 6, 4, 2.2, 78) }),
    block({ material: "timber", height: "full", shape: box(-33.4, -8, 4, 2, 64) }),
    block({ material: "timber", height: "full", shape: box(33.8, 9, 4, 2, 70) }),
    block({ material: "steel", height: "full", shape: box(33.6, -8, 4, 2.2, -72) }),
    block({ material: "timber", height: "full", shape: box(-16.6, 27.6, 3.6, 2, 30) }),
    block({ material: "timber", height: "full", shape: box(18.6, -30, 3.6, 2, 24) }),
    wall({ material: "masonry", height: "full", path: arc(-11.4, -31.4, 6.4, 22, 142) }),
    wall({ material: "masonry", height: "full", path: arc(9, 32, 6.4, 196, 258) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-5.6, 7.4], [-2, 8.4], [1.6, 7.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-27.6, 7], [-24.4, 7.8], [-21.4, 7]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[24.6, 5.2], [28, 5.8], [31.2, 4.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-27.4, -6], [-24, -6.6], [-20.8, -5.6]]) }),
  ],
  props: [
    topple({ form: "crane", at: [...GANTRY], falls: [[-1, -0.06], [-0.25, -0.97]], becomes: "wall", arm: [-6.6, 2.6] }),
    ammoDump(-18.6, -12.6, 20),
    ammoDump(20.4, 14.6, -30),
    barrel(6.4, -8.4),
    barrel(7.4, -9),
    barrel(-34, -11.4),
    barrel(33.4, -13.6),
  ],
  cover: [awning(box(-19.4, 13.8, 3.4, 2, 10)), awning(box(8.4, 13.6, 3.4, 2, -8)), awning(box(-8, -12.4, 3.4, 2, 6))],
  lamps: [[-20, 7], [-6, 13.6], [6, 16], [20.6, 7], [-20.6, -14.4], [6, -20.6], [21.4, -14], [-7, -26]],
  markers: {
    start: [2, 21],
    beacon: null,
    gates: [gate("hall-west", [-6, -17]), gate("hall-east", [8, -16]), gate("yard-west", [-33, -17]), gate("yard-east", [32.5, -19])],
    perches: [[15, 0.4]],
    supply: [[-7, 14]],
    objectives: [],
    convoy: [],
  },
});

export const ARSENAL_AVENUE_MEDALS = Object.freeze([
  Object.freeze({ id: "crane-down", name: "吊机落地", desc: "推倒吊机，砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({ id: "three-camps", name: "寸步不退", desc: "通关时我方三座兵营都还在", check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "base-destroyed", form: "barracks", side: "own" }) })]) }),
  Object.freeze({ id: "clean-sweep", name: "一个不留", desc: "攻下总部前，把敌军三座兵营全拆掉", check: Object.freeze(FOE_CAMPS.map((name) => Object.freeze({ event: Object.freeze({ type: "base-destroyed", side: "foe", name }) }))) }),
  Object.freeze({ id: "powder-street", name: "一点就着", desc: "用连锁爆炸炸毁一辆坦克", hint: "兵工厂的街上，桶和箱子都不是摆设", secret: true, check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
]);

const basic = (extra = {}) => ({ unit: "basic", role: "assault", sp: 2, ...extra });
const hunter = (extra = {}) => ({ unit: "basic", role: "hunter", sp: 2, ...extra });
const fast = { unit: "fast", sp: 2 };
const heavy = (extra = {}) => ({ unit: "armor", sp: 8, ...extra });

export const ARSENAL_AVENUE_ENCOUNTER = Object.freeze({
  id: "arsenal-avenue",
  name: "兵工厂大道 · 三路推进，拆兵营",
  arena: ARSENAL_AVENUE,
  level: 8,
  par: 240,
  medals: ARSENAL_AVENUE_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "bombers", "raid"]),
  phases: [
    {
      objective: {
        kind: "push",
        lanes: [
          { name: "西街", path: STREETS.west.map((p) => [...p]), outpost: [...OUTPOSTS.west] },
          { name: "大道", path: STREETS.avenue.map((p) => [...p]), outpost: [...OUTPOSTS.avenue] },
          { name: "东街", path: STREETS.east.map((p) => [...p]), outpost: [...OUTPOSTS.east] },
        ],
        own: { hq: { name: "我方指挥部", at: [9.6, 31] }, barracks: [{ name: "西街兵营", at: [-25, 29.4] }, { name: "大道兵营", at: [-2, 30] }, { name: "东街兵营", at: [26, 28.4] }] },
        foe: {
          hq: { name: "兵工厂总部", at: [-11.4, -31.4], sp: FOE_HQ_SP },
          barracks: [{ name: FOE_CAMPS[0], at: [-28, -27.6], sp: FOE_BARRACKS_SP }, { name: FOE_CAMPS[1], at: [5.6, -28.4], sp: FOE_BARRACKS_SP }, { name: FOE_CAMPS[2], at: [26.6, -28.6], sp: FOE_BARRACKS_SP }],
        },
        squads: [["basic", "basic"], ["basic", "basic"], ["basic", "power"], ["power", "power"], ["power", "armor"]],
      },
      cap: 3,
      keepTime: true,
      beats: [
        { id: "patrol", gates: ["yard-east", "yard-west"], trigger: { at: 24 }, units: [basic(), basic(), basic({ carrier: "repair" })] },
        { id: "first-heavy", gates: ["hall-west"], trigger: { at: 58 }, units: [heavy(), basic({ carrier: "support-charge" })] },
        { id: "side-street", gates: ["yard-west", "yard-east"], trigger: { at: 92 }, units: [fast, basic(), hunter({ carrier: "repair" })] },
        { id: "second-heavy", gates: ["hall-east"], trigger: { at: 126 }, units: [heavy(), basic({ carrier: "shield" })] },
        { id: "back-yard", gates: ["yard-east", "yard-west"], trigger: { at: 160 }, units: [{ unit: "mender", sp: 4 }, basic({ carrier: "repair" }), { unit: "copter", sp: 8 }] },
        { id: "third-heavy", gates: ["hall-west", "hall-east"], trigger: { at: 194 }, units: [heavy(), hunter()] },
        { id: "last-shift", gates: ["yard-west", "yard-east"], trigger: { at: 228 }, units: [basic(), fast, hunter({ carrier: "repair" })] },
        { id: "last-heavy", gates: ["hall-east", "hall-west"], trigger: { at: 262 }, units: [heavy(), heavy()] },
      ],
    },
  ],
});
