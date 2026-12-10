import {
  ammoDump,
  arena,
  awning,
  barrel,
  barrier,
  block,
  box,
  bridge,
  canopy,
  circle,
  emplacement,
  gate,
  plateau,
  polygon,
  polyline,
  surface,
  tower,
  wall,
  water,
} from "../../slice/arena/spec.mjs";
import { compileArena } from "../../slice/arena/compile.mjs";
import { PROVING_GROUND } from "../../slice/arenas/proving-ground.mjs";
import { CHUNK_STATES } from "./masonry.mjs";

export const PROVING_ROUTE = Object.freeze([
  [-9.5, -15.5], [-7.5, -13.5], [-5.5, -11.5], [-3.5, -9.5], [-0.5, -8.5], [2.5, -9.5], [5.5, -9.5], [8.5, -8.5],
  [11.5, -9.5], [13.5, -11.5], [14.5, -14.5], [17.5, -14.5], [19.5, -11.5], [19.5, -8.5], [19.5, -5.5], [18.5, -2.5],
  [17.5, 0.5], [16.5, 2.5], [13.5, 2.5], [10.5, 2.5], [7.5, 2.5], [4.5, 2.5], [1.5, 2.5], [-1.5, 2.5], [-3.5, 2.5],
  [-6.5, 1.5], [-9.8, 1.3], [-11, 2.6], [-10.8, 4.8], [-10.5, 7.5], [-10.5, 10.5], [-10.5, 13.5], [-10.5, 16.5],
  [-12.5, 18.5], [-15.5, 18.5], [-16.5, 16.5], [-17.8, 13.8], [-20.5, 11.5], [-20.5, 8.5], [-20.5, 5.5], [-22.5, 2.5],
  [-20.5, -0.5], [-18.5, -2.5], [-18.5, -5.5], [-18.5, -8.5], [-17.5, -11.5], [-15.5, -13.5], [-12.5, -15.5],
].map((p) => Object.freeze(p)));

const ROWS = Object.freeze([-22, -13.5, -5, 3.5, 12, 20.5]);
const COLUMNS = Object.freeze([-24, -14.4, -4.8, 4.8, 14.4, 24]);
const STREETS = Object.freeze([-17.75, -9.25, -0.75, 7.75, 16.25, 23.5]);

function budgetRuns() {
  const runs = [];
  ROWS.forEach((y, row) => {
    const fives = row < 4 ? 3 : 2;
    COLUMNS.forEach((x, column) => {
      const length = column % 2 === 0 && column / 2 < fives ? 10 : 8;
      const angle = (((row + column) % 2 === 0 ? 6 : -6) * Math.PI) / 180;
      const dx = (Math.cos(angle) * length) / 2;
      const dy = (Math.sin(angle) * length) / 2;
      runs.push(wall({ material: "masonry", height: row % 3 === 2 ? "low" : "full", path: polyline([[x - dx, y - dy], [x + dx, y + dy]]) }));
    });
  });
  return runs;
}

function budgetProps() {
  const side = (k) => (k % 2 === 0 ? -26.2 : 26.2);
  const props = [
    tower({ at: [side(0), STREETS[0]], falls: [[1, 0]], becomes: "low-cover" }),
    tower({ at: [side(1), STREETS[1]], falls: [[-1, 0]], becomes: "low-cover" }),
    tower({ at: [side(2), STREETS[2]], falls: [[1, 0]], becomes: "wall" }),
    tower({ at: [side(3), STREETS[3]], falls: [[-1, 0]], becomes: "bridge" }),
    ammoDump(side(1), STREETS[0], 10),
    ammoDump(side(0), STREETS[1], -20),
    ammoDump(side(3), STREETS[2], 0),
    ammoDump(side(2), STREETS[4], 30),
    emplacement({ at: [side(5), STREETS[4]], facing: [-1, 0], capture: true }),
  ];
  props.push(emplacement({ at: [-20, STREETS[5]], facing: [0, -1] }));
  for (let x = -16; x <= 20; x += 4) props.push(barrel(x, STREETS[5]));
  props.push(barrel(-22.3, STREETS[5]));
  props.push(
    barrier({ path: polyline([[22.2, STREETS[5] - 0.6], [22.2, STREETS[5] + 0.6]]), trigger: "timer", period: 6 }),
    barrier({ path: polyline([[23.4, STREETS[5] - 0.6], [23.4, STREETS[5] + 0.6]]), trigger: "switch", at: [23.4, STREETS[5] - 1.2] }),
  );
  props.push(bridge({ from: [-27, 4.6], to: [-27, 10.9], width: 3 }));
  return props;
}

export const BUDGET_ARENA = arena({
  level: 0,
  name: "预算场 · Budget Yard",
  biome: "courtyard",
  landmark: "a lattice of brick walls",
  tacticalIdea: "a render budget at its limits",
  size: { w: 58, h: 51.5 },
  outline: polygon([[-29, -24.5], [-27.5, -26], [27.5, -26], [29, -24.5], [29, 24], [27.5, 25.5], [-27.5, 25.5], [-29, 24]]),
  terrain: [
    plateau({ tier: 1, shape: polygon([[17, -25.5], [28.5, -25.5], [28.5, -23.2], [17, -23.2]]) }),
    water({ shape: polygon([[-28.6, 5.5], [-25.6, 5.5], [-25.6, 10], [-28.6, 10]]), depth: "deep" }),
    water({ shape: polygon([[-25.6, 5.5], [-24, 5.5], [-24, 10], [-25.6, 10]]), depth: "ford", flow: [0, 0.5] }),
    surface({ kind: "sand", shape: circle(0, STREETS[2], 3.4) }),
    surface({ kind: "mud", shape: polygon([[-12, 14.5], [-4, 14.5], [-4, 18], [-12, 18]]) }),
    surface({ kind: "ice", shape: polygon([[8, 14.5], [16, 14.5], [16, 18], [8, 18]]) }),
  ],
  solids: [
    ...budgetRuns(),
    block({ material: "steel", height: "full", shape: box(-24, STREETS[5], 1.6, 1.6) }),
    block({ material: "rock", height: "full", shape: circle(28.1, STREETS[1], 0.7) }),
    block({ material: "rock", height: "full", shape: circle(25.5, STREETS[5], 1) }),
    block({ material: "timber", height: "full", shape: box(28.2, STREETS[3], 0.9, 1.6) }),
    block({ material: "sandbag", height: "low", shape: box(-28.2, STREETS[4], 0.9, 1.6) }),
  ],
  props: budgetProps(),
  cover: [
    canopy(circle(-6, STREETS[2], 1.6)),
    awning(box(-8, STREETS[5], 5, 2.6, 0)),
    awning(box(8, STREETS[5], 5, 2.6, 0)),
  ],
  lamps: [[-20, STREETS[0]], [0, STREETS[0]], [20, STREETS[1]], [-20, STREETS[2]], [20, STREETS[2]], [-20, STREETS[4]], [0, STREETS[3]], [20, STREETS[5]]],
  markers: {
    start: [-20, STREETS[0]],
    beacon: [0, STREETS[2]],
    gates: [gate("north", [0, -24.8]), gate("south", [0, 24.5])],
    perches: [],
    supply: [[0, STREETS[4]]],
  },
});

export function budgetStates(arena) {
  const states = new Array(arena.chunks.length).fill("whole");
  for (const run of arena.view.runs) {
    run.chunks.forEach((id, k) => {
      states[id] = CHUNK_STATES[k % CHUNK_STATES.length];
    });
  }
  return states;
}

function streetLoop(y, west, east, r = 1.7) {
  return [[west, y - r], [(west + east) / 2, y - r], [east, y - r], [east + r, y], [east, y + r], [(west + east) / 2, y + r], [west, y + r], [west - r, y]];
}

export function buildScene(name) {
  if (name === "budget") {
    const compiled = compileArena(BUDGET_ARENA);
    const lanes = [[2, 0, 5.5], [0, 10, 4], [1, 25, 4.5], [2, 50, 5.5], [3, 5, 3.5], [4, 40, 4.2], [4, 0, 4.2]];
    const kinds = ["vanguard", "basic", "fast", "power", "armor", "mortar", "sapper"];
    const tanks = lanes.map(([street, offset, speed], id) => ({
      id,
      faction: id === 0 ? "player" : "enemy",
      kind: kinds[id],
      route: streetLoop(STREETS[street], -21, 21, 1.2),
      offset,
      speed,
      turretRate: (id % 2 === 0 ? 0.9 : -0.7) * (1 - id * 0.05),
      turretPhase: id,
    }));
    return { name, spec: BUDGET_ARENA, compiled, tanks, states: budgetStates(compiled) };
  }
  const compiled = compileArena(PROVING_GROUND);
  const tanks = [{ id: 0, faction: "player", kind: "vanguard", route: PROVING_ROUTE, offset: 0, speed: 5, turretRate: 0.8, turretPhase: 0 }];
  return { name: "proving-ground", spec: PROVING_GROUND, compiled, tanks, states: new Array(compiled.chunks.length).fill("whole") };
}

