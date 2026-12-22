import { arc, arena, awning, barrel, block, box, circle, gate, plateau, polygon, polyline, surface, tower, wall } from "../arena/spec.mjs";
import { lane, rampOn } from "./shapes.mjs";

const MESA = [[-11, -12], [-4, -16], [5, -14.6], [9.6, -5], [8.4, 8], [3, 15.4], [-6, 14.6], [-12, 4]];
const WEST_LANE = [[-22, 26], [-22.6, 12], [-22, 0], [-22.8, -13], [-21, -26]];
const EAST_LANE = [[21.6, 26], [28.4, 17], [23.6, 8], [19, 0.2], [21.4, -9.4], [28.4, -16.6], [18.6, -26]];

export const WEST_POST = Object.freeze([-22, 0]);
export const ARCH_POST = Object.freeze([19, 0.2]);

export const TWIN_GORGE = arena({
  level: 5,
  name: "双峡 · Twin Gorge",
  biome: "desert",
  look: "gorge",
  landmark: "the high mesa between two canyons",
  tacticalIdea: "one gun on the mesa reaches both canyons, but only its two ends lead down again",
  size: { w: 84, h: 70 },
  outline: polygon([[-41, -20], [-33, -32], [-8, -35], [20, -34], [36, -28], [42, -12], [41, 12], [35, 27], [16, 35], [-14, 34], [-34, 30], [-41, 14]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(MESA) }),
    rampOn(MESA[1], MESA[2], 0.14, 0.8, 5),
    rampOn(MESA[5], MESA[6], 0.2, 0.86, 5),
    surface({ kind: "road", shape: lane([-22, 30], [-22.6, 12], 8) }),
    surface({ kind: "road", shape: lane([-22.6, 12], [-22, 0], 8) }),
    surface({ kind: "road", shape: lane([-22, 0], [-22.8, -13], 8) }),
    surface({ kind: "road", shape: lane([-22.8, -13], [-20.8, -28], 8) }),
    surface({ kind: "sand", shape: polygon([[24.5, 21], [33, 17], [33, 8], [25, 5.6], [24, 12]]) }),
    surface({ kind: "sand", shape: polygon([[17, -7.4], [22, -6.4], [31.6, -14], [30, -20], [24, -17.6]]) }),
  ],
  solids: [
    block({ material: "rock", height: "full", shape: polygon([[-41, -15], [-34, -12.6], [-32.4, -5], [-35.4, 1.6], [-41, 3]]) }),
    block({ material: "rock", height: "full", shape: polygon([[-41, 9.6], [-35, 10.4], [-33.2, 17], [-36.4, 23], [-41, 20]]) }),
    block({ material: "rock", height: "full", shape: polygon([[13.4, 9.8], [19, 10.4], [22.4, 14.6], [20, 18.4], [14.6, 17]]) }),
    block({ material: "rock", height: "full", shape: polygon([[24.6, -1], [29, -3.4], [42, -4], [42, 4.6], [33, 4.4], [26.6, 2.8]]) }),
    block({ material: "rock", height: "full", shape: polygon([[13.6, -15.4], [19.4, -16.4], [22.4, -19.6], [19.6, -22.4], [13.8, -20.6]]) }),
    block({ material: "rock", height: "full", shape: polygon([[9, -3], [12.8, -2.4], [13.4, 1.2], [9, 2.2]]) }),
    block({ material: "rock", height: "full", shape: circle(-15.6, -20.6, 1.6) }),
    block({ material: "rock", height: "full", shape: circle(-30.4, 6.6, 1.4) }),
    block({ material: "timber", height: "full", shape: box(-15.8, 18.4, 3.6, 2.2, 28) }),
    block({ material: "timber", height: "full", shape: box(31.6, 10.6, 3.6, 2.2, -38) }),
    block({ material: "masonry", height: "full", shape: box(-28.6, -17.4, 3.6, 2, 62) }),
    wall({ material: "masonry", height: "full", path: arc(7, 25.6, 6, 284, 350) }),
    wall({ material: "masonry", height: "full", path: arc(5, -22.6, 6.4, 20, 82) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-26, 6.2], [-22.6, 7], [-19, 6.4]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-25.6, -7], [-22, -7.6], [-18.6, -6.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[14.6, 5], [17.4, 6.2]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-5.4, -2.4], [-2.2, -3.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[1.6, 5.4], [4.6, 3.8]]) }),
  ],
  props: [
    tower({ at: [-15.6, -7.6], falls: [[-0.25, -1], [-0.12, 1]], becomes: "low-cover" }),
    tower({ at: [25.6, -9.4], falls: [[1, 0.1], [-1, -0.1]], becomes: "low-cover" }),
    barrel(-27.4, -9.8),
    barrel(-28.2, -8.8),
    barrel(12.4, 6),
    barrel(30.8, -12),
    barrel(31.6, -13.2),
  ],
  cover: [awning(box(-29, 20.6, 3.4, 2, 20)), awning(box(30, 21.6, 3.4, 2, -40))],
  lamps: [[-17, 24], [-27, 14], [-17, -12], [-28, -24], [15, 23], [30, 22], [13.6, -9], [27, -22]],
  markers: {
    start: [-2, 24.6],
    beacon: null,
    gates: [gate("northwest", [-30.6, -24.6]), gate("north", [9.4, -29.6]), gate("northeast", [33, -21])],
    perches: [[-2, -9]],
    supply: [[-8.6, 21.6]],
    objectives: [],
    convoy: [],
  },
});

export const TWIN_GORGE_MEDALS = Object.freeze([
  Object.freeze({ id: "from-above", name: "居高临下", desc: "站在台地上击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "high" }) }) }),
  Object.freeze({
    id: "shut-hatch",
    name: "关门打狗",
    desc: "不等运兵车放下步队就击毁它",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ event: Object.freeze({ type: "enemy-spawned", unit: "transport" }) }),
      Object.freeze({ absent: Object.freeze({ type: "transport-emptied" }) }),
    ]),
  }),
  Object.freeze({
    id: "both-roots",
    name: "连根拔起",
    desc: "拆掉敌军两座兵营",
    check: Object.freeze([
      Object.freeze({ event: Object.freeze({ type: "base-destroyed", name: "敌西兵营" }) }),
      Object.freeze({ event: Object.freeze({ type: "base-destroyed", name: "敌东兵营" }) }),
    ]),
  }),
  Object.freeze({
    id: "no-inch",
    name: "一寸不退",
    desc: "通关时，没有一个据点插过敌旗",
    hint: "两道峡谷，敌人的旗子一面也别让它升起来",
    secret: true,
    check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "outpost-changed", owner: "foe" }) })]),
  }),
]);

export const TWIN_GORGE_ENCOUNTER = Object.freeze({
  id: "twin-gorge",
  name: "双峡 · 守台地，推两路",
  arena: TWIN_GORGE,
  level: 5,
  par: 150,
  medals: TWIN_GORGE_MEDALS,
  aces: 0.09,
  events: Object.freeze(["airdrop", "bombers", "shelling"]),
  phases: [
    {
      objective: {
        kind: "push",
        lanes: [
          { name: "西峡", path: WEST_LANE, outpost: [...WEST_POST] },
          { name: "东峡", path: EAST_LANE, outpost: [...ARCH_POST] },
        ],
        own: { hq: { name: "我方指挥部", at: [1, 30] }, barracks: [{ name: "西兵营", at: [-22, 29.6] }, { name: "东兵营", at: [19.6, 29.4] }] },
        foe: { hq: { name: "敌军指挥部", at: [-3, -28.6] }, barracks: [{ name: "敌西兵营", at: [-20.6, -29.4] }, { name: "敌东兵营", at: [17, -29.6] }] },
        squads: [["basic", "basic"], ["basic", "basic"], ["basic", "power"], ["power", "power"], ["power", "armor"]],
      },
      cap: 5,
      beats: [
        { id: "scouts", gates: ["north"], trigger: { at: 16 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "climbers", gates: ["northwest", "north"], trigger: { at: 44 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
        { id: "gunners", gates: ["northwest", "north"], trigger: { at: 76 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "transport", gates: ["north", "northeast"], trigger: { at: 108 }, units: [{ unit: "transport", sp: 10 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "rammers", gates: ["northeast", "northwest"], trigger: { at: 150 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "last-guard", gates: ["northeast", "northwest"], trigger: { at: 195 }, units: [{ unit: "power", role: "assault", sp: 4 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
      ],
    },
  ],
});
