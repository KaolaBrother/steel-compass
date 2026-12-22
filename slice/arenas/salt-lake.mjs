import { ammoDump, arc, arena, barrel, block, box, circle, gate, plateau, polygon, polyline, sandstorm, surface, topple, wall, water } from "../arena/spec.mjs";
import { rampOn, road } from "./shapes.mjs";

const SHELF = [[14, 4], [28, 1.6], [33, 8], [29, 15], [16, 14]];
const CAUSEWAY = [[-43, -12], [-25, -10], [-7, -5], [11, -6], [27, -10.6], [43, -13]];

export const SALT_ROAD = Object.freeze([[-40.4, -11.7], [-25, -10], [-7, -5], [11, -6], [27, -10.6], [39.6, -12.6]].map(Object.freeze));
export const PUMP_RIG = Object.freeze({ at: Object.freeze([2.6, 1.6]), north: Object.freeze([0.08, -1]), east: Object.freeze([0.96, 0.28]) });

function ridge(x, y, length, angle) {
  return block({ material: "rock", height: "full", shape: box(x, y, length, 2.2, angle) });
}

export const SALT_LAKE = arena({
  level: 4,
  name: "白盐湖 · White Salt Lake",
  biome: "desert",
  look: "salt",
  landmark: "the derelict pump rig beside the causeway on a white, empty lake",
  tacticalIdea: "a column drives the causeway from edge to edge — choose where to cut it before a squall hides it",
  size: { w: 88, h: 70 },
  outline: polygon([[-44, -15], [-35, -29], [-12, -35], [16, -34], [36, -29], [44, -10], [43, 13], [33, 28], [9, 35], [-19, 34], [-37, 23], [-44, 6]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(SHELF) }),
    rampOn(SHELF[4], SHELF[0], 0.24, 0.78, 5),
    rampOn(SHELF[3], SHELF[4], 0.3, 0.72, 5),
    ...road(CAUSEWAY, 6).map((shape) => surface({ kind: "road", shape })),
    surface({ kind: "sand", shape: polygon([[-34, 8], [-19, 5], [-13, 14], [-19, 25], [-33, 20]]) }),
    surface({ kind: "sand", shape: polygon([[2, -31], [22, -31], [26, -21], [12, -16], [0, -21]]) }),
    water({ shape: polygon([[-23, -19], [-14, -17], [-8.6, -13], [-10, -10], [-16, -11.4], [-24.6, -14]]), depth: "ford", name: "north-brine" }),
    water({ shape: polygon([[-13, 0.4], [-6, -0.6], [-4, 4], [-9, 7], [-15, 4.6]]), depth: "ford", name: "south-brine" }),
    water({ shape: polygon([[31, -7], [38, -8], [40, -2], [35, 1], [30, -2]]), depth: "ford", name: "east-brine" }),
  ],
  solids: [
    ridge(-31, 2.6, 7, 24),
    ridge(-25.4, 5.4, 4.6, 12),
    ridge(-17.6, 10.6, 5.6, -34),
    ridge(-24.6, -22.6, 7.4, -22),
    ridge(-18.4, -26, 4.6, -40),
    ridge(-3.6, -21.6, 7, 16),
    ridge(2.6, -18.6, 4.4, 46),
    ridge(22.6, -21.4, 7.2, -30),
    ridge(27.4, -25.2, 4.4, -52),
    ridge(-1, 17.6, 5.2, 14),
    block({ material: "rock", height: "full", shape: circle(35.6, 19.4, 1.7) }),
    block({ material: "steel", height: "full", shape: box(-9.6, -13.6, 3.6, 2.2, 28) }),
    block({ material: "steel", height: "full", shape: box(18.6, -13.2, 3.6, 2.2, -36) }),
    block({ material: "timber", height: "full", shape: box(10.4, 19.6, 4, 2.2, -28) }),
    wall({ material: "masonry", height: "full", path: arc(5.4, 4.6, 4.4, 20, 120) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-13, -1.6], [-9.6, -0.8], [-6.4, -1.6]]) }),
  ],
  props: [
    topple({ form: "crane", at: [...PUMP_RIG.at], falls: [[...PUMP_RIG.north], [...PUMP_RIG.east]], becomes: "wall" }),
    ammoDump(22, -4.4, -18),
    barrel(-30.6, -5.8),
    barrel(-29.4, -5.2),
    barrel(12.4, -10.6),
  ],
  lamps: [[-5, -9.2], [16, -2.6], [-27, -14.4], [31, -7], [2, 10], [-20, 0], [23, 9], [0, -26]],
  weather: sandstorm({ heading: [1, 0.18], first: 13 }),
  markers: {
    start: [-6, 26],
    beacon: null,
    gates: [gate("northwest", [-34, -20]), gate("north", [-9, -28.6]), gate("northeast", [14, -26.6]), gate("east", [35.6, -20.4])],
    perches: [[25, 8]],
    supply: [[-7, 12]],
    objectives: [],
    convoy: [],
  },
});

export const SALT_LAKE_MEDALS = Object.freeze([
  Object.freeze({
    id: "dead-end",
    name: "此路不通",
    desc: "一辆卡车也没放过，截车时也没被击毁",
    check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "truck-escaped" }) }), Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: 0 }) })]),
  }),
  Object.freeze({ id: "rig-drop", name: "井架", desc: "用倒塌的井架砸毁一辆敌车", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({
    id: "no-farewell",
    name: "留步",
    desc: "不等敌方车长开溜就击毁他，自己也没被击毁",
    check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "target-escaping" }) }), Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: 1 }) })]),
  }),
  Object.freeze({ id: "roadside-crate", name: "路边货", desc: "用连锁爆炸炸毁一辆敌车", hint: "谁把弹药箱落在路边了？车队正好要从那儿过", secret: true, check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
]);

export const SALT_LAKE_ENCOUNTER = Object.freeze({
  id: "salt-lake",
  name: "白盐湖 · 截车队，追车长",
  arena: SALT_LAKE,
  level: 4,
  par: 130,
  medals: SALT_LAKE_MEDALS,
  aces: 0.09,
  events: Object.freeze(["airdrop", "shelling", "bombers"]),
  phases: [
    {
      objective: { kind: "intercept", path: SALT_ROAD.map((p) => [...p]), count: 11, limit: 2, first: 9, gap: 8.5, speed: 0.62, truckSp: 14 },
      cap: 4,
      beats: [
        { id: "outriders", gates: ["northwest", "north"], trigger: { at: 0 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "road-guard", gates: ["north", "northeast"], trigger: { at: 13 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "column-lead", gates: ["northeast", "east"], trigger: { at: 28 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "command", sp: 6 }, { unit: "fast", sp: 2, carrier: "support-charge" }] },
        { id: "dust-riders", gates: ["northwest", "north"], trigger: { at: 44 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "mine-hands", gates: ["north", "northeast"], trigger: { at: 58 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "tail-guard", gates: ["northwest", "northeast"], trigger: { at: 74 }, units: [{ unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", escape: { gate: "northwest", after: 20 } },
      cap: 5,
      beats: [
        { id: "commander", gates: ["northeast"], trigger: { at: 0 }, units: [{ unit: "armor", sp: 36, mark: true }, { unit: "command", sp: 6 }, { unit: "aegis", sp: 6 }] },
        { id: "ridge-guard", gates: ["north", "east"], trigger: { at: 11 }, units: [{ unit: "command", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gunners", gates: ["northwest", "north"], trigger: { at: 22 }, units: [{ unit: "mortar", sp: 4 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "last-riders", gates: ["northeast", "east"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "ram", sp: 2 }] },
      ],
    },
  ],
});
