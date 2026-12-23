import { ammoDump, arc, arena, barrel, block, box, bridge, circle, gate, objective, plateau, polygon, polyline, surface, wall, water } from "../arena/spec.mjs";
import { lane, rampOn } from "./shapes.mjs";

const freeze = (path) => Object.freeze(path.map((p) => Object.freeze(p)));
const NORTH_BANK = freeze([[-44, 4.4], [-22, 2], [-8, -0.8], [10, -1.2], [23, 1.8], [32, 2.8], [44, 1.6]]);
const SOUTH_BANK = freeze([[-44, 9.4], [-22, 7.4], [-8, 7.8], [10, 7.6], [23, 6.8], [32, 7.8], [44, 6.8]]);
const reach = (from, to) => polygon([...NORTH_BANK.slice(from, to + 1).map((p) => [...p]), ...SOUTH_BANK.slice(from, to + 1).reverse().map((p) => [...p])]);

export const GREAT_BRIDGE = Object.freeze({ from: Object.freeze([1.4, -3.4]), to: Object.freeze([2.9, 10]), width: 7 });
export const COLUMN_ROAD = freeze([[-36, -16], [-26, -15], [-15, -12.4], [-5, -10.4], [1, -7.4], [1.6, -2], [2.8, 10], [3.4, 15], [1, 23], [-4, 30.4]]);
export const BRIDGEHEAD = Object.freeze({ name: "桥头堡", at: Object.freeze([2, -9.4]), radius: 4, seconds: 42 });
export const PLUNGER = Object.freeze({ name: "起爆器", at: Object.freeze([10.6, 16.8]), radius: 3, seconds: 8 });
const BLUFF = freeze([[-35, 15.4], [-22, 13.4], [-13.6, 15.6], [-15, 23], [-25, 26], [-36, 23.6]]);

export const REARGUARD = arena({
  level: 9,
  name: "断后 · Rearguard",
  biome: "siege",
  look: "siege",
  landmark: "the great stone bridge, mined from bank to bank",
  tacticalIdea: "cover the column over the great bridge, then wait at the plunger until the pursuit is on the span",
  size: { w: 84, h: 70 },
  outline: polygon([[-41, -21], [-30, -33], [4, -35], [30, -32], [41, -19], [41, 22], [31, 34], [-2, 35], [-32, 33], [-41, 24]]),
  terrain: [
    water({ shape: reach(0, 4), depth: "deep" }),
    water({ shape: reach(4, 5), depth: "ford" }),
    water({ shape: reach(5, 6), depth: "deep" }),
    plateau({ tier: 1, shape: polygon(BLUFF.map((p) => [...p])) }),
    rampOn(BLUFF[2], BLUFF[3], 0.12, 0.92, 5.4),
    rampOn(BLUFF[3], BLUFF[4], 0.06, 0.6, 4.8),
    surface({ kind: "road", shape: lane([-42, -16.6], [-26, -15], 6) }),
    surface({ kind: "road", shape: lane([-26, -15], [-5, -10.4], 6) }),
    surface({ kind: "road", shape: lane([-6, -10.8], [2, -5], 6) }),
    surface({ kind: "road", shape: lane([3, 11], [3.6, 17], 6) }),
    surface({ kind: "road", shape: lane([3.8, 16], [-5, 33], 6) }),
    surface({ kind: "road", shape: lane([4, -9], [22, -20], 5) }),
    surface({ kind: "road", shape: lane([27.4, -8], [27.8, 20], 5) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-19, -21, 4.4, 150, 290) }),
    wall({ material: "masonry", height: "full", path: arc(18, -11, 4.2, -40, 80) }),
    wall({ material: "masonry", height: "full", path: arc(23, 24.6, 4.6, 190, 300) }),
    wall({ material: "masonry", height: "full", path: polyline([[-29, -5.4], [-26, -6.8], [-22.8, -6.2]]) }),
    block({ material: "timber", height: "full", shape: box(-5, -22.6, 4.8, 2.2, -32) }),
    block({ material: "timber", height: "full", shape: box(30, -14.4, 4.6, 2.2, 62) }),
    block({ material: "steel", height: "full", shape: box(-14, -5.4, 4.6, 2.4, 16) }),
    block({ material: "steel", height: "full", shape: box(14, 28.4, 4.6, 2.4, -18) }),
    block({ material: "timber", height: "full", shape: box(29.6, 28, 4.4, 2.2, 66) }),
    block({ material: "rock", height: "full", shape: circle(20.4, 14.4, 1.7) }),
    block({ material: "rock", height: "full", shape: circle(36, -4.6, 1.8) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-6.4, -14.2], [-3.4, -16], [0.4, -16.4]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[7.4, -13.4], [9.8, -10.8], [10.2, -7.4]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[8, 13.4], [11.4, 13], [14.6, 14]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[23.4, 13], [25, 15.6]]) }),
  ],
  props: [
    bridge({ from: [...GREAT_BRIDGE.from], to: [...GREAT_BRIDGE.to], width: GREAT_BRIDGE.width, mined: true }),
    ammoDump(22.4, -3.8, -20),
    barrel(-15.6, -17),
    barrel(-14.6, -16),
    barrel(12.8, -19),
  ],
  lamps: [[-4, -6], [8, -5], [-2, 13.6], [6.6, 12.6], [-28, -11], [24, -9], [15, 19], [-10, 29]],
  markers: {
    start: [7, 24],
    beacon: null,
    gates: [gate("northwest", [-29, -26]), gate("north", [1, -29]), gate("northeast", [24.4, -26]), gate("east", [35.6, -11])],
    perches: [],
    supply: [[-3, 14.6]],
    objectives: [objective(BRIDGEHEAD.name, BRIDGEHEAD.at), objective(PLUNGER.name, PLUNGER.at, { form: "plunger" })],
    convoy: COLUMN_ROAD.map((p) => [...p]),
  },
});

export const REARGUARD_MEDALS = Object.freeze([
  Object.freeze({ id: "full-bridge", name: "满桥", desc: "炸桥时一次带走三辆以上敌军坦克", check: Object.freeze({ event: Object.freeze({ type: "bridge-blown", fallen: Object.freeze({ gte: 3 }) }) }) }),
  Object.freeze({
    id: "whole-column",
    name: "一车不少",
    desc: "后队的四辆卡车一辆都不丢",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "ally-destroyed", unit: "truck" }) }),
    ]),
  }),
  Object.freeze({
    id: "last-man",
    name: "最后过桥",
    desc: "全程最多损失一辆坦克",
    check: Object.freeze({ state: Object.freeze({ outcome: "level-complete", livesLost: Object.freeze({ lte: 1 }) }) }),
  }),
  Object.freeze({ id: "big-fish", name: "大鱼", desc: "炸桥时带走一辆重型坦克", hint: "追兵里有一辆走得最慢，等等它", secret: true, check: Object.freeze({ event: Object.freeze({ type: "bridge-blown", heavy: Object.freeze({ gte: 1 }) }) }) }),
]);

const truck = (at, speed, park) => Object.freeze({ unit: "truck", phase: 1, at, facing: [1, 0.1], sp: 6, speed, order: { kind: "march", lane: null, silent: true, reach: 1.6, path: [...COLUMN_ROAD.slice(1, 9).map((p) => [...p]), park] } });

export const REARGUARD_ENCOUNTER = Object.freeze({
  id: "rearguard",
  name: "断后 · 护送过桥，守桥头，炸桥",
  arena: REARGUARD,
  level: 9,
  par: 120,
  medals: REARGUARD_MEDALS,
  aces: 0.12,
  events: Object.freeze(["airdrop", "hauler", "raid"]),
  allies: Object.freeze([truck([-35, -15.4], 0.8, [-13, 30.6]), truck([-37.6, -18.6], 0.6, [-8.8, 30.8]), truck([-38, -13], 0.5, [-4.4, 31.2]), truck([-35, -20.8], 0.43, [0.2, 31.6])]),
  phases: [
    {
      objective: { kind: "escort", convoySp: 24, speed: 2.1 },
      cap: 4,
      beats: [
        { id: "road-block", gates: ["north", "northeast"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "chasers", gates: ["northwest", "north"], trigger: { at: 10 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "far-guns", gates: ["northeast", "east"], trigger: { progress: 0.35 }, units: [{ unit: "mortar", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "bridge-rush", gates: ["north", "northwest"], trigger: { progress: 0.6 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
      ],
    },
    {
      objective: { kind: "hold", zones: [{ name: BRIDGEHEAD.name, at: [...BRIDGEHEAD.at], radius: BRIDGEHEAD.radius, seconds: BRIDGEHEAD.seconds }] },
      cap: 5,
      beats: [
        { id: "first-wave", gates: ["north", "northeast"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "flank", gates: ["northwest", "north"], trigger: { at: 6 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "guns", gates: ["northeast", "east"], trigger: { at: 16 }, units: [{ unit: "drone-truck", sp: 6 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "second-line", gates: ["north", "northwest"], trigger: { progress: 0.45 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "third-line", gates: ["northeast", "north"], trigger: { progress: 0.7 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hold", zones: [{ name: PLUNGER.name, at: [...PLUNGER.at], radius: PLUNGER.radius, seconds: PLUNGER.seconds, blows: true }] },
      cap: 5,
      beats: [
        { id: "pursuit", gates: ["north"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "spearhead", gates: ["north"], trigger: { at: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "armor", role: "assault", sp: 8 }, { unit: "power", role: "assault", sp: 6 }] },
        { id: "tail", gates: ["north", "northeast"], trigger: { at: 14 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
      ],
    },
  ],
});
