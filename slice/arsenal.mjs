import { ARSENAL, BIG_GUN, DRONE, GUNS } from "./tuning.mjs";

export const ARSENAL_LINES = Object.freeze(["drone", "big"]);

const BASE_LEVELS = Object.freeze({ drone: 1, big: 1 });

function starCount(stars) {
  return typeof stars === "number" && stars > 0 ? stars : 0;
}

export function arsenalLevel(line, stars, table = ARSENAL) {
  const tiers = table[line].tiers;
  const have = starCount(stars);
  let level = 0;
  for (let i = 0; i < tiers.length; i += 1) if (have >= tiers[i].stars) level = i + 1;
  const next = level < tiers.length ? tiers[level].stars : null;
  return { level, max: tiers.length, next };
}

export function arsenalLevels(stars, table = ARSENAL) {
  return { drone: arsenalLevel("drone", stars, table).level, big: arsenalLevel("big", stars, table).level };
}

export function normalizeLevels(value, table = ARSENAL) {
  const out = {};
  for (const line of ARSENAL_LINES) {
    const n = value && typeof value === "object" ? value[line] : undefined;
    out[line] = Number.isInteger(n) && n >= 1 ? Math.min(n, table[line].tiers.length) : BASE_LEVELS[line];
  }
  return out;
}

export function upgraded(levels) {
  return ARSENAL_LINES.some((line) => levels[line] !== BASE_LEVELS[line]);
}

export function firesShells(gun) {
  return !lobs(gun) && gun !== "railgun";
}

export function lobs(gun) {
  return GUNS[gun]?.arc === true;
}

export function levelsOf(state) {
  return state.levels ?? BASE_LEVELS;
}

function tierOf(line, level, table) {
  const tiers = table[line].tiers;
  return tiers[Math.min(tiers.length, Math.max(1, level)) - 1];
}

export function droneWeapon(variant = "gun", level = 1, table = ARSENAL) {
  const t = tierOf("drone", level, table);
  const w = table.drone.weapons[variant];
  if (!w) throw new Error(`unknown drone weapon ${variant}`);
  const out = {
    variant,
    count: t.count,
    damage: DRONE.damage * w.damage * t.damage,
    reload: DRONE.reload * w.reload * t.reload,
    range: DRONE.range + t.range,
    speed: DRONE.speed,
  };
  if (variant === "micro") {
    out.volley = w.count;
    out.spread = w.spread;
    out.missileSpeed = w.speed;
    out.turn = w.turn;
    out.lifetime = w.lifetime;
    out.blast = w.blast;
    out.loft = w.loft;
  }
  return out;
}

export function bigWeapon(level = 1, table = ARSENAL) {
  const t = tierOf("big", level, table);
  return {
    damage: BIG_GUN.damage * t.damage,
    recharge: Math.max(table.big.minRecharge, BIG_GUN.recharge + t.recharge),
    max: BIG_GUN.max + t.max,
  };
}
