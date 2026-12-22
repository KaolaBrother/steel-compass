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
  surface,
  wall,
} from "../arena/spec.mjs";
import { band, lane, polar, rampOn } from "./shapes.mjs";

const HUB = [0, 6];
const INNER_RADIUS = 9;
const OUTER_RADIUS = 16;
const START_ANGLE = -165;
const END_ANGLE = 30;
const ROAD = 21.5;

function arcLine(r, from, to, step = 8) {
  const pts = [];
  for (let a = from; a <= to + 1e-9; a += step) pts.push(polar(HUB, r, a));
  return polyline(pts);
}

function convoyPath() {
  const pts = [];
  for (let a = -188; a <= 32 + 1e-9; a += 10) pts.push(polar(HUB, ROAD, a));
  return pts;
}

const START_OUTER = polar(HUB, OUTER_RADIUS, START_ANGLE);
const START_INNER = polar(HUB, INNER_RADIUS, START_ANGLE);
const END_OUTER = polar(HUB, OUTER_RADIUS, END_ANGLE);
const END_INNER = polar(HUB, INNER_RADIUS, END_ANGLE);

export const CRESCENT_TERRACE = Object.freeze({ centre: Object.freeze([...HUB]), inner: INNER_RADIUS, outer: OUTER_RADIUS, from: START_ANGLE, to: END_ANGLE });
export const CRESCENT_HOLD_ZONES = Object.freeze([
  Object.freeze({ name: "弯街天台", at: Object.freeze(polar(HUB, 12.5, -60)), radius: 3.4, seconds: 49 }),
]);

export const STAGE_02 = arena({
  level: 2,
  name: "老城弯街 · Crescent Street",
  biome: "courtyard",
  landmark: "the crescent rooftop terrace over the old street",
  tacticalIdea: "escort along the crescent, then climb either stair and fire over the parapets",
  size: { w: 80, h: 64 },
  outline: polygon([[-38, -8], [-31, -26], [-10, -32], [12, -32], [31, -29], [39, -14], [39, 8], [27, 18], [12, 29], [-8, 32], [-31, 30], [-38, 16]]),
  terrain: [
    plateau({ tier: 1, shape: band(HUB, INNER_RADIUS, OUTER_RADIUS, START_ANGLE, END_ANGLE, 15) }),
    rampOn(START_INNER, START_OUTER, 0.08, 0.92, 5),
    rampOn(END_OUTER, END_INNER, 0.08, 0.92, 5),
    surface({ kind: "road", shape: band(HUB, 18.6, 24.4, -188, 32, 10) }),
    surface({ kind: "road", shape: lane([0, -30], [-1, -17], 5) }),
    surface({ kind: "road", shape: lane([-14, 24], [12, 21], 4) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(...HUB, 2, 80, 248) }),
    wall({ material: "sandbag", height: "low", path: arcLine(17.2, -128, -104) }),
    wall({ material: "sandbag", height: "low", path: arcLine(17.2, -72, -48) }),
    wall({ material: "sandbag", height: "low", path: arcLine(17.2, -18, 6) }),
    wall({ material: "sandbag", height: "low", path: polyline([-142, -132, -122].map((a) => polar(HUB, 25.8, a))) }),
    wall({ material: "sandbag", height: "low", path: polyline([-64, -54, -44].map((a) => polar(HUB, 25.8, a))) }),
    block({ material: "timber", height: "full", shape: box(-14, -25.5, 5, 2.4, -14) }),
    block({ material: "timber", height: "full", shape: box(-9.5, -27.5, 3, 2, 50) }),
    block({ material: "timber", height: "full", shape: box(12, -26, 5, 2.4, 18) }),
    block({ material: "masonry", height: "full", shape: box(17, -25.6, 3.2, 1.8, 18) }),
    block({ material: "timber", height: "full", shape: box(32, -8, 4.4, 2.2, 74) }),
    block({ material: "timber", height: "full", shape: box(29.5, -4, 3, 1.8, 20) }),
    block({ material: "timber", height: "full", shape: box(-31, -10, 4.4, 2.2, -62) }),
    block({ material: "timber", height: "full", shape: box(-4, 24.5, 5, 2.4, -8) }),
    block({ material: "masonry", height: "full", shape: box(-20, 20, 3.6, 1.8, 38) }),
    block({ material: "timber", height: "full", shape: box(22, 19.5, 4, 2, -34) }),
    block({ material: "timber", height: "full", shape: box(2, 13.5, 3.6, 1.6, 24) }),
    block({ material: "masonry", height: "full", shape: circle(24, 24, 0.9) }),
    block({ material: "masonry", height: "full", shape: circle(-27, 15, 0.9) }),
  ],
  props: [barrel(14.3, 1.4), barrel(14.6, 2.4), barrel(-18.5, -14)],
  cover: [awning(box(-28.6, -12.4, 3.4, 2, -62)), awning(box(30, -9.8, 3.5, 2.1, 74)), awning(box(-1, 21.8, 3.2, 2, -8))],
  lamps: [[-20, -16], [0, -13], [20, -14], [27, 6], [6, 20], [-14, 16], [-27, 2], [2, 2]],
  markers: {
    start: [-26, 11],
    beacon: null,
    gates: [gate("northwest", [-23, -23]), gate("north", [1, -26.5]), gate("northeast", [25, -22]), gate("east", [34, 1])],
    perches: [],
    supply: [[16, 21]],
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
    desc: "护送的坦克通关时至少还有 16 点耐久",
    check: Object.freeze([
      Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }),
      Object.freeze({ absent: Object.freeze({ type: "tank-hit", target: 1, sp: Object.freeze({ lt: 16 }) }) }),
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
      objective: { kind: "escort", convoySp: 22 },
      cap: 4,
      beats: [
        { id: "street-head", gates: ["northeast", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "alley-tail", gates: ["northwest", "north"], trigger: { at: 12 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "crescent-block", gates: ["northeast", "east"], trigger: { progress: 0.3 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "rear-scouts", gates: ["northwest", "north"], trigger: { progress: 0.55 }, units: [{ unit: "fast", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "outer-bend", gates: ["northeast", "east"], trigger: { left: 2 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hold", zones: CRESCENT_HOLD_ZONES.map((z) => ({ name: z.name, at: [...z.at], radius: z.radius, seconds: z.seconds })) },
      cap: 5,
      beats: [
        { id: "ramp-rush", gates: ["east", "north"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "two-stairs", gates: ["northwest", "northeast"], trigger: { at: 12 }, units: [{ unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "street-capture", gates: ["east", "northeast"], trigger: { progress: 0.3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "last-alleys", gates: ["northwest", "north", "east"], trigger: { progress: 0.6 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "rooftop-watch", gates: ["northeast", "east"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "alley-rush", gates: ["east", "northeast"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "first-stair", gates: ["east", "north"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "mender", sp: 4 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "terrace-line", gates: ["northeast", "east"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "last-stair", gates: ["east", "northwest"], trigger: { left: 3 }, units: [{ unit: "mortar", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
      ],
    },
  ],
});
