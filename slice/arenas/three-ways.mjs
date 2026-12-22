import {
  arc,
  arena,
  barrel,
  block,
  box,
  canopy,
  circle,
  fogBank,
  gate,
  polygon,
  polyline,
  ravine,
  surface,
  tree,
  wall,
  water,
} from "../arena/spec.mjs";
import { lane } from "./shapes.mjs";

const freeze = (path) => Object.freeze(path.map((p) => Object.freeze(p)));
const WEST_ROAD = freeze([[-23, 25], [-30, 16], [-32, 4], [-29, -8], [-24, -17], [-21, -23.6]]);
const MIDDLE_ROAD = freeze([[-1, 21], [2, 11], [-1, 1], [3, -9], [1.4, -16.6]]);
const EAST_ROAD = freeze([[23, 27], [30, 19], [32, 9], [32, 2], [31.6, -5], [28, -15], [24, -22]]);

function road(path, width) {
  return path.slice(1).map((p, k) => surface({ kind: "road", shape: lane(path[k], p, width) }));
}

const SOUTH_TRAIL = freeze([[-29, 13], [-15, 13.5], [0, 12.6]]);
const NORTH_TRAIL = freeze([[2.4, -8], [14, -10.6], [29, -10.4]]);

export const ROADS = Object.freeze({ west: WEST_ROAD, middle: MIDDLE_ROAD, east: EAST_ROAD });
export const POSTS = Object.freeze({ west: Object.freeze([-32, 4]), middle: Object.freeze([-1, 1]), east: Object.freeze([32, 2]) });

export const THREE_WAYS = arena({
  level: 6,
  name: "林中三路 · Three Ways",
  biome: "river",
  look: "forest",
  landmark: "the lone boundary oak where the short road meets the clearing",
  tacticalIdea: "the short road is watched from both woods; leave it, cross through the mist and turn up on the lane nobody holds",
  size: { w: 80, h: 72 },
  outline: polygon([[-39, -12], [-33, -29], [-12, -35], [14, -35], [33, -30], [39, -10], [39, 16], [32, 31], [10, 35], [-14, 35], [-33, 30], [-39, 14]]),
  terrain: [
    ...road(WEST_ROAD, 6),
    ...road(MIDDLE_ROAD, 6),
    ...road(EAST_ROAD, 6),
    ...road(SOUTH_TRAIL, 3.6),
    ...road(NORTH_TRAIL, 3.6),
    ravine({ shape: polygon([[-19, 8], [-14.6, 7], [-12.8, -3], [-15.6, -12.6], [-19, -11.6], [-17, -2]]), name: "gully" }),
    water({ shape: polygon([[13, 2], [21, 0], [24, 6], [19, 12], [12, 9]]), depth: "ford", flow: [0.2, 0.2], name: "bog" }),
  ],
  solids: [
    wall({ material: "rock", height: "full", path: arc(-1, 1, 7.6, 158, 208) }),
    wall({ material: "rock", height: "full", path: arc(-1, 1, 7.8, -46, -8) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4.4, 6.4], [-1.4, 7.2], [1.4, 6.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-26, -1.8], [-24.4, -4.4], [-24.4, -7.2]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[27.6, 6.4], [26, 9], [26.6, 12]]) }),
    block({ material: "rock", height: "full", shape: circle(-23.6, 3.4, 2.2) }),
    block({ material: "rock", height: "full", shape: circle(-22, 0.6, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(-9.6, -13.4, 2) }),
    block({ material: "rock", height: "full", shape: circle(-7.4, -11.4, 1.4) }),
    block({ material: "timber", height: "full", shape: box(-13.6, -18.6, 5, 2, 24) }),
    block({ material: "timber", height: "full", shape: box(-22.4, 18.6, 4.8, 2, 40) }),
    block({ material: "timber", height: "full", shape: box(-12.4, 18.6, 5, 2, -22) }),
    block({ material: "rock", height: "full", shape: circle(-13.6, 21.2, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(9.4, -2.6, 2) }),
    block({ material: "rock", height: "full", shape: circle(11.6, -4.4, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(23.4, -5.4, 2.3) }),
    block({ material: "rock", height: "full", shape: circle(21, -3.6, 1.5) }),
    block({ material: "timber", height: "full", shape: box(14, -17, 5.4, 2, 28) }),
    block({ material: "timber", height: "full", shape: box(18.6, -15, 4, 1.8, 74) }),
    block({ material: "timber", height: "full", shape: box(12.6, 19.6, 5.2, 2, -34) }),
    block({ material: "rock", height: "full", shape: circle(16.4, 17.6, 1.6) }),
    block({ material: "timber", height: "full", shape: box(8.4, 9.2, 4.4, 1.8, 62) }),
    block({ material: "rock", height: "full", shape: circle(21.6, 22.6, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(-7.6, -23.4, 1.7) }),
    block({ material: "timber", height: "full", shape: box(5.4, -25.4, 6.4, 2, 12) }),
  ],
  props: [
    tree({ at: [-20.6, -3], falls: [[1, 0.05]], becomes: "bridge" }),
    tree({ at: [-8.4, 8.4], falls: [[1, -0.35], [-0.6, 0.8]], becomes: "wall" }),
    tree({ at: [6.4, -14], falls: [[-1, 0.15], [0.6, 0.8]], becomes: "wall" }),
    barrel(5.4, 4.8),
    barrel(6.2, 5.8),
    barrel(-24.8, -12),
    barrel(26, -20),
  ],
  cover: [
    canopy(circle(-8.8, -4, 3.4)),
    canopy(circle(-24.4, 9.8, 2.6)),
    canopy(circle(7.6, 14.6, 2.8)),
    canopy(circle(25, 15.4, 3)),
    canopy(circle(22, -11, 2.8)),
    fogBank(polygon([[-13.4, 0.6], [-9.6, 0], [-5.4, 4], [-5.6, 11], [-13, 12]])),
    fogBank(polygon([[8, -13.6], [19, -13], [19.4, -7.6], [6.6, -6.4]])),
    fogBank(polygon([[-24, -14], [-15.6, -15.4], [-11, -11], [-13.6, -6.6], [-21.6, -8]])),
  ],
  lamps: [[-3, 24], [5, -2], [-28, 7], [28, 5], [-21, -14], [20, -20], [-14, 27], [16, 28]],
  markers: {
    start: [4.4, 18],
    beacon: null,
    gates: [gate("northwest", [-28, -25]), gate("north", [-7, -29.6]), gate("northeast", [30, -24])],
    perches: [],
    supply: [[8, 24]],
    objectives: [],
    convoy: [],
  },
});

export const THREE_WAYS_MEDALS = Object.freeze([
  Object.freeze({ id: "short-cut", name: "抄近路", desc: "两分二十秒内攻下敌军指挥部", check: Object.freeze({ state: Object.freeze({ outcome: "level-complete", time: Object.freeze({ lt: 140 }) }) }) }),
  Object.freeze({
    id: "all-roads",
    name: "条条大路",
    desc: "通关时三条路的据点都归我方",
    check: Object.freeze({ state: Object.freeze({ outcome: "level-complete", "lanes.outposts.0.owner": "own", "lanes.outposts.1.owner": "own", "lanes.outposts.2.owner": "own" }) }),
  }),
  Object.freeze({ id: "timber", name: "倒树", desc: "用倒下的大树砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({ id: "log-bridge", name: "独木桥", desc: "放倒沟边的大树，搭一座桥", hint: "深沟边那棵老树，倒下来正好够长", secret: true, check: Object.freeze({ event: Object.freeze({ type: "prop-settled", kind: "topple", prop: 0 }) }) }),
]);

export const THREE_WAYS_ENCOUNTER = Object.freeze({
  id: "three-ways",
  name: "林中三路 · 三路推进",
  arena: THREE_WAYS,
  level: 6,
  par: 200,
  medals: THREE_WAYS_MEDALS,
  aces: 0.08,
  events: Object.freeze(["airdrop", "bombers", "hauler"]),
  phases: [
    {
      objective: {
        kind: "push",
        lanes: [
          { name: "西路", path: WEST_ROAD, outpost: POSTS.west },
          { name: "中路", path: MIDDLE_ROAD, outpost: POSTS.middle },
          { name: "东路", path: EAST_ROAD, outpost: POSTS.east },
        ],
        own: { hq: { name: "我方指挥部", at: [6, 31], sp: 200 }, barracks: [{ name: "西兵营", at: [-22, 28], sp: 100 }, { name: "中兵营", at: [-2, 25], sp: 100 }, { name: "东兵营", at: [22, 30], sp: 100 }] },
        foe: { hq: { name: "敌军指挥部", at: [6, -31.4], sp: 200 }, barracks: [{ name: "敌西兵营", at: [-20, -28], sp: 100 }, { name: "敌中兵营", at: [0.6, -20.6], sp: 100 }, { name: "敌东兵营", at: [24, -26.6], sp: 100 }] },
        squads: [["basic", "basic"], ["basic", "basic"], ["basic", "power"], ["power", "power"], ["power", "armor"]],
      },
      cap: 3,
      beats: [
        { id: "scouts", gates: ["north"], trigger: { at: 20 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "mist-patrol", gates: ["northwest", "northeast"], trigger: { at: 50 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "short-road", gates: ["north"], trigger: { at: 90 }, units: [{ unit: "rail", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "hammer", gates: ["northwest", "north"], trigger: { at: 135 }, units: [{ unit: "ram", sp: 2 }, { unit: "power", role: "assault", sp: 4, carrier: "shield" }] },
        { id: "last-guard", gates: ["northeast", "northwest"], trigger: { at: 180 }, units: [{ unit: "power", role: "assault", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "search", gates: ["northwest", "north"], trigger: { at: 225 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "late-search", gates: ["north", "northeast"], trigger: { at: 270 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "dawn", gates: ["northwest", "northeast"], trigger: { at: 315 }, units: [{ unit: "power", role: "hunter", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
