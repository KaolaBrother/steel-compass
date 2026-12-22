import { arc, arena, awning, barrel, block, box, circle, gate, polygon, polyline, tower, wall, water } from "../arena/spec.mjs";

const DEG = Math.PI / 180;
const PLAZA = 16;
const STREETS = [
  { name: "north", angle: -95, width: 6.6, length: 5, bend: 40, leg: 6 },
  { name: "northeast", angle: -38, width: 6.2, length: 5, bend: 45, leg: 6 },
  { name: "east", angle: 18, width: 7, length: 5, bend: 40, leg: 6 },
  { name: "southwest", angle: 128, width: 6.2, length: 5, bend: -50, leg: 8 },
  { name: "west", angle: 196, width: 6.6, length: 5, bend: -45, leg: 6 },
];

const round = (v) => Math.round(v * 100) / 100;
const dir = (deg) => [Math.cos(deg * DEG), Math.sin(deg * DEG)];

function streetLine(s) {
  const d = dir(s.angle);
  const e = dir(s.angle + s.bend);
  const kink = [d[0] * (PLAZA + s.length), d[1] * (PLAZA + s.length)];
  const end = [kink[0] + e[0] * s.leg, kink[1] + e[1] * s.leg];
  return { d, e, kink, end };
}

function streetSide(s, side) {
  const { d, e, kink, end } = streetLine(s);
  const h = (s.width / 2) * side;
  const n1 = [-d[1], d[0]];
  const n2 = [-e[1], e[0]];
  const m = [n1[0] + n2[0], n1[1] + n2[1]];
  const ml = Math.hypot(m[0], m[1]);
  const k = h / ((m[0] / ml) * n1[0] + (m[1] / ml) * n1[1]);
  const t0 = Math.sqrt(PLAZA * PLAZA - (s.width / 2) ** 2);
  return [
    [round(d[0] * t0 + n1[0] * h), round(d[1] * t0 + n1[1] * h)],
    [round(kink[0] + (m[0] / ml) * k), round(kink[1] + (m[1] / ml) * k)],
    [round(end[0] + n2[0] * h), round(end[1] + n2[1] * h)],
  ];
}

function plazaOutline() {
  const pts = [];
  const norm = (a) => ((a % 360) + 360) % 360;
  const ordered = STREETS.map((s) => ({ ...s, angle: norm(s.angle), half: Math.asin(s.width / 2 / PLAZA) / DEG })).sort((a, b) => a.angle - b.angle);
  for (let k = 0; k < ordered.length; k += 1) {
    const s = ordered[k];
    const next = ordered[(k + 1) % ordered.length];
    pts.push(...streetSide(s, -1), ...streetSide(s, 1).reverse());
    const from = s.angle + s.half;
    let to = next.angle - next.half;
    if (to <= from) to += 360;
    const steps = Math.max(1, Math.round((to - from) / 14));
    for (let j = 1; j < steps; j += 1) {
      const a = (from + ((to - from) * j) / steps) * DEG;
      pts.push([round(Math.cos(a) * PLAZA), round(Math.sin(a) * PLAZA)]);
    }
  }
  return polygon(pts);
}

function streetGate(s) {
  const { e, end } = streetLine(s);
  return gate(s.name, [round(end[0] - e[0] * 2.5), round(end[1] - e[1] * 2.5)]);
}

export const STAGE_01 = arena({
  level: 1,
  name: "集市广场 · Market Plaza",
  biome: "courtyard",
  landmark: "the fountain and the bell tower",
  tacticalIdea: "the plaza is round and has no back wall — keep turning",
  size: { w: 54, h: 54 },
  outline: plazaOutline(),
  terrain: [water({ shape: circle(0, 0, 3.4), depth: "deep" })],
  solids: [
    block({ material: "rock", height: "full", shape: circle(0, 0, 1.2) }),
    wall({ material: "masonry", height: "full", path: arc(0, 0, 10, 202, 258) }),
    wall({ material: "masonry", height: "full", path: arc(3.4, 10.6, 1.2, 0, 360) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-14.5, 9.5], [-12.5, 11.5]]) }),
    block({ material: "timber", height: "full", shape: box(12.8, 7.8, 3, 1.8, 121) }),
    block({ material: "timber", height: "full", shape: box(-12.8, -8.2, 3, 1.8, -57) }),
    block({ material: "timber", height: "full", shape: box(-8, 4, 3.6, 1.6, 31) }),
    block({ material: "timber", height: "full", shape: box(6, -8, 4, 1.8, -32) }),
    block({ material: "masonry", height: "full", shape: box(10, 1, 3.2, 1.6, 74) }),
    block({ material: "timber", height: "full", shape: box(-5, 10, 3, 1.5, -36) }),
  ],
  props: [
    barrel(-4.5, -11.5),
    barrel(-3.4, -12),
    tower({ at: [14, -5.2], falls: [[-1, 0.15], [-0.45, 1]], becomes: "low-cover" }),
  ],
  cover: [
    awning(box(-5.1, -10.1, 3.4, 2.1, 24)),
    awning(box(10.8, 2.2, 3.2, 2, -18)),
    awning(box(-10.8, 1.8, 3.2, 2, 32)),
  ],
  lamps: [[5, -5], [-5, 4], [10, 9], [-9, -9]],
  markers: {
    start: [-1.5, 6.5],
    beacon: [3.4, 10.6],
    gates: STREETS.map(streetGate),
    perches: [],
    supply: [[-6, -2]],
  },
});

export const STAGE_01_MEDALS = Object.freeze([
  Object.freeze({ id: "bell-toll", name: "塔落", desc: "用倒塌的钟楼砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({ id: "drum-bloom", name: "桶爆", desc: "用油桶连锁炸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "chain" }) }) }),
  Object.freeze({ id: "banked-shell", name: "弹反", desc: "让炮弹跳弹击毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "ricochet" }) }) }),
  Object.freeze({ id: "ace-hunter", name: "斩草除根", desc: "击毁一辆会自愈的王牌敌车", hint: "有一种王牌，伤口会自己长好", secret: true, check: Object.freeze({ event: Object.freeze({ type: "ace-destroyed", trait: "mending" }) }) }),
]);

export const STAGE_01_ENCOUNTER = Object.freeze({
  id: "stage-01",
  name: "集市广场 · 守信标，猎重坦",
  arena: STAGE_01,
  level: 1,
  par: 65,
  medals: STAGE_01_MEDALS,
  aces: 0.07,
  events: Object.freeze(["airdrop", "bombers", "hauler"]),
  phases: [
    {
      objective: { kind: "defend" },
      cap: 4,
      beats: [
        { id: "first-carts", gates: ["north", "east"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "side-streets", gates: ["west", "northeast"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "market-rush", gates: ["southwest", "north"], trigger: { left: 1 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "last-push", gates: ["east", "west", "northeast"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "fruit-stalls", gates: ["west", "north"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "potters", gates: ["east", "southwest"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
        { id: "caravan", gates: ["northeast", "west"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "lantern-row", gates: ["north", "east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
        { id: "spice-lane", gates: ["west", "southwest"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "shield" }] },
        { id: "bell-guard", gates: ["southwest", "east"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hunt" },
      cap: 4,
      beats: [
        { id: "heavy", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "armor", mark: true, sp: 6 }] },
        { id: "escort", gates: ["northeast", "west"], trigger: { at: 15 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "stragglers", gates: ["east", "southwest"], trigger: { progress: 0.5 }, units: [{ unit: "basic", role: "assault", sp: 2, carrier: "repair" }, { unit: "fast", sp: 2 }] },
      ],
    },
  ],
});
