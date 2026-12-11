import { fireShell } from "./ballistics.mjs";
import { STAKES, gainLife } from "./stakes.mjs";
import { PICKUP, SIM, TANK } from "./tuning.mjs";

const EPS = 1e-9;

export const PICKUP_TYPES = Object.freeze([
  "shield",
  "rapid-fire",
  "freeze",
  "extra-life",
  "heavy-shell",
  "beacon-ward",
  "repair",
  "support-charge",
]);

const PICKUP_ALIASES = Object.freeze({
  invincibility: "shield",
  "freeze-enemies": "freeze",
  "eagle-ward": "beacon-ward",
  "missile-strike": "support-charge",
  "air-support": "support-charge",
});

export function canonicalPickupType(type) {
  if (PICKUP_TYPES.includes(type)) return type;
  return PICKUP_ALIASES[type] ?? null;
}

export function createPickupState(options = {}) {
  return {
    pickups: [],
    activeBonuses: [],
    heavyShell: options.heavyShell ?? 0,
    supportCharges: options.supportCharges ?? 0,
    beaconWard: options.beaconWard === true,
    lives: options.lives ?? STAKES.startLives,
    nextPickupId: 1,
    counters: {
      bonusesSpawned: 0,
      bonusesCollected: 0,
      bonusesExpired: 0,
    },
  };
}

function clock(value) {
  return typeof value === "function" ? value : () => value ?? null;
}

function activeTank(tank) {
  return tank !== null && tank !== undefined && tank.active !== false && tank.alive !== false && (tank.sp === undefined || tank.sp > 0);
}

function removePickup(state, pickup) {
  const index = state.pickups.indexOf(pickup);
  if (index >= 0) state.pickups.splice(index, 1);
}

export function spawnPickup(state, type, x, y, events = [], opts = {}) {
  const canonical = canonicalPickupType(type);
  if (canonical === null) throw new Error(`unknown pickup type: ${type}`);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("pickup position must be finite");
  const id = `pickup-${state.nextPickupId}`;
  state.nextPickupId += 1;
  state.counters.bonusesSpawned += 1;
  const pickup = {
    id,
    type: canonical,
    x,
    y,
    lifetime: opts.lifetime ?? PICKUP.lifetime,
    age: 0,
    collected: false,
  };
  state.pickups.push(pickup);
  const at = clock(opts.at);
  events.push({ type: "bonus-spawned", at: at(), id, enemy: opts.enemy ?? null, x, y, bonusType: canonical });
  return pickup;
}

function upsertTimedEffect(state, type, duration) {
  const entry = state.activeBonuses.find((bonus) => bonus.type === type);
  if (entry) {
    entry.timer = duration;
    return entry;
  }
  const created = { type, timer: duration };
  state.activeBonuses.push(created);
  return created;
}

export function applyPickupEffect(state, type, player, tanks = [], events = [], opts = {}) {
  const canonical = canonicalPickupType(type);
  if (canonical === null) return events;
  const at = clock(opts.at);
  let applied = null;
  switch (canonical) {
    case "shield": {
      if (!player) return events;
      player.invincible = PICKUP.shield;
      player.invincibleSource = "pickup";
      upsertTimedEffect(state, "shield", PICKUP.shield);
      applied = { bonusType: canonical, effect: "shield", duration: PICKUP.shield };
      break;
    }
    case "rapid-fire": {
      if (!player) return events;
      player.rapidFire = true;
      upsertTimedEffect(state, "rapid-fire", PICKUP.rapidFire);
      applied = { bonusType: canonical, effect: "rapid-fire", duration: PICKUP.rapidFire };
      break;
    }
    case "freeze": {
      const targets = [];
      for (const enemy of tanks) {
        if (!activeTank(enemy)) continue;
        const boss = enemy.unit === "boss" || enemy.variant === "boss";
        const duration = boss ? PICKUP.freezeBoss : PICKUP.freeze;
        enemy.frozen = true;
        enemy.frozenTimer = duration;
        targets.push(enemy.id);
      }
      state.activeBonuses.push({ type: canonical, timer: PICKUP.freeze, targets });
      applied = { bonusType: canonical, effect: "freeze", duration: PICKUP.freeze, bossDuration: PICKUP.freezeBoss, targets };
      break;
    }
    case "extra-life": {
      state.lives = gainLife(state.lives, STAKES.maxLives);
      applied = { bonusType: canonical, effect: "extra-life", lives: state.lives };
      break;
    }
    case "heavy-shell": {
      state.heavyShell = PICKUP.heavyShellCount;
      applied = { bonusType: canonical, effect: "heavy-shell", count: state.heavyShell };
      break;
    }
    case "beacon-ward": {
      const stacked = state.beaconWard === true;
      state.beaconWard = true;
      applied = { bonusType: canonical, effect: "beacon-ward", active: true, stacked };
      break;
    }
    case "repair": {
      if (!player || !Number.isFinite(player.sp)) return events;
      const before = player.sp;
      const cap = player.spMax ?? player.sp;
      player.sp = Math.min(cap, player.sp + PICKUP.repair);
      applied = { bonusType: canonical, effect: "repair", amount: player.sp - before, sp: player.sp, cap };
      break;
    }
    case "support-charge": {
      const full = state.supportCharges >= PICKUP.supportChargeMax;
      if (!full) state.supportCharges += 1;
      applied = { bonusType: canonical, effect: "support-charge", count: state.supportCharges, full };
      break;
    }
    default:
      return events;
  }
  events.push({ type: "bonus-effect-applied", at: at(), ...applied });
  return events;
}

export function grantSupportCharge(state, events = [], opts = {}) {
  if (state.supportCharges >= PICKUP.supportChargeMax) return false;
  state.supportCharges += 1;
  events.push({ type: "bonus-effect-applied", at: clock(opts.at)(), bonusType: "support-charge", effect: "support-charge", count: state.supportCharges, full: false, source: opts.source ?? null });
  return true;
}

export function stepPickups(state, player, tanks, events = [], opts = {}) {
  const dt = opts.dt ?? SIM.dt;
  const at = clock(opts.at);
  for (const pickup of [...state.pickups]) {
    pickup.lifetime -= dt;
    pickup.age += dt;
    if (pickup.lifetime <= 0) {
      removePickup(state, pickup);
      state.counters.bonusesExpired += 1;
      events.push({ type: "bonus-expired", at: at(), id: pickup.id, x: pickup.x, y: pickup.y, bonusType: pickup.type });
      continue;
    }
    if (!activeTank(player)) continue;
    const radius = player.radius ?? TANK.radius;
    const reach = radius + PICKUP.radius;
    const dx = player.x - pickup.x;
    const dy = player.y - pickup.y;
    if (dx * dx + dy * dy > reach * reach + EPS) continue;
    pickup.collected = true;
    removePickup(state, pickup);
    state.counters.bonusesCollected += 1;
    events.push({ type: "bonus-collected", at: at(), id: pickup.id, x: pickup.x, y: pickup.y, bonusType: pickup.type });
    applyPickupEffect(state, pickup.type, player, tanks, events, { at: at() });
  }
  return events;
}

export function stepPickupEffects(state, player, tanks = [], events = [], opts = {}) {
  const dt = opts.dt ?? SIM.dt;
  const at = clock(opts.at);
  if (player?.invincibleSource === "pickup" && player.invincible > 0) {
    player.invincible = Math.max(0, player.invincible - dt);
  }
  for (const tank of tanks) {
    if (!Number.isFinite(tank?.frozenTimer) || tank.frozenTimer <= 0) continue;
    tank.frozenTimer = Math.max(0, tank.frozenTimer - dt);
    if (tank.frozenTimer === 0) tank.frozen = false;
  }
  for (const entry of [...state.activeBonuses]) {
    entry.timer -= dt;
    if (entry.timer > EPS) continue;
    const index = state.activeBonuses.indexOf(entry);
    if (index >= 0) state.activeBonuses.splice(index, 1);
    if (entry.type === "shield" && player?.invincibleSource === "pickup") {
      player.invincible = 0;
      player.invincibleSource = null;
    }
    if (entry.type === "rapid-fire" && player) player.rapidFire = false;
    events.push({ type: "bonus-effect-expired", at: at(), effect: entry.type });
  }
  return events;
}

export function drawHeavyShell(state) {
  if (!(state.heavyShell > 0)) return false;
  state.heavyShell -= 1;
  return true;
}

export function firePickupShell(state, shellState, tank, events = [], opts = {}) {
  const heavy = drawHeavyShell(state);
  return fireShell(shellState, tank, events, { ...opts, pierceFront: heavy || opts.pierceFront === true });
}

export function absorbBeaconHit(state, events = [], opts = {}) {
  if (state.beaconWard !== true) return false;
  state.beaconWard = false;
  const at = clock(opts.at);
  events.push({
    type: "beacon-ward-absorbed",
    at: at(),
    x: opts.x ?? null,
    y: opts.y ?? null,
    source: opts.source ?? null,
  });
  return true;
}
