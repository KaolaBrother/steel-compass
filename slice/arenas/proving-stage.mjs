import { PROVING_GROUND } from "./proving-ground.mjs";

export const PROVING_STAGE = Object.freeze({
  id: "proving-two-phase",
  name: "试车场 · 两段演习",
  arena: PROVING_GROUND,
  level: 2,
  par: 150,
  phases: [
    {
      objective: { kind: "defend" },
      cap: 3,
      beats: [
        { id: "probe", gates: ["north", "west"], trigger: { at: 0 }, units: [{ unit: "basic", role: "assault" }, { unit: "basic", role: "assault" }, { unit: "fast" }] },
        { id: "push", gates: ["west", "east"], trigger: { left: 1 }, units: [{ unit: "power", role: "assault" }, { unit: "mortar" }, { unit: "basic", role: "hunter", carrier: "repair" }] },
        { id: "late", gates: ["north", "east"], trigger: { at: 40 }, units: [{ unit: "basic", role: "assault" }, { unit: "power", role: "hunter" }] },
      ],
    },
    {
      objective: { kind: "hunt", escape: { gate: "north", after: 45 } },
      beats: [
        { id: "convoy", gates: ["east"], trigger: { at: 0 }, units: [{ unit: "power", role: "hunter", mark: true }, { unit: "basic", role: "hunter" }] },
        { id: "screen", gates: ["north", "west"], trigger: { at: 6 }, units: [{ unit: "fast" }, { unit: "sapper" }, { unit: "basic", role: "assault", carrier: "shield" }] },
        { id: "rear", gates: ["west"], trigger: { left: 1 }, units: [{ unit: "rail" }, { unit: "basic", role: "hunter" }] },
      ],
    },
  ],
});
