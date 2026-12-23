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

export const LIGHTHOUSE = Object.freeze([36, 29]);
export const DRAWBRIDGE = Object.freeze({ from: Object.freeze([20.6, -6]), to: Object.freeze([28.4, -6]), width: 4.4 });
export const COASTAL_GUNS = Object.freeze([
  Object.freeze({ name: "西岸炮", at: Object.freeze([-1.6, 12]), facing: Object.freeze([1, 0.15]) }),
  Object.freeze({ name: "北岸炮", at: Object.freeze([12, -4.5]), facing: Object.freeze([-0.1, 1]) }),
]);
export const CONVOY = Object.freeze([[-33, 1], [-24, -5], [-14, -9.5], [-6, -12], [6, -13.5], [19, -12], [31, -12.2], [33.5, -4], [33, 8], [33, 24]].map((p) => Object.freeze(p)));
export const GUNBOAT = Object.freeze({ stations: Object.freeze([[24, 25], [16, 5], [23, 15], [14, 24], [7, 16]].map((p) => Object.freeze(p))) });

export const STAGE_09 = arena({
  level: 9,
  name: "月下港湾 · Moonlit Harbour",
  biome: "siege",
  look: "harbour",
  landmark: "the lighthouse at the end of the east mole, across the basin from the town quay",
  tacticalIdea: "take the convoy over the sandbar on the tide's clock, then turn a coastal gun on the gunboat that no shore gun can hurt",
  size: { w: 82, h: 66 },
  outline: polygon([[-41, -14], [-36, -28], [-6, -32], [16, -32], [40, -31], [41, 2], [40, 32], [8, 33], [-26, 32], [-40, 20]]),
  terrain: [
    water({ shape: polygon([[1, 34], [1, 17], [4, 7], [9, 0], [20, -2], [28, -1.5], [28.5, 24], [29, 34]]), depth: "deep", name: "basin" }),
    water({ shape: polygon([[29.5, 26], [42, 26], [42, 34], [29.5, 34]]), depth: "deep", name: "mouth" }),
    water({ shape: polygon([[-20, 34], [-19, 25], [-11, 22], [-3, 23], [1, 25], [1, 34]]), depth: "deep", name: "dock" }),
    water({ shape: polygon([[21, -2], [28, -1.5], [27.8, -9], [21.4, -9]]), depth: "deep", name: "sound" }),
    water({ shape: polygon([[21.4, -9], [27.8, -9], [27.8, -15.5], [21.4, -15.5]]), depth: "deep", name: "sandbar" }),
    water({ shape: polygon([[21.4, -15.5], [27.8, -15.5], [28.6, -34], [20.8, -34]]), depth: "deep", name: "outer-sound" }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-3, 1, 8, 280, 340) }),
    wall({ material: "masonry", height: "full", path: arc(-22, 8, 7, 200, 280) }),
    block({ material: "rock", height: "full", shape: circle(...LIGHTHOUSE, 1.4) }),
    block({ material: "steel", height: "full", shape: box(-24, -13.5, 4.6, 2.6, 28) }),
    block({ material: "steel", height: "full", shape: box(-37, -4, 3.6, 2.4, -70) }),
    block({ material: "steel", height: "full", shape: box(-7, -20, 5, 2.6, 12) }),
    block({ material: "timber", height: "full", shape: box(-3.2, -18, 3.4, 1.8, 60) }),
    block({ material: "timber", height: "full", shape: box(13, -21, 4, 1.8, -12) }),
    block({ material: "steel", height: "full", shape: box(-14, 2, 4, 2.4, 35) }),
    block({ material: "masonry", height: "full", shape: box(-13, 14, 4, 1.8, 26) }),
    block({ material: "timber", height: "full", shape: box(-30, 21, 4, 2, -24) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-6, 8.5], [-3, 10], [-3.5, 13.5]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[1, -8], [4, -9]]) }),
    wall({ material: "rock", height: "low", path: polyline([[29.6, -1], [29.6, 12], [30, 23]]) }),
  ],
  props: [
    tide({ at: [24.6, -18], bars: ["sandbar"], first: 32 }),
    bridge({ from: [...DRAWBRIDGE.from], to: [...DRAWBRIDGE.to], width: DRAWBRIDGE.width, drawbridge: true }),
    ...COASTAL_GUNS.map((g) => emplacement({ at: [...g.at], facing: [...g.facing], crew: true })),
    barrel(-17, -3),
    barrel(9, -16.5),
    ammoDump(-23.5, -25.5, 10),
  ],
  lamps: [[-4, 16], [8, -7], [-20, -12], [32, -16], [36, 6], [-24, 3], [-12, 19], [36, 22]],
  markers: {
    start: [-26, 11],
    beacon: null,
    gates: [gate("west", [-31, -20.5]), gate("northwest", [-15, -24.8]), gate("north", [6, -26]), gate("mole", [35, -24])],
    perches: [],
    supply: [[-11, 8]],
    objectives: [],
    convoy: CONVOY.map((p) => [...p]),
  },
});

export const STAGE_09_MEDALS = Object.freeze([
  Object.freeze({ id: "clean-convoy", name: "平安护航", desc: "护送全程，车队耐久不低于四分之三", check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "escort", status: "won" }) }), Object.freeze({ absent: Object.freeze({ type: "objective-progress", kind: "escort", sp: Object.freeze({ gte: 0, lt: 13.5 }) }) })]) }),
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
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "escort", convoySp: 18, speed: 1.75, path: CONVOY.map((p) => [...p]) },
      cap: 6,
      beats: [
        { id: "harbour-watch", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "quay-raid", gates: ["north"], trigger: { at: 8 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "mole-ambush", gates: ["mole"], trigger: { at: 18 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "breakwater", gates: ["mole", "west"], trigger: { progress: 0.25 }, units: [{ unit: "rail", sp: 4 }, { unit: "fast", sp: 2 }, { unit: "drone-truck", sp: 6 }] },
        { id: "relief", gates: ["west", "northwest"], trigger: { progress: 0.45 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "last-leg", gates: ["mole", "north"], trigger: { progress: 0.7 }, units: [{ unit: "mortar", sp: 4 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "jetty", gates: ["north", "west"], trigger: { left: 4 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "quay-line", gates: ["northwest", "north"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "drone-truck", sp: 6 }, { unit: "fast", sp: 2 }] },
        { id: "channel", gates: ["mole", "west"], trigger: { left: 4 }, units: [{ unit: "aegis", sp: 6 }, { unit: "copter", sp: 7 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", gunboat: { stations: GUNBOAT.stations.map((p) => [...p]) } },
      cap: 6,
      beats: [
        { id: "shore-party", gates: ["northwest", "west"], trigger: { at: 0 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "gun-raid", gates: ["north", "mole"], trigger: { at: 14 }, units: [{ unit: "rail", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "late-shore", gates: ["west", "northwest"], trigger: { at: 28 }, units: [{ unit: "mortar", sp: 4 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "shore-guard", gates: ["west", "northwest"], trigger: { left: 4 }, units: [{ unit: "mortar", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "marines", gates: ["north", "mole"], trigger: { left: 4 }, units: [{ unit: "copter", sp: 7 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
  ],
});
