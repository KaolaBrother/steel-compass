import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  bridge,
  circle,
  emplacement,
  gate,
  polygon,
  polyline,
  tide,
  wall,
  water,
} from "../arena/spec.mjs";

export const LIGHTHOUSE = Object.freeze([26, 20.5]);
export const DRAWBRIDGE = Object.freeze({ from: Object.freeze([15.6, -9]), to: Object.freeze([23.4, -9]), width: 4.4 });
export const COASTAL_GUNS = Object.freeze([
  Object.freeze({ name: "西岸炮", at: Object.freeze([0.4, 6.5]), facing: Object.freeze([1, 0.15]) }),
  Object.freeze({ name: "南岸炮", at: Object.freeze([11, -7.5]), facing: Object.freeze([-0.1, 1]) }),
]);
export const CONVOY = Object.freeze([[-12.5, -14], [-4, -14.3], [6, -13.6], [14, -14], [26, -14.3], [26, -6], [25.6, 6], [25.6, 15.5]].map((p) => Object.freeze(p)));
export const GUNBOAT = Object.freeze({ stations: Object.freeze([[20, 21], [14, 2], [19, 12], [12, 19], [6, 12]].map((p) => Object.freeze(p))) });

export const STAGE_09 = arena({
  level: 9,
  name: "月下港湾 · Moonlit Harbour",
  biome: "siege",
  look: "harbour",
  landmark: "the lighthouse at the end of the east mole, across the basin from the town quay",
  tacticalIdea: "take the convoy over the sandbar on the tide's clock, then turn a coastal gun on the gunboat that no shore gun can hurt",
  size: { w: 60, h: 46 },
  outline: polygon([[-30, -6], [-14, -23], [12, -22], [29, -21], [30, 0], [29, 22], [6, 23], [-29, 22]]),
  terrain: [
    water({ shape: polygon([[2, 24], [2, 10], [4, 3], [8, -4], [16, -5.5], [22, -5], [22, 17], [23, 24]]), depth: "deep", name: "basin" }),
    water({ shape: polygon([[23, 18], [30, 18], [30, 24], [23, 24]]), depth: "deep", name: "mouth" }),
    water({ shape: polygon([[-14, 24], [-13, 16], [-7, 13.5], [0, 14.5], [2, 16], [2, 24]]), depth: "deep", name: "dock" }),
    water({ shape: polygon([[16, -5.5], [22, -5], [22.5, -12], [16.5, -12]]), depth: "deep", name: "sound" }),
    water({ shape: polygon([[16.5, -12], [22.5, -12], [22.5, -17], [16.5, -17]]), depth: "deep", name: "sandbar" }),
    water({ shape: polygon([[16.5, -17], [22.5, -17], [23, -24], [16, -24]]), depth: "deep", name: "outer-sound" }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-2, -4, 7, 280, 350) }),
    wall({ material: "masonry", height: "full", path: arc(-17, 8, 6, 200, 290) }),
    block({ material: "rock", height: "full", shape: circle(...LIGHTHOUSE, 1.4) }),
    block({ material: "steel", height: "full", shape: box(-23, -4, 5, 3, 28) }),
    block({ material: "timber", height: "full", shape: box(-9, 12, 4, 2.4, -24) }),
    block({ material: "steel", height: "full", shape: box(-6, -10, 4.5, 2.6, 8) }),
    block({ material: "steel", height: "full", shape: box(-8, -18, 4, 2.4, 22) }),
    block({ material: "steel", height: "full", shape: box(-19, -9.5, 3.6, 2.6, 20) }),
    block({ material: "steel", height: "full", shape: box(-10, -5, 3.6, 2.6, 35) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4, 3], [-1, 5], [-1.5, 8]]) }),
    wall({ material: "rock", height: "low", path: polyline([[23.2, -3.5], [23.2, 8], [23.5, 16.5]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[3, -9], [5.5, -10]]) }),
    block({ material: "masonry", height: "full", shape: box(-11, 6, 4, 1.7, 26) }),
    block({ material: "timber", height: "full", shape: box(-1, -4, 3.5, 1.8, -28) }),
    block({ material: "timber", height: "full", shape: box(8, -18, 4, 1.8, 12) }),
  ],
  props: [
    tide({ at: [19.5, -19], bars: ["sandbar"], first: 20 }),
    bridge({ from: [...DRAWBRIDGE.from], to: [...DRAWBRIDGE.to], width: DRAWBRIDGE.width, drawbridge: true }),
    ...COASTAL_GUNS.map((g) => emplacement({ at: [...g.at], facing: [...g.facing], crew: true })),
    barrel(-12, -2),
    barrel(7, -10),
    ammoDump(-14, -18, 10),
  ],
  lamps: [[-2, 9], [8, -9], [-14, -12], [24, -12], [25, 4], [-18, 2], [-6, 18], [27, 14]],
  markers: {
    start: [-15.5, -11.5],
    beacon: null,
    gates: [gate("west", [-27, 2]), gate("north", [-21, 19]), gate("south", [2, -21]), gate("mole", [27.5, -9])],
    perches: [],
    supply: [[-8, 4]],
    objectives: [],
    convoy: CONVOY.map((p) => [...p]),
  },
});

export const STAGE_09_MEDALS = Object.freeze([
  Object.freeze({ id: "clean-convoy", name: "无损护航", desc: "车队不受任何损伤完成护送", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "escort", status: "won" }) }), Object.freeze({ absent: Object.freeze({ type: "objective-progress", kind: "escort", sp: Object.freeze({ gte: 0 }) }) })]) }),
  Object.freeze({ id: "bridge-drop", name: "吊桥", desc: "让敌人从吊桥上坠落", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "fall", faction: "enemy" }) }) }),
  Object.freeze({ id: "quick-sink", name: "三炮沉船", desc: "三炮之内击沉炮艇", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "hunt", status: "won" }) }), Object.freeze({ state: Object.freeze({ "gunboat.salvo": Object.freeze({ lte: 3 }) }) })]) }),
  Object.freeze({ id: "tide-grave", name: "潮葬", desc: "让涨起的潮水吞没一辆坦克", hint: "潮水会回来，有些车不会看时间", secret: true, check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "drown", faction: "enemy" }) }) }),
]);

export const STAGE_09_ENCOUNTER = Object.freeze({
  id: "stage-09",
  name: "月下港湾 · 护送灯塔，猎杀炮艇",
  arena: STAGE_09,
  level: 9,
  par: 185,
  medals: STAGE_09_MEDALS,
  aces: 0.13,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "escort", convoySp: 14, speed: 1.75, path: CONVOY.map((p) => [...p]) },
      cap: 6,
      beats: [
        { id: "harbour-watch", gates: ["south", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "quay-raid", gates: ["south"], trigger: { at: 8 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "mole-ambush", gates: ["mole"], trigger: { at: 18 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "breakwater", gates: ["mole", "west"], trigger: { progress: 0.25 }, units: [{ unit: "rail", sp: 4 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "relief", gates: ["west", "north"], trigger: { progress: 0.45 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "last-leg", gates: ["mole", "south"], trigger: { progress: 0.7 }, units: [{ unit: "mortar", sp: 4 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "jetty", gates: ["south", "west"], trigger: { left: 4 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "quay-line", gates: ["north", "south"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "mortar", sp: 4 }, { unit: "fast", sp: 2 }] },
        { id: "channel", gates: ["mole", "west"], trigger: { left: 4 }, units: [{ unit: "aegis", sp: 6 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", gunboat: { stations: GUNBOAT.stations.map((p) => [...p]) } },
      cap: 6,
      beats: [
        { id: "shore-party", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "gun-raid", gates: ["south", "mole"], trigger: { at: 14 }, units: [{ unit: "rail", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "late-shore", gates: ["west", "north"], trigger: { at: 28 }, units: [{ unit: "mortar", sp: 4 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "shore-guard", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "mortar", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "marines", gates: ["south", "mole"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
  ],
});
