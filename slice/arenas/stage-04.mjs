import {
  arc,
  arena,
  barrel,
  block,
  box,
  bridge,
  circle,
  gate,
  objective,
  pipeline,
  polygon,
  polyline,
  sandstorm,
  surface,
  topple,
  wall,
  water,
} from "../arena/spec.mjs";

const AXIS = [0.9, 0.432];
const ACROSS = [-0.432, 0.9];
const HALF = 2.6;

function onCanal(t, side = 0) {
  return [-26 + 52 * t + ACROSS[0] * side, -12.48 + 24.96 * t + ACROSS[1] * side];
}

function canalPiece(t0, t1) {
  const a = onCanal(t0);
  const b = onCanal(t1);
  const off = (p, s) => [Math.round((p[0] + ACROSS[0] * s) * 100) / 100, Math.round((p[1] + ACROSS[1] * s) * 100) / 100];
  return polygon([off(a, -HALF), off(b, -HALF), off(b, HALF), off(a, HALF)]);
}

export const CANAL_BRIDGE = Object.freeze({ from: Object.freeze(onCanal(0.5, -5)), to: Object.freeze(onCanal(0.5, 5)), width: 5.2 });
export const CANAL_CRANE = Object.freeze({ at: Object.freeze(onCanal(0.8, -4.2)), across: ACROSS, inland: Object.freeze([-ACROSS[0], -ACROSS[1]]) });
export const CANAL_FORD = Object.freeze({ from: 0.18, to: 0.31, flow: Object.freeze([AXIS[0] * 0.6, AXIS[1] * 0.6]) });

export const CANAL_PYLONS = Object.freeze([Object.freeze([12.5, -2.5]), Object.freeze([0.8, -14.6])]);

export const HOLD_ZONES = Object.freeze([
  Object.freeze({ name: "桥头", at: Object.freeze([-4.5, 8]), radius: 3.5, seconds: 47 }),
  Object.freeze({ name: "渡口", at: Object.freeze([-13.5, -0.5]), radius: 3.5, seconds: 42 }),
]);

export const STAGE_04 = arena({
  level: 4,
  name: "运河大桥 · Canal Bridge",
  biome: "desert",
  landmark: "the stone bridge over the diagonal canal and the dock crane beside it",
  tacticalIdea: "three ways over the canal — hold the bridge, deny the ford, or drop the crane to make a fourth",
  size: { w: 52, h: 46 },
  outline: polygon([[-26, -14], [-18, -23], [12, -23], [26, -16], [26, 23], [-8, 23], [-14, 18], [-26, 18]]),
  terrain: [
    water({ shape: canalPiece(-0.02, CANAL_FORD.from), depth: "deep" }),
    water({ shape: canalPiece(CANAL_FORD.from, CANAL_FORD.to), depth: "ford", flow: [...CANAL_FORD.flow] }),
    water({ shape: canalPiece(CANAL_FORD.to, 1.02), depth: "deep" }),
    surface({ kind: "road", shape: polygon([[-3, 4], [1, 2], [-6, 23], [-10, 23]]) }),
    surface({ kind: "road", shape: polygon([[-1, -3], [3, -5], [8, -23], [4, -23]]) }),
    surface({ kind: "sand", shape: polygon([[-26, 4], [-14, 2], [-12, 18], [-26, 18]]) }),
    surface({ kind: "sand", shape: polygon([[14, -16], [26, -16], [26, -6], [14, -2]]) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-9, 11, 4, 300, 400) }),
    wall({ material: "steel", height: "full", path: polyline([[-18, 8], [-15, 12]]) }),
    block({ material: "steel", height: "full", shape: box(4, 14, 3.2, 2.4, 30) }),
    block({ material: "steel", height: "full", shape: box(-11, 5, 3, 2.4, -20) }),
    ...CANAL_PYLONS.map(([x, y]) => block({ material: "steel", height: "full", shape: circle(x, y, 0.7) })),
    block({ material: "rock", height: "full", shape: circle(17, 15, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(-3.5, -10.5, 1.5) }),
    block({ material: "rock", height: "full", shape: circle(6.5, -18.5, 1.5) }),
    block({ material: "timber", height: "full", shape: box(-7.5, -13, 4, 2.5, 24) }),
    block({ material: "timber", height: "full", shape: box(18, -11, 3.5, 2.2, -15) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-4, -14], [-1, -16]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-9, 4], [-5.5, 4.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[1, 9.5], [3.5, 10.7]]) }),
    block({ material: "timber", height: "full", shape: box(-19, -2, 4, 1.7, -20) }),
    block({ material: "timber", height: "full", shape: box(-2, 15, 3.6, 1.8, 60) }),
    block({ material: "masonry", height: "full", shape: box(5, 17, 4.5, 1.8, -22) }),
    block({ material: "timber", height: "full", shape: box(18, -5, 4, 2, 42) }),
    block({ material: "timber", height: "full", shape: box(-10, -1, 3.2, 1.4, 65) }),
  ],
  props: [
    bridge({ from: [...CANAL_BRIDGE.from], to: [...CANAL_BRIDGE.to], width: CANAL_BRIDGE.width }),
    topple({ form: "crane", at: [...CANAL_CRANE.at], falls: [[...CANAL_CRANE.across], [...CANAL_CRANE.inland]], becomes: "bridge" }),
    pipeline({ path: polyline([[-13.5, -15.5], [-8, -18.5], [0, -19.5]]), buried: [[4.2, 12.6]] }),
    barrel(10, -1),
    barrel(11, -0.2),
    barrel(-16, 6),
  ],
  lamps: [[-2, 6], [3, -8], [-14, -4], [14, 8], [-10, 16], [20, -2], [10, -18], [-18, -12]],
  weather: sandstorm({ heading: [-0.6, 1] }),
  markers: {
    start: [-14, 14],
    beacon: null,
    gates: [gate("north", [2, -20]), gate("west", [-20, -17]), gate("east", [23, -10]), gate("dock", [22.5, 1])],
    perches: [],
    supply: [[-12, 10]],
    objectives: HOLD_ZONES.map((z) => objective(z.name, z.at)),
    convoy: [],
  },
  boss: { gate: "dock", floor: circle(8, -10, 6.5) },
});

export const STAGE_04_MEDALS = Object.freeze([
  Object.freeze({ id: "span-drop", name: "断桥", desc: "把一辆坦克从断桥上击落", check: Object.freeze({ event: Object.freeze({ type: "tank-hit", cause: "fall", faction: "enemy" }) }) }),
  Object.freeze({ id: "crane-drop", name: "吊臂", desc: "用倒塌的吊臂砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({ id: "span-held", name: "桥在人在", desc: "通关时大桥没有被摧毁", check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "prop-settled", kind: "bridge", state: "destroyed" }) })]) }),
  Object.freeze({ id: "wall-bait", name: "撞晕", desc: "引桥头守卫撞上钢柱或桥台，把它撞晕", hint: "它冲起来，可不会刹车", secret: true, check: Object.freeze({ event: Object.freeze({ type: "warden-charge-ended", stunned: true }) }) }),
]);

export const STAGE_04_ENCOUNTER = Object.freeze({
  id: "stage-04",
  name: "运河大桥 · 守桥头 · 桥头守卫",
  arena: STAGE_04,
  level: 4,
  par: 145,
  medals: STAGE_04_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "hold", zones: HOLD_ZONES.map((z) => ({ name: z.name, at: [...z.at], radius: z.radius, seconds: z.seconds })) },
      cap: 3,
      beats: [
        { id: "pickets", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "ford-raid", gates: ["west"], trigger: { at: 10 }, units: [{ unit: "fast", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "column", gates: ["north", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "dock-guns", gates: ["dock"], trigger: { at: 40 }, units: [{ unit: "mortar", role: "artillery" }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "counter", gates: ["north", "west", "east"], trigger: { progress: 0.5 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault" }, { unit: "fast", sp: 2 }] },
        { id: "last", gates: ["dock", "east"], trigger: { progress: 0.8 }, units: [{ unit: "power", role: "assault" }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "sapper" }] },
        { id: "lock-guard", gates: ["north", "west"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "bridge-watch", gates: ["west", "north"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "toll-road", gates: ["west", "dock"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "ford-column", gates: ["east", "north"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "dock-rush", gates: ["dock", "north"], trigger: { left: 1 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "warden" },
      beats: [],
    },
  ],
});
