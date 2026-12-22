import { arc, arena, awning, barrel, block, box, circle, gate, polygon, polyline, surface, topple, wall, water } from "../arena/spec.mjs";
import { lane } from "./shapes.mjs";

export const FREIGHT_CAGE = Object.freeze([13, -7]);

export const SOUTH_GATE = arena({
  level: 2,
  name: "南门货场 · South Gate Yard",
  biome: "courtyard",
  landmark: "the freight crane over the broken wagons",
  tacticalIdea: "a scout is pinned among the wagons — break the ring, then bring her home to the beacon",
  size: { w: 80, h: 64 },
  outline: polygon([[-39, -12], [-30, -29], [-8, -32], [16, -31], [33, -27], [40, -10], [39, 12], [28, 27], [6, 32], [-20, 30], [-35, 20]]),
  terrain: [
    surface({ kind: "road", shape: lane([-37, 2], [-12, 0], 6) }),
    surface({ kind: "road", shape: lane([-12, 0], [10, -14], 6) }),
    surface({ kind: "road", shape: lane([10, -14], [35, -18], 6) }),
    surface({ kind: "road", shape: lane([-12, 1], [-4, 29], 6) }),
    water({ shape: polygon([[27, 8], [34, 6], [37, 12], [32, 18], [26, 15]]), depth: "ford", name: "cooling-pond" }),
  ],
  solids: [
    block({ material: "timber", height: "full", shape: box(17.6, -10.4, 6.4, 2.3, -18) }),
    block({ material: "timber", height: "full", shape: box(18.8, -3.6, 5.6, 2.3, 58) }),
    block({ material: "timber", height: "full", shape: box(8.4, -11.8, 4.4, 2.2, 74) }),
    block({ material: "steel", height: "full", shape: box(10.6, 0.4, 4, 2, -24) }),
    block({ material: "timber", height: "full", shape: box(-18, -12, 6, 2.4, 22) }),
    block({ material: "timber", height: "full", shape: box(-11, -16.4, 5, 2.3, -40) }),
    block({ material: "masonry", height: "full", shape: box(-25, 9, 4, 1.9, -30) }),
    block({ material: "timber", height: "full", shape: box(-28, -8, 3.4, 2, 64) }),
    block({ material: "timber", height: "full", shape: box(26, -14, 4, 2.2, 30) }),
    block({ material: "timber", height: "full", shape: box(22, 9, 5, 2.2, -36) }),
    block({ material: "masonry", height: "full", shape: box(16.5, 21, 4, 1.9, 24) }),
    block({ material: "rock", height: "full", shape: circle(2.4, -22.6, 1.4) }),
    wall({ material: "masonry", height: "full", path: arc(-4.4, 17, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(-5, 16, 9.6, 205, 250) }),
    wall({ material: "masonry", height: "full", path: arc(-5, 16, 9.6, 300, 336) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-15.6, 6.6], [-12.2, 4.6], [-8.4, 3.8]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[3, 5.2], [6.6, 6.6], [9, 9.2]]) }),
  ],
  props: [
    topple({ form: "crane", at: [-4.6, -7.6], falls: [[0.4, -0.92], [-0.9, -0.3]], becomes: "wall" }),
    barrel(4.4, -17.4),
    barrel(5.6, -18),
    barrel(24.6, -7.8),
    barrel(-24.4, -14.6),
    barrel(-25.4, -13.8),
  ],
  cover: [
    awning(box(-14.4, -9.6, 3.4, 2, 22)),
    awning(box(25, 3.6, 3.4, 2, -36)),
    awning(box(-29, 13.4, 3.2, 2, -20)),
  ],
  lamps: [[-9, 6], [4, 9], [-20, -4], [14, -15], [28, -8], [-2, -13], [-16, 20], [13, 17]],
  markers: {
    start: [-9, 22],
    beacon: [-4.4, 17],
    gates: [gate("west", [-32, -6]), gate("northwest", [-23, -22]), gate("north", [-1, -26]), gate("northeast", [26, -21]), gate("east", [33, -8])],
    perches: [],
    supply: [[6, 16]],
    objectives: [],
    convoy: [],
  },
});

export const SOUTH_GATE_MEDALS = Object.freeze([
  Object.freeze({ id: "swift-hand", name: "及时雨", desc: "40 秒内救出麻雀", check: Object.freeze({ event: Object.freeze({ type: "captive-freed", at: Object.freeze({ lt: 40 }) }) }) }),
  Object.freeze({
    id: "wing-whole",
    name: "一个不少",
    desc: "通关时麻雀还在你身边",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "ally-destroyed", unit: "fast" }) }),
    ]),
  }),
  Object.freeze({ id: "crane-drop", name: "吊钩", desc: "用倒塌的吊机砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({ id: "headless", name: "群龙无首", desc: "先打掉指挥车", hint: "有一辆车从不开炮，别的车却都围着它转", secret: true, check: Object.freeze({ event: Object.freeze({ type: "command-destroyed" }) }) }),
]);

export const SOUTH_GATE_ENCOUNTER = Object.freeze({
  id: "south-gate",
  name: "南门货场 · 救麻雀，守信标",
  arena: SOUTH_GATE,
  level: 2,
  par: 110,
  medals: SOUTH_GATE_MEDALS,
  aces: 0.08,
  events: Object.freeze(["airdrop", "shelling", "hauler"]),
  phases: [
    {
      objective: { kind: "rescue", captives: [{ name: "麻雀", unit: "fast", at: [...FREIGHT_CAGE], facing: [-0.7, 0.7], sp: 14, guards: [{ unit: "basic", role: "hunter", sp: 2, at: [6.5, -5] }, { unit: "power", role: "hunter", sp: 4, at: [13, -14.5] }, { unit: "basic", role: "hunter", sp: 2, at: [15.6, 0.6] }] }] },
      cap: 4,
      beats: [
        { id: "ring", gates: ["northeast", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "patrol", gates: ["north"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "relief", gates: ["northeast", "north"], trigger: { left: 2 }, units: [{ unit: "power", role: "assault", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "loaders", gates: ["north", "northwest"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "wagon-row", gates: ["east", "northeast"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "ram", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "defend" },
      cap: 4,
      beats: [
        { id: "chase", gates: ["north", "northeast"], trigger: { at: 0 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "command", gates: ["northwest"], trigger: { left: 2 }, units: [{ unit: "command", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "side-gate", gates: ["west", "northwest"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 4 }, { unit: "fast", sp: 2 }] },
        { id: "crane-line", gates: ["north", "northeast"], trigger: { left: 2 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "wedge", gates: ["northeast", "east"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "breakers", gates: ["west", "north"], trigger: { left: 2 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "shield" }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "carts", gates: ["east", "northeast"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "gate-crowd", gates: ["northwest", "northeast"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }] },
        { id: "last-shift", gates: ["northwest", "north"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
      ],
    },
  ],
});
