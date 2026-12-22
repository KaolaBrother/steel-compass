import assert from "node:assert/strict";
import test from "node:test";

import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { SERVICE } from "../slice/tuning.mjs";
import { CITADEL_LOOKS } from "./arena/citadel.mjs";
import { COURTYARD_LOOK } from "./arena/courtyard.mjs";
import { DESERT_LOOK } from "./arena/desert.mjs";
import { PAINTS, PAINT_START, openPaints, paintById, paintCss, paintNeed, paintPalette, turretOf } from "./arena/paints.mjs";
import { RIVER_LOOKS } from "./arena/river.mjs";
import { serviceModel } from "./arena/screens.mjs";
import { SIEGE_LOOKS } from "./arena/siege.mjs";
import { createTankView } from "./arena/tank-view.mjs";
import { serviceRank } from "../slice/service.mjs";

function lab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function apart(a, b) {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const LOOKS = { courtyard: COURTYARD_LOOK, desert: DESERT_LOOK, ...RIVER_LOOKS, ...CITADEL_LOOKS, ...SIEGE_LOOKS };
const GROUNDS = ARENA_REGISTRY.map(({ stage }) => LOOKS[stage.arena.look ?? stage.arena.biome].ground);
const ENEMY_HULLS = ["basic", "warden", "marshal", "crown"].map((kind) => {
  const { array } = createTankView({ kind, id: 1 }).meshes[0].geometry.getAttribute("color");
  return [array[0], array[1], array[2]];
});

test("every paint stands off all ten grounds and every enemy hull at least as well as the standard gold", () => {
  assert.equal(GROUNDS.length, 10);
  const worst = (paint, others) => Math.min(...others.map((other) => apart(paint.hull, other)));
  const gold = paintById(PAINT_START);
  for (const paint of PAINTS) {
    assert.ok(worst(paint, GROUNDS) >= worst(gold, GROUNDS), `${paint.id} against the ground: ${worst(paint, GROUNDS)}`);
    assert.ok(worst(paint, ENEMY_HULLS) >= worst(gold, ENEMY_HULLS), `${paint.id} against an enemy: ${worst(paint, ENEMY_HULLS)}`);
  }
});

test("paints are distinct, and every one but the first has exactly one way to earn it", () => {
  assert.equal(new Set(PAINTS.map((p) => p.id)).size, PAINTS.length);
  assert.equal(new Set(PAINTS.map((p) => p.name)).size, PAINTS.length);
  for (const [i, a] of PAINTS.entries()) for (const b of PAINTS.slice(i + 1)) assert.ok(apart(a.hull, b.hull) + apart(turretOf(a), turretOf(b)) > 0.15, `${a.id} and ${b.id}`);
  assert.equal(PAINTS[0].id, PAINT_START);
  assert.equal(paintNeed(PAINTS[0]), null);
  const medals = ARENA_REGISTRY.flatMap(({ stage }) => stage.medals);
  const most = { stars: ARENA_REGISTRY.length * 3, medals: medals.length, secrets: medals.filter((m) => m.secret === true).length, rank: SERVICE.xp.length };
  for (const paint of PAINTS.slice(1)) {
    const [[kind, n], ...rest] = Object.entries(paint.need);
    assert.equal(rest.length, 0);
    assert.ok(n > 0 && n <= most[kind], `${paint.id} can be earned`);
    assert.match(paintNeed(paint).long, new RegExp(String(n)));
  }
  assert.deepEqual(openPaints({}), [PAINT_START]);
  assert.equal(openPaints(most).length, PAINTS.length);
  assert.equal(paintById("plaid").id, PAINT_START);
});

test("a painted tank bursts in its own colours; the standard one keeps today's", () => {
  assert.equal(paintPalette(PAINTS[0]), null);
  const palette = paintPalette(paintById("mint"));
  assert.equal(`#${palette.hull.toString(16).padStart(6, "0")}`, paintCss(paintById("mint").hull));
  for (const color of Object.values(palette)) assert.ok(Number.isInteger(color) && color >= 0 && color <= 0xffffff);
});

test("the results line names the hull, the experience, a rank gained and a paint opened", () => {
  const service = { hull: "vanguard", gained: 119, before: serviceRank(100), after: serviceRank(219) };
  const up = serviceModel(service, ["porcelain"]);
  assert.deepEqual([up.gained, up.rank, up.up, up.paints], ["经验 +119", "1级 → 2级", true, ["新涂装：白瓷"]]);
  assert.ok(up.name.length > 0 && up.name !== "vanguard");
  const same = serviceModel({ ...service, before: serviceRank(160) });
  assert.deepEqual([same.rank, same.up, same.paints], ["2级", false, []]);
  assert.equal(serviceModel(null), null);
});
