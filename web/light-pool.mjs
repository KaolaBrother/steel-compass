export const LIGHT_POOL = Object.freeze({ lamps: 4, pulses: 3, reserve: 1, total: 8 });

const PARKED = Object.freeze({ x: 0, y: -40, z: 0 });
const INVALID_LIGHT = 4294967295;

function call(engine, name, ...args) {
  return typeof engine?.[name] === "function" ? engine[name](...args) : undefined;
}

function decayed(pulse) {
  const left = Math.max(0, 1 - pulse.age / pulse.duration);
  return pulse.intensity * left * left;
}

function ease(t) {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return k * k * (3 - 2 * k);
}

function sameLight(a, b) {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.z === b.z && a.intensity === b.intensity && a.range === b.range
    && a.color[0] === b.color[0] && a.color[1] === b.color[1] && a.color[2] === b.color[2];
}

function copyLight(light) {
  return light ? { ...light, color: [...light.color] } : null;
}

function blendLight(from, to, t) {
  const k = ease(t);
  if (!from) return { ...to, color: [...to.color], intensity: to.intensity * k };
  if (!to) return { ...from, color: [...from.color], intensity: from.intensity * (1 - k) };
  if (t < 0.5) return { ...from, color: [...from.color], intensity: from.intensity * (1 - ease(t * 2)) };
  return { ...to, color: [...to.color], intensity: to.intensity * ease((t - 0.5) * 2) };
}

function lightKey(light) {
  return light ? `${light.x}:${light.y}:${light.z}` : "";
}

function arrangedTargets(targets, current, live) {
  const arranged = new Array(LIGHT_POOL.lamps).fill(null);
  const remaining = targets.map((light, index) => ({ light, index, key: lightKey(light) }));
  for (let index = 0; index < live; index += 1) {
    const key = lightKey(current[index]);
    const hit = remaining.findIndex((target) => target.key === key);
    if (hit >= 0) {
      arranged[index] = remaining[hit].light;
      remaining.splice(hit, 1);
    }
  }
  for (let index = 0; index < live; index += 1) {
    if (arranged[index] || remaining.length === 0) continue;
    arranged[index] = remaining.shift().light;
  }
  return arranged;
}

export function createLightPool(engine, { maxLamps = LIGHT_POOL.lamps, pulses: pulsesEnabled = true } = {}) {
  const slots = [];
  const pulses = new Array(LIGHT_POOL.pulses).fill(null);
  let lamps = [];
  let fades = new Array(LIGHT_POOL.lamps).fill(null);
  let limitLamps = Math.min(maxLamps, LIGHT_POOL.lamps);
  let allowPulses = pulsesEnabled;
  let allocated = false;

  function allocate() {
    if (allocated) return slots.length > 0;
    allocated = true;
    const cap = Number(call(engine, "get_max_dynamic_lights") ?? LIGHT_POOL.total);
    const total = Math.min(LIGHT_POOL.total, Number.isFinite(cap) && cap > 0 ? cap : LIGHT_POOL.total);
    for (let index = 0; index < total; index += 1) {
      const id = call(engine, "add_point_light", PARKED.x, PARKED.y, PARKED.z, 0, 0, 0, 0, 1);
      if (typeof id !== "number" || id === INVALID_LIGHT) break;
      call(engine, "set_dynamic_light_enabled", id, false);
      slots.push({ id, enabled: false });
    }
    return slots.length > 0;
  }

  function write(slotIndex, light, intensity) {
    const slot = slots[slotIndex];
    if (!slot) return false;
    call(engine, "set_dynamic_light_position", slot.id, light.x, light.y, light.z);
    call(engine, "set_dynamic_light_color", slot.id, light.color[0], light.color[1], light.color[2]);
    call(engine, "set_dynamic_light_range", slot.id, light.range);
    call(engine, "set_dynamic_light_intensity", slot.id, intensity);
    if (!slot.enabled) {
      call(engine, "set_dynamic_light_enabled", slot.id, true);
      slot.enabled = true;
    }
    return true;
  }

  function park(slotIndex) {
    const slot = slots[slotIndex];
    if (!slot || !slot.enabled) return false;
    call(engine, "set_dynamic_light_intensity", slot.id, 0);
    call(engine, "set_dynamic_light_enabled", slot.id, false);
    slot.enabled = false;
    return true;
  }

  function applyLamps() {
    if (!allocate()) return;
    for (let index = 0; index < LIGHT_POOL.lamps; index += 1) {
      const light = index < limitLamps ? lamps[index] : null;
      if (light) write(index, light, light.intensity);
      else park(index);
    }
  }

  function lightAt(index) {
    const fade = fades[index];
    if (!fade) return copyLight(lamps[index]) ?? null;
    return blendLight(fade.from, fade.to, fade.age / fade.duration);
  }

  function drawFade(index) {
    const fade = fades[index];
    if (!fade || !allocate()) return false;
    const t = Math.min(1, fade.age / fade.duration);
    if (t >= 1) {
      fades[index] = null;
      if (fade.to) write(index, fade.to, fade.to.intensity);
      else park(index);
      return true;
    }
    const light = blendLight(fade.from, fade.to, t);
    return write(index, light, light.intensity);
  }

  function freePulse(index) {
    pulses[index] = null;
    park(LIGHT_POOL.lamps + index);
  }

  return {
    setLamps(list = []) {
      fades = new Array(LIGHT_POOL.lamps).fill(null);
      lamps = new Array(LIGHT_POOL.lamps).fill(null).map((_, index) => copyLight(list[index] ?? null));
      applyLamps();
    },
    crossfadeLamps(list = [], seconds = 0.5) {
      const targets = arrangedTargets(list.slice(0, LIGHT_POOL.lamps).map(copyLight), lamps, limitLamps);
      const duration = Math.max(0.01, seconds);
      for (let index = 0; index < LIGHT_POOL.lamps; index += 1) {
        const from = lightAt(index);
        const to = index < limitLamps ? targets[index] : null;
        fades[index] = sameLight(from, to) ? null : { from, to, age: 0, duration };
      }
      lamps = targets;
      for (let index = 0; index < LIGHT_POOL.lamps; index += 1) drawFade(index);
    },
    aimLamp(index, light) {
      if (!light || !lamps[index] || index < 0 || index >= lamps.length || index >= limitLamps) return false;
      return write(index, light, light.intensity);
    },
    parkLamp(index) {
      return park(index);
    },
    setQuality(preset) {
      fades = new Array(LIGHT_POOL.lamps).fill(null);
      limitLamps = Math.min(preset.maxLamps, LIGHT_POOL.lamps);
      allowPulses = Boolean(preset.pulses);
      if (!allowPulses) {
        for (let index = 0; index < pulses.length; index += 1) if (pulses[index]) freePulse(index);
      }
      applyLamps();
    },
    pulse({ x, y, z, color, intensity, range, duration, priority = 0 }) {
      if (!allowPulses || !(duration > 0) || !(intensity > 0) || !allocate()) return null;
      let index = pulses.findIndex((entry, slot) => entry === null && slots[LIGHT_POOL.lamps + slot]);
      if (index < 0) {
        let weakest = -1;
        for (let slot = 0; slot < pulses.length; slot += 1) {
          const entry = pulses[slot];
          if (!entry) continue;
          if (
            weakest < 0
            || entry.priority < pulses[weakest].priority
            || (entry.priority === pulses[weakest].priority && decayed(entry) < decayed(pulses[weakest]))
          ) {
            weakest = slot;
          }
        }
        if (weakest < 0 || pulses[weakest].priority >= priority) return null;
        index = weakest;
      }
      const entry = { x, y, z, color, intensity, range, duration, priority, age: 0 };
      pulses[index] = entry;
      write(LIGHT_POOL.lamps + index, entry, intensity);
      return LIGHT_POOL.lamps + index;
    },
    update(dt) {
      let changed = false;
      for (let index = 0; index < LIGHT_POOL.lamps; index += 1) {
        const fade = fades[index];
        if (!fade) continue;
        fade.age += dt;
        changed = drawFade(index) || changed;
      }
      for (let index = 0; index < pulses.length; index += 1) {
        const entry = pulses[index];
        if (!entry) continue;
        entry.age += dt;
        changed = true;
        if (entry.age >= entry.duration) freePulse(index);
        else call(engine, "set_dynamic_light_intensity", slots[LIGHT_POOL.lamps + index].id, decayed(entry));
      }
      return changed;
    },
    snapshot() {
      return {
        capacity: slots.length,
        lamps: slots.slice(0, LIGHT_POOL.lamps).filter((slot) => slot.enabled).length,
        maxLamps: limitLamps,
        pulsesEnabled: allowPulses,
        fading: fades.filter(Boolean).length,
        pulses: pulses.map((entry) => (entry ? { priority: entry.priority, intensity: decayed(entry), age: entry.age } : null)),
        enabled: slots.filter((slot) => slot.enabled).length,
      };
    },
  };
}
