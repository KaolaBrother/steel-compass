import assert from "node:assert/strict";
import test from "node:test";

import { compileArena } from "../slice/arena/compile.mjs";
import { BEACHHEAD } from "../slice/arenas/beachhead.mjs";
import { REARGUARD } from "../slice/arenas/rearguard.mjs";
import { STAGE_06 } from "../slice/arenas/stage-06.mjs";
import { TWIN_BEACONS, TWIN_BEACONS_ENCOUNTER } from "../slice/arenas/twin-beacons.mjs";
import { arenaCalloutFor } from "../slice/screens.mjs";
import { createArenaSession, hudInput } from "./arena/session.mjs";
import { BEACH_LOOK, SIEGE_LOOK, SIEGE_LOOKS } from "./arena/siege.mjs";
import { createArenaTeaching } from "./arena/teaching.mjs";
import { TOY_LOOK, createToyViews } from "./arena/toys.mjs";
import { buildWorldLayers } from "./arena/world-mesh.mjs";

function count(colors, rgb) {
  let n = 0;
  for (let i = 0; i < colors.length; i += 3) if (rgb.every((v, k) => Math.abs(colors[i + k] - v) < 1e-6)) n += 1;
  return n;
}

const colorsOf = (arena, look, layer) => buildWorldLayers(arena, { look }).get(layer).arrays().colors;

test("the beach is sand with landing craft at the water line and no piers", () => {
  const arena = compileArena(BEACHHEAD);
  assert.equal(SIEGE_LOOKS[BEACHHEAD.look], BEACH_LOOK);
  const ground = colorsOf(arena, "beach", "ground");
  assert.ok(count(ground, BEACH_LOOK.ground) > 0 && count(ground, BEACH_LOOK.palette.tier) > 0);
  const decor = colorsOf(arena, "beach", "decor");
  assert.ok(count(decor, BEACH_LOOK.craft.stripe) > 0);
  assert.equal(count(decor, BEACH_LOOK.plank), 0);
});

test("each of the two fires has its tower", () => {
  const towers = (spec) => count(colorsOf(compileArena(spec), "siege", "decor"), SIEGE_LOOK.keepTop);
  const { secondBeacon, ...markers } = TWIN_BEACONS.markers;
  assert.ok(secondBeacon);
  assert.equal(towers(TWIN_BEACONS), 2 * towers({ ...TWIN_BEACONS, markers }));
});

test("only a mined bridge carries charges, and they glow once the fuse burns", () => {
  const bridge = (spec) => createToyViews(compileArena(spec)).toys.find((t) => t.prop.kind === "bridge");
  const kegs = (toy) => count(toy.mesh.geometry.getAttribute("color").array, TOY_LOOK.bridge.keg);
  assert.ok(kegs(bridge(REARGUARD)) > 0);
  assert.equal(kegs(bridge(STAGE_06)), 0);
  const views = createToyViews(compileArena(REARGUARD));
  const toy = views.toys.find((t) => t.prop.kind === "bridge");
  const row = { id: toy.prop.id, kind: "bridge", state: "intact", t: 0 };
  views.sync([row]);
  const cold = toy.mesh.material;
  views.sync([{ ...row, state: "lit" }]);
  assert.notEqual(toy.mesh.material, cold);
});

test("the page never tells the player to shoot the mined bridge", () => {
  const hints = (arena) => {
    const teaching = createArenaTeaching();
    const shown = [];
    const state = { alive: true, player: { id: 0, x: 2, y: 14, fx: 0, fy: -1 }, playerFc: { target: null }, enemies: [], world: { props: [], cover: [] } };
    const events = [{ type: "prop-triggered", kind: "bridge", prop: 0, state: "lit", x: 2, y: 3 }];
    for (let k = 0; k < 60; k += 1) shown.push(...teaching.update(0.5, { state, events, arena, onScreen: () => true }).show.map((s) => s.id));
    return shown;
  };
  const arena = compileArena(REARGUARD);
  assert.equal(hints(arena).includes("toy-bridge"), false);
  assert.equal(hints({ ...arena, props: arena.props.map((p) => ({ ...p, mined: false })) }).includes("toy-bridge"), true);
});

test("the two fires stand on the page by name, with a bar for each and the pressed one marked", () => {
  const { sim } = createArenaSession(TWIN_BEACONS_ENCOUNTER, { seed: 1 });
  sim.state.secondBeacon.sp = sim.state.secondBeacon.spMax / 2;
  const input = hudInput(sim, { stageLabel: "", level: 15 });
  assert.deepEqual(input.objective.pair, [{ name: "西烽火", ratio: 1, pressed: true }, { name: "东烽火", ratio: 0.5, pressed: false }]);
  assert.deepEqual(input.markers.filter((m) => m.kind === "objective").map((m) => m.label), ["西烽火", "东烽火"]);
});

test("the turn of the assault, a lost truck and the blast are called out", () => {
  assert.equal(arenaCalloutFor({ type: "assault-shifted", name: "东烽火" }).text, "敌军转攻东烽火");
  assert.equal(arenaCalloutFor({ type: "ally-destroyed", unit: "truck" }).text, "丢了一辆卡车");
  assert.equal(arenaCalloutFor({ type: "bridge-blown", fallen: 3 }).text, "大桥炸断 · 带走 3 辆");
  assert.equal(arenaCalloutFor({ type: "bridge-blown", fallen: 0 }).text, "大桥炸断");
});
