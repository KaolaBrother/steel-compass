import assert from "node:assert/strict";
import test from "node:test";

import { arenaHash, captureArenaSnapshot, hydrateArenaSnapshot } from "./arena-snapshot.mjs";
import { registeredStage } from "./arenas/registry.mjs";
import { createArenaSlice, stepArenaSlice } from "./game-slice.mjs";
import { tokenCap } from "./ai/roles.mjs";
import { STAKES } from "./stakes.mjs";
import { DIFFICULTY, DRIVE, SIM, difficultyKey } from "./tuning.mjs";

const STAGE_ONE = registeredStage("stage-01").stage;
const STAGE_EIGHT = registeredStage("stage-08").stage;

function invincible(sim) {
  sim.state.player.invincible = Infinity;
  sim.state.player.invincibleSource = null;
  return sim;
}

function idle(sim, steps) {
  const log = [];
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) log.push(...stepArenaSlice(sim, {}));
  return log;
}

function drive(sim, steps) {
  for (let k = 0; k < steps && sim.state.outcome === null; k += 1) {
    stepArenaSlice(sim, { move: { x: Math.sin(k / 40) * DRIVE.axisMax, y: -DRIVE.axisMax }, aim: { x: 0, y: -1 }, fire: k % 30 === 0 });
  }
  return arenaHash(sim);
}

test("the campaign defaults to standard while unmodified encounters retain the authored roster", () => {
  assert.equal(DIFFICULTY.default, "normal");
  assert.equal(difficultyKey("easy"), "easy");
  for (const bad of [undefined, null, "", "hard", "EASY", 1, {}, "toString", "__proto__"]) assert.equal(difficultyKey(bad), "normal", String(bad));
  const normal = createArenaSlice(STAGE_ONE, { seed: 7, difficulty: "normal" });
  const unknown = createArenaSlice(STAGE_ONE, { seed: 7, difficulty: "hard" });
  assert.equal(arenaHash(unknown), arenaHash(normal));
  assert.equal(drive(normal, 900), drive(unknown, 900));
  assert.equal(captureArenaSnapshot(normal).difficulty, "normal");
});

test("easy runs the authored waves, standard adds reinforcements without changing lives or fire tokens", () => {
  for (const stage of [STAGE_ONE, STAGE_EIGHT]) {
    const encounter = (difficulty) => invincible(createArenaSlice(stage, { seed: 3, difficulty }));
    const plain = encounter(null);
    const easy = encounter("easy");
    const normal = encounter("normal");
    for (const sim of [easy, normal]) {
      assert.equal(sim.state.pickups.lives, STAKES.startLives);
      assert.equal(sim.state.squad.cap, tokenCap(stage.level));
    }
    const play = (sim) => idle(sim, Math.round(20 / SIM.dt));
    assert.deepEqual(play(easy), play(plain));
    const opening = play(normal).find((e) => e.type === "beat-started");
    assert.equal(opening.units, stage.phases[0].beats[0].units.length + 1);
    assert.equal(normal.state.director.cap, easy.state.director.cap + 1);
  }
});

test("easy is deterministic, differs from standard and fires fewer enemy shots", () => {
  const steps = Math.round(60 / SIM.dt);
  const shots = (difficulty) => {
    const sim = invincible(createArenaSlice(STAGE_ONE, { seed: 11, difficulty }));
    const log = idle(sim, steps);
    return { hash: arenaHash(sim), shots: log.filter((e) => e.type === "shot-fired" && e.source === "enemy").length };
  };
  const easy = shots("easy");
  const again = shots("easy");
  const normal = shots("normal");
  assert.equal(easy.hash, again.hash);
  assert.equal(easy.shots, again.shots);
  assert.notEqual(easy.hash, normal.hash);
  assert.ok(normal.shots > 0, "standard enemies fire");
  assert.ok(easy.shots < normal.shots, `easy ${easy.shots} vs standard ${normal.shots}`);
});

test("an easy checkpoint keeps its difficulty through a snapshot and a stage restart", () => {
  const sim = createArenaSlice(STAGE_ONE, { seed: 5, difficulty: "easy" });
  idle(sim, 120);
  const snapshot = captureArenaSnapshot(sim);
  assert.equal(snapshot.difficulty, "easy");
  const restored = hydrateArenaSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.equal(restored.state.difficulty, "easy");
  assert.equal(restored.state.squad.cap, tokenCap(STAGE_ONE.level));
  assert.equal(arenaHash(restored), arenaHash(sim));
  const restarted = hydrateArenaSnapshot({ ...JSON.parse(JSON.stringify(snapshot)), revision: "stale" });
  assert.equal(restarted.stageStart, true);
  assert.equal(restarted.state.difficulty, "easy");
});
