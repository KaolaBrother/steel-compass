import { Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { DIRECTIONS } from "../slice/game-slice.mjs";
import { flatCardGeometry } from "./fx-cards.mjs";

export const FEEL_TIERS = Object.freeze({
  none: Object.freeze({ stop: 0, shake: 0, flash: false }),
  light: Object.freeze({ stop: 0, shake: 0, flash: false }),
  medium: Object.freeze({ stop: 0.045, shake: 0.12, flash: true }),
  heavy: Object.freeze({ stop: 0.09, shake: 0, flash: true }),
});

export const FEEL_KEYS = Object.freeze({
  "player-shot": "light",
  "brick-chipped": "light",
  "enemy-hit": "light",
  "player-hit": "medium",
  "heavy-tank-hit": "medium",
  "steel-ricochet": "medium",
  "enemy-destroyed": "light",
  "missile-wall-impact": "medium",
  "missile-ground-impact": "medium",
  "boss-phase-break": "light",
  "boss-destroyed": "light",
  "eagle-destroyed": "heavy",
  "bomb-exploded": "heavy",
  "player-destroyed": "heavy",
  "missile-impact": "heavy",
});

export const HEAVY_STOP = Object.freeze({
  "eagle-destroyed": 0.12,
  "player-destroyed": 0.12,
});

const damaged = (event) => event.blocked !== true && Number(event.damage) > 0;

export const FEEL_EVENTS = Object.freeze({
  "shot-fired": (event) => (event.source === "player" ? "player-shot" : null),
  "enemy-shot-fired": null,
  "shot-expired": null,
  "shots-collided": null,
  "brick-hit": "brick-chipped",
  "brick-removed": null,
  "wall-hit": (event) => {
    if (event.source !== "player") return null;
    if (event.element === "steel") return "steel-ricochet";
    return event.element === "brick" && event.damaged ? "brick-chipped" : null;
  },
  "wall-destroyed": (event) => (event.element === "eagle" ? "eagle-destroyed" : null),
  "eagle-ward-absorbed": null,
  "eagle-threatened": null,
  "tank-hit": (event) => {
    if (!damaged(event)) return null;
    if (event.target === "player") return Number(event.damage) >= 2 ? "heavy-tank-hit" : "player-hit";
    return event.destroyed ? null : "enemy-hit";
  },
  "tank-destroyed": null,
  "enemy-destroyed": "enemy-destroyed",
  "enemy-cleanup": null,
  "enemy-spawned": null,
  "enemy-spawn-blocked": null,
  "boss-destroyed": "boss-destroyed",
  "boss-phase-changed": "boss-phase-break",
  "duel-commitment-started": null,
  "boss-incoming": null,
  "duel-entrance-completed": null,
  "duel-weak-window-opened": null,
  "duel-weak-window-closed": null,
  "duel-phase-broken": "boss-phase-break",
  "duel-escort-removed": null,
  "duel-finale-started": null,
  "special-windup-started": null,
  "special-windup-cancelled": null,
  "mortar-impact": null,
  "player-destroyed": "player-destroyed",
  "player-respawned": null,
  "game-over": null,
  "level-complete": null,
  "chain-changed": null,
  "style-kill": "enemy-destroyed",
  "overdrive-started": null,
  "overdrive-ended": null,
  "bonus-spawned": null,
  "bonus-collected": null,
  "bonus-expired": null,
  "bonus-effect-applied": null,
  "bonus-effect-expired": null,
  "ability-request-denied": null,
  "missile-launched": null,
  "missile-homing": null,
  "missile-target-lost": null,
  "missile-impact": (event) => event.faction === "enemy" ? "enemy-hit" : "missile-impact",
  "missile-wall-impact": "missile-wall-impact",
  "missile-ground-impact": "missile-ground-impact",
  "missile-expired": null,
  "missile-cleanup": null,
  "missile-warning-started": null,
  "missile-warning-cancelled": null,
  "missile-strike-started": null,
  "missile-strike-complete": null,
  "air-support-called": null,
  "air-support-complete": null,
  "bomber-entered-map": null,
  "bomber-exited-map": null,
  "bomber-despawned": null,
  "bomb-dropped": null,
  "bomb-exploded": (event) => {
    const targets = event.hitTargetIds ?? [];
    return targets.length > 0 && !targets.includes("player") ? "enemy-hit" : "bomb-exploded";
  },
  "explosion-cleaned": null,
  "target-damaged": null,
  "target-damage-ignored": null,
});

export const HIT_STOP_BUDGET = Object.freeze({ window: 1, max: 0.15 });
export const FLASH_TIME = 0.08;
export const FLASH_STRENGTH = 1.5;
export const DUST_CAP = 12;

const DUST = Object.freeze({
  life: 0.55,
  back: 1.5,
  side: 0.42,
  cooldown: 0.14,
  opacity: 0.65,
  faded: 0.02,
  lift: 0.06,
  s0: 0.5,
  s1: 1.5,
  rise: 0.22,
  fallback: 0xb0a48c,
});

const FIRE_KICK = 0.5;
const HIT_RADIUS = 1.4;
const EPSILON = 1e-9;

export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function feelForEvent(event) {
  if (!event || typeof event.type !== "string") return { tier: "none", key: null };
  const entry = FEEL_EVENTS[event.type];
  const key = typeof entry === "function" ? entry(event) : entry ?? null;
  if (key === null) return { tier: "none", key: null };
  return { tier: FEEL_KEYS[key] ?? "none", key };
}

export function stopForEvent(event) {
  const { tier, key } = feelForEvent(event);
  if (tier === "heavy") return HEAVY_STOP[key] ?? FEEL_TIERS.heavy.stop;
  return FEEL_TIERS[tier].stop;
}

function vectorOf(direction) {
  if (typeof direction === "string") return DIRECTIONS[direction] ?? null;
  if (direction && Number.isFinite(direction.x) && Number.isFinite(direction.y)) {
    const length = Math.hypot(direction.x, direction.y);
    if (length > 0) return { x: direction.x / length, y: direction.y / length };
  }
  return null;
}

function headingKey(direction) {
  const v = vectorOf(direction);
  return v ? `${v.x},${v.y}` : null;
}

function dustTint(theme) {
  const ground = theme?.palette?.ground;
  if (!ground) return DUST.fallback;
  const lift = (c) => Math.round(Math.min(1, c + (1 - c) * 0.5) * 255);
  return (lift(ground.r) << 16) | (lift(ground.g) << 8) | lift(ground.b);
}

export function createFeel(scene, options = {}) {
  const groundTop = options.groundTop ?? 0;
  const enemies = options.enemies ?? new Map();
  const playerModel = typeof options.player === "function" ? options.player : () => null;
  const currentSlice = typeof options.slice === "function" ? options.slice : () => null;
  const isReducedMotion = typeof options.isReducedMotion === "function"
    ? options.isReducedMotion
    : prefersReducedMotion;

  const geometry = flatCardGeometry(1, 1);
  const puffs = [];
  for (let i = 0; i < DUST_CAP; i += 1) {
    const material = new MeshStandardMaterial({ color: DUST.fallback, transparent: true, opacity: DUST.opacity, roughness: 1 });
    const mesh = new Mesh(geometry, material);
    mesh.name = `fx:feel:dust:${i}`;
    scene.add(mesh);
    mesh.visible = false;
    puffs.push({ mesh, material, active: false, age: 0, vx: 0, vz: 0, born: 0 });
  }

  let clock = 0;
  let stopRemaining = 0;
  let spent = [];
  let tint = DUST.fallback;
  let births = 0;
  const held = [];
  const motion = new Map();
  const stats = { stops: 0, stoppedFrames: 0, stoppedTime: 0, budgetCut: 0, flashes: 0, kicks: 0, puffs: 0 };

  function spentInWindow() {
    const from = clock - HIT_STOP_BUDGET.window;
    spent = spent.filter((entry) => entry.t > from + EPSILON);
    let sum = 0;
    for (const entry of spent) sum += entry.d;
    return sum;
  }

  function gate(dt) {
    if (stopRemaining <= 0) return true;
    if (isReducedMotion()) {
      stopRemaining = 0;
      return true;
    }
    if (spentInWindow() + dt > HIT_STOP_BUDGET.max + EPSILON) {
      stopRemaining = 0;
      stats.budgetCut += 1;
      return true;
    }
    stopRemaining -= dt;
    spent.push({ t: clock, d: dt });
    stats.stoppedFrames += 1;
    stats.stoppedTime += dt;
    return false;
  }

  function requestStop(seconds) {
    if (!(seconds > 0) || isReducedMotion()) return;
    if (seconds > stopRemaining) {
      if (stopRemaining <= 0) stats.stops += 1;
      stopRemaining = seconds;
    }
  }

  function modelFor(id) {
    if (id === "player") return playerModel();
    return enemies.get(id) ?? null;
  }

  function modelNear(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    let best = null;
    let bestDistance = HIT_RADIUS;
    const player = playerModel();
    const candidates = player ? [player, ...enemies.values()] : [...enemies.values()];
    for (const model of candidates) {
      const distance = Math.hypot(model.root.position.x - x, model.root.position.z - y);
      if (distance < bestDistance) {
        best = model;
        bestDistance = distance;
      }
    }
    return best;
  }

  function flash(model) {
    if (!model || typeof model.flash !== "function") return;
    if (model.flash(FLASH_STRENGTH, FLASH_TIME)) stats.flashes += 1;
  }

  function kick(model, dx, dz, strength) {
    if (!model || typeof model.kick !== "function" || isReducedMotion()) return;
    const length = Math.hypot(dx, dz);
    if (length === 0) return;
    if (model.kick((dx / length) * strength, (dz / length) * strength)) stats.kicks += 1;
  }

  function kickAway(model, x, y) {
    if (!model || !Number.isFinite(x) || !Number.isFinite(y)) return;
    kick(model, model.root.position.x - x, model.root.position.z - y, 1);
  }

  function hold(id) {
    const model = enemies.get(id);
    if (!model) return;
    enemies.delete(id);
    flash(model);
    held.push({ model, left: Math.max(stopRemaining, FLASH_TIME) });
  }

  function handle(events) {
    let stop = 0;
    for (const event of events) stop = Math.max(stop, stopForEvent(event));
    requestStop(stop);
    for (const event of events) {
      switch (event.type) {
        case "shot-fired": {
          const v = event.source === "player" ? vectorOf(event.direction) : null;
          if (v) kick(playerModel(), -v.x, -v.y, FIRE_KICK);
          break;
        }
        case "enemy-shot-fired": {
          const v = vectorOf(event.direction);
          if (v) kick(enemies.get(event.enemy), -v.x, -v.y, FIRE_KICK);
          break;
        }
        case "tank-hit": {
          if (!damaged(event)) break;
          const model = modelFor(event.target);
          flash(model);
          kickAway(model, event.x, event.y);
          break;
        }
        case "missile-impact": {
          if (!damaged(event)) break;
          const model = modelNear(event.x, event.y);
          flash(model);
          kickAway(model, event.x, event.y);
          break;
        }
        case "target-damaged":
          if (Number(event.damage) > 0) flash(enemies.get(event.targetId));
          break;
        case "boss-phase-changed":
          flash(enemies.get(event.enemy));
          break;
        case "enemy-destroyed":
          hold(event.enemy);
          break;
        default:
          break;
      }
    }
  }

  function spawnPuff(x, z, vx, vz) {
    let slot = puffs.find((puff) => !puff.active);
    if (!slot) {
      slot = puffs[0];
      for (const puff of puffs) if (puff.born < slot.born) slot = puff;
    }
    births += 1;
    slot.active = true;
    slot.age = 0;
    slot.born = births;
    slot.vx = vx;
    slot.vz = vz;
    slot.material.color = tint;
    slot.material.opacity = DUST.opacity;
    slot.mesh.position.set(x, groundTop + DUST.lift, z);
    slot.mesh.rotation.set(0, (births * 2.39996) % (Math.PI * 2), 0);
    slot.mesh.scale.set(DUST.s0, 1, DUST.s0);
    slot.mesh.visible = true;
    stats.puffs += 1;
  }

  function kickDust(x, y, heading) {
    const v = vectorOf(heading);
    if (!v) return;
    const bx = x - v.x * DUST.back;
    const bz = y - v.y * DUST.back;
    for (const side of [-1, 1]) {
      const px = -v.y * DUST.side * side;
      const pz = v.x * DUST.side * side;
      spawnPuff(bx + px, bz + pz, -v.x * 0.6 + px * 0.8, -v.y * 0.6 + pz * 0.8);
    }
  }

  function trackTank(id, x, y, direction, dt, seen) {
    seen.add(id);
    const heading = headingKey(direction);
    const prev = motion.get(id);
    if (!prev) {
      motion.set(id, { x, y, heading, moving: false, cool: 0 });
      return;
    }
    const moving = Math.hypot(x - prev.x, y - prev.y) > 1e-4;
    const started = moving && !prev.moving;
    const braked = !moving && prev.moving;
    const turned = heading !== null && prev.heading !== null && heading !== prev.heading;
    prev.cool = Math.max(0, prev.cool - dt);
    if ((started || braked || turned) && prev.cool === 0) {
      kickDust(x, y, direction);
      prev.cool = DUST.cooldown;
    }
    prev.x = x;
    prev.y = y;
    prev.heading = heading;
    prev.moving = moving;
  }

  function trackMotion(dt) {
    const slice = currentSlice();
    if (!slice) return;
    const seen = new Set();
    const player = slice.player;
    if (player && player.active !== false) trackTank("player", player.x, player.y, player.direction, dt, seen);
    for (const enemy of slice.enemies ?? []) {
      if (enemy.alive === false) continue;
      trackTank(enemy.id, enemy.x, enemy.y, enemy.direction, dt, seen);
    }
    for (const id of motion.keys()) if (!seen.has(id)) motion.delete(id);
  }

  function updatePuffs(dt) {
    for (const puff of puffs) {
      if (!puff.active) continue;
      puff.age += dt;
      const t = puff.age / DUST.life;
      if (t >= 1) {
        puff.active = false;
        puff.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) * (1 - t);
      const s = DUST.s0 + (DUST.s1 - DUST.s0) * ease;
      puff.mesh.scale.set(s, 1, s);
      puff.mesh.position.x += puff.vx * dt;
      puff.mesh.position.z += puff.vz * dt;
      puff.mesh.position.y = groundTop + DUST.lift + DUST.rise * ease;
      puff.material.opacity = Math.max(DUST.faded, DUST.opacity * Math.pow(1 - t, 1.5));
    }
  }

  function updateHeld(dt) {
    for (let i = held.length - 1; i >= 0; i -= 1) {
      const entry = held[i];
      entry.model.update(dt);
      entry.left -= dt;
      if (entry.left <= EPSILON) {
        entry.model.dispose();
        held.splice(i, 1);
      }
    }
  }

  function step(dt, advance) {
    if (!(dt > 0)) return null;
    clock += dt;
    updateHeld(dt);
    updatePuffs(dt);
    if (!gate(dt)) return null;
    const events = advance() ?? [];
    handle(events);
    trackMotion(dt);
    return events;
  }

  function bind(theme) {
    tint = dustTint(theme);
    stopRemaining = 0;
    for (const entry of held) entry.model.dispose();
    held.length = 0;
    motion.clear();
    for (const puff of puffs) {
      puff.active = false;
      puff.mesh.visible = false;
    }
  }

  function snapshot() {
    return {
      clock,
      stopping: stopRemaining > 0,
      stopRemaining: Math.max(0, stopRemaining),
      spentInWindow: spentInWindow(),
      reducedMotion: Boolean(isReducedMotion()),
      held: held.length,
      tint,
      dust: { cap: DUST_CAP, pool: puffs.length, live: puffs.filter((puff) => puff.active).length },
      ...stats,
    };
  }

  return { step, bind, snapshot };
}
