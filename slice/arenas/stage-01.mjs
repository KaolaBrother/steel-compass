import { arc, arena, awning, barrel, block, box, circle, gate, polygon, polyline, surface, tower, wall, water } from "../arena/spec.mjs";
import { lane } from "./shapes.mjs";

export const FOUNTAIN = Object.freeze([-1, -4]);

export const STAGE_01 = arena({
  level: 1,
  name: "集市广场 · Market Plaza",
  biome: "courtyard",
  landmark: "the fountain in the middle of the market and the bell tower beside it",
  tacticalIdea: "the town is behind you — meet them at the fountain and fall back to the beacon line",
  size: { w: 78, h: 62 },
  outline: polygon([[-38, -14], [-31, -28], [-12, -31], [10, -30], [28, -29], [38, -18], [39, 4], [33, 19], [18, 28], [-5, 29], [-24, 26], [-36, 14]]),
  terrain: [
    water({ shape: circle(...FOUNTAIN, 3.8), depth: "deep" }),
    surface({ kind: "road", shape: lane([0, -30], [-1, -8.5], 6) }),
    surface({ kind: "road", shape: lane([-1, 0.5], [2, 14], 6) }),
    surface({ kind: "road", shape: lane([-36, -4], [-5.5, -4], 5) }),
    surface({ kind: "road", shape: lane([3.5, -4.5], [37, -7], 5) }),
  ],
  solids: [
    block({ material: "rock", height: "full", shape: circle(...FOUNTAIN, 1.3) }),
    wall({ material: "masonry", height: "full", path: arc(...FOUNTAIN, 13, 205, 248) }),
    wall({ material: "masonry", height: "full", path: arc(...FOUNTAIN, 13, 24, 52) }),
    wall({ material: "masonry", height: "full", path: arc(3, 16.5, 1.2, 0, 360) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-9, 9.5], [-5, 7.5], [-1.5, 7.5]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[7, 8], [11, 9], [13.5, 12]]) }),
    block({ material: "timber", height: "full", shape: box(-23, -13, 4.4, 2, 31) }),
    block({ material: "timber", height: "full", shape: box(-28.5, -8, 3, 1.8, -57) }),
    block({ material: "timber", height: "full", shape: box(-21, 6, 4, 1.8, 24) }),
    block({ material: "masonry", height: "full", shape: box(-15, 10.8, 3.2, 1.6, -36) }),
    block({ material: "timber", height: "full", shape: box(16, -17, 4.4, 2, -28) }),
    block({ material: "timber", height: "full", shape: box(20, -13.5, 3, 1.8, 62) }),
    block({ material: "masonry", height: "full", shape: box(23, 3, 3.6, 1.7, 70) }),
    block({ material: "timber", height: "full", shape: box(28, 8.5, 4, 1.8, -20) }),
  ],
  props: [
    barrel(-9, -18),
    barrel(-7.8, -18.6),
    barrel(24.5, -10.5),
    barrel(25.6, -9.8),
    tower({ at: [15.5, -5.5], falls: [[-1, 0.15], [-0.45, 1]], becomes: "low-cover" }),
  ],
  cover: [
    awning(box(-23.5, -9.8, 3.4, 2.1, 24)),
    awning(box(-19, 9, 3.2, 2, 32)),
    awning(box(17, -13.6, 3.4, 2, -28)),
    awning(box(26.5, 3.6, 3.2, 2, 65)),
  ],
  lamps: [[-6, 4], [8, 3], [-14, -14], [12, -14], [-24, 1], [26, -4], [-8, 18], [14, 19]],
  markers: {
    start: [-1, 11],
    beacon: [3, 16.5],
    gates: [gate("west", [-31, -4]), gate("northwest", [-24, -21.5]), gate("north", [0, -24]), gate("northeast", [24, -22]), gate("east", [32, -6])],
    perches: [],
    supply: [[-10, 13]],
  },
});

export const STAGE_01_MEDALS = Object.freeze([
  Object.freeze({ id: "bell-toll", name: "塔落", desc: "用倒塌的钟楼砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({ id: "drum-bloom", name: "桶爆", desc: "用油桶连锁炸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
  Object.freeze({ id: "banked-shell", name: "弹反", desc: "让炮弹跳弹击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "ricochet" }) }) }),
  Object.freeze({ id: "ace-hunter", name: "斩草除根", desc: "击毁一辆会自愈的王牌敌车", hint: "有一种王牌，伤口会自己长好", secret: true, check: Object.freeze({ event: Object.freeze({ type: "ace-destroyed", trait: "mending" }) }) }),
]);

export const STAGE_01_ENCOUNTER = Object.freeze({
  id: "stage-01",
  name: "集市广场 · 守信标，猎重坦",
  arena: STAGE_01,
  level: 1,
  par: 65,
  medals: STAGE_01_MEDALS,
  aces: 0.07,
  events: Object.freeze(["airdrop", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "defend" },
      cap: 4,
      beats: [
        { id: "first-carts", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "side-streets", gates: ["west", "northeast"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "market-rush", gates: ["northwest", "north"], trigger: { left: 1 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "last-push", gates: ["east", "west", "northeast"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "fruit-stalls", gates: ["west", "north"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "potters", gates: ["east", "northwest"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "caravan", gates: ["northeast", "west"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "lantern-row", gates: ["north", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
        { id: "spice-lane", gates: ["west", "northwest"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "bell-guard", gates: ["northwest", "east"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt" },
      cap: 4,
      beats: [
        { id: "heavy", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "armor", mark: true, sp: 6 }] },
        { id: "escort", gates: ["northeast", "west"], trigger: { at: 15 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "stragglers", gates: ["east", "northwest"], trigger: { progress: 0.5 }, units: [{ unit: "basic", role: "assault", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
      ],
    },
  ],
});
