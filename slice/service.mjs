import { SERVICE } from "./tuning.mjs";

const PERK_NAMES = Object.freeze({ sp: "耐久", reload: "装填", speed: "移动" });

export function normalizeRank(value) {
  return Number.isInteger(value) && value > 1 ? Math.min(value, SERVICE.xp.length) : 1;
}

export function serviceXp({ score, won }) {
  const earned = Number.isFinite(score) && score > 0 ? score / SERVICE.score : 0;
  return Math.round(won ? earned : earned * SERVICE.lost);
}

export function serviceRank(xp) {
  const have = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  let rank = 1;
  while (rank < SERVICE.xp.length && have >= SERVICE.xp[rank]) rank += 1;
  const from = SERVICE.xp[rank - 1];
  const to = rank < SERVICE.xp.length ? SERVICE.xp[rank] : null;
  return { rank, xp: have, from, to, share: to === null ? 1 : (have - from) / (to - from) };
}

export function servicePerks(rank) {
  const out = { sp: 0, reload: 1, speed: 1 };
  for (const kind of SERVICE.perks.slice(0, normalizeRank(rank) - 1)) {
    if (kind === "sp") out.sp += SERVICE.step.sp;
    else if (kind === "reload") out.reload -= SERVICE.step.reload;
    else out.speed += SERVICE.step.speed;
  }
  return out;
}

export function applyRank(player, rank) {
  const perks = servicePerks(rank);
  player.sp += perks.sp;
  player.spMax += perks.sp;
  player.perks = { reload: perks.reload, speed: perks.speed };
  return player;
}

export function perkText(rank) {
  const { sp, reload, speed } = servicePerks(rank);
  const parts = [];
  if (sp > 0) parts.push(`${PERK_NAMES.sp} +${sp}`);
  if (reload < 1) parts.push(`${PERK_NAMES.reload} −${Math.round((1 - reload) * 100)}%`);
  if (speed > 1) parts.push(`${PERK_NAMES.speed} +${Math.round((speed - 1) * 100)}%`);
  return parts.join(" · ");
}
