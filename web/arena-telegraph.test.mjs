import test from "node:test";
import assert from "node:assert/strict";

import { arenaHudModel } from "../slice/screens.mjs";
import { STAGE_01_ENCOUNTER } from "../slice/arenas/stage-01.mjs";
import { FIRE, SIM } from "../slice/tuning.mjs";
import { createStageBot } from "../slice/sim-harness.mjs";
import { createArenaSession, hudInput, viewKindOf } from "./arena/session.mjs";
import { createTelegraphs } from "./arena/telegraph.mjs";
import { TANK_VIEW_KINDS, createTankView } from "./arena/tank-view.mjs";

const RECT = { x: 24, y: 64, w: 392, h: 700 };
const VIEWPORT = { w: 440, h: 956 };
const OFFSCREEN = { x: -5000, y: -5000 };

test("every barrel-glint on a seeded stage arms one muzzle glint and pulses off-screen arrows", () => {
  const session = createArenaSession(STAGE_01_ENCOUNTER, { seed: 7 });
  session.sim.state.player.invincible = Infinity;
  const bot = createStageBot("hunter");
  const telegraphs = createTelegraphs();
  const views = new Map();
  const viewFor = (tank) => {
    const kind = viewKindOf(tank);
    if (!TANK_VIEW_KINDS.includes(kind)) return null;
    if (!views.has(tank.id)) views.set(tank.id, createTankView({ kind, id: tank.id }));
    return views.get(tank.id);
  };
  let glints = 0;
  let deadGlints = 0;
  let armed = 0;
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
      const view = viewFor(shooter);
      if (view) {
        view.glint();
        if (view.glintMesh !== null) armed += 1;
      }
      const input = hudInput(session.sim, { stageLabel: "试炼", level: 1, glints: telegraphs.ids() });
      const entity = input.entities.find((en) => en.id === shooter.id);
      if (entity?.pulse === true) pulsed += 1;
      else uncovered += 1;
    }
    const input = hudInput(session.sim, { stageLabel: "试炼", level: 1, glints: telegraphs.ids() });
    const model = arenaHudModel(input, { project: () => OFFSCREEN, protectedRect: RECT, viewport: VIEWPORT });
    pulseArrows += model.arrows.filter((arrow) => arrow.pulse === true).length;
    for (const view of views.values()) view.update(SIM.dt);
    telegraphs.tick(SIM.dt);
    steps += 1;
  }
  const drain = Math.ceil(FIRE.glint / SIM.dt) + 2;
  for (let k = 0; k < drain; k += 1) {
    for (const view of views.values()) view.update(SIM.dt);
    telegraphs.tick(SIM.dt);
  }
  assert.ok(glints >= 4, `seeded stage produced ${glints} barrel-glints`);
  assert.equal(armed + deadGlints, glints, "every live barrel-glint armed one muzzle glint");
  assert.equal(pulsed + uncovered + deadGlints, glints);
  assert.equal(uncovered, 0, "every live shooter kept its arrow pulse while telegraphing");
  assert.ok(pulseArrows > 0, "off-screen arrows pulsed during the run");
  for (const view of views.values()) {
    assert.equal(view.glintMesh, null, "no glint outlives FIRE.glint");
    assert.equal(view.meshes.length, 4);
  }
});

test("a glint's own lead sets how long the arrow pulse and the muzzle glint last", () => {
  const long = FIRE.glint * 1.8;
  const telegraphs = createTelegraphs();
  telegraphs.note([{ type: "barrel-glint", owner: 5, lead: long }, { type: "barrel-glint", owner: 6 }]);
  telegraphs.tick(FIRE.glint + 0.01);
  assert.equal(telegraphs.has(5), true, "a longer wind-up keeps its pulse past the standard glint");
  assert.equal(telegraphs.has(6), false, "a glint without a lead lasts the standard time");
  telegraphs.tick(long - FIRE.glint);
  assert.equal(telegraphs.has(5), false);

  const view = createTankView({ kind: TANK_VIEW_KINDS[0], id: 9 });
  view.glint(long);
  view.update(FIRE.glint + 0.01);
  assert.ok(view.glintMesh !== null, "the muzzle glint lasts the whole wind-up");
  view.update(long - FIRE.glint);
  assert.equal(view.glintMesh, null);
});
