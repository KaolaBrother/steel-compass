import { ammoDump, arc, arena, awning, barrel, block, box, circle, gate, polygon, polyline, surface, topple, wall } from "../arena/spec.mjs";
import { lane, round } from "./shapes.mjs";

function ringRail(left, right, top, bottom, r) {
  const out = [];
  const bend = (cx, cy, from) => {
    for (let k = 0; k <= 6; k += 1) {
      const a = ((from - k * 15) * Math.PI) / 180;
      out.push([round(cx + Math.cos(a) * r), round(cy + Math.sin(a) * r)]);
    }
  };
  bend(left + r, top + r, 270);
  bend(left + r, bottom - r, 180);
  bend(right - r, bottom - r, 90);
  bend(right - r, top + r, 0);
  return out;
}

const RING = ringRail(-27, 27, -19, 9, 9);
const NORTH_FORK = [6, -19];
const SOUTH_FORK = [-10, 9];
const JOIN = [18, -19];
const TURN = RING.findIndex(([x, y]) => x === -18 && y === 9);
const HOME = [JOIN, NORTH_FORK, ...RING.slice(0, TURN + 1), SOUTH_FORK, ...RING.slice(TURN + 1, -1)];

export const RING_RAIL = Object.freeze({
  entry: [[37, -24], [31, -22.4], [25, -20.2], JOIN],
  loop: HOME,
  spurs: [
    { name: "煤场岔线", lever: [9.4, -14.6], path: [NORTH_FORK, [1, -18.2], [-4, -15.6], [-8.4, -11.8], [-11.6, -7.2]] },
    { name: "货台岔线", lever: [-13.4, 14], path: [SOUTH_FORK, [-5, 9.8], [0, 12.2], [5, 15.6], [10.6, 18]] },
  ],
});

export const RING_LINE = arena({
  level: 3,
  name: "环城铁路 · Ring Line",
  biome: "city",
  look: "courtyard",
  landmark: "the ring railway round the roundhouse",
  tacticalIdea: "an armoured train circles the town — throw a switch and it runs into a siding with its boiler bare",
  size: { w: 84, h: 68 },
  outline: polygon([[-41, -16], [-32, -31], [-4, -33], [24, -33], [40, -26], [41, 4], [32, 26], [10, 33], [-18, 32], [-38, 20]]),
  terrain: [
    surface({ kind: "road", shape: lane([-20, -30], [-20, -21.4], 6) }),
    surface({ kind: "road", shape: lane([8, 11.6], [2, 32], 6) }),
    surface({ kind: "road", shape: lane([-40, 0], [-29.4, -2], 6) }),
  ],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(3, -3, 4.6, 190, 350) }),
    block({ material: "masonry", height: "full", shape: circle(3, -2, 1.5) }),
    block({ material: "masonry", height: "full", shape: box(16, -8.6, 5, 2.4, 24) }),
    block({ material: "timber", height: "full", shape: box(-18.4, -2, 4.6, 2.2, 66) }),
    block({ material: "timber", height: "full", shape: box(16.8, 1.6, 4.4, 2.2, -34) }),
    block({ material: "steel", height: "full", shape: box(-13, 2.2, 3.4, 2, 12) }),
    block({ material: "steel", height: "full", shape: circle(-13.2, -4.6, 0.7) }),
    block({ material: "steel", height: "full", shape: circle(12.6, 18.9, 0.7) }),
    block({ material: "masonry", height: "full", shape: box(-24, 18, 5, 2.4, -24) }),
    block({ material: "masonry", height: "full", shape: box(22, 17, 5, 2.4, 32) }),
    block({ material: "timber", height: "full", shape: box(-34, 8, 4, 2.2, 74) }),
    block({ material: "timber", height: "full", shape: box(34.6, -10, 4, 2.2, 82) }),
    block({ material: "masonry", height: "full", shape: box(-8, -25.6, 5, 2.2, 8) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-5.4, 18], [-1.6, 17.2], [2, 18.4]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[-20.6, 13.4], [-17.8, 12.4]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[8.6, -23.6], [12.4, -24.4]]) }),
  ],
  props: [
    topple({ form: "tower", at: [-3.4, -4.4], falls: [[-0.7, 0.71], [0.3, -0.95]], becomes: "wall" }),
    ammoDump(-6.4, -7, 40),
    ammoDump(14.6, 14.4, -20),
    barrel(20.6, -13.4),
    barrel(-22.6, -13.6),
    barrel(-21.8, -14.8),
  ],
  cover: [
    awning(box(-30, 14, 3.4, 2, 20)),
    awning(box(29, 12.6, 3.4, 2, -30)),
    awning(box(20.4, -27, 3.6, 2, 6)),
  ],
  lamps: [[3, -2], [-11, 12], [9, 15], [-22, -10], [22, -12], [-30, -4], [31, 2], [-2, 26]],
  markers: {
    start: [-2, 26.5],
    beacon: null,
    gates: [gate("tunnel", [35.6, -20.6]), gate("north", [2, -29]), gate("northwest", [-24, -26]), gate("west", [-36, -8])],
    perches: [],
    supply: [[-7, 22]],
    objectives: [],
    convoy: [],
  },
  boss: { gate: "tunnel", floor: circle(6, 3.4, 3.2), rail: RING_RAIL },
});

export const RING_LINE_MEDALS = Object.freeze([
  Object.freeze({ id: "siding", name: "扳道工", desc: "扳动道岔，把列车引进死路", check: Object.freeze({ event: Object.freeze({ type: "duel-weak-window-opened", cause: "siding" }) }) }),
  Object.freeze({ id: "uncoupled", name: "拆车厢", desc: "打掉列车的全部三节车厢", check: Object.freeze({ event: Object.freeze({ type: "car-destroyed", left: 0 }) }) }),
  Object.freeze({ id: "off-the-rails", name: "让一让", desc: "一次都没被列车撞到", check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "train-rammed", faction: "player" }) })]) }),
  Object.freeze({ id: "own-goal", name: "自己人", desc: "让列车撞上一辆敌方坦克", hint: "火车可不认识车长", secret: true, check: Object.freeze({ event: Object.freeze({ type: "train-rammed", faction: "enemy" }) }) }),
]);

export const RING_LINE_ENCOUNTER = Object.freeze({
  id: "ring-line",
  name: "环城铁路 · 守道岔，拦装甲列车",
  arena: RING_LINE,
  level: 3,
  par: 150,
  medals: RING_LINE_MEDALS,
  aces: 0.08,
  events: Object.freeze(["airdrop", "shelling", "hauler"]),
  phases: [
    {
      objective: { kind: "hold", zones: [{ name: "货台道岔", at: [-13.4, 14], radius: 4, seconds: 10 }, { name: "煤场道岔", at: [9.4, -13.6], radius: 4, seconds: 10 }] },
      cap: 3,
      beats: [
        { id: "platform", gates: ["northwest", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "rail-guard", gates: ["north"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
        { id: "signal-men", gates: ["tunnel", "north"], trigger: { left: 2 }, units: [{ unit: "power", role: "hunter", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "coal-yard", gates: ["northwest", "north"], trigger: { left: 2 }, units: [{ unit: "command", sp: 6 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "support-charge" }] },
        { id: "west-carts", gates: ["west", "northwest"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "late-shift", gates: ["north", "tunnel"], trigger: { left: 2 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }] },
      ],
    },
    {
      objective: { kind: "hunt", boss: "train" },
      beats: [],
    },
  ],
});
