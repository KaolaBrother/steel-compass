import assert from "node:assert/strict";
import test from "node:test";
import { createLightPool, LIGHT_POOL } from "./light-pool.mjs";
import { QUALITY_PRESETS } from "./quality.mjs";

function makeEngine(max = 8) {
  const lights = [];
  let adds = 0;
  return {
    lights,
    get adds() {
      return adds;
    },
    get_max_dynamic_lights: () => max,
    add_point_light(x, y, z, r, g, b, intensity, range) {
      adds += 1;
      if (lights.length >= max) return 4294967295;
      lights.push({ position: [x, y, z], color: [r, g, b], intensity, range, enabled: true });
      return lights.length - 1;
    },
    set_dynamic_light_enabled(id, enabled) {
      lights[id].enabled = Boolean(enabled);
    },
    set_dynamic_light_position(id, x, y, z) {
      lights[id].position = [x, y, z];
      return true;
    },
    set_dynamic_light_color(id, r, g, b) {
      lights[id].color = [r, g, b];
      return true;
    },
    set_dynamic_light_intensity(id, intensity) {
      lights[id].intensity = intensity;
      return true;
    },
    set_dynamic_light_range(id, range) {
      lights[id].range = range;
      return true;
    },
  };
}

const lamp = (x, intensity = 20) => ({ x, y: 2, z: 0, color: [1, 0.7, 0.3], intensity, range: 8 });
const flash = (priority, intensity = 30) => ({ x: 1, y: 1, z: 1, color: [1, 0.5, 0.2], intensity, range: 6, duration: 0.5, priority });

test("the pool owns eight engine lights: four lamps, three pulses and one reserve", () => {
  assert.equal(LIGHT_POOL.lamps + LIGHT_POOL.pulses + LIGHT_POOL.reserve, LIGHT_POOL.total);
  const engine = makeEngine();
  const pool = createLightPool(engine);
  pool.setLamps([lamp(-6), lamp(6), lamp(0), lamp(3), lamp(9)]);
  assert.equal(engine.lights.length, 8);
  assert.equal(engine.adds, 8);
  assert.deepEqual(engine.lights.slice(0, 4).map((light) => light.enabled), [true, true, true, true]);
  assert.deepEqual(engine.lights.slice(4).map((light) => light.enabled), [false, false, false, false]);
  assert.deepEqual(engine.lights[0].position, [-6, 2, 0]);

  for (let index = 0; index < 10; index += 1) {
    pool.setLamps([lamp(index)]);
    pool.pulse(flash(index));
    pool.update(0.01);
  }
  assert.equal(engine.lights.length, 8);
  assert.equal(engine.adds, 8);
  assert.equal(pool.snapshot().lamps, 1);
  assert.equal(engine.lights.filter((light) => light.enabled).length <= 8, true);
});

test("a pulse decays and frees its slot", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine);
  const slot = pool.pulse(flash(1, 40));
  assert.equal(slot, LIGHT_POOL.lamps);
  assert.equal(engine.lights[slot].intensity, 40);
  assert.equal(engine.lights[slot].enabled, true);
  pool.update(0.25);
  assert.ok(engine.lights[slot].intensity < 40 && engine.lights[slot].intensity > 0);
  const mid = engine.lights[slot].intensity;
  pool.update(0.2);
  assert.ok(engine.lights[slot].intensity < mid);
  assert.equal(pool.update(0.1), true);
  assert.equal(engine.lights[slot].enabled, false);
  assert.deepEqual(pool.snapshot().pulses, [null, null, null]);
  assert.equal(pool.update(0.1), false);
  assert.equal(pool.pulse(flash(0)), slot);
});

test("a higher priority pulse replaces the weakest one and a lower one is refused", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine);
  const a = pool.pulse(flash(2));
  const b = pool.pulse(flash(1));
  const c = pool.pulse(flash(3));
  assert.deepEqual([a, b, c], [4, 5, 6]);
  assert.equal(pool.pulse(flash(1)), null);
  assert.equal(pool.pulse(flash(0)), null);
  const replaced = pool.pulse({ ...flash(5), x: 7 });
  assert.equal(replaced, b);
  assert.deepEqual(engine.lights[b].position, [7, 1, 1]);
  assert.deepEqual(pool.snapshot().pulses.map((entry) => entry.priority), [2, 5, 3]);
  pool.update(0.2);
  pool.pulse({ ...flash(2, 30), x: 9 });
  const weakestOfEqualPriority = pool.snapshot().pulses.map((entry) => entry.priority);
  assert.deepEqual(weakestOfEqualPriority, [2, 5, 3]);
});

test("lite keeps two lamps and refuses pulses", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine, QUALITY_PRESETS.lite);
  pool.setLamps([lamp(-6), lamp(6), lamp(0), lamp(3)]);
  assert.equal(pool.snapshot().lamps, 2);
  assert.equal(pool.pulse(flash(9)), null);

  const full = createLightPool(makeEngine());
  full.setLamps([lamp(-6), lamp(6), lamp(0), lamp(3)]);
  full.pulse(flash(1));
  full.setQuality(QUALITY_PRESETS.lite);
  const snap = full.snapshot();
  assert.equal(snap.lamps, 2);
  assert.deepEqual(snap.pulses, [null, null, null]);
  assert.equal(snap.enabled, 2);
});

test("the pool respects a smaller engine cap and a missing engine", () => {
  const engine = makeEngine(5);
  const pool = createLightPool(engine);
  pool.setLamps([lamp(1), lamp(2), lamp(3), lamp(4)]);
  assert.equal(engine.lights.length, 5);
  assert.equal(pool.pulse(flash(1)), 4);
  assert.equal(pool.pulse(flash(1)), null);
  assert.equal(pool.pulse(flash(2)), 4);
  assert.equal(engine.lights.length, 5);

  const none = createLightPool(null);
  none.setLamps([lamp(1)]);
  assert.equal(none.pulse(flash(1)), null);
  assert.equal(none.snapshot().capacity, 0);
});

test("crossfaded lamps fade in, hand a replacement over without sliding and fade out inside the same four slots", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine);
  pool.crossfadeLamps([lamp(-6, 20), lamp(6, 20)], 0.5);
  assert.equal(engine.lights.length, 8);
  assert.equal(engine.lights[0].intensity, 0);
  pool.update(0.25);
  const entering = engine.lights[0].intensity;
  assert.ok(entering > 0 && entering < 20, `entering at ${entering}`);
  pool.update(0.25);
  assert.equal(engine.lights[0].intensity, 20);
  assert.equal(pool.snapshot().fading, 0);

  pool.crossfadeLamps([lamp(0, 30), lamp(6, 20)], 0.5);
  pool.update(0.125);
  assert.deepEqual(engine.lights[0].position, [-6, 2, 0]);
  assert.ok(engine.lights[0].intensity < 20, `outgoing at ${engine.lights[0].intensity}`);
  pool.update(0.25);
  assert.deepEqual(engine.lights[0].position, [0, 2, 0]);
  assert.ok(engine.lights[0].intensity > 0 && engine.lights[0].intensity < 30, `incoming at ${engine.lights[0].intensity}`);
  assert.deepEqual(engine.lights[1].position, [6, 2, 0]);
  assert.equal(engine.lights[1].intensity, 20);
  pool.update(0.125);
  assert.deepEqual(engine.lights[0].position, [0, 2, 0]);
  assert.equal(engine.lights[0].intensity, 30);

  pool.crossfadeLamps([lamp(0, 30)], 0.5);
  pool.update(0.25);
  assert.ok(engine.lights[1].intensity < 20 && engine.lights[1].intensity > 0);
  pool.update(0.25);
  assert.equal(engine.lights[1].enabled, false);
  assert.equal(engine.lights.length, 8);
});


test("a nearest-four reorder keeps the same lamps in their slots", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine);
  pool.crossfadeLamps([lamp(-6), lamp(6), lamp(0), lamp(3)], 0.5);
  pool.update(0.5);
  pool.crossfadeLamps([lamp(6), lamp(-6), lamp(3), lamp(0)], 0.5);
  assert.equal(pool.snapshot().fading, 0);
  assert.deepEqual(engine.lights.slice(0, 4).map((light) => light.position[0]), [-6, 6, 0, 3]);
  pool.crossfadeLamps([lamp(6), lamp(-6), lamp(3), lamp(9)], 0.5);
  assert.equal(pool.snapshot().fading, 1);
  pool.update(0.5);
  assert.deepEqual(engine.lights.slice(0, 4).map((light) => light.position[0]), [-6, 6, 9, 3]);
});

test("lite crossfades only its two live lamps and setLamps stays immediate", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine, QUALITY_PRESETS.lite);
  pool.crossfadeLamps([lamp(-6), lamp(6), lamp(0), lamp(3)], 0.5);
  pool.update(0.5);
  assert.deepEqual(engine.lights.slice(0, 4).map((light) => light.enabled), [true, true, false, false]);
  pool.crossfadeLamps([lamp(-4), lamp(4)], 0.5);
  pool.update(0.2);
  assert.deepEqual(engine.lights[0].position, [-6, 2, 0]);
  assert.ok(engine.lights[0].intensity < 20);
  pool.setLamps([lamp(9)]);
  assert.equal(engine.lights[0].intensity, 20);
  assert.deepEqual(engine.lights[0].position, [9, 2, 0]);
  assert.equal(pool.snapshot().fading, 0);
});

test("a moving lamp aims its slot and parks when the light is off or quality drops", () => {
  const engine = makeEngine();
  const pool = createLightPool(engine);
  pool.setLamps([lamp(-6), lamp(6), lamp(0), lamp(3)]);
  assert.equal(pool.aimLamp(3, { ...lamp(5, 40), y: 6, z: 2 }), true);
  assert.deepEqual(engine.lights[3].position, [5, 6, 2]);
  assert.equal(engine.lights[3].intensity, 40);
  assert.equal(pool.aimLamp(4, lamp(1)), false);
  assert.equal(pool.aimLamp(-1, lamp(1)), false);
  assert.equal(pool.aimLamp(1, null), false);

  assert.equal(pool.parkLamp(3), true);
  assert.equal(engine.lights[3].enabled, false);
  assert.equal(pool.snapshot().lamps, 3);
  assert.equal(pool.parkLamp(3), false);

  pool.setQuality(QUALITY_PRESETS.lite);
  assert.equal(pool.aimLamp(3, lamp(5, 40)), false);
});
