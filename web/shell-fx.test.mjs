import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "@vrpai/sdk";
import { SHELL_FX_CAP, createShellFx } from "./shell-fx.mjs";
import { flatCardGeometry } from "./fx-cards.mjs";

function makeFx(options = {}) {
  const scene = new Scene();
  const pulses = [];
  const lightPool = {
    pulse(spec) {
      pulses.push(spec);
      return pulses.length - 1;
    },
  };
  const fx = createShellFx(scene, {
    groundTop: 0,
    shotAltitude: 0.55,
    lightPool,
    quality: { preset: { pulses: true } },
    brickColor: { r: 0.72, g: 0.32, b: 0.2 },
    ...options,
  });
  return { scene, fx, pulses };
}

function named(scene, prefix) {
  return scene.children.filter((child) => child.name.startsWith(prefix));
}

function visibleNamed(scene, prefix) {
  return named(scene, prefix).filter((child) => child.visible !== false);
}

function shot(id, faction, overrides = {}) {
  return {
    id,
    x: 0,
    y: 0,
    dx: 1,
    dy: 0,
    direction: "right",
    speed: 15,
    damage: 1,
    lifetime: 2,
    faction,
    ...overrides,
  };
}

test("player and enemy shells read as different shapes in grayscale", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [shot("p1", "player"), shot("e1", "enemy", { x: 2 })] }, [], 0.016);
  const bodies = visibleNamed(scene, "fx:shell:body:");
  assert.equal(bodies.length, 2);
  const playerBody = bodies.find((mesh) => mesh.userData.faction === "player");
  const enemyBody = bodies.find((mesh) => mesh.userData.faction === "enemy");
  assert.ok(playerBody);
  assert.ok(enemyBody);
  assert.equal(playerBody.geometry._toJSON().shape, "lathe");
  assert.equal(enemyBody.geometry._toJSON().shape, "custom_mesh");
  assert.equal(enemyBody.geometry.getAttribute("position").count, 6);
  assert.notEqual(playerBody.material, enemyBody.material);
});

test("a heavy shell is larger and carries a ring", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [shot("p1", "player"), shot("heavy", "player", { x: 2, enemyDamage: 2 })] }, [], 0.016);
  const plain = visibleNamed(scene, "fx:shell:body:").find((mesh) => mesh.userData.shotId === "p1");
  const heavy = visibleNamed(scene, "fx:shell:body:").find((mesh) => mesh.userData.shotId === "heavy");
  const ring = visibleNamed(scene, "fx:shell:ring:").find((mesh) => mesh.userData.shotId === "heavy");
  assert.ok(plain && heavy && ring);
  assert.ok(heavy.scale.x > plain.scale.x);
  assert.equal(heavy.userData.heavy, true);
});

test("tracer tails use the shared uv2 card layout with three fading segments", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [shot("p1", "player"), shot("e1", "enemy", { x: 3 })] }, [], 0.016);
  const tracers = visibleNamed(scene, "fx:shell:tracer:");
  assert.equal(tracers.length, 6);
  const shared = flatCardGeometry(1, 1);
  for (const tracer of tracers) assert.equal(tracer.geometry, shared);
  for (const faction of ["player", "enemy"]) {
    const own = tracers.filter((mesh) => mesh.userData.faction === faction).sort((a, b) => a.userData.rank - b.userData.rank);
    assert.equal(own.length, 3);
    assert.ok(own[0].material.opacity > own[1].material.opacity);
    assert.ok(own[1].material.opacity > own[2].material.opacity);
  }
  const playerRear = tracers.filter((mesh) => mesh.userData.faction === "player").map((mesh) => mesh.position.x);
  const enemyRear = tracers.filter((mesh) => mesh.userData.faction === "enemy").map((mesh) => mesh.position.x);
  assert.ok(Math.max(...playerRear.map((x) => Math.abs(x - 0))) < Math.max(...enemyRear.map((x) => Math.abs(x - 3))));
  assert.equal(SHELL_FX_CAP.tracerCards, 24);
});

test("muzzle fire draws crossed flash cards, smoke and a low priority light pulse", () => {
  const { scene, fx, pulses } = makeFx();
  const dirty = fx.update({ shots: [] }, [{ type: "shot-fired", x: 1, y: 2, direction: "up", source: "player" }], 0.016);
  assert.equal(dirty, true);
  const flashes = visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "muzzle-flash");
  const smoke = visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "muzzle-smoke");
  assert.equal(flashes.length, 2);
  assert.notEqual(flashes[0].userData.cross, flashes[1].userData.cross);
  assert.equal(smoke.length, 1);
  assert.equal(pulses.length, 1);
  assert.ok(pulses[0].priority <= 1);
  fx.update({ shots: [] }, [], 0.07);
  assert.equal(visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "muzzle-flash").length, 0);
  assert.equal(visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "muzzle-smoke").length, 1);
});

test("player and enemy muzzle lights supply normalized RGB channels", () => {
  const { fx, pulses } = makeFx();
  for (const type of ["shot-fired", "enemy-shot-fired"]) {
    fx.update({ shots: [] }, [{ type, x: 1, y: 2, direction: "up" }], 0.016);
  }
  assert.deepEqual(pulses.map((pulse) => pulse.color), [
    [1, 229 / 255, 154 / 255],
    [1, 74 / 255, 24 / 255],
  ]);
});

test("lite quality skips the light pulse and still draws the flash and smoke", () => {
  const { scene, fx, pulses } = makeFx({ quality: { preset: { pulses: false } } });
  fx.update({ shots: [] }, [{ type: "enemy-shot-fired", x: 1, y: 2, direction: { x: 1, y: 0 } }], 0.016);
  assert.equal(pulses.length, 0);
  assert.equal(visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "muzzle-flash").length, 2);
  assert.equal(visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "muzzle-smoke").length, 1);
});

test("brick impacts emit dust and six to eight biome-coloured bouncing chips", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [] }, [{ type: "wall-hit", element: "brick", x: 1, y: 1, direction: { x: 1, y: 0 } }], 0.016);
  const parts = visibleNamed(scene, "fx:shell:part:");
  const chips = parts.filter((mesh) => mesh.userData.kind === "brick-chip");
  const dust = visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "brick-dust");
  assert.ok(chips.length >= 6 && chips.length <= 8);
  assert.ok(dust.length >= 1);
  assert.equal(chips[0].material.color, 0xb85233);
  const before = chips.map((mesh) => mesh.position.y);
  let bounced = false;
  for (let i = 0; i < 80; i += 1) {
    fx.update({ shots: [] }, [], 0.016);
    if (chips.some((mesh) => mesh.userData.bounces > 0)) bounced = true;
  }
  assert.equal(bounced, true);
  assert.ok(chips.some((mesh) => mesh.position.y !== before[0] || chips.length > 1));
});

test("steel impacts emit a spark star and a tumbling reflected shell without dust", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [] }, [{ type: "wall-hit", element: "steel", x: 2, y: 0, direction: { x: 1, y: 0 }, source: "player" }], 0.016);
  const parts = visibleNamed(scene, "fx:shell:part:");
  const sparks = parts.filter((mesh) => mesh.userData.kind === "steel-spark");
  const spent = parts.filter((mesh) => mesh.userData.kind === "spent-shell");
  assert.ok(sparks.length >= 5);
  assert.equal(spent.length, 1);
  assert.ok(spent[0].userData.vx < 0);
  assert.ok(spent[0].userData.spinX !== 0 || spent[0].userData.spinY !== 0 || spent[0].userData.spinZ !== 0);
  assert.equal(visibleNamed(scene, "fx:shell:card:").filter((mesh) => mesh.userData.kind === "brick-dust").length, 0);
});

test("boundary, tank and shell impacts have distinct small signatures", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [] }, [
    { type: "wall-hit", element: "boundary", x: 0, y: 9, direction: { x: 0, y: 1 } },
    { type: "tank-hit", x: 1, y: 1, destroyed: false, direction: { x: 1, y: 0 } },
    { type: "shots-collided", x: 2, y: 2 },
  ], 0.016);
  const parts = visibleNamed(scene, "fx:shell:part:");
  assert.ok(parts.filter((mesh) => mesh.userData.kind === "boundary-spark").length <= 3);
  assert.ok(parts.some((mesh) => mesh.userData.kind === "tank-spark"));
  assert.ok(parts.some((mesh) => mesh.userData.kind === "armor-chip"));
  assert.ok(parts.some((mesh) => mesh.userData.kind === "shell-pop"));
});

test("water produces no impact effect", () => {
  const { scene, fx } = makeFx();
  const dirty = fx.update({ shots: [] }, [{ type: "wall-hit", element: "water", x: 0, y: 0 }], 0.016);
  assert.equal(dirty, false);
  assert.equal(visibleNamed(scene, "fx:shell:part:").length, 0);
  assert.equal(visibleNamed(scene, "fx:shell:card:").length, 0);
});

test("sustained fire keeps every pool bounded and the scene mesh count steady", () => {
  const { scene, fx } = makeFx();
  const shots = [];
  for (let i = 0; i < 40; i += 1) {
    shots.push(shot(`s${i}`, i % 2 === 0 ? "player" : "enemy", { x: i * 0.2, y: (i % 7) * 0.2 }));
  }
  for (let round = 0; round < 30; round += 1) {
    fx.update({ shots }, [
      { type: "brick-hit", x: 0, y: 0, direction: { x: 1, y: 0 } },
      { type: "wall-hit", element: "steel", x: 1, y: 0, direction: { x: 1, y: 0 } },
    ], 0.016);
  }
  const first = fx.snapshot();
  const drawn = () => {
    const { live } = fx.snapshot();
    return live.shells + live.tracerCards + live.particles + live.cards;
  };
  assert.equal(scene.children.length, drawn(), "only live effects are in the scene");
  fx.update({ shots }, [], 0.016);
  const second = fx.snapshot();
  assert.equal(scene.children.length, drawn());
  assert.equal(first.pools.shells, SHELL_FX_CAP.shells);
  assert.ok(first.pools.tracerCards <= SHELL_FX_CAP.tracerCards);
  assert.ok(first.pools.particles <= SHELL_FX_CAP.particles);
  assert.ok(first.pools.cards <= SHELL_FX_CAP.cards);
  assert.ok(second.live.shells <= SHELL_FX_CAP.shells);
});

test("spent shells, sparks and smoke leave the scene and come back from the pool", () => {
  const { scene, fx } = makeFx();
  const hit = [{ type: "brick-hit", x: 0, y: 0, direction: { x: 1, y: 0 } }];
  fx.update({ shots: [shot("p1", "player")] }, hit, 0.016);
  const first = new Set(scene.children);
  assert.ok(first.size > 5);
  for (let k = 0; k < 200; k += 1) fx.update({ shots: [] }, [], 0.016);
  assert.equal(scene.children.length, 0);
  const { pools } = fx.snapshot();
  fx.update({ shots: [shot("p2", "player")] }, hit, 0.016);
  assert.ok(scene.children.every((mesh) => first.has(mesh) && mesh.visible));
  assert.deepEqual(fx.snapshot().pools, pools);
});

test("tracer cards are in the scene only while a shell trails them", () => {
  const { scene, fx } = makeFx();
  const tracersInScene = () => scene.children.filter((child) => child.name.startsWith("fx:shell:tracer:"));
  fx.update({ shots: [] }, [], 0.016);
  assert.equal(tracersInScene().length, 0);
  fx.update({ shots: [shot("p1", "player")] }, [], 0.016);
  const live = tracersInScene();
  assert.equal(live.length, 3);
  assert.ok(live.every((mesh) => mesh.visible));
  fx.update({ shots: [shot("p1", "player"), shot("e1", "enemy", { x: 2, y: 0 })] }, [], 0.016);
  assert.equal(tracersInScene().length, 6);
  fx.update({ shots: [] }, [], 0.016);
  assert.equal(tracersInScene().length, 0);
  assert.equal(fx.snapshot().live.tracerCards, 0);
  fx.update({ shots: [shot("p2", "player")] }, [], 0.016);
  assert.ok(tracersInScene().every((mesh) => live.includes(mesh)));
});

test("clear removes every shell fx mesh", () => {
  const { scene, fx } = makeFx();
  fx.update({ shots: [shot("p1", "player")] }, [{ type: "shot-fired", x: 0, y: 0, direction: "right" }], 0.016);
  assert.ok(scene.children.some((child) => child.name.startsWith("fx:shell:")));
  fx.clear();
  assert.equal(scene.children.filter((child) => child.name.startsWith("fx:shell:")).length, 0);
  assert.equal(fx.snapshot().live.total, 0);
});
