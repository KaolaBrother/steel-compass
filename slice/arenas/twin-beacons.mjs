import { ammoDump, arc, arena, barrel, block, box, circle, gate, objective, plateau, polygon, polyline, surface, wall } from "../arena/spec.mjs";
import { lane, rampOn } from "./shapes.mjs";

const freeze = (path) => Object.freeze(path.map((p) => Object.freeze(p)));

export const WEST_FIRE = Object.freeze([-20, 14.4]);
export const EAST_FIRE = Object.freeze([21, 12]);
const RIDGE = freeze([[-6.4, 0.4], [1.6, -2.6], [9, 0.6], [10.6, 8], [4.6, 14], [-4.4, 13.4], [-8.4, 7.4]]);
const GUN_SP = 100;

export const SIEGE_GUNS = Object.freeze([
  Object.freeze({ name: "西炮位", at: Object.freeze([-23, -17]), facing: Object.freeze([0.1, 0.99]) }),
  Object.freeze({ name: "中炮位", at: Object.freeze([4, -20.4]), facing: Object.freeze([-0.2, 0.98]) }),
  Object.freeze({ name: "东炮位", at: Object.freeze([24, -14.6]), facing: Object.freeze([-0.16, 0.99]) }),
]);

const hearth = ([x, y]) => [1.2, 2.3].map((r) => wall({ material: "masonry", height: "full", path: arc(x, y, r, 0, 360) }));

export const TWIN_BEACONS = arena({
  level: 10,
  name: "双烽火 · Twin Beacons",
  biome: "siege",
  look: "siege",
  landmark: "two beacon towers that see each other over the ridge between them",
  tacticalIdea: "the enemy leans on one beacon, then on the other; race him by the low road or over the ridge",
  size: { w: 88, h: 68 },
  outline: polygon([[-43, -12], [-33, -30], [-4, -33], [30, -31], [43, -14], [43, 16], [32, 30], [2, 33], [-31, 31], [-43, 18]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(RIDGE.map((p) => [...p])) }),
    rampOn(RIDGE[2], RIDGE[3], 0.1, 0.9, 5.4),
    rampOn(RIDGE[5], RIDGE[6], 0.06, 0.94, 5.4),
    surface({ kind: "road", shape: lane([-24, 22.6], [-6, 24.6], 6) }),
    surface({ kind: "road", shape: lane([-6.4, 24.6], [11, 23.6], 6) }),
    surface({ kind: "road", shape: lane([10.6, 23.6], [25, 19], 6) }),
    surface({ kind: "road", shape: lane([-27, 23], [-34, -6], 5) }),
    surface({ kind: "road", shape: lane([28, 19], [35, -8], 5) }),
    surface({ kind: "road", shape: lane([-22, -11.6], [3, -14], 5) }),
    surface({ kind: "road", shape: lane([3, -14], [23, -9.4], 5) }),
  ],
  solids: [
    ...hearth(WEST_FIRE),
    ...hearth(EAST_FIRE),
    wall({ material: "masonry", height: "full", path: arc(-20, 14.4, 8.6, 196, 246) }),
    wall({ material: "masonry", height: "full", path: arc(-20, 14.4, 8.6, 268, 310) }),
    wall({ material: "masonry", height: "full", path: arc(21, 12, 8.4, 232, 274) }),
    wall({ material: "masonry", height: "full", path: arc(21, 12, 8.4, 304, 350) }),
    wall({ material: "sandbag", height: "low", path: arc(-23, -17, 5, 40, 130) }),
    wall({ material: "sandbag", height: "low", path: arc(4, -20.4, 5, 50, 140) }),
    wall({ material: "sandbag", height: "low", path: arc(24, -14.6, 5, 46, 136) }),
    block({ material: "masonry", height: "full", shape: box(-12, -7, 4.8, 2.4, 28) }),
    block({ material: "timber", height: "full", shape: box(-34, 2.4, 4.6, 2.2, 74) }),
    block({ material: "steel", height: "full", shape: box(14.4, -8.4, 4.8, 2.4, -24) }),
    block({ material: "timber", height: "full", shape: box(36.4, 6, 4.6, 2.2, 66) }),
    block({ material: "timber", height: "full", shape: box(-9.4, -23, 4.6, 2.2, -18) }),
    block({ material: "masonry", height: "full", shape: box(15.8, -24.6, 4.6, 2.2, 32) }),
    block({ material: "steel", height: "full", shape: box(-2.6, 19.2, 4.6, 2.2, 8) }),
    block({ material: "rock", height: "full", shape: circle(0.6, 5.4, 1.6) }),
    block({ material: "rock", height: "full", shape: circle(-25.4, -3.4, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(27.6, -3, 1.7) }),
  ],
  props: [
    ammoDump(8.8, -24, 24),
    ammoDump(-28.4, -20.6, -16),
    barrel(28.6, -18.4),
    barrel(-8.6, -8.4),
    barrel(12, 27),
  ],
  lamps: [[-20, 10], [21, 7.6], [-14, 21], [14, 20], [1, 16.6], [-12, -12], [13, -13], [2, 28]],
  markers: {
    start: [2, 22],
    beacon: [...WEST_FIRE],
    secondBeacon: [...EAST_FIRE],
    gates: [gate("west", [-37, -13]), gate("northwest", [-14, -27.4]), gate("northeast", [21, -26]), gate("east", [37.4, -14.6])],
    perches: [],
    supply: [[0, 27.4]],
    objectives: SIEGE_GUNS.map((g) => objective(g.name, g.at, { facing: g.facing, form: "battery" })),
    convoy: [],
  },
});

export const TWIN_BEACONS_MEDALS = Object.freeze([
  Object.freeze({
    id: "both-bright",
    name: "双火通明",
    desc: "守完两座烽火，不损失一辆坦克",
    check: Object.freeze([
      Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "defend", status: "won" }) }),
      Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: 0 }) }),
    ]),
  }),
  Object.freeze({ id: "ridge-shot", name: "山脊", desc: "从两座烽火之间的山脊上击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "high" }) }) }),
  Object.freeze({ id: "silent-guns", name: "炮声停了", desc: "两分钟内拔掉全部炮位", check: Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "breach", status: "won", at: Object.freeze({ lte: 120 }) }) }) }),
  Object.freeze({ id: "their-powder", name: "以火还火", desc: "引爆炮位旁的弹药堆", hint: "敌人的炮弹，就堆在炮位后面", secret: true, check: Object.freeze({ event: Object.freeze({ type: "prop-triggered", kind: "ammo-dump", blast: Object.freeze({ gt: 0 }) }) }) }),
]);

export const TWIN_BEACONS_ENCOUNTER = Object.freeze({
  id: "twin-beacons",
  name: "双烽火 · 两火都不能灭，拔掉炮位",
  arena: TWIN_BEACONS,
  level: 10,
  par: 130,
  medals: TWIN_BEACONS_MEDALS,
  aces: 0.13,
  events: Object.freeze(["airdrop", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "defend", names: ["西烽火", "东烽火"] },
      cap: 5,
      beats: [
        { id: "west-probe", focus: 0, gates: ["west", "northwest"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "west-sappers", focus: 0, gates: ["northwest", "west"], trigger: { at: 10 }, units: [{ unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "east-turn", focus: 1, gates: ["northeast", "east"], trigger: { at: 26 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "east-guns", focus: 1, gates: ["east", "northeast"], trigger: { at: 36 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "west-again", focus: 0, gates: ["west", "northwest"], trigger: { at: 54 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "sapper", sp: 4 }, { unit: "fast", sp: 2 }] },
        { id: "west-hammer", focus: 0, gates: ["northwest", "west"], trigger: { at: 64 }, units: [{ unit: "aegis", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }, { unit: "ram", sp: 2 }] },
        { id: "east-last", focus: 1, gates: ["northeast", "east"], trigger: { at: 82 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "east-rams", focus: 1, gates: ["east", "northeast"], trigger: { at: 92 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "breach", points: SIEGE_GUNS.map((g) => ({ name: g.name, at: [...g.at], facing: [...g.facing], sp: GUN_SP, form: "battery", armor: "heavy" })) },
      cap: 5,
      beats: [
        { id: "gun-crews", gates: ["west", "northeast"], trigger: { at: 0 }, units: [{ unit: "power", role: "hunter", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "crossing", gates: ["east", "northwest"], trigger: { at: 16 }, units: [{ unit: "rail", sp: 4 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "gun-relief", gates: ["northwest", "northeast"], trigger: { progress: 0.34 }, units: [{ unit: "aegis", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "last-crew", gates: ["west", "east"], trigger: { progress: 0.67 }, units: [{ unit: "power", role: "hunter", sp: 4 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
