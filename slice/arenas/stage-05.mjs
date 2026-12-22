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
  sluice,
  surface,
  tree,
  wall,
  water,
} from "../arena/spec.mjs";
import { band, polar } from "./shapes.mjs";

const WARD = [0, -3];
const RING = 11.5;
const MOAT_IN = 13;

function moatRadius(azimuth) {
  return 18.2 + 1.3 * Math.cos(((3 * azimuth + 30) * Math.PI) / 180);
}

const GATE_FACING = [0.5, 0.87];

const BATTERY_W = objective("西炮台", polar(WARD, 9, 76), { facing: GATE_FACING, sp: 12 });
const BATTERY_E = objective("东炮台", polar(WARD, 9, 46), { facing: GATE_FACING, sp: 12 });
const KEEP = objective("主堡", [-1, -3.5], { radius: 3.6, seconds: 40 });
const OUTER_WALL = objective("外墙", polar(WARD, 11.5, -70), { seconds: 40 });

export const FORT = Object.freeze({ ward: Object.freeze([...WARD]), wheel: Object.freeze([22.5, -1]), bed: Object.freeze([0, 60, 180, 240].map((a) => Object.freeze(polar(WARD, 16.2, a + 90)))) });

export const STAGE_05 = arena({
  level: 5,
  name: "河畔星堡 · Star Fort",
  biome: "river",
  look: "fort",
  landmark: "the sluice wheel that drains the star moat",
  tacticalIdea: "the causeway is the guns' field; drain the moat and go in under the walls",
  size: { w: 82, h: 66 },
  outline: polygon([[-41, -14], [-33, -29], [-10, -33], [14, -33], [34, -26], [41, -8], [40, 14], [30, 28], [8, 33], [-18, 32], [-37, 24], [-41, 6]]),
  terrain: [
    water({ shape: band(WARD, MOAT_IN, moatRadius, -52, 38), depth: "deep", name: "moat-east" }),
    water({ shape: band(WARD, MOAT_IN, moatRadius, 84, 269), depth: "deep", name: "moat" }),
    water({ shape: polygon([[-42, 6], [-29, 5], [-24, 11], [-26, 18], [-31, 22], [-42, 24]]), depth: "deep", name: "pond" }),
    surface({ kind: "mud", shape: band(WARD, 12.7, (a) => moatRadius(a) + 0.4, 0, 360) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(...WARD, RING, -52, -30) }),
    wall({ material: "masonry", height: "full", path: arc(...WARD, RING, -20, 38) }),
    wall({ material: "masonry", height: "full", path: arc(...WARD, RING, 86, 104) }),
    wall({ material: "masonry", height: "full", path: arc(...WARD, RING, 112, 196) }),
    wall({ material: "masonry", height: "full", path: arc(...WARD, RING, 206, 262) }),
    ...[-25, 108, 201].map((a) => block({ material: "rock", height: "full", shape: box(...polar(WARD, 13, a), 4.4, 2.8, a) })),
    wall({ material: "masonry", height: "full", path: arc(-1, -3.5, 5.4, -72, -12) }),
    wall({ material: "masonry", height: "full", path: arc(-1, -3.5, 5.4, 22, 76) }),
    block({ material: "rock", height: "full", shape: circle(-4.6, 1.2, 1.2) }),
    block({ material: "rock", height: "full", shape: circle(-25, -11, 2) }),
    block({ material: "rock", height: "full", shape: circle(-28, -9, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(27, -16, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(29.6, 12, 2.2) }),
    block({ material: "rock", height: "full", shape: circle(-17, 24, 1.8) }),
    block({ material: "timber", height: "full", shape: box(-20.5, 21.5, 3.4, 1.5, 20) }),
    block({ material: "timber", height: "full", shape: box(-9, 25, 3.6, 1.6, -30) }),
    block({ material: "timber", height: "full", shape: box(24, 20, 4, 1.7, -62) }),
    block({ material: "masonry", height: "full", shape: box(20.5, 23.5, 4, 1.7, 23) }),
    block({ material: "timber", height: "full", shape: box(-13, -26, 3.6, 1.6, 72) }),
    block({ material: "masonry", height: "full", shape: box(16, -25, 4, 1.7, -14) }),
    wall({ material: "sandbag", height: "low", path: polyline([[2, -20.8], [5.5, -21.6], [9, -21]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[4, 22], [8, 22.6], [11, 21.5]]) }),
  ],
  props: [
    sluice({ at: [...FORT.wheel], drains: ["moat", "moat-east"], gate: polyline([[12.9, -2.4], [19.9, -1.8]]) }),
    barrel(-1.5, 5.8),
    barrel(0.5, 8.6),
    barrel(8.4, 1),
    tree({ at: [2, 23.5], falls: [[-0.5, -0.85]], becomes: "wall" }),
    tree({ at: [15, 17.5], falls: [[-0.6, -0.8]], becomes: "low-cover" }),
    ammoDump(-6, -7, 30),
  ],
  cover: [canopy(circle(-26, -6, 3)), fogBank(polygon([[23, 13], [31, 15], [30, 21], [23, 19]]))],
  lamps: [[4, 20], [16, 27], [26, 4], [22, -14], [-22, -4], [2, 2], [-6, -24], [-22, 14]],
  markers: {
    start: [15, 27],
    beacon: null,
    gates: [gate("west", [-34, -15]), gate("north", [3, -27.5]), gate("east", [34.5, -11])],
    perches: [[-25, 25.5]],
    supply: [[-4, 21.5], [-3, -10.5]],
    objectives: [BATTERY_W, BATTERY_E, KEEP, OUTER_WALL],
    convoy: [],
  },
});

export const STAGE_05_MEDALS = Object.freeze([
  Object.freeze({ id: "open-sluice", name: "扳闸", desc: "扳动水闸放干河水", check: Object.freeze({ event: Object.freeze({ type: "prop-triggered", kind: "sluice", state: "draining" }) }) }),
  Object.freeze({ id: "refilled", name: "回水", desc: "让回灌的河水淹毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "drown", faction: "enemy" }) }) }),
  Object.freeze({ id: "rear-post", name: "袭背", desc: "从背后击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "rear" }) }) }),
  Object.freeze({ id: "powder-keg", name: "殉爆", desc: "用连锁爆炸炸毁一辆坦克", hint: "炮台边上堆的东西，比你的炮更响", secret: true, check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
]);

export const STAGE_05_ENCOUNTER = Object.freeze({
  id: "stage-05",
  name: "河畔星堡 · 抽濠破垒",
  arena: STAGE_05,
  level: 5,
  par: 165,
  medals: STAGE_05_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "breach", points: [BATTERY_W, BATTERY_E] },
      cap: 5,
      beats: [
        { id: "watch", gates: ["west", "north"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "sally", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }, { unit: "fast", sp: 2 }] },
        { id: "battery-guard", gates: ["east", "north"], trigger: { left: 3 }, units: [{ unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "aegis", sp: 6 }, { unit: "mortar", sp: 4, carrier: "heavy-shell" }] },
        { id: "relief", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "sortie", gates: ["north", "east"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hold", zones: [KEEP, OUTER_WALL] },
      cap: 4,
      beats: [
        { id: "storm", gates: ["east", "west"], trigger: { at: 0 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "press", gates: ["north"], trigger: { left: 3 }, units: [{ unit: "sapper", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "press-b", gates: ["west"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2, carrier: "freeze" }, { unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "last", gates: ["north"], trigger: { left: 3 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "keep-guard", gates: ["west", "north"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "outer-guard", gates: ["east", "west"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "parapet", gates: ["north", "west"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "flank", gates: ["east", "north"], trigger: { left: 3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "wall-rush", gates: ["west", "east"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "gate-rush", gates: ["north", "east"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
