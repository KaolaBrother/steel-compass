import { ammoDump, arc, arena, barrel, block, box, circle, emplacement, gate, plateau, polygon, polyline, surface, wall, water } from "../arena/spec.mjs";
import { lane, rampOn } from "./shapes.mjs";

const freeze = (path) => Object.freeze(path.map((p) => Object.freeze(p)));
const SEA_WALL = freeze([[41, -4], [29, -2.4], [21, -1.4], [7, 1], [-1, 1.4], [-14, -1.6], [-22, -2.6], [-32, -1], [-41, -3]]);

export const WEST_ROAD = freeze([[-21, 26], [-25, 18], [-20, 10], [-17.6, 4], [-18.4, -4], [-19, -9], [-19.4, -17], [-21, -22.6]]);
export const EAST_ROAD = freeze([[22, 26], [27, 18], [27, 9], [25.4, 4], [24.6, -4], [24, -9], [23.4, -17], [24.4, -22.8]]);
export const WEST_POST = Object.freeze([-19, -9]);
export const EAST_POST = Object.freeze([24, -9]);
export const BEACH_GUN = Object.freeze({ at: Object.freeze([12, -4.6]), facing: Object.freeze([-0.18, 1]) });
export const STORM_GATE = freeze([[-2.4, 1], [-2, -1.8], [3, -2.8], [7.8, -2.2], [8.4, 0.4]]);

export const BEACHHEAD = arena({
  level: 9,
  name: "滩头 · Beachhead",
  biome: "siege",
  look: "beach",
  landmark: "the sea wall across the whole beach with its gun over the storm gate",
  tacticalIdea: "two ramps climb the sea wall under its gun; break the storm gate between them and come up behind both",
  size: { w: 84, h: 70 },
  outline: polygon([[-41, -3], [-40, -22], [-27, -33], [0, -35], [26, -34], [40, -23], [41, -4], [41, 20], [36, 33], [0, 35], [-35, 34], [-41, 22]]),
  terrain: [
    plateau({ tier: 1, shape: polygon([[-41, -3], [-40, -22], [-27, -33], [0, -35], [26, -34], [40, -23], ...SEA_WALL.slice(0, -1).map((p) => [...p])]) }),
    rampOn(SEA_WALL[2], SEA_WALL[1], 0, 1, -6.5),
    rampOn(SEA_WALL[4], SEA_WALL[3], 0, 1, -5),
    rampOn(SEA_WALL[6], SEA_WALL[5], 0, 1, -6.5),
    water({ shape: polygon([[-42, 31], [-24, 30.4], [-6, 31.6], [12, 30.8], [28, 30.4], [42, 31.4], [42, 36], [-42, 36]]), depth: "deep", name: "surf" }),
    surface({ kind: "road", shape: lane([-18, -4], [-19, -12], 6) }),
    surface({ kind: "road", shape: lane([-19, -12], [-21.4, -25], 6) }),
    surface({ kind: "road", shape: lane([24.6, -4], [23.4, -12], 6) }),
    surface({ kind: "road", shape: lane([23.4, -12], [25, -25], 6) }),
    surface({ kind: "road", shape: lane([-18, -13], [22, -12], 4) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: polyline(STORM_GATE.map((p) => [...p])) }),
    wall({ material: "masonry", height: "full", path: polyline(STORM_GATE.map(([x, y], i) => [x + [-1, -0.9, 0.1, 0.7, 1][i], y - [0, 0.8, 1, 0.8, 0][i]])) }),
    wall({ material: "rock", height: "low", path: arc(-31, 14, 4.6, 200, 300) }),
    wall({ material: "rock", height: "low", path: arc(-9, 20, 5, 215, 310) }),
    wall({ material: "rock", height: "low", path: arc(14, 19, 5.4, 220, 318) }),
    wall({ material: "rock", height: "low", path: arc(35, 12, 4, 160, 250) }),
    block({ material: "steel", height: "full", shape: box(-6, 9.6, 6.4, 2.6, 24) }),
    block({ material: "steel", height: "full", shape: box(16, 9.4, 5.4, 2.4, -36) }),
    block({ material: "steel", height: "low", shape: circle(-32, 6.4, 0.75) }),
    block({ material: "steel", height: "low", shape: circle(-27.4, 5.4, 0.75) }),
    block({ material: "steel", height: "low", shape: circle(-11.8, 5.6, 0.75) }),
    block({ material: "steel", height: "low", shape: circle(3.4, 14.4, 0.75) }),
    block({ material: "steel", height: "low", shape: circle(6.8, 12.8, 0.75) }),
    block({ material: "steel", height: "low", shape: circle(19, 14.8, 0.75) }),
    block({ material: "steel", height: "low", shape: circle(33.6, 5.4, 0.75) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-30, -5], [-26, -6.2]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[31.4, -6.6], [35.6, -8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-13, -8.4], [-11.6, -11.8]]) }),
    block({ material: "masonry", height: "full", shape: box(3.6, -9.4, 5, 2.4, 12) }),
    block({ material: "timber", height: "full", shape: box(-5, -18.4, 5, 2.2, -24) }),
    block({ material: "timber", height: "full", shape: box(-28, -14.6, 4.6, 2.2, 66) }),
    block({ material: "steel", height: "full", shape: box(33, -11.6, 4.6, 2.4, 78) }),
    block({ material: "timber", height: "full", shape: box(12.6, -20.6, 4.6, 2.2, 32) }),
    block({ material: "masonry", height: "full", shape: box(-10.6, -25, 4, 2, 40) }),
  ],
  props: [
    emplacement({ at: [...BEACH_GUN.at], facing: [...BEACH_GUN.facing], arc: 90, capture: true }),
    ammoDump(-8.6, -14.4, 20),
    barrel(14.6, -14.8),
    barrel(15.6, -14),
    barrel(-24.6, -17.4),
  ],
  lamps: [[-26, -8], [-8, -5], [16, -8], [31, -9], [-8, -24], [12, -26], [-14, 24], [13, 25]],
  markers: {
    start: [4, 23],
    beacon: null,
    gates: [gate("northwest", [-33.6, -19]), gate("north", [6, -28.4]), gate("northeast", [33.6, -20.4])],
    perches: [],
    supply: [[-4, 26]],
    objectives: [],
    convoy: [],
  },
});

export const BEACHHEAD_MEDALS = Object.freeze([
  Object.freeze({
    id: "first-ashore",
    name: "抢滩",
    desc: "40 秒内把海堤上的两个据点都夺到手",
    check: Object.freeze([0, 1].map((lane) => Object.freeze({ event: Object.freeze({ type: "outpost-changed", lane, owner: "own", at: Object.freeze({ lt: 40 }) }) }))),
  }),
  Object.freeze({ id: "turned-gun", name: "掉转炮口", desc: "占领海堤上的大炮", check: Object.freeze({ event: Object.freeze({ type: "prop-triggered", kind: "emplacement", captured: true, faction: "player" }) }) }),
  Object.freeze({
    id: "boats-afloat",
    name: "船没进水",
    desc: "通关时两艘登陆艇都没有受伤",
    check: Object.freeze({ state: Object.freeze({ outcome: "level-complete", "strongpoints.1.sp": 100, "strongpoints.2.sp": 100 }) }),
  }),
  Object.freeze({ id: "storm-gate", name: "中门大开", desc: "轰开海堤中间的闸墙", hint: "两条坡道中间，有一段砖墙是后来补上的", secret: true, check: Object.freeze({ event: Object.freeze({ type: "chunk-cleared", run: 0 }) }) }),
]);

const firstBoat = (road, at) => ({ unit: "basic", at, facing: [0, -1], sp: 6, order: { kind: "march", lane: null, path: road.slice(1, 6), reach: 2 } });

export const BEACHHEAD_ENCOUNTER = Object.freeze({
  id: "beachhead",
  name: "滩头 · 冲上海堤，拆掉敌营",
  arena: BEACHHEAD,
  level: 9,
  par: 140,
  medals: BEACHHEAD_MEDALS,
  aces: 0.12,
  events: Object.freeze(["airdrop", "shelling", "bombers"]),
  allies: Object.freeze([firstBoat(WEST_ROAD, [-15, 22]), firstBoat(WEST_ROAD, [-19, 22]), firstBoat(EAST_ROAD, [17, 23])]),
  phases: [
    {
      objective: {
        kind: "push",
        lanes: [
          { name: "西坡道", path: WEST_ROAD, outpost: WEST_POST, held: "foe" },
          { name: "东坡道", path: EAST_ROAD, outpost: EAST_POST, held: "foe" },
        ],
        own: { hq: { name: "指挥登陆艇", at: [0, 28.2], sp: 200 }, barracks: [{ name: "西登陆艇", at: [-20, 27.6], sp: 100 }, { name: "东登陆艇", at: [21, 27.8], sp: 100 }] },
        foe: { hq: { name: "海堤指挥部", at: [2, -30.6], sp: 170 }, barracks: [{ name: "敌西兵营", at: [-22.6, -27.4], sp: 100 }, { name: "敌东兵营", at: [26, -27.6], sp: 100 }] },
        squads: [["basic", "basic"], ["basic", "basic"], ["basic", "basic"], ["basic", "power"], ["power", "power"], ["power", "power", "mortar"]],
      },
      cap: 3,
      beats: [
        { id: "wall-guard", gates: ["northwest", "northeast"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "wall-mortars", gates: ["northwest", "northeast"], trigger: { at: 45 }, units: [{ unit: "mortar", sp: 4, carrier: "support-charge" }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "counter-charge", gates: ["north"], trigger: { at: 85 }, units: [{ unit: "ram", sp: 2 }, { unit: "power", role: "assault", sp: 3, carrier: "repair" }] },
        { id: "reserve", gates: ["northeast", "north"], trigger: { at: 125 }, units: [{ unit: "aegis", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "last-guard", gates: ["northwest", "north"], trigger: { at: 170 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "late-reserve", gates: ["north", "northeast"], trigger: { at: 220 }, units: [{ unit: "power", role: "hunter", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "late-search", gates: ["northwest", "north"], trigger: { at: 270 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "to-the-boats", gates: ["northwest", "northeast"], trigger: { at: 320 }, units: [{ unit: "ram", sp: 2 }, { unit: "mortar", sp: 4 }, { unit: "power", role: "hunter", sp: 4 }] },
        { id: "into-the-sea", gates: ["north", "northeast"], trigger: { at: 370 }, units: [{ unit: "mortar", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "rail", sp: 4 }] },
        { id: "drum-fire", gates: ["northwest", "northeast"], trigger: { at: 420 }, units: [{ unit: "mortar", sp: 6 }, { unit: "mortar", sp: 6 }, { unit: "power", role: "hunter", sp: 6 }] },
        { id: "second-salvo", gates: ["north", "northwest"], trigger: { at: 470 }, units: [{ unit: "mortar", sp: 6 }, { unit: "rail", sp: 6 }, { unit: "mortar", sp: 6 }] },
        { id: "last-salvo", gates: ["northeast", "north"], trigger: { at: 520 }, units: [{ unit: "mortar", sp: 6 }, { unit: "power", role: "hunter", sp: 6 }, { unit: "mortar", sp: 6 }] },
      ],
    },
  ],
});
