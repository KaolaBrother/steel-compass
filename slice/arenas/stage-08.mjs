import {
  ammoDump,
  arc,
  arena,
  barrel,
  block,
  box,
  circle,
  crucible,
  gate,
  objective,
  plateau,
  polygon,
  polyline,
  turntable,
  wall,
} from "../arena/spec.mjs";
import { rampOn, round } from "./shapes.mjs";

export const HUB = Object.freeze([2, 4]);
export const POST = Object.freeze([6.6, 0.8]);
export const BARRELS = Object.freeze([Object.freeze([-29, -9]), Object.freeze([26, 13])]);
const AXIS = [2, 1];

function housings([cx, cy], [ax, ay], { gap = 2.6, reach = 9, hub = 5 } = {}) {
  const l = Math.hypot(ax, ay);
  const ux = ax / l;
  const uy = ay / l;
  const vx = -uy;
  const vy = ux;
  const c = hub * Math.SQRT1_2 + 0.1;
  const at = (u, v) => [round(cx + ux * u + vx * v), round(cy + uy * u + vy * v)];
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([su, sv]) => block({
    material: "steel",
    height: "full",
    shape: polygon([at(su * gap, sv * (2 * c - gap)), at(su * (2 * c - gap), sv * gap), at(su * reach, sv * gap), at(su * reach, sv * reach * 0.55), at(su * gap, sv * reach * 0.55)]),
  }));
}

function catwalk(a, b, from, to, depth, ramps) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l = Math.hypot(ex, ey);
  const ux = ex / l;
  const uy = ey / l;
  const at = (s, d) => [round(a[0] + ux * s - uy * d), round(a[1] + uy * s + ux * d)];
  const front = [at(to, depth), at(from, depth)];
  return {
    shape: [at(from, -0.5), at(to, -0.5), front[0], front[1]],
    ramps: ramps.map(([t0, t1]) => rampOn(front[0], front[1], t0, t1, 4)),
    perch: at(from + (to - from) * 0.5, depth / 2),
  };
}

const CATWALK = catwalk([38, -5], [36, 25], 2, 23, 7, [[0.04, 0.32], [0.68, 0.96]]);

export const CRUCIBLE = Object.freeze({ at: Object.freeze([-34.5, -28.5]), path: Object.freeze([[-32, -26], [-22, -17], [-12, -9.5], [-4, -5]]) });

export const RELAYS = Object.freeze([
  Object.freeze({ name: "西继电器", at: Object.freeze([-20, 1]), radius: 3.5, seconds: 28 }),
  Object.freeze({ name: "北继电器", at: Object.freeze([1, -9]), radius: 3.5, seconds: 28 }),
  Object.freeze({ name: "东继电器", at: Object.freeze([20, 7]), radius: 3.5, seconds: 28 }),
]);

export const STAGE_08 = arena({
  level: 8,
  name: "铸造厂 · Foundry Crossfire",
  biome: "citadel",
  look: "foundry",
  landmark: "the turntable where the two conveyor lanes cross on the diagonal",
  tacticalIdea: "time the pour and turn the floor — the two Heavies guard each other's stern until the channel or the disc pulls them apart",
  size: { w: 78, h: 64 },
  outline: polygon([[-39, -25], [-31, -32], [12, -32], [30, -29], [38, -18], [36, 25], [24, 31], [-12, 31], [-38, 14]]),
  terrain: [plateau({ tier: 1, shape: polygon(CATWALK.shape) }), ...CATWALK.ramps],
  solids: [
    ...housings(HUB, AXIS),
    wall({ material: "masonry", height: "full", path: arc(-19, 12, 5, 200, 310) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-21.5, -4], [-17.5, -3.6], [-15, -1.4]]) }),
    wall({ material: "masonry", height: "full", path: polyline([[-5.6, -9], [-4.4, -12], [-1.5, -14], [3.5, -14]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[16.4, 2.6], [19.5, 1.6], [23, 2.4]]) }),
    block({ material: "steel", height: "full", shape: box(-29, 3, 4.4, 2.4, 25) }),
    block({ material: "timber", height: "full", shape: box(-31, 6.5, 3, 1.8, -50) }),
    block({ material: "steel", height: "full", shape: box(-4, 20, 5, 2.6, -15) }),
    block({ material: "timber", height: "full", shape: box(0, 22.5, 3, 1.8, 30) }),
    block({ material: "steel", height: "full", shape: box(22, -13, 4.4, 2.4, 40) }),
    block({ material: "masonry", height: "full", shape: box(18.5, -16, 3.4, 1.8, -10) }),
    block({ material: "steel", height: "full", shape: box(-13, -25, 4.4, 2.4, 10) }),
    block({ material: "masonry", height: "full", shape: box(-9.5, -23, 3, 1.6, -40) }),
    block({ material: "steel", height: "full", shape: circle(12, 20, 1.3) }),
    block({ material: "timber", height: "full", shape: box(17, 24.5, 4, 1.8, -23) }),
  ],
  props: [
    turntable({ at: [...HUB], post: [...POST], axis: AXIS }),
    crucible({ at: [...CRUCIBLE.at], path: polyline(CRUCIBLE.path.map((p) => [...p])), first: 14 }),
    ...BARRELS.map(([x, y]) => barrel(x, y)),
    ammoDump(25, 18, 30),
  ],
  lamps: [[-26, -8], [-12, -3], [4, 16], [16, -7], [26, 3], [-3, -21], [-26, 14], [10, -22]],
  markers: {
    start: [-10, 25],
    beacon: null,
    gates: [gate("west", [-31, -14]), gate("north", [-2, -26.5]), gate("furnace", [12, -26]), gate("east", [31, -17])],
    perches: [CATWALK.perch],
    supply: [[-11, 13]],
    objectives: RELAYS.map((r) => objective(r.name, r.at, { form: "relay" })),
    convoy: [],
  },
});

export const STAGE_08_MEDALS = Object.freeze([
  Object.freeze({ id: "turned-apart", name: "转盘分兵", desc: "用转盘把双子坦克分开", check: Object.freeze({ event: Object.freeze({ type: "twins-split", cause: "turntable" }) }) }),
  Object.freeze({ id: "pour-apart", name: "铁水分兵", desc: "用浇注的铁水把双子坦克分开", check: Object.freeze({ event: Object.freeze({ type: "twins-split", cause: "pour" }) }) }),
  Object.freeze({ id: "barrel-chain", name: "铁桶", desc: "用铁桶连锁炸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
  Object.freeze({ id: "hot-iron", name: "一气呵成", desc: "在 135 秒内通关", hint: "铁要趁热打", secret: true, check: Object.freeze({ state: Object.freeze({ outcome: "level-complete", "result.timeSeconds": Object.freeze({ lte: 135 }) }) }) }),
]);

export const STAGE_08_ENCOUNTER = Object.freeze({
  id: "stage-08",
  name: "铸造厂 · 守继电器，猎熔炉双子",
  arena: STAGE_08,
  level: 8,
  par: 180,
  medals: STAGE_08_MEDALS,
  aces: 0.12,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "hold", zones: RELAYS.map((r) => ({ name: r.name, at: [...r.at], radius: r.radius, seconds: r.seconds, form: "relay" })) },
      cap: 5,
      beats: [
        { id: "pickets", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "stack-row", gates: ["west", "east"], trigger: { at: 4 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "lane-rush", gates: ["east"], trigger: { at: 8 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "catwalk", gates: ["north"], trigger: { at: 16 }, units: [{ unit: "rail", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "second-relay", gates: ["west", "east"], trigger: { progress: 0.3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "drone-truck", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "third-relay", gates: ["north", "east"], trigger: { progress: 0.6 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "late", gates: ["west", "north"], trigger: { at: 60 }, units: [{ unit: "sapper", sp: 4 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "west-watch", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "smelters", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "relay-guard", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "furnace-line", gates: ["east", "north"], trigger: { left: 4 }, units: [{ unit: "rail", sp: 4 }, { unit: "power", role: "assault", sp: 6 }, { unit: "drone-truck", sp: 6 }] },
        { id: "east-watch", gates: ["north", "west"], trigger: { left: 4 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }] },
        { id: "slag-road", gates: ["west", "east"], trigger: { left: 4 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "crane-row", gates: ["north", "east"], trigger: { left: 4 }, units: [{ unit: "copter", sp: 8 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "ash-gang", gates: ["east", "west"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "ladle-crew", gates: ["north", "west"], trigger: { left: 4 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "hunt" },
      cap: 6,
      beats: [
        { id: "furnaces", gates: ["furnace"], trigger: { at: 0 }, units: [{ unit: "armor", role: "twin", mark: true, sp: 20 }] },
        { id: "furnace-mate", gates: ["furnace"], trigger: { at: 1.5 }, units: [{ unit: "armor", role: "twin", mark: true, sp: 20 }] },
        { id: "stokers", gates: ["east", "west"], trigger: { at: 6 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "last", gates: ["north", "east"], trigger: { progress: 0.5 }, units: [{ unit: "power", role: "hunter", sp: 6, carrier: "shield" }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
