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
    spec: variant("asymmetry", { outline: polygon([[-24, -18], [-10, -22], [14, -22], [24, -18], [23, 12], [10, 22], [-14, 21], [-24, 10]]) }),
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

export const BOSS_FIXTURES = Object.freeze([
  arena({ ...P, name: "fixture · identity · no boss", level: 4 }),
  arena({ ...P, name: "fixture · identity · boss gate", level: 4, boss: { gate: "south", floor: circle(-6, -18, 5) } }),
  arena({ ...P, name: "fixture · identity · duel floor", level: 4, boss: { gate: "north", floor: circle(-2, -12, 6) } }),
]);
