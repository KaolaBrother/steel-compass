import { arc, arena, awning, barrel, block, box, canopy, circle, gate, objective, plateau, polygon, polyline, surface, tree, wall, water } from "../arena/spec.mjs";
import { along, lane, rampOn, round } from "./shapes.mjs";

const CAMP = [[-20, -10], [6, -17.6], [19, 3], [-8, 11]];
const DUNE = [[25, -7], [32, -12.6], [44, -10], [43, 11], [27, 9]];

function curtain(k, from, to) {
  const a = CAMP[k];
  const b = CAMP[(k + 1) % CAMP.length];
  return wall({ material: "masonry", height: "full", path: polyline([along(a, b, from), along(a, b, to)].map((p) => p.map(round))) });
}

export const WELLS = Object.freeze([
  Object.freeze({ name: "西井", at: Object.freeze([-11.6, -6.4]), radius: 3.6, seconds: 32 }),
  Object.freeze({ name: "东井", at: Object.freeze([10.4, -3.4]), radius: 3.6, seconds: 32 }),
]);
export const ANVIL_POST = Object.freeze([0.6, -11.4]);

export const OASIS = arena({
  level: 4,
  name: "绿洲营地 · Oasis Camp",
  biome: "desert",
  look: "oasis",
  landmark: "the palm pool inside the walled camp",
  tacticalIdea: "a heavy tank is trapped inside the camp — break in, then drive behind him from well to well",
  size: { w: 80, h: 66 },
  outline: polygon([[-39, -14], [-30, -27], [-6, -33], [20, -32], [34, -25], [40, -8], [39, 14], [28, 28], [6, 33], [-20, 31], [-36, 20]]),
  terrain: [
    plateau({ tier: 1, shape: polygon(DUNE) }),
    rampOn(DUNE[4], DUNE[0], 0.2, 0.7, 5),
    rampOn(DUNE[3], DUNE[4], 0.24, 0.74, 5),
    surface({ kind: "road", shape: lane([-1, 31], [5.6, 7], 6) }),
    surface({ kind: "road", shape: lane([-7, -13.8], [-13, -31], 6) }),
    surface({ kind: "sand", shape: polygon([[-37, 2], [-26, -4], [-21, 8], [-24, 24], [-35, 18]]) }),
    surface({ kind: "sand", shape: polygon([[14, 14], [26, 13], [30, 24], [16, 28]]) }),
    water({ shape: polygon([[-6.4, -5.4], [-1.6, -7.4], [3.6, -5.6], [4.4, -1.6], [0.2, 1.4], [-5.2, 0]]), depth: "deep", name: "pool" }),
  ],
  solids: [
    curtain(0, 0, 0.28),
    curtain(0, 0.7, 1),
    curtain(1, 0, 0.3),
    curtain(1, 0.72, 1),
    curtain(2, 0, 0.32),
    curtain(2, 0.66, 1),
    curtain(3, 0, 0.34),
    curtain(3, 0.76, 1),
    wall({ material: "masonry", height: "full", path: arc(-16.2, -8.8, 1.2, 0, 360) }),
    wall({ material: "masonry", height: "full", path: arc(16, 1.6, 1.2, 0, 360) }),
    wall({ material: "sandbag", height: "low", path: polyline([[0.4, -15.2], [4.2, -14.6]]) }),
    wall({ material: "sandbag", height: "low", path: polyline([[13.6, -9.4], [16.4, -7.6]]) }),
    block({ material: "timber", height: "full", shape: box(-9.4, 4.6, 3.6, 2, 24) }),
    block({ material: "rock", height: "full", shape: circle(-27, -16, 1.8) }),
    block({ material: "rock", height: "full", shape: circle(-24.4, -18, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(18, -23, 1.7) }),
    block({ material: "rock", height: "full", shape: circle(20.6, -21.2, 1.3) }),
    block({ material: "rock", height: "full", shape: circle(-16, 22, 1.7) }),
    block({ material: "timber", height: "full", shape: box(12, 18.6, 4, 2.2, -22) }),
    block({ material: "masonry", height: "full", shape: box(-29.6, 10.6, 3.6, 1.9, 64) }),
  ],
  props: [
    tree({ at: [-8.6, 0.2], falls: [[-0.4, -1], [-1, 0.3]], becomes: "low-cover" }),
    tree({ at: [6.6, -7.4], falls: [[0.8, -0.6], [-0.2, 1]], becomes: "low-cover" }),
    tree({ at: [-0.6, 3.8], falls: [[1, 0.2], [-0.5, 0.9]], becomes: "low-cover" }),
    tree({ at: [-15.6, -18], falls: [[1, 0.1], [0.3, 1]], becomes: "low-cover" }),
    barrel(15.4, 6.2),
    barrel(16.2, 7.4),
    barrel(-21.4, -3.4),
  ],
  cover: [
    canopy(circle(-28.6, 1.4, 3.8)),
    canopy(circle(21.4, 20.6, 3.6)),
    awning(box(-3.4, 7.4, 3.4, 2, -14)),
    awning(box(9.6, 2.2, 3.4, 2, 58)),
  ],
  lamps: [[-10, -11.4], [4.6, -9.6], [-10.6, 1.6], [6.6, 4], [-4, 14], [-22, 12], [20, -10], [-8, -24]],
  markers: {
    start: [-3, 26.5],
    beacon: null,
    gates: [gate("west", [-32.6, -11]), gate("northwest", [-19, -26]), gate("north", [4, -27.4]), gate("northeast", [28, -20.4])],
    perches: [[32, -2]],
    supply: [[4, 15]],
    objectives: WELLS.map((w) => objective(w.name, w.at)),
    convoy: [],
  },
});

export const OASIS_MEDALS = Object.freeze([
  Object.freeze({ id: "first-well", name: "井水不等人", desc: "开战 78 秒内守住西井", check: Object.freeze({ event: Object.freeze({ type: "objective-progress", kind: "hold", cause: "captured", zone: "西井", at: Object.freeze({ lt: 78 }) }) }) }),
  Object.freeze({ id: "palm-fall", name: "棕榈树下", desc: "用倒下的棕榈树砸毁一辆坦克", check: Object.freeze({ event: Object.freeze({ type: "style-kill", kind: "crush" }) }) }),
  Object.freeze({
    id: "anvil-stands",
    name: "打不垮的铁砧",
    desc: "守井时，你和铁砧谁也没倒下",
    check: Object.freeze([Object.freeze({ state: Object.freeze({ outcome: "level-complete" }) }), Object.freeze({ absent: Object.freeze({ type: "ally-destroyed" }) }), Object.freeze({ absent: Object.freeze({ type: "player-destroyed", phase: 1 }) })]),
  }),
  Object.freeze({ id: "hammer-blow", name: "铁锤", desc: "让铁砧从背后击毁一辆坦克", hint: "你把炮口引开，剩下的一锤交给铁砧", secret: true, check: Object.freeze([Object.freeze({ event: Object.freeze({ type: "captive-freed" }) }), Object.freeze({ event: Object.freeze({ type: "tank-hit", faction: "enemy", source: "player", owner: Object.freeze({ gt: 0 }), zone: "rear", sp: Object.freeze({ lte: 0 }) }) })]) }),
]);

export const OASIS_ENCOUNTER = Object.freeze({
  id: "oasis",
  name: "绿洲营地 · 救铁砧，守水井",
  arena: OASIS,
  level: 4,
  par: 145,
  medals: OASIS_MEDALS,
  aces: 0.09,
  events: Object.freeze(["airdrop", "shelling", "bombers", "hauler", "raid"]),
  phases: [
    {
      objective: {
        kind: "rescue",
        captives: [{ name: "铁砧", unit: "armor", at: [...ANVIL_POST], facing: [0.1, -1], sp: 30, seconds: 5, guards: [{ unit: "power", role: "assault", sp: 6, at: [-4.6, -19] }, { unit: "basic", role: "assault", sp: 4, at: [6, -12] }, { unit: "basic", role: "assault", sp: 4, at: [-11.8, -5.6] }] }],
      },
      cap: 5,
      beats: [
        { id: "ring", gates: ["north", "northwest"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "besiegers", gates: ["north", "northeast"], trigger: { left: 2 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "hunter", sp: 2, carrier: "repair" }, { unit: "basic", role: "assault", sp: 2 }] },
        { id: "riders", gates: ["west", "northwest"], trigger: { left: 2 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }] },
        { id: "gate-crew", gates: ["north", "northeast"], trigger: { left: 2 }, units: [{ unit: "power", role: "assault", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "support-charge" }, { unit: "fast", sp: 2 }] },
      ],
    },
    {
      objective: { kind: "hold", zones: WELLS.map((w) => ({ name: w.name, at: [...w.at], radius: w.radius, seconds: w.seconds })) },
      cap: 5,
      beats: [
        { id: "thirst", gates: ["northwest", "west"], trigger: { at: 0 }, units: [{ unit: "power", role: "assault", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "warband", gates: ["north", "northwest"], trigger: { at: 10 }, units: [{ unit: "command", sp: 6 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "basic", role: "assault", sp: 2, carrier: "repair" }] },
        { id: "breachers", gates: ["northeast", "north"], trigger: { left: 3 }, units: [{ unit: "sapper", sp: 4 }, { unit: "power", role: "assault", sp: 4 }, { unit: "drone-truck", sp: 6 }] },
        { id: "dune-riders", gates: ["northeast"], trigger: { left: 3 }, units: [{ unit: "fast", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "shield-camp", gates: ["west", "north"], trigger: { left: 3 }, units: [{ unit: "basic", role: "hunter", sp: 2 }, { unit: "aegis", sp: 6 }, { unit: "basic", role: "assault", sp: 2, carrier: "shield" }] },
        { id: "east-well", gates: ["northeast", "north"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "drone-truck", sp: 6 }, { unit: "power", role: "hunter", sp: 6 }] },
        { id: "sand-rush", gates: ["north", "northeast"], trigger: { left: 3 }, units: [{ unit: "ram", sp: 2 }, { unit: "ram", sp: 2 }, { unit: "basic", role: "hunter", sp: 2, carrier: "heavy-shell" }] },
        { id: "last-drop", gates: ["northwest", "northeast"], trigger: { left: 3 }, units: [{ unit: "sapper", sp: 4 }, { unit: "basic", role: "assault", sp: 2 }, { unit: "fast", sp: 2 }] },
        { id: "stragglers", gates: ["north", "west"], trigger: { left: 3 }, units: [{ unit: "basic", role: "assault", sp: 2 }, { unit: "basic", role: "hunter", sp: 2 }, { unit: "fast", sp: 2 }] },
      ],
    },
  ],
});
