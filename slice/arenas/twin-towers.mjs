import { arc, arena, awning, barrel, block, box, circle, gate, polygon, polyline, surface, tower, wall } from "../arena/spec.mjs";
import { lane } from "./shapes.mjs";

const WEST_ROAD = [[-19, 26], [-20, 14], [-17, 1], [-20, -13], [-17, -27]];
const EAST_ROAD = [[17, 28], [15, 16], [18, 3], [16, -11], [19, -24]];
const WEST_POST = [-17, 1];
const EAST_POST = [18, 3];

export const TWIN_TOWERS = arena({
  level: 3,
  name: "双塔大街 · Twin Towers Avenue",
  biome: "courtyard",
  landmark: "the two bell towers that watch the two avenues",
  tacticalIdea: "two avenues, one market street between them — drop a tower on the road the enemy uses",
  size: { w: 66, h: 86 },
  outline: polygon([[-32, -30], [-22, -41], [4, -43], [25, -40], [33, -28], [33, 20], [28, 36], [8, 43], [-14, 42], [-29, 34], [-33, 12]]),
  terrain: [
    surface({ kind: "road", shape: lane([-19, 30], [-20, 12], 7) }),
    surface({ kind: "road", shape: lane([-20, 12], [-17, 1], 7) }),
    surface({ kind: "road", shape: lane([-17, 1], [-20, -14], 7) }),
    surface({ kind: "road", shape: lane([-20, -14], [-16, -30], 7) }),
    surface({ kind: "road", shape: lane([17, 31], [15, 15], 7) }),
    surface({ kind: "road", shape: lane([15, 15], [18, 3], 7) }),
    surface({ kind: "road", shape: lane([18, 3], [16, -12], 7) }),
    surface({ kind: "road", shape: lane([16, -12], [19, -28], 7) }),
    surface({ kind: "road", shape: lane([-14, 9.5], [13, 12], 5) }),
    surface({ kind: "road", shape: lane([-15, -8.5], [13, -6], 5) }),
  ],
  solids: [
    block({ material: "masonry", height: "full", shape: box(-4.5, 1.6, 8, 5, 6) }),
    block({ material: "masonry", height: "full", shape: box(5.5, 3, 5, 6.4, 6) }),
    block({ material: "masonry", height: "full", shape: box(-1, -16.5, 9, 4.4, -8) }),
    block({ material: "timber", height: "full", shape: box(6.8, -18.5, 3.4, 2.4, 24) }),
    block({ material: "masonry", height: "full", shape: box(1.5, 19.5, 8, 4, 9) }),
    block({ material: "timber", height: "full", shape: box(-5.6, 18.4, 3, 2.2, -30) }),
    wall({ material: "masonry", height: "full", path: arc(1, -27, 8.5, 205, 262) }),
    wall({ material: "masonry", height: "full", path: arc(-1, 33, 8, 20, 74) }),
    block({ material: "timber", height: "full", shape: box(-29, -6, 4, 2, 80) }),
    block({ material: "masonry", height: "full", shape: box(-28.5, 9, 3.6, 1.8, 70) }),
    block({ material: "timber", height: "full", shape: box(28.5, -4, 4, 2, -76) }),
    block({ material: "masonry", height: "full", shape: box(27.5, 13, 3.6, 1.8, 65) }),
    block({ material: "timber", height: "full", shape: box(-9, -31, 4, 2, 30) }),
    block({ material: "timber", height: "full", shape: box(9, 34, 4, 2, -24) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-23, 7.6], [-19.6, 8.4], [-16.4, 7.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-20, -6.4], [-16.8, -7], [-13.6, -6.2]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[13.6, 9.6], [17, 10], [20.4, 9]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[15, -4.4], [18.4, -4.8], [21.6, -4]]) }),
    block({ material: "rock", height: "full", shape: circle(-10.6, -21.5, 1.1) }),
    block({ material: "rock", height: "full", shape: circle(11, 24.5, 1.1) }),
  ],
  props: [
    tower({ at: [-10.6, -3.2], falls: [[-1, 0.12], [-0.3, -1]], becomes: "low-cover" }),
    tower({ at: [11.4, 5.6], falls: [[1, -0.1], [0.2, 1]], becomes: "low-cover" }),
    barrel(-24, -9.6),
    barrel(-24.8, -8.5),
    barrel(23.2, 8),
    barrel(23.8, 9.2),
    barrel(1.4, -10.8),
  ],
  cover: [awning(box(-9.6, 13.4, 3.4, 2, 12)), awning(box(9.6, -10.2, 3.4, 2, 12)), awning(box(-26.4, -16, 3.2, 2, 70))],
  lamps: [[-14, 15], [12, 20], [-12, -11], [12.4, -8], [-23, 25], [22, 27], [-22, -24], [13, -28]],
  markers: {
    start: [-1, 27],
    beacon: null,
    gates: [gate("northwest", [-24, -31]), gate("north", [7, -35]), gate("northeast", [26, -30])],
    perches: [],
    supply: [[-1, 12]],
    objectives: [],
    convoy: [],
  },
});

export const TWIN_TOWERS_MEDALS = Object.freeze([
  Object.freeze({ id: "tower-fall", name: "塔落", desc: "用倒塌的钟楼砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({
    id: "both-camps",
    name: "寸土不让",
    desc: "通关时我方两座兵营都还在",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "base-destroyed", form: "barracks", side: "own" }) }),
    ]),
  }),
  Object.freeze({ id: "rear-lane", name: "断后", desc: "从背后击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "rear" }) }) }),
  Object.freeze({ id: "market-chain", name: "连环炮仗", desc: "用连锁爆炸炸毁一辆坦克", hint: "街边那几只桶，挨着放可不是好习惯", secret: true, check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
]);

export const TWIN_TOWERS_ENCOUNTER = Object.freeze({
  id: "twin-towers",
  name: "双塔大街 · 占据点，拆兵营",
  arena: TWIN_TOWERS,
  level: 3,
  par: 200,
  medals: TWIN_TOWERS_MEDALS,
  aces: 0.06,
  events: Object.freeze(["airdrop", "bombers", "hauler"]),
  phases: [
    {
      objective: {
        kind: "push",
        lanes: [
          { name: "西大街", path: WEST_ROAD, outpost: WEST_POST },
          { name: "东大街", path: EAST_ROAD, outpost: EAST_POST },
        ],
        own: { hq: { name: "我方指挥部", at: [-1, 34.5] }, barracks: [{ name: "西兵营", at: [-19, 30] }, { name: "东兵营", at: [17, 32] }] },
        foe: { hq: { name: "敌军指挥部", at: [2, -29] }, barracks: [{ name: "敌西兵营", at: [-16, -31.5] }, { name: "敌东兵营", at: [19, -29] }] },
        squads: [["basic", "basic"], ["basic", "basic"], ["basic", "power"], ["power", "power"], ["power", "armor"]],
      },
      cap: 3,
      beats: [
        { id: "scouts", gates: ["north"], trigger: { at: 14 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "flank", gates: ["northwest", "northeast"], trigger: { at: 45 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gunners", gates: ["north", "northeast"], trigger: { at: 85 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "hammer", gates: ["northwest", "north"], trigger: { at: 130 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "power", role: "assault", sp: 6, carrier: "shield" }] },
        { id: "last-guard", gates: ["northeast", "northwest"], trigger: { at: 180 }, units: [{ unit: "armor", sp: 8 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
      ],
    },
  ],
});
