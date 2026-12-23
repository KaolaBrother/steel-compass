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
  return [-38 + 76 * t + ACROSS[0] * side, -18.24 + 36.48 * t + ACROSS[1] * side];
}

function canalPiece(t0, t1) {
  const a = onCanal(t0);
  const b = onCanal(t1);
  const off = (p, s) => [Math.round((p[0] + ACROSS[0] * s) * 100) / 100, Math.round((p[1] + ACROSS[1] * s) * 100) / 100];
  return polygon([off(a, -HALF), off(b, -HALF), off(b, HALF), off(a, HALF)]);
}

export const CANAL_BRIDGE = Object.freeze({ from: Object.freeze(onCanal(0.5, -5)), to: Object.freeze(onCanal(0.5, 5)), width: 5.2 });
export const CANAL_CRANE = Object.freeze({ at: Object.freeze(onCanal(0.74, -4.2)), across: ACROSS, inland: Object.freeze([-ACROSS[0], -ACROSS[1]]) });
export const CANAL_FORD = Object.freeze({ from: 0.2, to: 0.33, flow: Object.freeze([AXIS[0] * 0.6, AXIS[1] * 0.6]) });

export const CANAL_PYLONS = Object.freeze([Object.freeze([17, -5.5]), Object.freeze([1.5, -17.5]), Object.freeze([19.5, -20])]);

export const HOLD_ZONES = Object.freeze([
  Object.freeze({ name: "桥头", at: Object.freeze([-5, 9.5]), radius: 3.5, seconds: 40 }),
  Object.freeze({ name: "渡口", at: Object.freeze([-22, 1]), radius: 3.5, seconds: 38 }),
]);

export const STAGE_04 = arena({
  level: 4,
  name: "运河大桥 · Canal Bridge",
  biome: "desert",
  landmark: "the stone bridge over the diagonal canal and the dock crane beside it",
  tacticalIdea: "three ways over the canal — hold the bridge, deny the ford, or drop the crane to make a fourth",
  size: { w: 76, h: 64 },
  outline: polygon([[-38, -20], [-28, -31], [18, -32], [38, -24], [38, 31], [-10, 32], [-19, 27], [-37, 26]]),
  terrain: [
    water({ shape: canalPiece(-0.02, CANAL_FORD.from), depth: "deep" }),
    water({ shape: canalPiece(CANAL_FORD.from, CANAL_FORD.to), depth: "ford", flow: [...CANAL_FORD.flow] }),
    water({ shape: canalPiece(CANAL_FORD.to, 1.02), depth: "deep" }),
    surface({ kind: "road", shape: polygon([[-4, 4.5], [1, 2.5], [-7, 31], [-12, 31]]) }),
    surface({ kind: "road", shape: polygon([[-1, -3], [3.5, -5], [8, -31], [3, -31]]) }),
    surface({ kind: "sand", shape: polygon([[-38, 6], [-24, 4], [-20, 26], [-37, 26]]) }),
    surface({ kind: "sand", shape: polygon([[22, -28], [38, -24], [38, -10], [24, -8]]) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(-10, 15, 5, 300, 400) }),
    wall({ material: "steel", height: "full", path: polyline([[-29, 9], [-26, 13]]) }),
    ...CANAL_PYLONS.map(([x, y]) => block({ material: "steel", height: "full", shape: circle(x, y, 0.7) })),
    block({ material: "steel", height: "full", shape: box(8, 17, 3.4, 2.4, 30) }),
    block({ material: "masonry", height: "full", shape: box(11.5, 20, 4.2, 1.8, -22) }),
    block({ material: "rock", height: "full", shape: circle(26, 22, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(28.6, 20.4, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(-8, -17, 1.8) }),
    block({ material: "timber", height: "full", shape: box(-11, -20.5, 4, 2.4, 24) }),
    block({ material: "timber", height: "full", shape: box(-16, -14.5, 3.6, 1.8, -30) }),
    block({ material: "timber", height: "full", shape: box(27, -12, 4, 2.2, -15) }),
    block({ material: "timber", height: "full", shape: box(25, -6.5, 4, 2, 80) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-10, 6], [-6.5, 5.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[2, 11.5], [5, 13]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-26, -1.5], [-23.5, -3]]) }),
    block({ material: "timber", height: "full", shape: box(-31, 2, 4, 1.8, -20) }),
    block({ material: "timber", height: "full", shape: box(-3, 22, 3.8, 1.8, 60) }),
  ],
  props: [
    bridge({ from: [...CANAL_BRIDGE.from], to: [...CANAL_BRIDGE.to], width: CANAL_BRIDGE.width }),
    topple({ form: "crane", at: [...CANAL_CRANE.at], falls: [[...CANAL_CRANE.across], [...CANAL_CRANE.inland]], becomes: "bridge" }),
    pipeline({ path: polyline([[-20, -20], [-12, -25.5], [-1, -27]]), buried: [[5, 15]] }),
    barrel(13, -3),
    barrel(14, -2.2),
    barrel(-24, 11),
  ],
  lamps: [[-3, 8], [4, -9], [-22, -5], [20, 12], [-14, 22], [28, -4], [12, -25], [-26, -16]],
  weather: sandstorm({ heading: [-0.6, 1] }),
  markers: {
    start: [-17, 19],
    beacon: null,
    gates: [gate("north", [6, -26]), gate("west", [-25, -24]), gate("east", [31, -18]), gate("dock", [32, 5])],
    perches: [],
    supply: [[-16, 11]],
    objectives: HOLD_ZONES.map((z) => objective(z.name, z.at)),
    convoy: [],
  },
  boss: { gate: "north", floor: circle(10.5, -13.5, 6.8) },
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
  par: 160,
  medals: STAGE_04_MEDALS,
  aces: 0.1,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: { kind: "hold", zones: HOLD_ZONES.map((z) => ({ name: z.name, at: [...z.at], radius: z.radius, seconds: z.seconds })) },
      cap: 4,
      beats: [
        { id: "pickets", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "ford-raid", gates: ["west"], trigger: { at: 10 }, units: [{ unit: "fast", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }] },
        { id: "column", gates: ["north", "east"], trigger: { left: 3 }, units: [{ unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "dock-guns", gates: ["dock"], trigger: { at: 32 }, units: [{ unit: "mortar", sp: 4 }, { unit: "drone-truck", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "counter", gates: ["north", "west", "east"], trigger: { progress: 0.4 }, units: [{ unit: "aegis", sp: 6 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "last", gates: ["dock", "east"], trigger: { progress: 0.7 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "lock-guard", gates: ["north", "west"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "bridge-watch", gates: ["west", "north"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "toll-road", gates: ["west", "dock"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "ford-column", gates: ["east", "north"], trigger: { left: 3 }, units: [{ unit: "mender", sp: 4 }, { unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "dock-rush", gates: ["dock", "north"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "warden" },
      beats: [],
    },
  ],
});
