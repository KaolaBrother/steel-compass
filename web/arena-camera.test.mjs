import test from "node:test";
import assert from "node:assert/strict";
import { ARENA_VIEW, SIM } from "../slice/tuning.mjs";
import { compileArena } from "../slice/arena/compile.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import {
  clampFocus,
  createFollowCamera,
  dollyAt,
  fitFollowView,
  followTarget,
  groundWidth,
  outlineLimits,
  playFootprint,
  springStep,
  viewClass,
  viewFootprint,
} from "./arena/camera.mjs";
import { buildScene } from "./arena/scenes.mjs";
import { createPoseScript } from "./arena/script.mjs";
import { createShadowFollow, shadowHalfNeeded, shadowSpec, shadowTexel, sunBasis } from "./arena/shadow-follow.mjs";
import { STAGE_THEMES } from "./stage-themes.mjs";

const C = ARENA_VIEW.camera;
const ASPECTS = [16 / 9, 1280 / 800, 440 / 956, 1280 / 720, 956 / 440];
const EPS = 1e-6;

function inside(rect, limits) {
  return rect.minX >= limits.minX - EPS && rect.maxX <= limits.maxX + EPS && rect.minZ >= limits.minZ - EPS && rect.maxZ <= limits.maxZ + EPS;
}

function centredWhereTooBig(rect, limits) {
  const fitsX = rect.maxX - rect.minX <= limits.maxX - limits.minX + EPS;
  const fitsZ = rect.maxZ - rect.minZ <= limits.maxZ - limits.minZ + EPS;
  const okX = fitsX ? rect.minX >= limits.minX - EPS && rect.maxX <= limits.maxX + EPS : Math.abs(rect.minX + rect.maxX - limits.minX - limits.maxX) < 1e-6;
  const okZ = fitsZ ? rect.minZ >= limits.minZ - EPS && rect.maxZ <= limits.maxZ + EPS : Math.abs(rect.minZ + rect.maxZ - limits.minZ - limits.maxZ) < 1e-6;
  return okX && okZ;
}

test("the follow view keeps fov and elevation from the table and sees the table's ground width at the target", () => {
  for (const aspect of ASPECTS) {
    const fit = fitFollowView({ aspect });
    assert.equal(fit.fov, C.fov);
    const dx = fit.eye.x - fit.look.x;
    const dy = fit.eye.y - fit.look.y;
    const dz = fit.eye.z - fit.look.z;
    const distance = Math.hypot(dx, dy, dz);
    const elevation = (Math.asin(dy / distance) * 180) / Math.PI;
    assert.ok(Math.abs(elevation - C.elevation) < 1e-6, `elevation ${elevation}`);
    assert.ok(Math.abs(dx) < 1e-9, "yaw stays north-up");
    const width = 2 * fit.tanX * distance;
    const want = groundWidth(aspect);
    assert.ok(Math.abs(width - want) / want < 0.03, `aspect ${aspect.toFixed(2)}: ${width.toFixed(2)} m wide, want about ${want}`);
  }
  assert.equal(groundWidth(16 / 9), C.groundWidth.landscape);
  assert.equal(groundWidth(440 / 956), C.groundWidth.portrait);
});

test("the large-screen class widens the ground view only from the table's short side up", () => {
  const L = C.largeScreen;
  assert.equal(viewClass(L.minShortSide - 1), "standard");
  assert.equal(viewClass(L.minShortSide), "large");
  assert.equal(viewClass(undefined), "standard");
  assert.equal(viewClass(null), "standard");
  assert.equal(groundWidth(1280 / 800, 800), L.groundWidth.landscape);
  assert.equal(groundWidth(800 / 1280, 800), L.groundWidth.portrait);
  assert.equal(groundWidth(956 / 440, 440), C.groundWidth.landscape);
  assert.equal(groundWidth(440 / 956, 440), C.groundWidth.portrait);
  const large = fitFollowView({ aspect: 1280 / 800, shortSide: 800 });
  assert.equal(large.class, "large");
  assert.equal(large.width, L.groundWidth.landscape);
  assert.equal(fitFollowView({ aspect: 1280 / 800 }).class, "standard");
  assert.equal(fitFollowView({ aspect: 1280 / 800, shortSide: 500 }).class, "standard");
});

const SCREENS = [[390, 844, 18.5], [844, 390, 34], [768, 1024, 27], [1024, 768, 42], [800, 1280, 27], [1280, 800, 42]];

test("phone and tablet views widen by 50% without changing the follow window", () => {
  for (const [w, h, previous] of SCREENS) {
    const fit = fitFollowView({ aspect: w / h, shortSide: Math.min(w, h) });
    assert.equal(fit.width, previous * 1.5);
    const distance = Math.hypot(fit.eye.y, fit.eye.z);
    assert.ok(Math.abs(2 * fit.tanX * distance * 0.98 - previous * 1.5) < EPS);
    for (const dolly of [C.dolly.near, C.dolly.far, ARENA_VIEW.shots.flyover.dolly]) {
      const view = viewFootprint(fit, dolly);
      const play = playFootprint(fit, dolly);
      for (const key of Object.keys(view)) assert.ok(Math.abs(view[key] - play[key] * 1.5) < EPS);
      assert.ok(Math.hypot(fit.eye.y * dolly, fit.eye.z * dolly - view.minZ, view.maxX) < fit.far);
    }
  }
});

test("the shadow frustum covers the wide view through the flyover without enlarging the map", () => {
  const S = ARENA_VIEW.shadow;
  for (const [half, mapSize] of [[S.half, S.mapSize], [S.large.half, S.large.mapSize]]) {
    assert.ok(Math.abs(shadowTexel(half, mapSize) - S.texel) < 1e-9, `texel ${shadowTexel(half, mapSize)} != ${S.texel}`);
  }
  assert.ok(shadowTexel(S.half, S.large.mapSize) <= S.texel, "a larger map only refines the texel");
  const suns = Object.values(STAGE_THEMES).map((t) => t.sun);
  for (const [w, h] of SCREENS) {
    const fit = fitFollowView({ aspect: w / h, shortSide: Math.min(w, h) });
    const widest = viewFootprint(fit, ARENA_VIEW.shots.flyover.dolly);
    for (const sun of suns) {
      const basis = sunBasis(sun.azimuthDeg, sun.elevationDeg);
      const { half, mapSize } = shadowSpec(fit.class, widest, basis);
      assert.equal(mapSize, fit.class === "large" ? S.large.mapSize : S.mapSize);
      for (const dolly of [C.dolly.near, C.dolly.far, ARENA_VIEW.shots.flyover.dolly]) {
        const foot = viewFootprint(fit, dolly);
        const need = shadowHalfNeeded(foot, basis);
        assert.ok(need + shadowTexel(half, mapSize) <= half, `${w}x${h} sun ${sun.azimuthDeg}/${sun.elevationDeg}`);
        const depth = Math.abs(basis.d[0]) * (foot.maxX - foot.minX) + Math.abs(basis.d[2]) * (foot.maxZ - foot.minZ);
        assert.ok(depth + 2 * ARENA_VIEW.heights.full < S.far - S.near);
      }
    }
  }
});

test("reframe resizes the live shadow frustum and keeps the allocated map's texel", () => {
  const calls = [];
  const engine = { set_shadow_frustum: (...a) => calls.push(a), set_shadow_target: () => true };
  const shadow = createShadowFollow(engine, { sun: { azimuthDeg: 35, elevationDeg: 48 }, half: ARENA_VIEW.shadow.half, mapSize: ARENA_VIEW.shadow.large.mapSize });
  shadow.frame();
  assert.deepEqual(calls.at(-1), [-17, 17, 17, -17, ARENA_VIEW.shadow.near, ARENA_VIEW.shadow.far]);
  shadow.reframe(ARENA_VIEW.shadow.large.half);
  assert.deepEqual(calls.at(-1), [-34, 34, 34, -34, ARENA_VIEW.shadow.near, ARENA_VIEW.shadow.far]);
  assert.equal(shadow.half, 34);
  assert.ok(Math.abs(shadow.texel - 68 / 2048) < 1e-9);
});

test("the follow view reuses frameView's HUD solver: a top bar pushes the window out from under it", () => {
  const viewport = { width: 1280, height: 720 };
  const bar = { x: 0, y: 0, w: 1280, h: 120 };
  const plain = fitFollowView({ aspect: 1280 / 720 });
  const fit = fitFollowView({ aspect: 1280 / 720, viewport, obstacles: [bar], insets: { top: 0, right: 0, bottom: 0, left: 0 } });
  const toScreen = (p, f) => {
    const fx = f.look.x - f.eye.x;
    const fy = f.look.y - f.eye.y;
    const fz = f.look.z - f.eye.z;
    const l = Math.hypot(fx, fy, fz);
    const forward = [fx / l, fy / l, fz / l];
    const up = [0, -forward[2], forward[1]];
    const rel = [p.x - f.eye.x, p.y - f.eye.y, p.z - f.eye.z];
    const depth = rel[0] * forward[0] + rel[1] * forward[1] + rel[2] * forward[2];
    const ny = (rel[0] * up[0] + rel[1] * up[1] + rel[2] * up[2]) / (depth * f.tanY);
    return ((1 - ny) * viewport.height) / 2;
  };
  const w = groundWidth(1280 / 720);
  for (const x of [-w / 2, w / 2]) {
    assert.ok(toScreen({ x, y: 0, z: 0 }, fit) >= bar.h - 1, "the window clears the bar");
  }
  assert.notDeepEqual(fit.eye, plain.eye);
});

test("the spring settles on its target without overshoot", () => {
  let x = 10;
  let v = 0;
  let last = Infinity;
  let t = 0;
  while (t < 3) {
    [x, v] = springStep(x, v, 0, C.spring, SIM.dt);
    assert.ok(x >= -1e-9, "critically damped: no overshoot");
    assert.ok(x <= last + 1e-12, "monotone approach");
    last = x;
    t += SIM.dt;
  }
  assert.ok(Math.abs(x) < 0.01, `settled within 1 cm after 3 s, got ${x}`);
  const [a] = springStep(5, 0, 5, C.spring, SIM.dt);
  assert.equal(a, 5);
});

test("the camera focus settles on the player plus the aim lead and the velocity lead", () => {
  const { compiled } = buildScene("proving-ground");
  const fit = fitFollowView({ aspect: 16 / 9 });
  const subject = { x: -2, y: 4, tx: 0, ty: -1, vx: 2, vy: 0 };
  const camera = createFollowCamera({ outline: compiled.outline, fit, start: { x: -8, y: -6 } });
  let pose = null;
  for (let k = 0; k < 240; k += 1) pose = camera.step(SIM.dt, subject);
  const goal = followTarget(subject);
  assert.deepEqual(goal, { x: subject.x + subject.vx * C.velocityLead, y: subject.y - C.aimLead });
  assert.ok(Math.hypot(pose.focus.x - goal.x, pose.focus.y - goal.y) < 0.02);
});

test("the dolly runs 1.0 to 1.15 over the table's time and back", () => {
  assert.equal(dollyAt(0), C.dolly.near);
  assert.equal(dollyAt(1), C.dolly.far);
  assert.ok(Math.abs(dollyAt(0.5) - (C.dolly.near + C.dolly.far) / 2) < 1e-12);
  const { compiled } = buildScene("budget");
  const fit = fitFollowView({ aspect: 16 / 9 });
  const camera = createFollowCamera({ outline: compiled.outline, fit, start: { x: 0, y: 0 } });
  const still = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
  const steps = Math.round(C.dolly.time / SIM.dt);
  let pose = camera.step(SIM.dt, still, { zoom: true });
  assert.ok(pose.dolly > C.dolly.near && pose.dolly < C.dolly.far);
  for (let k = 1; k < steps - 1; k += 1) pose = camera.step(SIM.dt, still, { zoom: true });
  assert.ok(pose.dolly < C.dolly.far, "not there one step early");
  pose = camera.step(SIM.dt, still, { zoom: true });
  pose = camera.step(SIM.dt, still, { zoom: true });
  assert.equal(pose.dolly, C.dolly.far);
  const near = viewFootprint(fit, C.dolly.near);
  const far = viewFootprint(fit, C.dolly.far);
  assert.ok(Math.abs((far.maxX - far.minX) / (near.maxX - near.minX) - C.dolly.far) < 1e-6, "the dolly scales the view, the lens stays");
  const dx = pose.position.x - pose.target.x;
  const dy = pose.position.y - pose.target.y;
  const dz = pose.position.z - pose.target.z;
  const base = Math.hypot(fit.eye.x - fit.look.x, fit.eye.y - fit.look.y, fit.eye.z - fit.look.z);
  assert.ok(Math.abs(Math.hypot(dx, dy, dz) / base - C.dolly.far) < 1e-9);
  for (let k = 0; k < steps + 1; k += 1) pose = camera.step(SIM.dt, still, { zoom: false });
  assert.equal(pose.dolly, C.dolly.near);
});

function followRect(fit, pose) {
  const f = playFootprint(fit, pose.dolly);
  return { minX: f.minX + pose.focus.x, maxX: f.maxX + pose.focus.x, minZ: f.minZ + pose.focus.y, maxZ: f.maxZ + pose.focus.y };
}

test("the follow window stays in bounds and the widened view stays on the apron on every route, aspect and dolly", () => {
  for (const name of ["proving-ground", "budget"]) {
    const scene = buildScene(name);
    const limits = outlineLimits(scene.compiled.outline);
    const apron = outlineLimits(scene.compiled.outline, C.apronPadding);
    for (const aspect of ASPECTS) {
      const fit = fitFollowView({ aspect });
      const script = createPoseScript(scene.compiled, scene.tanks);
      const camera = createFollowCamera({ outline: scene.compiled.outline, fit, start: script.capture()[0] });
      for (let k = 0; k < 60 * 40; k += 1) {
        script.step(SIM.dt);
        const pose = camera.step(SIM.dt, script.capture()[0], { zoom: Math.floor(k / 150) % 2 === 1 });
        assert.ok(inside(pose.footprint, apron));
        assert.ok(centredWhereTooBig(followRect(fit, pose), limits), `${name} aspect ${aspect.toFixed(2)} step ${k}: ${JSON.stringify(pose.footprint)}`);
      }
    }
  }
});

test("a focus pinned to a corner is held inside the outline plus the margin", () => {
  const { compiled } = buildScene("proving-ground");
  const limits = outlineLimits(compiled.outline);
  assert.deepEqual(outlineLimits(compiled.outline, 0), {
    minX: limits.minX + C.outlineMargin,
    maxX: limits.maxX - C.outlineMargin,
    minZ: limits.minZ + C.outlineMargin,
    maxZ: limits.maxZ - C.outlineMargin,
  });
  const fit = fitFollowView({ aspect: 16 / 9 });
  const camera = createFollowCamera({ outline: compiled.outline, fit, start: { x: 0, y: 0 } });
  camera.pin({ x: -100, y: -100 });
  const pose = camera.snap({ x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 });
  const rect = followRect(fit, pose);
  assert.ok(inside(rect, limits));
  assert.ok(Math.abs(rect.minX - limits.minX) < 1e-9 && Math.abs(rect.minZ - limits.minZ) < 1e-9, "pressed into the corner");
  const clamped = clampFocus({ x: 1e3, y: 0 }, playFootprint(fit), limits);
  assert.ok(clamped.x < 1e3);
});

const PHONES = Object.freeze([
  Object.freeze({ name: "390x844", w: 390, h: 844, top: 88 + 59, bottom: 34 + 144 }),
  Object.freeze({ name: "440x956", w: 440, h: 956, top: 88 + 62, bottom: 34 + 144 }),
]);
const COMFORT = 12;

function phoneFit(phone) {
  return fitFollowView({ aspect: phone.w / phone.h, shortSide: Math.min(phone.w, phone.h), play: { top: phone.top / phone.h, bottom: phone.bottom / phone.h } });
}

function screenOf(pose, fit, phone, x, z) {
  let fx = pose.target.x - pose.position.x;
  let fy = pose.target.y - pose.position.y;
  let fz = pose.target.z - pose.position.z;
  const l = Math.hypot(fx, fy, fz);
  fx /= l;
  fy /= l;
  fz /= l;
  const rl = Math.hypot(fz, fx);
  const r = [-fz / rl, 0, fx / rl];
  const u = [-r[2] * fy, r[2] * fx - r[0] * fz, r[0] * fy];
  const rel = [x - pose.position.x, -pose.position.y, z - pose.position.z];
  const depth = rel[0] * fx + rel[1] * fy + rel[2] * fz;
  const nx = (rel[0] * r[0] + rel[2] * r[2]) / (depth * fit.tanX);
  const ny = (rel[0] * u[0] + rel[1] * u[1] + rel[2] * u[2]) / (depth * fit.tanY);
  return { x: ((nx + 1) * phone.w) / 2, y: ((1 - ny) * phone.h) / 2 };
}

function inPlay(point, phone) {
  return point.x >= COMFORT && point.x <= phone.w - COMFORT && point.y >= phone.top + COMFORT && point.y <= phone.h - phone.bottom - COMFORT;
}

function settle(camera, subject, zoom) {
  let pose = null;
  for (let k = 0; k < 300; k += 1) pose = camera.step(SIM.dt, subject, { zoom });
  return pose;
}

function stageOutlines() {
  return ARENA_REGISTRY.map((entry) => ({ number: entry.number, outline: compileArena(entry.stage.arena).outline }));
}

test("a portrait phone's play window clamps the camera; landscape and desktop ignore portrait insets", () => {
  for (const phone of PHONES) {
    const fit = phoneFit(phone);
    assert.deepEqual(fit.play, { top: phone.top / phone.h, bottom: phone.bottom / phone.h });
    for (const dolly of [C.dolly.near, C.dolly.far, ARENA_VIEW.shots.flyover.dolly]) {
      const view = viewFootprint(fit, dolly);
      const play = playFootprint(fit, dolly);
      assert.ok(play.minZ > view.minZ && play.maxZ < view.maxZ, "the window sits inside the view rows");
      assert.ok(play.maxX < view.maxX && play.minX > view.minX, "the window takes the narrow lower row's width");
      assert.ok(Math.max(play.minZ - view.minZ, view.maxZ - play.maxZ) + C.outlineMargin < C.apronPadding, "the full view stays on the apron");
    }
    const camera = createFollowCamera({ outline: buildScene("proving-ground").compiled.outline, fit, start: { x: 0, y: 0 } });
    const pose = settle(camera, { x: 0, y: -100, tx: 0, ty: -1, vx: 0, vy: 0 }, false);
    assert.deepEqual(pose.footprint, (() => {
      const f = viewFootprint(fit, pose.dolly);
      return { minX: f.minX + pose.focus.x, maxX: f.maxX + pose.focus.x, minZ: f.minZ + pose.focus.y, maxZ: f.maxZ + pose.focus.y };
    })(), "the shadow footprint stays the full view");
  }
  for (const aspect of [16 / 9, 1280 / 800, 956 / 440]) {
    const fit = fitFollowView({ aspect, play: { top: 0.2, bottom: 0.2 } });
    assert.equal(fit.play, null);
    assert.deepEqual(playFootprint(fit), playFootprint(fitFollowView({ aspect })));
  }
  assert.equal(fitFollowView({ aspect: 440 / 956 }).play, null);
});

test("on a portrait phone every stage's four edges come into the play window at both dolly ends, with no lock", () => {
  for (const { number, outline } of stageOutlines()) {
    const limits = outlineLimits(outline);
    const edge = outlineLimits(outline, 0);
    for (const phone of PHONES) {
      const fit = phoneFit(phone);
      for (const zoom of [false, true]) {
        const play = playFootprint(fit, zoom ? C.dolly.far : C.dolly.near);
        assert.ok(play.maxZ - play.minZ < limits.maxZ - limits.minZ - 1, `stage ${number} ${phone.name}: no vertical lock`);
        assert.ok(play.maxX - play.minX < limits.maxX - limits.minX - 1, `stage ${number} ${phone.name}: no horizontal lock`);
        const sides = [
          { name: "north", at: (s) => ({ x: s, y: edge.minZ + 1.5 }), heading: [0, -1], along: [edge.minX + 1.5, edge.maxX - 1.5], wall: (p) => [[p.x, edge.minZ], [p.x - 4, edge.minZ + 1.5], [p.x + 4, edge.minZ + 1.5]] },
          { name: "south", at: (s) => ({ x: s, y: edge.maxZ - 1.5 }), heading: [0, 1], along: [edge.minX + 1.5, edge.maxX - 1.5], wall: (p) => [[p.x, edge.maxZ], [p.x - 4, edge.maxZ - 1.5], [p.x + 4, edge.maxZ - 1.5]] },
          { name: "west", at: (s) => ({ x: edge.minX + 1.5, y: s }), heading: [-1, 0], along: [edge.minZ + 1.5, edge.maxZ - 1.5], wall: (p) => [[edge.minX, p.y], [edge.minX, p.y - 3], [edge.minX, p.y + 3], [edge.minX + 1.5, p.y - 5], [edge.minX + 1.5, p.y + 5]] },
          { name: "east", at: (s) => ({ x: edge.maxX - 1.5, y: s }), heading: [1, 0], along: [edge.minZ + 1.5, edge.maxZ - 1.5], wall: (p) => [[edge.maxX, p.y], [edge.maxX, p.y - 3], [edge.maxX, p.y + 3], [edge.maxX - 1.5, p.y - 5], [edge.maxX - 1.5, p.y + 5]] },
        ];
        for (const side of sides) {
          for (let k = 0; k <= 4; k += 1) {
            const s = side.along[0] + ((side.along[1] - side.along[0]) * k) / 4;
            const player = side.at(s);
            for (const facing of [1, -1]) {
              const camera = createFollowCamera({ outline, fit, start: { x: 0, y: 0 } });
              const pose = settle(camera, { ...player, tx: side.heading[0] * facing, ty: side.heading[1] * facing, vx: 0, vy: 0 }, zoom);
              const label = `stage ${number} ${phone.name} dolly ${pose.dolly} ${side.name} at ${s.toFixed(1)} facing ${facing}`;
              assert.ok(inPlay(screenOf(pose, fit, phone, player.x, player.y), phone), `${label}: the player is in the play window`);
              for (const [x, z] of side.wall(player).map(([x, z]) => [Math.min(edge.maxX, Math.max(edge.minX, x)), Math.min(edge.maxZ, Math.max(edge.minZ, z))])) {
                const point = screenOf(pose, fit, phone, x, z);
                assert.ok(inPlay(point, phone), `${label}: (${x.toFixed(1)}, ${z.toFixed(1)}) at ${point.x.toFixed(0)},${point.y.toFixed(0)} leaves the play window`);
              }
            }
          }
        }
        for (const [cx, cz] of [[edge.minX, edge.minZ], [edge.maxX, edge.minZ], [edge.minX, edge.maxZ], [edge.maxX, edge.maxZ]]) {
          const player = { x: cx + Math.sign(-cx || 1) * 1.5, y: cz + Math.sign(-cz || 1) * 1.5 };
          const camera = createFollowCamera({ outline, fit, start: { x: 0, y: 0 } });
          const pose = settle(camera, { ...player, tx: 0, ty: Math.sign(cz) || 1, vx: 0, vy: 0 }, zoom);
          const point = screenOf(pose, fit, phone, cx, cz);
          assert.ok(inPlay(point, phone), `stage ${number} ${phone.name} corner ${cx},${cz} dolly ${pose.dolly}: ${point.x.toFixed(0)},${point.y.toFixed(0)}`);
        }
      }
    }
  }
});
