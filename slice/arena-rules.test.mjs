import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_ALLOW, ARENA_RULE_NAMES, STAGE_RULE_NAMES, breachBand, evaluateArena } from "./arena/rules.mjs";
import { arena, canopy, polygon, polyline, wall } from "./arena/spec.mjs";
import { PROVING_GROUND } from "./arenas/proving-ground.mjs";
import { CITADEL_PROVING } from "./arenas/citadel-proving.mjs";
import { RIVER_PROVING } from "./arenas/river-proving.mjs";
import { SIEGE_PROVING } from "./arenas/siege-proving.mjs";
import { BOSS_FIXTURES, FIELD, RULE_FIXTURES, STAGE_FIXTURES } from "./fixtures/arena-rules.mjs";
import { ARENA_RULES } from "./tuning.mjs";

function broken(result) {
  return [...new Set(result.failures.map((f) => f.rule))].sort();
}

function assertNamed(result, spec, rule) {
  const named = result.failures.filter((f) => f.rule === rule);
  assert.ok(named.length > 0, `${spec.name} fails ${rule}`);
  for (const f of named) {
    assert.equal(f.arena, spec.name);
    assert.equal(f.place.length, 2);
    assert.ok(f.place.every(Number.isFinite), `${rule} place ${f.place}`);
    assert.ok(typeof f.detail === "string" && f.detail.length > 0);
  }
  return named;
}

test("the proving ground passes every rule with an empty allow-list", () => {
  assert.deepEqual(ARENA_ALLOW, []);
  assert.equal(ARENA_RULE_NAMES.length, 11);
  const result = evaluateArena(PROVING_GROUND);
  assert.deepEqual(result.failures, []);
  assert.equal(result.arena, PROVING_GROUND.name);
  const band = breachBand(PROVING_GROUND.level);
  assert.deepEqual(result.measures.band, { min: band.min, max: band.max });
  assert.ok(result.measures.breach >= band.min && result.measures.breach <= band.max);
  assert.ok(result.measures.mirror.leftRight <= ARENA_RULES.mirrorLimit);
  assert.ok(result.measures.mirror.topBottom <= ARENA_RULES.mirrorLimit);
  assert.ok(result.measures.narrowestRoute >= ARENA_RULES.minPassage);
});

test("the river proving ground passes every rule with an empty allow-list", () => {
  const result = evaluateArena(RIVER_PROVING);
  assert.deepEqual(result.failures, []);
  const band = breachBand(RIVER_PROVING.level);
  assert.ok(result.measures.breach >= band.min && result.measures.breach <= band.max);
  assert.ok(result.measures.mirror.leftRight <= ARENA_RULES.mirrorLimit);
  assert.ok(result.measures.mirror.topBottom <= ARENA_RULES.mirrorLimit);
});

test("the citadel proving ground passes every rule with an empty allow-list", () => {
  const result = evaluateArena(CITADEL_PROVING);
  assert.deepEqual(result.failures, []);
  const band = breachBand(CITADEL_PROVING.level);
  assert.ok(result.measures.breach >= band.min && result.measures.breach <= band.max);
  assert.ok(result.measures.mirror.leftRight <= ARENA_RULES.mirrorLimit);
  assert.ok(result.measures.mirror.topBottom <= ARENA_RULES.mirrorLimit);
});

test("the siege proving ground passes every rule with an empty allow-list", () => {
  const result = evaluateArena(SIEGE_PROVING);
  assert.deepEqual(result.failures, []);
  const band = breachBand(SIEGE_PROVING.level);
  assert.ok(result.measures.breach >= band.min && result.measures.breach <= band.max);
  assert.ok(result.measures.mirror.leftRight <= ARENA_RULES.mirrorLimit);
  assert.ok(result.measures.mirror.topBottom <= ARENA_RULES.mirrorLimit);
});

test("each of the eleven rules has a failing fixture that names the arena, the rule and the place", () => {
  assert.deepEqual(RULE_FIXTURES.map((f) => f.rule).sort(), [...ARENA_RULE_NAMES].sort());
  for (const fixture of RULE_FIXTURES) {
    const result = evaluateArena(fixture.spec);
    assert.deepEqual(broken(result), [...fixture.broken].sort(), fixture.spec.name);
    assertNamed(result, fixture.spec, fixture.rule);
  }
});

test("each of the three stage rules has a failing fixture that breaks only its rule, on a field that passes all fourteen", () => {
  assert.equal(STAGE_RULE_NAMES.length, 14);
  assert.deepEqual(evaluateArena(FIELD, { only: STAGE_RULE_NAMES }).failures, []);
  const stageOnly = STAGE_RULE_NAMES.filter((rule) => !ARENA_RULE_NAMES.includes(rule));
  assert.deepEqual([...new Set(STAGE_FIXTURES.map((f) => f.rule))], stageOnly);
  for (const fixture of STAGE_FIXTURES) {
    const result = evaluateArena(fixture.spec, { only: STAGE_RULE_NAMES });
    assert.deepEqual(broken(result), [fixture.rule], fixture.spec.name);
    for (const f of assertNamed(result, fixture.spec, fixture.rule)) assert.match(f.detail, fixture.detail);
    assert.deepEqual(evaluateArena(fixture.spec).failures, [], `${fixture.spec.name}: only a campaign stage is held to ${fixture.rule}`);
  }
});

test("a boss stage declares its boss gate and an open duel floor", () => {
  const [missing, wrongGate, closedFloor] = BOSS_FIXTURES;
  for (const spec of BOSS_FIXTURES) assert.deepEqual(broken(evaluateArena(spec)), ["identity"], spec.name);
  assert.match(assertNamed(evaluateArena(missing), missing, "identity")[0].detail, /declares no boss gate/);
  const details = assertNamed(evaluateArena(wrongGate), wrongGate, "identity").map((f) => f.detail).join("\n");
  assert.match(details, /boss gate south is not a gate/);
  assert.match(details, new RegExp(`narrower than ${ARENA_RULES.duelFloor} m`));
  assert.match(assertNamed(evaluateArena(closedFloor), closedFloor, "identity")[0].detail, /duel floor is not open/);
});

test("the breach band follows the arena's level", () => {
  for (const band of ARENA_RULES.breachBands) {
    for (const level of band.levels) assert.equal(breachBand(level), band);
  }
  const late = arena({ ...PROVING_GROUND, name: "late proving ground", level: 8 });
  const result = evaluateArena(late);
  assert.deepEqual(broken(result), ["breach-cost"]);
  assert.match(assertNamed(result, late, "breach-cost")[0].detail, /costs 1 masonry chunk; level 8 needs 2–3/);
});

test("not a grid also catches axis-aligned walls and a missing diagonal sightline", () => {
  const boxy = arena({
    ...PROVING_GROUND,
    name: "boxy proving ground",
    solids: PROVING_GROUND.solids.map((s, i) => {
      if (i === 0) return wall({ material: "masonry", height: "full", path: polyline([[-0.8, -13.2], [-0.8, -10.8], [-3.2, -10.8], [-3.2, -13.2], [-0.8, -13.2]]) });
      if (i === 1) return wall({ material: "masonry", height: "full", path: polyline([[-5, -1], [-5, -5], [9, -5], [9, -1]]) });
      return s;
    }),
  });
  const details = assertNamed(evaluateArena(boxy, { only: ["not-a-grid"] }), boxy, "not-a-grid").map((f) => f.detail);
  assert.ok(details.some((d) => d.includes(`within ${ARENA_RULES.axisTolerance}° of an axis`)), details.join("\n"));
  assert.ok(details.some((d) => d.includes("no curved wall run")));

  const yard = arena({
    ...PROVING_GROUND,
    name: "small yard",
    outline: polygon([[-6, -6], [6, -6], [6, 6], [-6, 6]]),
    terrain: [],
    solids: [],
    props: [],
    cover: [],
    markers: { start: [0, 0] },
  });
  const yardDetails = assertNamed(evaluateArena(yard, { only: ["not-a-grid"] }), yard, "not-a-grid").map((f) => f.detail);
  assert.ok(yardDetails.some((d) => d.includes(`no diagonal sightline of ${ARENA_RULES.diagonalSightline} m`)));
});

test("one ramp is enough when an approach to its foot is hidden from the high ground", () => {
  const oneRamp = PROVING_GROUND.terrain.filter((_, i) => i !== 2);
  const open = arena({ ...PROVING_GROUND, name: "one ramp in the open", terrain: oneRamp });
  assertNamed(evaluateArena(open, { only: ["high-ground"] }), open, "high-ground");
  const hidden = arena({
    ...PROVING_GROUND,
    name: "one ramp under cover",
    terrain: oneRamp,
    cover: [...PROVING_GROUND.cover, canopy(polygon([[-24, -22], [10, -22], [10, 22], [-24, 22]]))],
  });
  assert.deepEqual(evaluateArena(hidden, { only: ["high-ground"] }).failures, []);
});

test("a start at the end of a dead-end alley has one exit", () => {
  const alley = arena({
    ...PROVING_GROUND,
    name: "alley start",
    solids: [...PROVING_GROUND.solids, wall({ material: "steel", height: "full", path: polyline([[3, -17.15], [8, -17.15], [8, -19.85], [3, -19.85]]) })],
    markers: { ...PROVING_GROUND.markers, start: [6.5, -18.5] },
  });
  const result = evaluateArena(alley, { only: ["fair-start"] });
  assert.match(assertNamed(result, alley, "fair-start")[0].detail, /one exit/);
});

test("an allow-list entry silences exactly its arena and rule", () => {
  const fixture = RULE_FIXTURES.find((f) => f.rule === "budget");
  const allow = [{ arena: fixture.spec.name, rule: "budget" }];
  assert.deepEqual(evaluateArena(fixture.spec, { allow }).failures, []);
  assert.deepEqual(broken(evaluateArena(fixture.spec, { allow: [{ arena: "another arena", rule: "budget" }] })), ["budget"]);
});
