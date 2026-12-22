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
  ramp,
  turntable,
  wall,
} from "../arena/spec.mjs";

export const HUB = Object.freeze([2, 1]);
export const POST = Object.freeze([6.6, -2.2]);
export const BARRELS = Object.freeze([Object.freeze([-23, -7.5]), Object.freeze([21.5, 11])]);
const AXIS = [2, 1];

function housings([cx, cy], [ax, ay], { gap = 2.6, reach = 9, hub = 5 } = {}) {
  const l = Math.hypot(ax, ay);
  const ux = ax / l;
  const uy = ay / l;
  const vx = -uy;
  const vy = ux;
  const c = hub * Math.SQRT1_2 + 0.1;
  const at = (u, v) => [Math.round((cx + ux * u + vx * v) * 100) / 100, Math.round((cy + uy * u + vy * v) * 100) / 100];
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([su, sv]) => block({
    material: "steel",
    height: "full",
    shape: polygon([at(su * gap, sv * (2 * c - gap)), at(su * (2 * c - gap), sv * gap), at(su * reach, sv * gap), at(su * reach, sv * reach * 0.55), at(su * gap, sv * reach * 0.55)]),
  }));
}

function along(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function rampOn(a, b, t0, t1, length) {
  const p = along(a, b, t0);
  const q = along(a, b, t1);
  const ex = q[0] - p[0];
  const ey = q[1] - p[1];
  const l = Math.hypot(ex, ey);
  const ox = (ey / l) * length;
  const oy = (-ex / l) * length;
  return ramp({ from: 0, to: 1, quad: [[p[0] + ox, p[1] + oy], [q[0] + ox, q[1] + oy], q, p] });
}

function catwalk(a, b, from, to, depth, ramps) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l = Math.hypot(ex, ey);
  const ux = ex / l;
  const uy = ey / l;
  const at = (s, d) => [Math.round((a[0] + ux * s - uy * d) * 100) / 100, Math.round((a[1] + uy * s + ux * d) * 100) / 100];
  const front = [at(to, depth), at(from, depth)];
  return {
    shape: [at(from, -0.5), at(to, -0.5), front[0], front[1]],
    ramps: ramps.map(([t0, t1]) => rampOn(front[0], front[1], t0, t1, 4)),
    perch: at(from + (to - from) * 0.5, depth / 2),
  };
}

const CATWALK = catwalk([8, -23], [28, -4], 4, 21, 6.5, [[0.04, 0.34], [0.66, 0.96]]);

export const CRUCIBLE = Object.freeze({ at: Object.freeze([-25.6, -20.6]), path: Object.freeze([[-23.6, -18.4], [-15, -12.5], [-7, -9.5], [-2.5, -6.8]]) });

export const RELAYS = Object.freeze([
  Object.freeze({ name: "西继电器", at: Object.freeze([-15, -2.5]), radius: 3.5, seconds: 32 }),
  Object.freeze({ name: "北继电器", at: Object.freeze([-6, -15.5]), radius: 3.5, seconds: 32 }),
  Object.freeze({ name: "东继电器", at: Object.freeze([17, 8]), radius: 3.5, seconds: 32 }),
]);

export const STAGE_08 = arena({
  level: 8,
  name: "铸造厂 · Foundry Crossfire",
  biome: "citadel",
  look: "foundry",
  landmark: "the turntable where the two conveyor lanes cross on the diagonal",
  tacticalIdea: "time the pour and turn the floor — the two Heavies guard each other's stern until the channel or the disc pulls them apart",
  size: { w: 56, h: 46 },
  outline: polygon([[-28, -23], [8, -23], [28, -4], [28, 22], [-6, 22], [-28, 4]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(CATWALK.shape) }),
    ...CATWALK.ramps,
  ],
  solids: [
    ...housings(HUB, AXIS),
    wall({ material: "masonry", height: "full", path: arc(-14, 9, 4, 200, 320) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-19, -4.5], [-17, -6.2], [-14, -6.5]]) }),
    block({ material: "steel", height: "full", shape: box(-19, 0.5, 4, 2.4, 25) }),
    block({ material: "steel", height: "full", shape: box(-2, 16, 5, 2.6, -15) }),
    block({ material: "steel", height: "full", shape: box(20, -4, 3.5, 2.4, 40) }),
    block({ material: "steel", height: "full", shape: box(-13, -18, 4, 2.4, 10) }),
    block({ material: "steel", height: "full", shape: circle(9.5, 11.6, 1.2) }),
    block({ material: "steel", height: "full", shape: circle(-6, -2, 1.1) }),
    block({ material: "timber", height: "full", shape: box(-21, -11, 4, 1.8, 41) }),
    block({ material: "masonry", height: "full", shape: box(19, 3, 4, 1.8, -23) }),
    block({ material: "timber", height: "full", shape: box(-1, -14, 4, 1.8, -69) }),
    block({ material: "timber", height: "full", shape: box(-11, 0, 3, 1.6, 65) }),
    block({ material: "masonry", height: "full", shape: box(-6, -19.5, 3, 1.6, -18) }),
  ],
  props: [
    turntable({ at: [...HUB], post: [...POST], axis: AXIS }),
    crucible({ at: [...CRUCIBLE.at], path: polyline(CRUCIBLE.path.map((p) => [...p])), first: 14 }),
    ...BARRELS.map(([x, y]) => barrel(x, y)),
    ammoDump(22, 15, 30),
  ],
  lamps: [[-20, -9], [-10, -4], [4, 12], [16, -8], [22, 6], [-6, -18], [-22, 10], [6, -14]],
  markers: {
    start: [-7, 15],
    beacon: null,
    gates: [gate("north", [-2, -21]), gate("west", [-26, -6]), gate("east", [25, 8]), gate("furnace", [12, 19])],
    perches: [CATWALK.perch],
    supply: [[-6, 7]],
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
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "hold", zones: RELAYS.map((r) => ({ name: r.name, at: [...r.at], radius: r.radius, seconds: r.seconds, form: "relay" })) },
      cap: 6,
      beats: [
        { id: "pickets", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "stack-row", gates: ["west", "east"], trigger: { at: 4 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "lane-rush", gates: ["east"], trigger: { at: 8 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "catwalk", gates: ["north"], trigger: { at: 16 }, units: [{ unit: "rail", sp: 4 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "second-relay", gates: ["west", "east"], trigger: { progress: 0.3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "third-relay", gates: ["north", "east"], trigger: { progress: 0.6 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "late", gates: ["west", "north"], trigger: { at: 60 }, units: [{ unit: "sapper", sp: 4 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "west-watch", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "smelters", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "relay-guard", gates: ["west", "north"], trigger: { left: 4 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "furnace-line", gates: ["east", "north"], trigger: { left: 4 }, units: [{ unit: "rail", sp: 4 }, { unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "east-watch", gates: ["north", "west"], trigger: { left: 4 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }] },
        { id: "slag-road", gates: ["west", "east"], trigger: { left: 4 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "crane-row", gates: ["north", "east"], trigger: { left: 4 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "ash-gang", gates: ["east", "west"], trigger: { left: 4 }, units: [{ unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "ladle-crew", gates: ["north", "west"], trigger: { left: 4 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "hunt" },
      cap: 6,
      beats: [
        { id: "furnaces", gates: ["furnace"], trigger: { at: 0 }, units: [{ unit: "armor", role: "twin", mark: true }] },
        { id: "furnace-mate", gates: ["furnace"], trigger: { at: 3 }, units: [{ unit: "armor", role: "twin", mark: true }] },
        { id: "stokers", gates: ["east", "west"], trigger: { at: 6 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "last", gates: ["north", "east"], trigger: { progress: 0.5 }, units: [{ unit: "power", role: "hunter", sp: 6, carrier: "shield" }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
      ],
    },
  ],
});
