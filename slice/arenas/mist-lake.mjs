import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  canopy,
  circle,
  fogBank,
  gate,
  objective,
  polygon,
  polyline,
  surface,
  tree,
  wall,
  water,
} from "../arena/spec.mjs";
import { lane } from "./shapes.mjs";

const freeze = (path) => Object.freeze(path.map((p) => Object.freeze(p)));

export const LAKE_SHORE = freeze([
  [-23, -12], [-17, -19.6], [-6, -23], [5, -21.6], [15, -16], [23, -8], [27, 1], [24.6, 9.4], [18.4, 12.6],
  [15.6, 11.8], [14.4, 5.4], [10.8, 6], [11.8, 12.4],
  [6, 11.4], [0, 8.4], [-5, 5],
  [-5.4, -1.8], [-9, -2.2], [-9.6, 4.2],
  [-15, 2.4], [-21, -3.4],
]);

export const LAKE = Object.freeze({
  entry: Object.freeze([-2, -20]),
  stations: freeze([[3, -8], [-14, -10], [17, -4], [6, -16], [2, 1]]),
  landings: Object.freeze([
    Object.freeze({ name: "西滩", path: freeze([[-14, -7.6], [-22, -8.6], [-29, -8], [-32, -1.6], [-29, 4.6], [-22, 5.4], [-17, 1], [-14.4, -3.6]]) }),
    Object.freeze({ name: "中滩", path: freeze([[5.6, 5], [5.4, 13], [2, 18.2], [-4.6, 17], [-7.4, 11.4], [-3.4, 6.6], [-1, 0.6]]) }),
    Object.freeze({ name: "东滩", path: freeze([[20.4, 1], [27, 0.4], [33, 2.6], [34, 9.4], [30, 15.4], [23.4, 16.4], [19.4, 12.4], [18.6, 6]]) }),
  ]),
});

const HOLD_ZONES = Object.freeze([
  Object.freeze({ name: "西滩", at: Object.freeze([-24, 8]), radius: 4, seconds: 14 }),
  Object.freeze({ name: "东滩", at: Object.freeze([26, 14.4]), radius: 4, seconds: 14 }),
]);

export const MIST_LAKE = arena({
  level: 7,
  name: "雾湖 · Mist Lake",
  biome: "river",
  look: "forest",
  landmark: "the two old piers that reach out into the fog",
  tacticalIdea: "what swims out there cannot be followed: shoot its swarm down to keep the hatch open, and wait at the landing it must use",
  size: { w: 82, h: 70 },
  outline: polygon([[-40, -12], [-33, -28], [-12, -34], [14, -34], [34, -28], [40, -10], [40, 15], [30, 29], [8, 34], [-16, 34], [-34, 27], [-40, 13]]),
  terrain: [
    water({ shape: polygon(LAKE_SHORE.map((p) => [...p])), depth: "deep", flow: [0.05, 0.05], name: "lake" }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-20, 21, 6.4, 200, 300) }),
    block({ material: "masonry", height: "full", shape: box(-31, 13.4, 4.6, 2.6, -28) }),
    block({ material: "timber", height: "full", shape: box(-14.6, 12.4, 4.4, 2.2, 34) }),
    block({ material: "timber", height: "full", shape: box(-25.6, 15.4, 3.6, 2, 62) }),
    block({ material: "rock", height: "full", shape: circle(-31, -13.6, 2) }),
    block({ material: "rock", height: "full", shape: circle(-28.8, -15.4, 1.4) }),
    block({ material: "timber", height: "full", shape: box(-17, -26.4, 4.4, 1.8, -16) }),
    block({ material: "rock", height: "full", shape: circle(9, -25.4, 2) }),
    block({ material: "rock", height: "full", shape: circle(11.4, -26.8, 1.4) }),
    block({ material: "rock", height: "full", shape: circle(22.6, -16.6, 2) }),
    block({ material: "timber", height: "full", shape: box(25.8, -19.6, 4, 1.8, 48) }),
    block({ material: "timber", height: "full", shape: box(8.6, 24, 5, 2, 18) }),
    block({ material: "rock", height: "full", shape: circle(5.4, 25.4, 1.5) }),
    block({ material: "masonry", height: "full", shape: box(20.4, 22.6, 4.4, 2, -36) }),
    wall({ material: "sandbag", height: "low", path: polyline([[10.4, 16.4], [13, 17.2], [15.4, 16.2]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-12.6, 7], [-10.4, 8.4], [-10, 11]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-25.4, -0.6], [-24.4, -3.4], [-26, -5]]) }),
  ],
  props: [
    tree({ at: [-12, 19.4], falls: [[0.4, 0.9], [-0.6, -0.8]], becomes: "low-cover" }),
    tree({ at: [27.6, 20.4], falls: [[-1, 0.2], [0.3, 1]], becomes: "low-cover" }),
    barrel(-20, 9.4),
    barrel(28.4, 9),
    barrel(27.2, 9.6),
    ammoDump(1.4, 23, 15),
  ],
  cover: [
    canopy(circle(-33.4, 6, 2.8)),
    canopy(circle(-8.4, 22.4, 3)),
    canopy(circle(15.4, 26.4, 3)),
    canopy(circle(33.6, -4, 2.8)),
    fogBank(polygon([[-32, -21], [-22, -20], [-23.4, -14.6], [-31, -11]])),
    fogBank(polygon([[18, -21], [27, -23], [28, -19], [20, -15]])),
    fogBank(polygon([[-8, -31.4], [4, -31.4], [3, -25.6], [-7, -26]])),
  ],
  lamps: [[-7.2, 2.4], [13, 9.4], [-25, 10.4], [24, 12.4], [-2, 21], [-27, -18], [24, -18], [12, 20]],
  markers: {
    start: [-3, 29],
    beacon: null,
    gates: [gate("west", [-35, -9]), gate("northwest", [-25, -25]), gate("northeast", [22, -26]), gate("east", [35, -11])],
    perches: [],
    supply: [[-16, 27]],
    objectives: HOLD_ZONES.map((z) => objective(z.name, z.at, { radius: z.radius, seconds: z.seconds })),
    convoy: [],
  },
  boss: { gate: "northwest", floor: circle(3, -8, 5), lake: LAKE },
});

export const MIST_LAKE_MEDALS = Object.freeze([
  Object.freeze({ id: "empty-sky", name: "一只不剩", desc: "把一整群攻击机全打下来", check: Object.freeze({ event: Object.freeze({ type: "swarm-cleared" }) }) }),
  Object.freeze({ id: "stranded", name: "搁浅", desc: "趁蜂巢上岸时把它击毁", check: Object.freeze({ event: Object.freeze({ type: "hive-beached", cause: "finale" }) }) }),
  Object.freeze({
    id: "unstung",
    name: "滴水不沾",
    desc: "没被攻击机扎中一次就过关",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "wasp-struck", faction: "player" }) }),
    ]),
  }),
  Object.freeze({ id: "own-sting", name: "自食其针", desc: "引一架攻击机扎到敌人自己身上", hint: "蜂子扑得急，可收不住脚", secret: true, check: Object.freeze({ event: Object.freeze({ type: "wasp-struck", faction: "enemy" }) }) }),
]);

export const MIST_LAKE_ENCOUNTER = Object.freeze({
  id: "mist-lake",
  name: "雾湖 · 守渡口，战蜂巢",
  arena: MIST_LAKE,
  level: 7,
  par: 200,
  medals: MIST_LAKE_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "hold", zones: HOLD_ZONES },
      cap: 4,
      beats: [
        { id: "reed-watch", gates: ["west", "northwest"], trigger: { at: 0 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "shore-guns", gates: ["northwest", "west"], trigger: { left: 2 }, units: [{ unit: "power", role: "hunter", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "power", role: "hunter", sp: 4 }] },
        { id: "far-shore", gates: ["east", "northeast"], trigger: { left: 2 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }, { unit: "fast", sp: 2 }] },
        { id: "fog-hunters", gates: ["northeast", "east"], trigger: { left: 2 }, units: [{ unit: "ram", sp: 2 }, { unit: "sapper", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "heavy-shell" }] },
        { id: "both-banks", gates: ["west", "east"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "last-watch", gates: ["northeast", "northwest"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "hive" },
      beats: [],
    },
  ],
});
