import { STAKES } from "./stakes.mjs";

export const UNITS = Object.freeze([
  "basic",
  "fast",
  "power",
  "armor",
  "mortar",
  "rail",
  "bulwark",
]);

export const BOSSES = Object.freeze({
  guard: Object.freeze({ name: "Bridge Guard", alone: true }),
  marshal: Object.freeze({ name: "Missile Marshal", alone: true }),
  crown: Object.freeze({ name: "Citadel Crown", alone: true }),
});

export const PICKUPS = Object.freeze([
  "invincibility",
  "rapid-fire",
  "missile-strike",
  "freeze-enemies",
  "extra-life",
  "air-support",
  "heavy-shell",
  "eagle-ward",
]);

function encounter(level, roster, maxActive, spawnInterval, carriers = [], par = roster.length * STAKES.parPerRosterEntry, revision = 1) {
  return Object.freeze({
    level,
    revision,
    maxActive,
    spawnInterval,
    raidCap: level <= 2 ? 1 : level <= 6 ? 2 : 3,
    par,
    roster: Object.freeze(roster),
    carriers: Object.freeze(carriers.map((entry) => Object.freeze({ ...entry }))),
  });
}

export const ENCOUNTERS = Object.freeze([
  encounter(1, [
    { unit: "basic", intent: "roam" },
    { unit: "basic", intent: "roam" },
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "raid" },
  ], 3, 8, [
    { ordinal: 2, pickup: "invincibility" },
    { ordinal: 4, pickup: "rapid-fire" },
  ], undefined, 2),
  encounter(2, [
    { unit: "fast", intent: "raid" },
    { unit: "fast", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "roam" },
    { unit: "fast", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "fast", intent: "raid" },
    { unit: "basic", intent: "roam" },
  ], 2, 3.5, [
    { ordinal: 2, pickup: "rapid-fire" },
    { ordinal: 5, pickup: "invincibility" },
  ], undefined, 2),
  encounter(3, [
    { unit: "mortar", intent: "hunt" },
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "fast", intent: "raid" },
    { unit: "mortar", intent: "hunt" },
    { unit: "basic", intent: "roam" },
    { unit: "power", intent: "raid" },
    { unit: "fast", intent: "raid" },
    { unit: "basic", intent: "raid" },
  ], 3, 6, [
    { ordinal: 1, pickup: "freeze-enemies" },
    { ordinal: 5, pickup: "missile-strike" },
    { ordinal: 7, pickup: "extra-life" },
  ], undefined, 2),
  encounter(4, [
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "hunt" },
    { unit: "fast", intent: "raid" },
    { unit: "mortar", intent: "hunt" },
    { unit: "basic", intent: "raid" },
    { unit: "fast", intent: "hunt" },
    "guard",
  ], 3, 4, [
    { ordinal: 2, pickup: "rapid-fire" },
    { ordinal: 5, pickup: "invincibility" },
  ], undefined, 2),
  encounter(5, [
    { unit: "rail", intent: "raid" },
    { unit: "basic", intent: "roam" },
    { unit: "basic", intent: "raid" },
    { unit: "fast", intent: "raid" },
    { unit: "power", intent: "raid" },
    { unit: "basic", intent: "hunt" },
    { unit: "rail", intent: "hunt" },
    { unit: "armor", intent: "raid" },
    { unit: "fast", intent: "hunt" },
    { unit: "basic", intent: "raid" },
  ], 3, 3, [
    { ordinal: 1, pickup: "heavy-shell" },
    { ordinal: 5, pickup: "eagle-ward" },
    { ordinal: 8, pickup: "missile-strike" },
  ], undefined, 2),
  encounter(6, [
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "roam" },
    { unit: "mortar", intent: "hunt" },
    { unit: "fast", intent: "raid" },
    { unit: "power", intent: "raid" },
    { unit: "basic", intent: "roam" },
    { unit: "rail", intent: "hunt" },
    { unit: "fast", intent: "raid" },
    { unit: "mortar", intent: "hunt" },
    { unit: "armor", intent: "raid" },
    { unit: "power", intent: "raid" },
    { unit: "fast", intent: "raid" },
  ], 3, 3, [
    { ordinal: 2, pickup: "eagle-ward" },
    { ordinal: 7, pickup: "air-support" },
    { ordinal: 10, pickup: "extra-life" },
  ], undefined, 2),
  encounter(7, [
    { unit: "basic", intent: "raid" }, "bulwark", "fast", "basic", "rail", "power", "bulwark", "fast", "basic", "marshal",
  ], 3, 3, [
    { ordinal: 1, pickup: "heavy-shell" },
    { ordinal: 4, pickup: "eagle-ward" },
    { ordinal: 6, pickup: "freeze-enemies" },
  ]),
  encounter(8, [
    { unit: "fast", intent: "raid" }, "fast", "basic", "mortar", "bulwark", "power", "basic", "fast", "rail", "armor", "mortar", "fast", "bulwark", "basic",
  ], 4, 3, [
    { ordinal: 2, pickup: "air-support" },
    { ordinal: 7, pickup: "eagle-ward" },
    { ordinal: 10, pickup: "rapid-fire" },
  ]),
  encounter(9, [
    { unit: "rail", intent: "hunt" },
    { unit: "basic", intent: "raid" },
    { unit: "fast", intent: "hunt" },
    { unit: "power", intent: "raid" },
    { unit: "bulwark", intent: "roam" },
    { unit: "mortar", intent: "hunt" },
    { unit: "basic", intent: "raid" },
    { unit: "armor", intent: "raid" },
    { unit: "rail", intent: "hunt" },
    { unit: "fast", intent: "raid" },
    { unit: "bulwark", intent: "raid" },
    { unit: "power", intent: "roam" },
    { unit: "fast", intent: "hunt" },
    { unit: "mortar", intent: "hunt" },
    { unit: "armor", intent: "raid" },
    { unit: "basic", intent: "raid" },
  ], 4, 3.2, [
    { ordinal: 2, pickup: "heavy-shell" },
    { ordinal: 7, pickup: "extra-life" },
    { ordinal: 12, pickup: "missile-strike" },
  ], undefined, 2),
  encounter(10, [
    { unit: "basic", intent: "raid" },
    { unit: "basic", intent: "raid" },
    { unit: "mortar", intent: "hunt" },
    { unit: "power", intent: "raid" },
    { unit: "rail", intent: "hunt" },
    { unit: "bulwark", intent: "raid" },
    { unit: "armor", intent: "raid" },
    { unit: "fast", intent: "hunt" },
    { unit: "mortar", intent: "hunt" },
    { unit: "bulwark", intent: "raid" },
    { unit: "power", intent: "raid" },
    { unit: "rail", intent: "hunt" },
    "crown",
  ], 4, 3.2, [
    { ordinal: 2, pickup: "eagle-ward" },
    { ordinal: 7, pickup: "air-support" },
    { ordinal: 12, pickup: "invincibility" },
  ], undefined, 2),
]);
