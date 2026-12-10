import { MOMENTUM } from "./tuning.mjs";

export const STAKES = Object.freeze({
  startLives: 3,
  maxLives: 9,
  cleanClearLifeCap: 5,
  dangerLives: 1,
  score: Object.freeze({
    basic: 100,
    fast: 200,
    power: 300,
    armor: 400,
    mortar: 300,
    rail: 300,
    bulwark: 400,
    boss: 400,
    guard: 2000,
    marshal: 3000,
    crown: 5000,
    warden: 2000,
  }),
  chainWindow: 4,
  chainMax: 5,
  noDeathBonus: 1000,
  parBonus: 500,
  fortressBonus: 500,
});

const TIME_EPSILON = 1e-9;
const FORTRESS_ELEMENTS = new Set(["brick", "steel"]);

export function enemyScore(variant, encounter = null) {
  return STAKES.score[encounter] ?? STAKES.score[variant] ?? STAKES.score.basic;
}

export function gainLife(lives, cap) {
  return lives < cap ? lives + 1 : lives;
}

export function createChain() {
  return { multiplier: 1, lastKillAt: null };
}

export function chainExpired(chain, at) {
  return chain.lastKillAt !== null && at - chain.lastKillAt > STAKES.chainWindow + TIME_EPSILON;
}

export function advanceChain(chain, at) {
  const previous = chain.multiplier;
  const linked = chain.lastKillAt !== null && !chainExpired(chain, at);
  chain.multiplier = linked ? Math.min(previous + 1, STAKES.chainMax) : 1;
  chain.lastKillAt = at;
  return chain.multiplier !== previous;
}

export function resetChain(chain) {
  const changed = chain.multiplier !== 1;
  chain.multiplier = 1;
  chain.lastKillAt = null;
  return changed;
}

export const STYLE_KINDS = Object.freeze(["rear", "ricochet", "chain", "high", "crush"]);

export function classifyKill(hit, targetTier = null) {
  if (!hit || hit.blocked) return null;
  if (hit.cause === "crush") return "crush";
  if (hit.cause === "splash" && hit.source === "prop") return "chain";
  if (hit.cause !== "shell") return null;
  if (hit.zone === "rear") return "rear";
  if (hit.bounced === true) return "ricochet";
  if (
    targetTier !== null
    && hit.originTier !== null
    && hit.originTier !== undefined
    && hit.originTier > targetTier
  ) return "high";
  return null;
}

export function createMomentum() {
  return {
    chain: createChain(),
    overdrive: { active: false, until: 0 },
    support: 0,
  };
}

export function momentumKill(m, at, kind, events, { target = null, x = null, y = null } = {}) {
  const styled = kind !== null;
  const step = 1 + (styled ? MOMENTUM.styleStep : 0);
  const chain = m.chain;
  const linked = chain.lastKillAt !== null && !chainExpired(chain, at);
  chain.multiplier = linked
    ? Math.min(chain.multiplier + step, STAKES.chainMax)
    : Math.min(step, STAKES.chainMax);
  chain.lastKillAt = at;
  m.support += step * MOMENTUM.chargePerStep;
  if (styled) events?.push({ type: "style-kill", at, kind, target, x, y });
  const od = m.overdrive;
  if (chain.multiplier >= STAKES.chainMax) {
    if (!od.active) events?.push({ type: "overdrive-started", at });
    od.active = true;
    od.until = at + MOMENTUM.overdrive.seconds;
  }
  return chain.multiplier;
}

export function momentumHit(m, at, events) {
  resetChain(m.chain);
  const od = m.overdrive;
  if (!od.active) return false;
  od.active = false;
  od.until = 0;
  events?.push({ type: "overdrive-ended", at });
  return true;
}

export function stepMomentum(m, at, events) {
  const od = m.overdrive;
  if (od.active && at >= od.until - TIME_EPSILON) {
    od.active = false;
    od.until = 0;
    events?.push({ type: "overdrive-ended", at });
    return true;
  }
  return false;
}

export function createTally() {
  return { kills: {}, chainBonus: 0, bestChain: 1 };
}

export function recordKill(tally, kind, value, multiplier) {
  tally.kills[kind] = (tally.kills[kind] ?? 0) + 1;
  tally.chainBonus += value * (multiplier - 1);
  tally.bestChain = Math.max(tally.bestChain, multiplier);
}

export function fortressIntact(stage) {
  if (!stage) return false;
  const walls = [...stage.walls.values()];
  const eagle = walls.find((wall) => wall.element === "eagle");
  if (!eagle) return false;
  const guard = walls.filter(
    (wall) => FORTRESS_ELEMENTS.has(wall.element)
      && Math.abs(wall.column - eagle.column) <= 1
      && Math.abs(wall.row - eagle.row) <= 1,
  );
  return guard.length > 0 && guard.every((wall) => wall.alive);
}

export function settleStage({ time, par, livesLost, lives, stage }) {
  const timeSeconds = Math.round(time * 1000) / 1000;
  const bonuses = {
    noDeath: livesLost === 0,
    underPar: par !== null && timeSeconds < par,
    fortress: fortressIntact(stage),
  };
  const bonusScore = (bonuses.noDeath ? STAKES.noDeathBonus : 0)
    + (bonuses.underPar ? STAKES.parBonus : 0)
    + (bonuses.fortress ? STAKES.fortressBonus : 0);
  const stars = bonuses.noDeath ? (bonuses.underPar ? 3 : 2) : 1;
  return {
    timeSeconds,
    parSeconds: par,
    bonuses,
    bonusScore,
    stars,
    lives: bonuses.noDeath ? gainLife(lives, STAKES.cleanClearLifeCap) : lives,
  };
}
