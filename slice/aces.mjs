import { raisedArmour } from "./ballistics.mjs";
import { ACES } from "./tuning.mjs";

const EPS = 1e-9;

export const ACE_TRAITS = Object.freeze(["plated", "frenzied", "mending"]);

function share(seed, id, salt) {
  let t = (Math.imul((seed ^ salt) >>> 0, 0x9e3779b1) + Math.imul(id + 1, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pick(list, value) {
  return list[Math.floor(value * list.length)];
}

export function aceTrait(state, chance, entry, id) {
  if (!(chance > 0) || entry.mark || entry.escort || !ACES.units.includes(entry.unit)) return null;
  if (state.enemies.filter((t) => t.ace !== undefined).length >= ACES.active) return null;
  return entry.ace || share(state.seed, id, 0x41c64e6d) < chance ? pick(ACE_TRAITS, share(state.seed, id, 0x1b873593)) : null;
}

export function crownAce(tank, trait, seed, reinforce = false) {
  const spec = ACES.traits[trait];
  tank.ace = trait;
  tank.spMax = Math.ceil(tank.spMax * spec.sp) * (reinforce ? ACES.standardSp : 1);
  tank.sp = tank.spMax;
  if (spec.armor) tank.armor = raisedArmour(tank.armor, spec.armor);
  if (spec.speed) tank.mods = { speed: spec.speed, turret: spec.turret, reload: spec.reload };
  tank.carrier ??= pick(ACES.drops, share(seed, tank.id, 0x27d4eb2f));
  return tank;
}

export function aceBonus(tank, value) {
  return tank.ace === undefined ? 0 : value * (ACES.score - 1);
}

export function stepAces(state, at) {
  const spec = ACES.traits.mending;
  for (const tank of state.enemies) {
    if (tank.ace !== "mending" || !(tank.sp > 0) || tank.frozen === true) continue;
    tank.scar ??= { sp: tank.sp, next: at };
    if (tank.sp < tank.scar.sp) tank.scar.next = at + spec.wait;
    else if (tank.sp < tank.spMax && at >= tank.scar.next - EPS) {
      tank.sp = Math.min(tank.spMax, tank.sp + 1);
      tank.scar.next = at + spec.rate;
    }
    tank.scar.sp = tank.sp;
  }
}
