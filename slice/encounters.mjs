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
  "eagle-shield",
  "missile-strike",
  "freeze-enemies",
  "extra-life",
  "air-support",
  "heavy-shell",
  "eagle-ward",
]);

function encounter(level, roster, maxActive, spawnInterval, carriers = [], par = roster.length * STAKES.parPerRosterEntry) {
  return Object.freeze({
    level,
    revision: 1,
    maxActive,
    spawnInterval,
    par,
    roster: Object.freeze(roster),
    carriers: Object.freeze(carriers.map((entry) => Object.freeze({ ...entry }))),
  });
}

export const ENCOUNTERS = Object.freeze([
  encounter(1, [
    "basic", "basic", "basic", "basic", "basic", "basic",
  ], 2, 4, [
    { ordinal: 2, pickup: "invincibility" },
  ]),
  encounter(2, [
    "basic", "basic", "fast", "basic", "fast", "basic", "fast", "basic",
  ], 2, 3.5, [
    { ordinal: 2, pickup: "eagle-shield" },
    { ordinal: 5, pickup: "invincibility" },
  ]),
  encounter(3, [
    "basic", "mortar", "basic", "fast", "basic", "mortar", "power", "fast", "basic",
  ], 3, 3.5, [
    { ordinal: 1, pickup: "freeze-enemies" },
    { ordinal: 5, pickup: "missile-strike" },
  ]),
  encounter(4, [
    "basic", "fast", "power", "basic", "mortar", "fast", "basic", "guard",
  ], 3, 3.5, [
    { ordinal: 2, pickup: "eagle-shield" },
    { ordinal: 5, pickup: "extra-life" },
  ]),
  encounter(5, [
    "basic", "rail", "fast", "basic", "power", "rail", "basic", "armor", "fast", "basic",
  ], 3, 3, [
    { ordinal: 1, pickup: "heavy-shell" },
    { ordinal: 6, pickup: "missile-strike" },
  ]),
  encounter(6, [
    "fast", "mortar", "basic", "power", "rail", "basic", "fast", "mortar", "armor", "power", "fast", "basic",
  ], 3, 3, [
    { ordinal: 2, pickup: "eagle-ward" },
    { ordinal: 7, pickup: "air-support" },
  ]),
  encounter(7, [
    "basic", "bulwark", "fast", "basic", "rail", "power", "bulwark", "fast", "basic", "marshal",
  ], 3, 3, [
    { ordinal: 1, pickup: "heavy-shell" },
    { ordinal: 6, pickup: "freeze-enemies" },
  ]),
  encounter(8, [
    "fast", "fast", "basic", "mortar", "bulwark", "power", "basic", "fast", "rail", "armor", "mortar", "fast", "bulwark", "basic",
  ], 4, 3, [
    { ordinal: 2, pickup: "air-support" },
    { ordinal: 7, pickup: "eagle-ward" },
    { ordinal: 10, pickup: "eagle-shield" },
  ]),
  encounter(9, [
    "basic", "rail", "fast", "power", "bulwark", "mortar", "fast", "armor", "rail", "basic", "bulwark", "power", "fast", "mortar", "armor", "basic",
  ], 4, 2.8, [
    { ordinal: 2, pickup: "heavy-shell" },
    { ordinal: 7, pickup: "extra-life" },
    { ordinal: 12, pickup: "missile-strike" },
  ]),
  encounter(10, [
    "basic", "mortar", "fast", "rail", "power", "bulwark", "armor", "fast", "mortar", "bulwark", "power", "rail", "crown",
  ], 4, 2.8, [
    { ordinal: 2, pickup: "eagle-ward" },
    { ordinal: 6, pickup: "air-support" },
    { ordinal: 9, pickup: "invincibility" },
  ]),
]);
