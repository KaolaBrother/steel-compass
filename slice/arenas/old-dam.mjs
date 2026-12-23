import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  canopy,
  circle,
  gate,
  polygon,
  polyline,
  sluice,
  surface,
  tree,
  wall,
  water,
} from "../arena/spec.mjs";
import { band, lane, polar } from "./shapes.mjs";

const ARCH = [5, 26];
const CREST = 40;
const CELL = Object.freeze([-19.5, -9.5]);
const LOWER_ROAD = Object.freeze([[-36, 3], [-27, 6], [-15, 6.5], [-5, 5], [12, 4], [22, 6], [30, 2.4], [36, -4]].map((p) => Object.freeze(p)));
const POOL = [[-4.4, -0.2], [10.4, -1.4], [11.4, 8.2], [-4, 9.6]];

export const DAM = Object.freeze({ wheel: Object.freeze([16.6, -5.6]), pool: Object.freeze([3.4, 4.4]), road: LOWER_ROAD, cell: CELL });

function crest(from, to) {
  return block({ material: "masonry", height: "full", shape: band(ARCH, CREST - 1.3, CREST + 1.3, from, to, to - from) });
}

export const OLD_DAM = arena({
  level: 6,
  name: "老水坝 · The Old Dam",
  biome: "river",
  look: "fort",
  landmark: "the arched dam across the north with one dry spillway in its middle",
  tacticalIdea: "one shell on the sluice wheel empties the lake onto the lower road and takes whatever is driving there",
  size: { w: 84, h: 66 },
  outline: polygon([[-41, -10], [-34, -26], [-14, -32], [18, -32], [35, -28], [41, -12], [40, 13], [30, 27], [8, 32], [-20, 31], [-38, 19]]),
  terrain: [
    water({ shape: polygon([[-7, -34], [23, -34], ...[-66, -72, -79, -87, -96, -102, -108, -114].map((a) => polar(ARCH, CREST, a))]), depth: "deep", name: "reservoir" }),
    water({ shape: polygon([polar(ARCH, CREST, -96), polar(ARCH, CREST, -87), [8, -1.2], [-0.4, -0.7]]), depth: "ford", flow: [0, 0.8], name: "spillway" }),
    water({ shape: polygon(POOL), depth: "ford", flow: [0.1, 0.4], name: "lower-road" }),
    ...LOWER_ROAD.slice(1).map((p, k) => surface({ kind: "road", shape: lane(LOWER_ROAD[k], p, 6) })),
  ],
  solids: [
    crest(-114, -108),
    crest(-108, -102),
    crest(-102, -96),
    crest(-87, -79),
    crest(-79, -72),
    crest(-72, -65),
    wall({ material: "masonry", height: "full", path: arc(...CELL, 5.6, 168, 292) }),
    block({ material: "masonry", height: "full", shape: box(-13.4, -4.6, 5, 2, -36) }),
    block({ material: "steel", height: "full", shape: box(-28.6, -13.6, 5, 2.2, 58) }),
    block({ material: "rock", height: "full", shape: circle(-18.4, -20.6, 1.9) }),
    block({ material: "rock", height: "full", shape: circle(-15.8, -19.2, 1.3) }),
    block({ material: "steel", height: "full", shape: box(23.6, -8.6, 5.4, 2.2, 28) }),
    block({ material: "timber", height: "full", shape: box(27.6, -14.6, 4, 1.8, -52) }),
    wall({ material: "masonry", height: "full", path: arc(-22, 19, 6, 215, 320) }),
    block({ material: "timber", height: "full", shape: box(-28.6, 13.4, 4, 1.8, -34) }),
    block({ material: "masonry", height: "full", shape: box(5.6, 18.4, 4.6, 2, 20) }),
    block({ material: "rock", height: "full", shape: circle(-2.4, 16.4, 1.5) }),
    block({ material: "timber", height: "full", shape: box(24.6, 16.6, 4.6, 2, -58) }),
    block({ material: "timber", height: "full", shape: box(29.4, 13.6, 4, 1.8, 24) }),
    block({ material: "rock", height: "full", shape: circle(18.4, 21.6, 1.7) }),
    wall({ material: "sandbag", height: "low", path: polyline([[2.4, 12.8], [6.2, 13.6], [10, 12.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-9.6, 0.6], [-7.4, -1.8], [-6.8, -4.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[17.4, 11.6], [20.4, 12.6], [22, 14.8]]) }),
  ],
  props: [
    sluice({ at: [...DAM.wheel], drains: ["reservoir"], floods: ["spillway", "lower-road"], gate: polyline([polar(ARCH, CREST, -95.4), polar(ARCH, CREST, -87.6)]) }),
    tree({ at: [-18, 11.4], falls: [[0.35, -1], [-0.9, -0.4]], becomes: "wall" }),
    tree({ at: [24.6, -19.6], falls: [[0.8, 0.6]], becomes: "low-cover" }),
    barrel(-24.8, 0.4),
    barrel(-25.8, 1.2),
    barrel(20.4, 0.4),
    ammoDump(-31.4, -9, 20),
  ],
  cover: [canopy(circle(-30.4, 19.4, 3.2)), canopy(circle(-32.6, 9.6, 3)), canopy(circle(27, 21.4, 2.9)), canopy(circle(-15.4, -25.4, 2.8))],
  lamps: [[-16, -1], [13.6, -8.4], [-5, 12.4], [28, 0], [-30, 1], [12, 16], [-24, -20], [32, -18]],
  markers: {
    start: [11, 27],
    beacon: null,
    gates: [gate("west", [-35, -5]), gate("northwest", [-24, -24]), gate("northeast", [31.6, -22.6]), gate("east", [35.4, -10.6])],
    perches: [],
    supply: [[-8, 22]],
    objectives: [],
    convoy: LOWER_ROAD.map((p) => [...p]),
  },
});
export const OLD_DAM_MEDALS = Object.freeze([
  Object.freeze({ id: "open-dam", name: "开闸", desc: "放水冲走一辆敌车", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "drown", faction: "enemy", y: Object.freeze({ gt: -13 }) }) }) }),
  Object.freeze({
    id: "ferryman",
    name: "同船过渡",
    desc: "通关时摆渡人还在你身边",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "ally-destroyed" }) }),
    ]),
  }),
  Object.freeze({ id: "before-count", name: "趁早", desc: "30 秒内救出摆渡人", check: Object.freeze({ event: Object.freeze({ type: "captive-freed", at: Object.freeze({ lt: 30 }) }) }) }),
  Object.freeze({ id: "lake-returns", name: "湖水回家", desc: "让回灌的水库淹掉一辆敌车", hint: "放空的湖底能走车，可湖水总要回来", secret: true, check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "drown", faction: "enemy", y: Object.freeze({ lt: -13 }) }) }) }),
]);

export const OLD_DAM_ENCOUNTER = Object.freeze({
  id: "old-dam",
  name: "老水坝 · 救摆渡人，截运输队",
  arena: OLD_DAM,
  level: 6,
  par: 175,
  medals: OLD_DAM_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "shelling", "raid"]),
  phases: [
    {
      objective: {
        kind: "rescue",
        captives: [
          {
            name: "摆渡人",
            unit: "fast",
            at: [...CELL],
            facing: [0.5, 0.87],
            sp: 14,
            seconds: 12,
            guards: [
              { unit: "power", role: "assault", sp: 6, at: [-22.6, -3.4] },
              { unit: "basic", role: "assault", sp: 2, at: [-14.8, -11] },
              { unit: "aegis", role: "assault", sp: 6, at: [-21.6, -12.6] },
              { unit: "basic", role: "assault", sp: 2, at: [-17.4, -5.4] },
              { unit: "mortar", sp: 4, at: [-27, -18.6] },
            ],
          },
        ],
      },
      cap: 4,
      beats: [
        { id: "watchmen", gates: ["west", "northwest"], trigger: { at: 6 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "crest-patrol", gates: ["east", "northeast"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2, carrier: "repair" }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "turbine-hall", gates: ["northwest", "west"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "alarm", gates: ["northeast", "northwest"], trigger: { left: 3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }, { unit: "fast", sp: 2 }] },
        { id: "late-guard", gates: ["east", "west"], trigger: { left: 2 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "intercept", path: LOWER_ROAD.map((p) => [...p]), count: 10, limit: 2, first: 8, gap: 10.5, speed: 0.72, truckSp: 14 },
      cap: 4,
      beats: [
        { id: "vanguard", gates: ["west", "northwest"], trigger: { at: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "road-guard", gates: ["northeast", "east"], trigger: { at: 14 }, units: [{ unit: "power", role: "hunter", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "outriders", gates: ["northwest", "west"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "drone-truck", sp: 6 }] },
        { id: "wheel-guard", gates: ["east", "northeast"], trigger: { left: 3 }, units: [{ unit: "sapper", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "heavy-shell" }, { unit: "fast", sp: 2 }] },
        { id: "rear-guard", gates: ["northwest", "northeast"], trigger: { left: 3 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "last-carts", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "ram", sp: 2 }] },
        { id: "stragglers", gates: ["northeast", "northwest"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
  ],
});
