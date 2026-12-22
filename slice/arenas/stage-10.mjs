import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  circle,
  collapse,
  gate,
  objective,
  polygon,
  polyline,
  wall,
} from "../arena/spec.mjs";

export const HUB = Object.freeze([-8, 2]);
export const INNER = 7.5;
export const OUTER = 14.5;
export const BATTERY_SP = 200;

function ring(r, from, to) {
  return wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], r, from, to) });
}

function section(r, from, to, side, time) {
  return collapse({ path: arc(HUB[0], HUB[1], r, from, to), side, time });
}

export const SECTIONS = Object.freeze([
  Object.freeze({ ring: OUTER, from: 20, to: 60, side: -1, time: 22 }),
  Object.freeze({ ring: INNER, from: 140, to: 190, side: -1, time: 48 }),
  Object.freeze({ ring: OUTER, from: 230, to: 268, side: -1, time: 75 }),
  Object.freeze({ ring: OUTER, from: 296, to: 334, side: -1, time: 105 }),
  Object.freeze({ ring: OUTER, from: 120, to: 150, side: -1, time: 135 }),
]);

export const BATTERIES = Object.freeze([
  Object.freeze({ name: "北攻城炮", at: Object.freeze([3, 16.5]), facing: Object.freeze([-0.55, -0.83]) }),
  Object.freeze({ name: "东南攻城炮", at: Object.freeze([13, -11]), facing: Object.freeze([-1, 0.7]) }),
]);

export const STAGE_10 = arena({
  level: 10,
  name: "最后的围城 · The Last Siege",
  biome: "siege",
  look: "siege",
  landmark: "the beacon tower inside two breached ring walls whose sections are still falling",
  tacticalIdea: "every ring section that falls opens a lane and crushes what stands outside it — hold the tower, then go out through the breaches for the batteries",
  size: { w: 60, h: 48 },
  outline: polygon([[-30, -10], [-18, -24], [10, -24], [24, -20], [30, -6], [30, 6], [14, 24], [-12, 24], [-28, 22], [-30, 12]]),
  solids: [
    wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], 2.3, 0, 360) }),
    ring(INNER, 10, 90),
    ring(INNER, 122, 196),
    ring(INNER, 228, 284),
    ring(INNER, 316, 340),
    ring(OUTER, 10, 60),
    ring(OUTER, 78, 150),
    ring(OUTER, 168, 210),
    ring(OUTER, 230, 268),
    ring(OUTER, 290, 340),
    block({ material: "steel", height: "full", shape: box(11, 9, 4, 2.6, 30) }),
    block({ material: "rock", height: "full", shape: circle(6, -19, 1.6) }),
    block({ material: "timber", height: "full", shape: box(-19, -18, 4, 2.4, 15) }),
    block({ material: "steel", height: "full", shape: box(-6.5, -15, 3.6, 2.4, -20) }),
    block({ material: "steel", height: "full", shape: box(-4, 20, 4, 3, -30) }),
    block({ material: "timber", height: "full", shape: box(18, 6, 4, 3, -30) }),
    block({ material: "steel", height: "full", shape: box(20, -12, 4, 3, 30) }),
    block({ material: "timber", height: "full", shape: box(-26, -8, 4, 3, 30) }),
    block({ material: "steel", height: "full", shape: box(12, 4, 4, 3, 30) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-20, 19], [-17, 21], [-14, 20.5]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[10, -15], [12.5, -18], [15.5, -19.5]]) }),
    block({ material: "timber", height: "full", shape: box(-24, 12, 4.4, 1.8, 58) }),
    block({ material: "timber", height: "full", shape: box(-11, -19, 4, 1.8, -20) }),
    block({ material: "masonry", height: "full", shape: box(7, -10, 3.6, 1.7, 39) }),
    block({ material: "timber", height: "full", shape: box(13, 15, 4.5, 1.8, -31) }),
    block({ material: "timber", height: "full", shape: box(22, 8, 3.6, 1.8, 75) }),
  ],
  props: [
    ...SECTIONS.map((s) => section(s.ring, s.from, s.to, s.side, s.time)),
    barrel(-20, -15),
    barrel(4, -16),
    ammoDump(-24, 4, 20),
    ammoDump(26, -12, -30),
  ],
  lamps: [[-8, 12], [2, -4], [-18, -4], [-22, 18], [18, 18], [-14, -18], [16, -12], [24, 6]],
  markers: {
    start: [-10, -7.5],
    beacon: [...HUB],
    gates: [gate("north", [-9.5, 21.5]), gate("west", [-27.5, 2]), gate("south", [-4, -21.5]), gate("east", [27.5, -4])],
    perches: [],
    supply: [[4, 8]],
    objectives: BATTERIES.map((b) => objective(b.name, b.at, { facing: b.facing, form: "battery" })),
    convoy: [],
  },
  boss: { gate: "east", floor: circle(19, -3, 6.2) },
});

export const STAGE_10_MEDALS = Object.freeze([
  Object.freeze({ id: "beacon-unscathed", name: "烽火不熄", desc: "信标不受任何损伤完成防守", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "defend", status: "won" }) }), Object.freeze({ absent: Object.freeze({ type: "objective-progress", kind: "defend", sp: Object.freeze({ gte: 0 }) }) })]) }),
  Object.freeze({ id: "wall-crush", name: "塌墙", desc: "用倒塌的城墙砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "crush", faction: "enemy" }) }) }),
  Object.freeze({ id: "unbroken", name: "无损", desc: "破袭炮位不损失一辆坦克", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "breach", status: "won" }) }), Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: Object.freeze({ lte: 1 }) }) })]) }),
  Object.freeze({ id: "shade", name: "挡光", desc: "让别的东西替你挡下城堡王冠的光束", hint: "光再亮，也照不穿一堵墙", secret: true, check: Object.freeze({ event: Object.freeze({ type: "crown-beam-blocked" }) }) }),
]);

export const STAGE_10_ENCOUNTER = Object.freeze({
  id: "stage-10",
  name: "最后的围城 · 守烽火，破攻城炮，战城堡王冠",
  arena: STAGE_10,
  level: 10,
  par: 195,
  medals: STAGE_10_MEDALS,
  aces: 0.14,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "defend" },
      cap: 3,
      beats: [
        { id: "first-assault", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }, { unit: "basic", role: "hunter" }, { unit: "fast" }] },
        { id: "sappers", gates: ["south", "east"], trigger: { at: 18 }, units: [{ unit: "sapper" }, { unit: "basic", role: "hunter", carrier: "support-charge" }] },
        { id: "mortar-line", gates: ["west"], trigger: { at: 40 }, units: [{ unit: "mortar", role: "artillery" }, { unit: "fast" }] },
        { id: "heavy-push", gates: ["east", "north"], trigger: { left: 1 }, units: [{ unit: "power", role: "assault" }, { unit: "basic", role: "hunter", carrier: "repair" }] },
        { id: "last-wave", gates: ["south", "west"], trigger: { at: 70 }, units: [{ unit: "basic", role: "assault" }, { unit: "fast" }] },
        { id: "outer-scouts", gates: ["west", "north"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "east-column", gates: ["south", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "inner-guard", gates: ["north", "south"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "breach-rush", gates: ["west", "east"], trigger: { left: 1 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "tower-watch", gates: ["north", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "siege-line", gates: ["west", "south"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "breach", points: BATTERIES.map((b) => ({ name: b.name, at: [...b.at], facing: [...b.facing], sp: BATTERY_SP, form: "battery", armor: "heavy" })) },
      cap: 3,
      beats: [
        { id: "battery-guard", gates: ["west", "south"], trigger: { at: 0 }, units: [{ unit: "basic", role: "hunter" }, { unit: "basic", role: "assault" }] },
        { id: "rail-tower", gates: ["north"], trigger: { at: 15 }, units: [{ unit: "rail", role: "sniper" }, { unit: "basic", role: "assault" }] },
        { id: "relief", gates: ["east", "south"], trigger: { at: 35 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault", carrier: "shield" }, { unit: "sapper" }] },
        { id: "last-stand", gates: ["north", "west", "east"], trigger: { progress: 0.5 }, units: [{ unit: "basic", role: "hunter" }, { unit: "basic", role: "assault" }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "crown" },
      beats: [],
    },
  ],
});
