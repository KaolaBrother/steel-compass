import { arc, arena, block, box, circle, gate, objective, polygon, polyline, wall } from "../arena/spec.mjs";
import { PROVING_GROUND } from "../arenas/proving-ground.mjs";

const P = PROVING_GROUND;

function variant(rule, changes) {
  return arena({ ...P, name: `fixture · ${rule}`, ...changes });
}

function swapSolid(index, replacement) {
  return P.solids.map((s, i) => (i === index ? replacement : s));
}

export const RULE_FIXTURES = Object.freeze([
  {
    rule: "reach",
    broken: ["no-pocket", "reach", "two-approaches"],
    spec: variant("reach", {
      solids: [...P.solids, wall({ material: "steel", height: "full", path: arc(-19, 4, 3, 0, 360) })],
      markers: { ...P.markers, objectives: [...P.markers.objectives, objective("yard", [-19, 4])] },
    }),
  },
  {
    rule: "two-approaches",
    broken: ["two-approaches"],
    spec: variant("two-approaches", {
      solids: [...P.solids, block({ material: "steel", height: "full", shape: box(20.3, -7.3, 6.5, 1.6, -16) })],
    }),
  },
  {
    rule: "breach-cost",
    broken: ["breach-cost"],
    spec: variant("breach-cost", { solids: swapSolid(0, wall({ material: "steel", height: "full", path: arc(-2, -12, 1.2, 0, 360) })) }),
  },
  {
    rule: "fair-start",
    broken: ["fair-start"],
    spec: variant("fair-start", { markers: { ...P.markers, perches: [...P.markers.perches, [-9, -13.5]] } }),
  },
  {
    rule: "asymmetry",
    broken: ["asymmetry"],
    spec: variant("asymmetry", {
      outline: polygon([[-24, -18], [-12, -22], [12, -22], [24, -18], [24, 12], [12, 22], [-12, 22], [-24, 12]]),
      terrain: [],
      solids: [
        wall({ material: "masonry", height: "full", path: arc(0, -8, 1.2, 0, 360) }),
        ...[-1, 1].flatMap((side) => [
          block({ material: "steel", height: "full", shape: box(side * 10, -7, 5, 2, side * -45) }),
          block({ material: "rock", height: "full", shape: circle(side * 14, 9, 1.8) }),
          block({ material: "timber", height: "full", shape: box(side * 6, 6, 4, 1.6, side * -35) }),
        ]),
      ],
      props: [],
      cover: [],
      markers: { start: [0, -17], beacon: [0, -8], gates: [gate("north", [0, 18]), gate("west", [-20, 3]), gate("east", [20, 3])], perches: [], supply: [[0, 1]] },
    }),
  },
  {
    rule: "identity",
    broken: ["identity"],
    spec: variant("identity", { landmark: "" }),
  },
  {
    rule: "no-pocket",
    broken: ["no-pocket"],
    spec: variant("no-pocket", { solids: [...P.solids, wall({ material: "steel", height: "full", path: arc(-19, 4, 3, 0, 360) })] }),
  },
  {
    rule: "width",
    broken: ["width"],
    spec: variant("width", {
      solids: [...P.solids, wall({ material: "steel", height: "full", path: polyline([[3, -17.15], [8, -17.15], [8, -19.85], [3, -19.85]]) })],
      markers: { ...P.markers, supply: [...P.markers.supply, [6.5, -18.5]] },
    }),
  },
  {
    rule: "high-ground",
    broken: ["high-ground", "two-approaches"],
    spec: variant("high-ground", { terrain: P.terrain.filter((t, i) => i !== 2) }),
  },
  {
    rule: "not-a-grid",
    broken: ["not-a-grid"],
    spec: variant("not-a-grid", {
      solids: swapSolid(1, wall({ material: "masonry", height: "full", path: polyline([[-4.6, -0.4], [-1.5, -4.3], [2, -5], [5.5, -4.3], [8.1, -1.5]]) }))
        .map((s, i) => (i === 0 ? wall({ material: "masonry", height: "full", path: polyline([[-0.8, -12], [-2, -10.8], [-3.2, -12], [-2, -13.2], [-0.8, -12]]) }) : s)),
    }),
  },
  {
    rule: "budget",
    broken: ["budget"],
    spec: variant("budget", { lamps: [...P.lamps, [0, 0], [1, 9], [-8, 0], [10, -8], [-20, 0]] }),
  },
]);

const YARD = [gate("west", [-28, -14]), gate("north", [0, -25]), gate("east", [28, -16])];

export const FIELD = arena({
  level: 2,
  name: "fixture · field",
  biome: "courtyard",
  landmark: "the walled beacon ring in the south yard",
  tacticalIdea: "hold the ring against three gates on the north edge",
  size: { w: 76, h: 62 },
  outline: polygon([[-38, -12], [-16, -31], [16, -31], [38, -24], [36, 22], [26, 31], [-26, 30], [-38, 21]]),
  terrain: [],
  solids: [
    wall({ material: "masonry", height: "full", path: arc(3, 14, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(-2, 6, 9, 200, 250) }),
    block({ material: "rock", height: "full", shape: circle(14, -4, 2) }),
    block({ material: "steel", height: "full", shape: box(-18, 4, 5, 2, 28) }),
    block({ material: "timber", height: "full", shape: box(20, 9, 4, 1.7, -35) }),
    block({ material: "rock", height: "full", shape: circle(-4, -12, 1.6) }),
  ],
  props: [],
  cover: [],
  lamps: [],
  markers: { start: [-2, 10], beacon: [3, 14], gates: YARD, perches: [], supply: [[-12, 16]] },
});

function field(name, changes) {
  return arena({ ...FIELD, name: `fixture · ${name}`, ...changes });
}

export const STAGE_FIXTURES = Object.freeze([
  {
    rule: "front",
    detail: /^the gates surround the start over /,
    spec: field("front · surrounded", { markers: { ...FIELD.markers, gates: [...YARD, gate("southwest", [-31, 19]), gate("southeast", [31, 19])] } }),
  },
  {
    rule: "front",
    detail: /^gate north is .* m from the start;/,
    spec: field("front · close", { markers: { ...FIELD.markers, gates: YARD.map((g) => (g.name === "north" ? gate("north", [-10, -14]) : g)) } }),
  },
  {
    rule: "gate-room",
    detail: /^gate north opens on /,
    spec: field("gate-room", {
      solids: [...FIELD.solids, block({ material: "steel", height: "full", shape: box(-4.4, -24, 2, 6, 12) }), block({ material: "steel", height: "full", shape: box(4.4, -24, 2, 6, -12) })],
    }),
  },
  {
    rule: "open-ground",
    detail: /^the arena holds /,
    spec: field("open-ground · small", { outline: polygon([[-35, -14], [-24, -29], [14, -29], [33, -20], [31, 18], [18, 24], [-20, 24], [-33, 14]]) }),
  },
  {
    rule: "open-ground",
    detail: / of the land can be driven on;/,
    spec: field("open-ground · cluttered", {
      solids: [...FIELD.solids, ...[[-27, 14], [-22, -4], [-13, 24], [12, 23], [28, 2], [14, -18], [-14, -20], [29, 16]].map(([x, y]) => block({ material: "rock", height: "full", shape: circle(x, y, 4.8) }))],
    }),
  },
]);

export const BOSS_FIXTURES = Object.freeze([
  arena({ ...P, name: "fixture · identity · no boss", level: 4 }),
  arena({ ...P, name: "fixture · identity · boss gate", level: 4, boss: { gate: "south", floor: circle(-6, -18, 5) } }),
  arena({ ...P, name: "fixture · identity · duel floor", level: 4, boss: { gate: "north", floor: circle(-2, -12, 6) } }),
]);
