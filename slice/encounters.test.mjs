import test from "node:test";
import assert from "node:assert/strict";
import { BOSSES, ENCOUNTERS, PICKUPS, UNITS } from "./encounters.mjs";
import { STAGES } from "./stage-layouts.mjs";

function entry(spec) {
  const [unit, intent] = spec.split(":");
  return { unit, intent };
}

function intents(spec) {
  return spec.split(" ").map((entry) => {
    const [unit, intent] = entry.split(":");
    return intent === undefined ? unit : { unit, intent };
  });
}

const REFERENCE = [
  {
    level: 1,
    maxActive: 4,
    spawnInterval: 13,
    roster: [
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "raid" },
      { unit: "basic", intent: "raid" },
    ],
    carriers: [[2, "invincibility"], [4, "rapid-fire"]],
  },
  {
    level: 2,
    maxActive: 4,
    spawnInterval: 13,
    roster: [
      { unit: "fast", intent: "hunt" },
      { unit: "fast", intent: "hunt" },
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "raid" },
      { unit: "fast", intent: "raid" },
      { unit: "basic", intent: "raid" },
      { unit: "fast", intent: "raid" },
      { unit: "basic", intent: "raid" },
    ],
    carriers: [[2, "rapid-fire"], [5, "invincibility"]],
  },
  {
    level: 3,
    maxActive: 4,
    spawnInterval: 18,
    roster: ["mortar:hunt", "basic:roam", "basic:roam", "fast:raid", "mortar:hunt", "basic:roam", "power:roam", "fast:raid", "basic:roam"].map(entry),
    carriers: [[1, "freeze-enemies"], [5, "missile-strike"], [7, "extra-life"]],
  },
  {
    level: 4,
    maxActive: 4,
    spawnInterval: 14,
    roster: [...["basic:roam", "basic:roam", "basic:roam", "fast:raid", "mortar:hunt", "basic:raid", "fast:raid"].map(entry), "guard"],
    carriers: [[2, "rapid-fire"], [5, "invincibility"]],
  },
  {
    level: 5,
    maxActive: 4,
    spawnInterval: 12,
    roster: [
      { unit: "rail", intent: "hunt" },
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "roam" },
      { unit: "fast", intent: "raid" },
      { unit: "power", intent: "raid" },
      { unit: "basic", intent: "raid" },
      { unit: "rail", intent: "hunt" },
      { unit: "armor", intent: "raid" },
      { unit: "fast", intent: "raid" },
      { unit: "basic", intent: "raid" },
    ],
    carriers: [[1, "heavy-shell"], [5, "eagle-ward"], [8, "missile-strike"]],
  },
  {
    level: 6,
    maxActive: 4,
    spawnInterval: 12,
    roster: [
      { unit: "basic", intent: "roam" },
      { unit: "basic", intent: "roam" },
      { unit: "mortar", intent: "hunt" },
      { unit: "fast", intent: "raid" },
      { unit: "power", intent: "raid" },
      { unit: "basic", intent: "raid" },
      { unit: "rail", intent: "hunt" },
      { unit: "fast", intent: "raid" },
      { unit: "mortar", intent: "hunt" },
      { unit: "armor", intent: "raid" },
      { unit: "power", intent: "raid" },
      { unit: "fast", intent: "raid" },
    ],
    carriers: [[2, "eagle-ward"], [7, "air-support"], [10, "extra-life"]],
  },
  {
    level: 7,
    maxActive: 4,
    spawnInterval: 13,
    roster: ["bulwark:roam", "basic:roam", "fast:hunt", "basic:raid", "rail:hunt", "power:raid", "bulwark:raid", "fast:raid", "basic:raid"].map(entry).concat("marshal"),
    carriers: [[2, "heavy-shell"], [5, "freeze-enemies"], [8, "eagle-ward"]],
  },
  {
    level: 8,
    maxActive: 3,
    spawnInterval: 15,
    roster: ["fast:hunt", "fast:hunt", "basic:raid", "mortar:hunt", "bulwark:raid", "power:raid", "basic:roam", "fast:raid", "rail:hunt", "armor:raid", "mortar:hunt", "fast:roam", "bulwark:raid", "basic:raid"].map(entry),
    carriers: [[2, "air-support"], [7, "eagle-ward"], [10, "rapid-fire"]],
  },
  {
    level: 9,
    maxActive: 4,
    spawnInterval: 13,
    roster: intents("rail:hunt basic:roam fast:hunt power:raid bulwark:roam mortar:hunt basic:raid armor:raid rail:hunt fast:roam bulwark:raid power:roam fast:roam mortar:hunt armor:raid basic:raid"),
    carriers: [[2, "heavy-shell"], [7, "extra-life"], [12, "missile-strike"]],
  },
  {
    level: 10,
    maxActive: 4,
    spawnInterval: 12,
    roster: intents("basic:roam basic:roam mortar:hunt power:raid rail:hunt bulwark:raid armor:raid fast:hunt mortar:hunt bulwark:raid power:raid rail:hunt crown"),
    carriers: [[2, "eagle-ward"], [7, "air-support"], [12, "invincibility"]],
  },
];

const EXPECTED_TOTALS = [6, 8, 9, 8, 10, 12, 10, 14, 16, 13];

const EXPECTED_REVISIONS = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3];

const EXPECTED_INTRODUCTIONS = Object.freeze({
  basic: 1,
  fast: 2,
  power: 3,
  armor: 5,
  mortar: 3,
  rail: 5,
  bulwark: 7,
  guard: 4,
  marshal: 7,
  crown: 10,
});

function rosterName(unit) {
  return typeof unit === "string" ? unit : unit.unit;
}

function bossSlots(encounter) {
  return encounter.roster
    .map((unit, index) => (BOSSES[rosterName(unit)] ? index + 1 : null))
    .filter((ordinal) => ordinal !== null);
}

function firstAppearance(unit) {
  for (const encounter of ENCOUNTERS) {
    if (encounter.roster.some((entry) => rosterName(entry) === unit)) return encounter.level;
  }
  return null;
}

test("ten encounters are carried in level order beside the stage definitions", () => {
  assert.equal(ENCOUNTERS.length, 10);
  assert.equal(ENCOUNTERS.length, STAGES.length);
  ENCOUNTERS.forEach((encounter, index) => {
    assert.equal(encounter.level, index + 1, `encounter ${index + 1} level`);
    assert.equal(encounter.level, STAGES[index].level, `encounter ${index + 1} matches stage ${index + 1}`);
    assert.equal(encounter.revision, EXPECTED_REVISIONS[index], `encounter ${index + 1} revision`);
  });
});

for (const expected of REFERENCE) {
  test(`stage ${expected.level} encounter matches the authored table`, () => {
    const encounter = ENCOUNTERS[expected.level - 1];
    assert.ok(encounter, `encounter ${expected.level} exists`);
    assert.equal(encounter.maxActive, expected.maxActive, `stage ${expected.level} active cap`);
    assert.equal(encounter.spawnInterval, expected.spawnInterval, `stage ${expected.level} spawn interval`);
    assert.deepEqual([...encounter.roster], expected.roster, `stage ${expected.level} roster`);
    assert.equal(encounter.roster.length, EXPECTED_TOTALS[expected.level - 1], `stage ${expected.level} roster total`);
    assert.deepEqual(
      encounter.carriers.map((carrier) => [carrier.ordinal, carrier.pickup]),
      expected.carriers,
      `stage ${expected.level} carriers`,
    );
  });
}

test("every stage carries a defensive and an offensive pickup, early, with extra lives on stages 3, 6 and 9", () => {
  const defensive = new Set(["invincibility", "eagle-ward", "extra-life"]);
  const offensive = new Set(["rapid-fire", "heavy-shell", "freeze-enemies", "missile-strike", "air-support"]);
  const lives = [];
  for (const encounter of ENCOUNTERS) {
    const pickups = encounter.carriers.map((carrier) => carrier.pickup);
    assert.ok(pickups.some((pickup) => defensive.has(pickup)), `stage ${encounter.level} has no defensive carrier`);
    assert.ok(pickups.some((pickup) => offensive.has(pickup)), `stage ${encounter.level} has no offensive carrier`);
    assert.ok(encounter.carriers[0].ordinal <= 3, `stage ${encounter.level} first carrier is late`);
    if (pickups.includes("extra-life")) lives.push(encounter.level);
  }
  assert.deepEqual(lives, [3, 6, 9]);
});

test("every active cap admits two to four enemies", () => {
  for (const encounter of ENCOUNTERS) {
    assert.ok(Number.isInteger(encounter.maxActive), `stage ${encounter.level} cap is an integer`);
    assert.ok(encounter.maxActive >= 2 && encounter.maxActive <= 4, `stage ${encounter.level} cap ${encounter.maxActive}`);
  }
});

test("every roster unit is a known variant or a named boss", () => {
  for (const encounter of ENCOUNTERS) {
    for (const unit of encounter.roster) {
      const name = rosterName(unit);
      assert.ok(UNITS.includes(name) || BOSSES[name], `stage ${encounter.level} unknown unit ${name}`);
    }
  }
});

test("carrier ordinals are valid, unique and clear of the last kill", () => {
  for (const encounter of ENCOUNTERS) {
    const seen = new Set();
    const bossOrdinals = new Set(bossSlots(encounter));
    for (const carrier of encounter.carriers) {
      assert.ok(Number.isInteger(carrier.ordinal), `stage ${encounter.level} ordinal is an integer`);
      assert.ok(carrier.ordinal >= 1 && carrier.ordinal <= encounter.roster.length, `stage ${encounter.level} ordinal ${carrier.ordinal} in range`);
      assert.ok(!seen.has(carrier.ordinal), `stage ${encounter.level} duplicate ordinal ${carrier.ordinal}`);
      seen.add(carrier.ordinal);
      assert.ok(PICKUPS.includes(carrier.pickup), `stage ${encounter.level} unknown pickup ${carrier.pickup}`);
      assert.notEqual(carrier.ordinal, encounter.roster.length, `stage ${encounter.level} carrier on the last admission`);
      assert.ok(!bossOrdinals.has(carrier.ordinal), `stage ${encounter.level} carrier on the boss slot`);
    }
  }
});

test("exactly one final boss on stages 4, 7 and 10", () => {
  const bossStages = ENCOUNTERS.filter((encounter) => bossSlots(encounter).length > 0).map((encounter) => encounter.level);
  assert.deepEqual(bossStages, [4, 7, 10]);
  const expectedBoss = { 4: "guard", 7: "marshal", 10: "crown" };
  for (const encounter of ENCOUNTERS) {
    const slots = bossSlots(encounter);
    if (!(encounter.level in expectedBoss)) {
      assert.equal(slots.length, 0, `stage ${encounter.level} has no boss`);
      continue;
    }
    assert.equal(slots.length, 1, `stage ${encounter.level} has one boss`);
    assert.equal(slots[0], encounter.roster.length, `stage ${encounter.level} boss enters last and alone`);
    assert.equal(rosterName(encounter.roster[slots[0] - 1]), expectedBoss[encounter.level], `stage ${encounter.level} boss id`);
    assert.equal(BOSSES[rosterName(encounter.roster[slots[0] - 1])].alone, true, `stage ${encounter.level} boss enters alone`);
  }
});

test("unit and boss introductions are frozen", () => {
  const introductions = {};
  for (const unit of [...UNITS, ...Object.keys(BOSSES)]) {
    introductions[unit] = firstAppearance(unit);
  }
  assert.deepEqual(introductions, EXPECTED_INTRODUCTIONS);
});

test("the mortar, rail and bulwark first appear on stages 3, 5 and 7", () => {
  assert.equal(firstAppearance("mortar"), 3);
  assert.equal(firstAppearance("rail"), 5);
  assert.equal(firstAppearance("bulwark"), 7);
  for (const encounter of ENCOUNTERS) {
    const names = encounter.roster.map(rosterName);
    if (encounter.level < 3) assert.ok(!names.includes("mortar"), `stage ${encounter.level} early mortar`);
    if (encounter.level < 5) assert.ok(!names.includes("rail"), `stage ${encounter.level} early rail`);
    if (encounter.level < 7) assert.ok(!names.includes("bulwark"), `stage ${encounter.level} early bulwark`);
  }
});

test("the two ability banks open on their authored first rewards", () => {
  const firstBankReward = (pickup) => {
    for (const encounter of ENCOUNTERS) {
      const carrier = encounter.carriers.find((entry) => entry.pickup === pickup);
      if (carrier) return { level: encounter.level, ordinal: carrier.ordinal };
    }
    return null;
  };
  assert.deepEqual(firstBankReward("missile-strike"), { level: 3, ordinal: 5 });
  assert.deepEqual(firstBankReward("air-support"), { level: 6, ordinal: 7 });
});
