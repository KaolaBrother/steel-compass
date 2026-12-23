import test from "node:test";
import assert from "node:assert/strict";

import { arenaHudModel } from "../slice/screens.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { FIRE, SIM } from "../slice/tuning.mjs";
import { createStageBot } from "../slice/sim-harness.mjs";
import { createArenaSession, hudInput } from "./arena/session.mjs";
import { createTelegraphs } from "./arena/telegraph.mjs";

const RECT = { x: 24, y: 64, w: 392, h: 700 };
const VIEWPORT = { w: 440, h: 956 };
const OFFSCREEN = { x: -5000, y: -5000 };

test("every barrel-glint on a seeded stage pulses the off-screen arrow of its shooter", () => {
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 7 });
  session.sim.state.player.invincible = Infinity;
  const bot = createStageBot("hunter");
  const telegraphs = createTelegraphs();
  let glints = 0;
  let deadGlints = 0;
  let pulsed = 0;
  let uncovered = 0;
  let pulseArrows = 0;
  let steps = 0;
  const limit = 150 / SIM.dt;
  while (steps < limit && session.sim.state.outcome === null && glints < 10) {
    const events = session.step(bot(session.sim));
    telegraphs.note(events);
    for (const event of events) {
      if (event.type !== "barrel-glint") continue;
      glints += 1;
      const shooter = session.sim.state.enemies.find((t) => t.id === event.owner);
      if (!shooter) {
        deadGlints += 1;
        continue;
      }
      const input = hudInput(session.sim, { stageLabel: "试炼", level: 1, glints: telegraphs.ids() });
      const entity = input.entities.find((en) => en.id === shooter.id);
      if (entity?.pulse === true) pulsed += 1;
      else uncovered += 1;
    }
    const input = hudInput(session.sim, { stageLabel: "试炼", level: 1, glints: telegraphs.ids() });
    const model = arenaHudModel(input, { project: () => OFFSCREEN, protectedRect: RECT, viewport: VIEWPORT });
    pulseArrows += model.arrows.filter((arrow) => arrow.pulse === true).length;
    telegraphs.tick(SIM.dt);
    steps += 1;
  }
  assert.ok(glints >= 4, `seeded stage produced ${glints} barrel-glints`);
  assert.equal(pulsed + uncovered + deadGlints, glints);
  assert.equal(uncovered, 0, "every live shooter kept its arrow pulse while telegraphing");
  assert.ok(pulseArrows > 0, "off-screen arrows pulsed during the run");
});

test("a glint's own lead sets how long the arrow pulse lasts", () => {
  const long = FIRE.glint * 1.8;
  const telegraphs = createTelegraphs();
  telegraphs.note([{ type: "barrel-glint", owner: 5, lead: long }, { type: "barrel-glint", owner: 6 }]);
  telegraphs.tick(FIRE.glint + 0.01);
  assert.equal(telegraphs.has(5), true, "a longer wind-up keeps its pulse past the standard glint");
  assert.equal(telegraphs.has(6), false, "a glint without a lead lasts the standard time");
  telegraphs.tick(long - FIRE.glint);
  assert.equal(telegraphs.has(5), false);
});
