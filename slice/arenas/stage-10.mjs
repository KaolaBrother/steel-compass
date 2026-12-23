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

export const HUB = Object.freeze([-3, 15]);
export const INNER = 9;
export const OUTER = 19;
export const BATTERY_SP = 170;

function ring(r, from, to) {
  return wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], r, from, to) });
}

function section(r, from, to, side, time) {
  return collapse({ path: arc(HUB[0], HUB[1], r, from, to), side, time });
}

export const SECTIONS = Object.freeze([
  Object.freeze({ ring: OUTER, from: 296, to: 326, side: -1, time: 22 }),
  Object.freeze({ ring: INNER, from: 200, to: 248, side: -1, time: 48 }),
  Object.freeze({ ring: OUTER, from: 226, to: 256, side: -1, time: 75 }),
  Object.freeze({ ring: OUTER, from: 342, to: 368, side: -1, time: 105 }),
  Object.freeze({ ring: OUTER, from: 178, to: 204, side: -1, time: 135 }),
]);

export const BATTERIES = Object.freeze([
  Object.freeze({ name: "西北攻城炮", at: Object.freeze([-20, -14]), facing: Object.freeze([0.5, 0.87]) }),
  Object.freeze({ name: "东北攻城炮", at: Object.freeze([13, -17]), facing: Object.freeze([-0.45, 0.89]) }),
]);

export const STAGE_10 = arena({
  level: 10,
  name: "最后的围城 · The Last Siege",
  biome: "siege",
  look: "siege",
  landmark: "the beacon tower behind two half-ring walls whose sections are still falling",
  tacticalIdea: "every ring section that falls opens a lane and crushes what stands outside it — hold the tower, then go out through the breaches for the batteries",
  size: { w: 82, h: 66 },
  outline: polygon([[-40, -14], [-28, -31], [8, -33], [32, -30], [41, -12], [40, 16], [28, 29], [4, 32], [-22, 31], [-39, 20]]),
  solids: [
    wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(HUB[0], HUB[1], 2.3, 0, 360) }),
    ring(INNER, 200, 256),
    ring(INNER, 284, 340),
    ring(OUTER, 178, 204),
    ring(OUTER, 226, 256),
    ring(OUTER, 274, 326),
    ring(OUTER, 342, 368),
    block({ material: "steel", height: "full", shape: box(-28, -7, 4.4, 2.6, 30) }),
    block({ material: "timber", height: "full", shape: box(-33, -1.8, 3, 1.8, -40) }),
    block({ material: "rock", height: "full", shape: circle(-4, -21, 1.9) }),
    block({ material: "rock", height: "full", shape: circle(-1.4, -19.4, 1.3) }),
    block({ material: "steel", height: "full", shape: box(2, -12, 4, 2.4, -20) }),
    block({ material: "masonry", height: "full", shape: box(22, -19.5, 3.6, 1.8, 39) }),
    block({ material: "timber", height: "full", shape: box(30, 6, 4.4, 2, -60) }),
    block({ material: "steel", height: "full", shape: box(23, 2.5, 3.4, 2.4, 70) }),
    wall({ material: "masonry", height: "full", path: polyline([[15.6, -10], [14.2, -7.4], [14.4, -4.4]]) }),
    wall({ material: "masonry", height: "full", path: polyline([[27.6, -19.2], [30.4, -18.6], [32.6, -16.8]]) }),
    block({ material: "timber", height: "full", shape: box(-30, 14, 4.4, 1.8, 58) }),
    block({ material: "timber", height: "full", shape: box(14, 25, 4.4, 1.8, -31) }),
    block({ material: "timber", height: "full", shape: box(-15, 25, 4, 1.8, 20) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-22, -10], [-19, -9], [-16.5, -10.5]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[8.5, -13], [11.5, -12], [14.5, -12.6]]) }),
  ],
  props: [
    ...SECTIONS.map((s) => section(s.ring, s.from, s.to, s.side, s.time)),
    barrel(-24, -18),
    barrel(17, -21),
    ammoDump(-34, 5, 20),
    ammoDump(34, -14, -30),
  ],
  lamps: [[-3, 9], [8, 12], [-14, 12], [-20, -4], [14, -6], [24, 20], [-24, 22], [2, -24]],
  markers: {
    start: [4.4, 13.5],
    beacon: [...HUB],
    gates: [gate("west", [-33, -9]), gate("northwest", [-20, -24.5]), gate("north", [6, -27]), gate("east", [34, -7])],
    perches: [],
    supply: [[8, 21]],
    objectives: BATTERIES.map((b) => objective(b.name, b.at, { facing: b.facing, form: "battery" })),
    convoy: [],
  },
  boss: { gate: "east", floor: circle(25, -7, 7) },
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
  par: 200,
  medals: STAGE_10_MEDALS,
  aces: 0.14,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "defend" },
      cap: 5,
      beats: [
        { id: "first-assault", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "sappers", gates: ["northwest", "east"], trigger: { at: 20 }, units: [{ unit: "sapper", sp: 4 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "mortar-line", gates: ["west"], trigger: { at: 32 }, units: [{ unit: "mortar", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "fast", sp: 2 }] },
        { id: "heavy-push", gates: ["east", "north"], trigger: { left: 3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "drone-truck", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "last-wave", gates: ["northwest", "west"], trigger: { at: 60 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "outer-scouts", gates: ["west", "north"], trigger: { left: 3 }, units: [{ unit: "copter", sp: 7 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "east-column", gates: ["northwest", "east"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "inner-guard", gates: ["north", "northwest"], trigger: { left: 3 }, units: [{ unit: "mender", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "breach-rush", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "tower-watch", gates: ["north", "east"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "rail", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "breach", points: BATTERIES.map((b) => ({ name: b.name, at: [...b.at], facing: [...b.facing], sp: BATTERY_SP, form: "battery", armor: "heavy" })) },
      cap: 6,
      beats: [
        { id: "battery-guard", gates: ["west", "northwest"], trigger: { at: 0 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "rail-tower", gates: ["north"], trigger: { at: 15 }, units: [{ unit: "rail", sp: 4 }, { unit: "drone-truck", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "relief", gates: ["east", "northwest"], trigger: { at: 35 }, units: [{ unit: "fast", sp: 2 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "last-stand", gates: ["north", "west", "east"], trigger: { progress: 0.5 }, units: [{ unit: "copter", sp: 7 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "crown" },
      beats: [],
    },
  ],
});
