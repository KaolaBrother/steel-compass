import {
  arc,
  arena,
  awning,
  barrel,
  block,
  box,
  circle,
  gate,
  objective,
  plateau,
  polygon,
  polyline,
  ramp,
  surface,
  wall,
} from "../arena/spec.mjs";

const DEG = Math.PI / 180;
const INNER_RADIUS = 5.2;
const OUTER_RADIUS = 11.8;
const START_ANGLE = -150;
const END_ANGLE = 45;
const ARC_STEP = 15;

const round = (v) => Math.round(v * 100) / 100;
const polar = (r, deg) => [round(2 + Math.cos(deg * DEG) * r), round(-2 + Math.sin(deg * DEG) * r)];

function annularBand(r0, r1, a0, a1, step = ARC_STEP) {
  const pts = [];
  for (let a = a0; a <= a1 + 1e-9; a += step) pts.push(polar(r1, a));
  for (let a = a1; a >= a0 - 1e-9; a -= step) pts.push(polar(r0, a));
  return polygon(pts);
}

function lane(a, b, width) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  const ox = (-dy / l) * (width / 2);
  const oy = (dx / l) * (width / 2);
  return polygon([
    [round(a[0] + ox), round(a[1] + oy)],
    [round(b[0] + ox), round(b[1] + oy)],
    [round(b[0] - ox), round(b[1] - oy)],
    [round(a[0] - ox), round(a[1] - oy)],
  ]);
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

function arcLine(r, a0, a1, step = 8) {
  const pts = [];
  for (let a = a0; a <= a1 + 1e-9; a += step) pts.push(polar(r, a));
  return polyline(pts);
}

function convoyPath() {
  const pts = [];
  for (let a = -138; a <= 62 + 1e-9; a += 10) pts.push(polar(16, a));
  return pts;
}

const START_OUTER = polar(OUTER_RADIUS, START_ANGLE);
const START_INNER = polar(INNER_RADIUS, START_ANGLE);
const END_OUTER = polar(OUTER_RADIUS, END_ANGLE);
const END_INNER = polar(INNER_RADIUS, END_ANGLE);

export const CRESCENT_TERRACE = Object.freeze({ inner: INNER_RADIUS, outer: OUTER_RADIUS, from: START_ANGLE, to: END_ANGLE });
export const CRESCENT_HOLD_ZONES = Object.freeze([
  Object.freeze({ name: "弯街天台", at: Object.freeze(polar(8.5, -30)), radius: 3.2, seconds: 49 }),
]);

export const STAGE_02 = arena({
  level: 2,
  name: "老城弯街 · Crescent Street",
  biome: "courtyard",
  landmark: "the crescent rooftop terrace over the old street",
  tacticalIdea: "escort along the crescent, then climb either stair and fire over the parapets",
  size: { w: 54, h: 50 },
  outline: polygon([[-24, -15], [-17, -23], [-2, -24], [13, -22], [24, -15], [26, -2], [23, 11], [13, 21], [-2, 24], [-15, 20], [-28, 11], [-26, -4]]),
  terrain: [
    plateau({ tier: 1, shape: annularBand(INNER_RADIUS, OUTER_RADIUS, START_ANGLE, END_ANGLE) }),
    rampOn(START_INNER, START_OUTER, 0.08, 0.92, 5),
    rampOn(END_OUTER, END_INNER, 0.08, 0.92, 5),
    surface({ kind: "road", shape: annularBand(13.4, 19.4, -158, 70, 10) }),
    surface({ kind: "road", shape: lane([-22, -1], [-10.5, -9.5], 3.4) }),
    surface({ kind: "road", shape: lane([-21, 6], [3, 3], 3.2) }),
    surface({ kind: "road", shape: lane([-2, 21], [8.5, 8.5], 3.2) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(2, -2, 1.6, 80, 248) }),
    wall({ material: "sandbag", height: "low", path: arcLine(12.9, -96, -72) }),
    wall({ material: "sandbag", height: "low", path: arcLine(12.9, -26, -4) }),
    wall({ material: "sandbag", height: "low", path: arcLine(12.9, 14, 36) }),
    wall({ material: "timber", height: "full", path: polyline([[-19, 12], [-14, 15], [-9, 14]]) }),
    wall({ material: "timber", height: "full", path: polyline([[14, 17], [19, 13], [21, 8]]) }),
    block({ material: "timber", height: "full", shape: box(-20, -8, 4.2, 2.2, -28) }),
    block({ material: "timber", height: "full", shape: box(13, -19, 4.4, 2.4, 32) }),
    block({ material: "timber", height: "full", shape: box(-3, 17, 4.5, 2.1, 18) }),
    block({ material: "timber", height: "full", shape: box(21, -5, 3.5, 2.1, -18) }),
    block({ material: "timber", height: "full", shape: box(-15, 2, 7, 3, -5) }),
    block({ material: "timber", height: "full", shape: box(-5, 12, 6, 3, -30) }),
    block({ material: "timber", height: "full", shape: box(-11, -17, 6, 2.8, -30) }),
    block({ material: "timber", height: "full", shape: box(-14, 10, 5, 2.5, 60) }),
    block({ material: "timber", height: "full", shape: box(18, -15, 5, 2.5, -60) }),
    block({ material: "timber", height: "full", shape: box(-18, 8, 5, 2.5, 60) }),
    block({ material: "timber", height: "full", shape: polygon([[2, 17], [8, 16], [13, 18], [13, 24], [2, 24]]) }),
    block({ material: "masonry", height: "full", shape: circle(17.5, -17.5, 0.9) }),
    block({ material: "masonry", height: "full", shape: circle(16.5, -17.5, 0.9) }),
    block({ material: "masonry", height: "full", shape: circle(21.5, 10.5, 0.9) }),
    block({ material: "masonry", height: "full", shape: circle(-16.5, 11.5, 0.9) }),
    block({ material: "masonry", height: "full", shape: circle(-15.5, 12.5, 0.9) }),
    block({ material: "masonry", height: "full", shape: circle(-12.5, 13.5, 0.9) }),
    block({ material: "timber", height: "full", shape: box(-13, -5, 4, 1.6, -38) }),
    block({ material: "masonry", height: "full", shape: box(-3, 5, 3.4, 1.6, 24) }),
    block({ material: "timber", height: "full", shape: box(5, -5, 3.6, 1.4, 72) }),
    block({ material: "timber", height: "full", shape: box(8, -1, 3.2, 1.4, 30) }),
  ],
  props: [
    barrel(12.6, -4.9),
    barrel(13.0, -3.9),
    barrel(-12.5, -12.2),
  ],
  cover: [
    awning(box(-12.8, -8.2, 3.4, 2, -38)),
    awning(box(15.2, 0.8, 3.5, 2.1, 16)),
    awning(box(1.8, 15.2, 3.2, 2, -24)),
  ],
  lamps: [[-12, -10], [14, -7], [17, 5], [4, 14], [-13, 8], [0, -14]],
  markers: {
    start: [-16, -15],
    beacon: null,
    gates: [gate("west", [-22, 2]), gate("northwest", [-8, 20]), gate("east", [20, 5]), gate("southeast", [21, -11])],
    perches: [],
    supply: [[10.5, 11]],
    objectives: CRESCENT_HOLD_ZONES.map((z) => objective(z.name, z.at, { radius: z.radius, seconds: z.seconds })),
    convoy: convoyPath(),
  },
});

export const STAGE_02_MEDALS = Object.freeze([
  Object.freeze({ id: "roof-shot", name: "居高", desc: "从高台上击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "high" }) }) }),
  Object.freeze({ id: "rear-lane", name: "断后", desc: "从背后击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "rear" }) }) }),
  Object.freeze({
    id: "untouched-convoy",
    name: "护车",
    desc: "护送的坦克通关时至少还有 12 点耐久",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "tank-hit", target: 1, sp: Object.freeze({ lt: 12 }) }) }),
    ]),
  }),
  Object.freeze({ id: "hijack", name: "截货", desc: "拦下并击毁运输车", hint: "有时会有一辆车只顾赶路，从不开炮", secret: true, check: Object.freeze({ event: Object.freeze({ type: "hauler-destroyed" }) }) }),
]);

export const STAGE_02_ENCOUNTER = Object.freeze({
  id: "stage-02",
  name: "老城弯街 · 护车队，守天台",
  arena: STAGE_02,
  level: 2,
  par: 105,
  medals: STAGE_02_MEDALS,
  aces: 0.08,
  events: Object.freeze(["airdrop", "shelling", "hauler"]),
  phases: [
    {
      objective: { kind: "escort", convoySp: 14 },
      cap: 5,
      beats: [
        { id: "street-head", gates: ["southeast", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "alley-tail", gates: ["west", "northwest"], trigger: { at: 12 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "crescent-block", gates: ["southeast", "east"], trigger: { progress: 0.3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "rear-scouts", gates: ["west", "northwest"], trigger: { progress: 0.55 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "outer-bend", gates: ["southeast", "east"], trigger: { left: 2 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hold", zones: CRESCENT_HOLD_ZONES.map((z) => ({ name: z.name, at: [...z.at], radius: z.radius, seconds: z.seconds })) },
      cap: 5,
      beats: [
        { id: "ramp-rush", gates: ["east", "northwest"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "two-stairs", gates: ["west", "southeast"], trigger: { at: 12 }, units: [{ unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "street-capture", gates: ["east", "southeast"], trigger: { progress: 0.3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "last-alleys", gates: ["west", "northwest", "east"], trigger: { progress: 0.6 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "rooftop-watch", gates: ["southeast", "east"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "alley-rush", gates: ["east", "southeast"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "first-stair", gates: ["east", "northwest"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "terrace-line", gates: ["southeast", "east"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "last-stair", gates: ["east", "west"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
      ],
    },
  ],
});
