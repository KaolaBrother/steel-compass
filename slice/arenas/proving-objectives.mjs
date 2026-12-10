import { PROVING_GROUND } from "./proving-ground.mjs";

export const ESCORT_PROVING = Object.freeze({
  id: "proving-escort",
  name: "试车场 · 护送车队",
  arena: PROVING_GROUND,
  level: 2,
  par: 90,
  phases: [
    {
      objective: { kind: "escort", path: [[-11, -17], [-6, -20], [3, -20], [3, -8.5], [-3, -8.5], [-4.5, -7.8], [-4.5, -6.5], [-6, -5.5], [-6.5, -4.5]] },
      cap: 3,
      beats: [
        { id: "intercept", gates: ["west"], trigger: { at: 0 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault" }] },
        { id: "crossfire", gates: ["east"], trigger: { at: 10 }, units: [{ unit: "power", role: "assault" }, { unit: "basic" }] },
        { id: "tail", gates: ["north"], trigger: { left: 1 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault" }] },
      ],
    },
  ],
});

export const BREACH_PROVING = Object.freeze({
  id: "proving-breach",
  name: "试车场 · 破袭要点",
  arena: PROVING_GROUND,
  level: 2,
  par: 120,
  phases: [
    {
      objective: {
        kind: "breach",
        points: [
          { name: "yard-gun", at: [-2, 4], facing: [-1, 0] },
          { name: "relay", at: [18, -1], facing: [-1, -0.4] },
        ],
      },
      cap: 3,
      beats: [
        { id: "screen", gates: ["west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "hunter" }, { unit: "fast" }] },
        { id: "patrol", gates: ["north", "east"], trigger: { at: 18 }, units: [{ unit: "basic", role: "assault" }, { unit: "power", role: "hunter" }] },
      ],
    },
  ],
});

export const HOLD_PROVING = Object.freeze({
  id: "proving-hold",
  name: "试车场 · 坚守阵地",
  arena: PROVING_GROUND,
  level: 2,
  par: 120,
  phases: [
    {
      objective: {
        kind: "hold",
        zones: [
          { name: "ford-watch", at: [-8, 2], radius: 3, seconds: 5 },
          { name: "relay", at: [18, -1], radius: 3, seconds: 6 },
        ],
      },
      cap: 3,
      beats: [
        { id: "probe", gates: ["west", "north"], trigger: { at: 0 }, units: [{ unit: "fast" }, { unit: "basic", role: "assault" }] },
        { id: "push", gates: ["east"], trigger: { left: 1 }, units: [{ unit: "basic", role: "hunter" }, { unit: "power" }, { unit: "fast" }] },
        { id: "late", gates: ["north"], trigger: { at: 40 }, units: [{ unit: "basic", role: "assault" }, { unit: "sapper" }] },
      ],
    },
  ],
});

export const OBJECTIVE_STAGES = Object.freeze([ESCORT_PROVING, BREACH_PROVING, HOLD_PROVING]);
