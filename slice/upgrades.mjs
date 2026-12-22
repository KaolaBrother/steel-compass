import { firesShells } from "./arsenal.mjs";
import { fireShell, splash } from "./ballistics.mjs";
import { classifyKill, createMomentum, momentumHit, momentumKill, stepMomentum } from "./stakes.mjs";
import { MOMENTUM, SIM, UPGRADES } from "./tuning.mjs";

const EPS = 1e-9;

export const CARDS = Object.freeze([
  Object.freeze({ id: "ap-core", family: "firepower", shells: true, name: "穿甲弹芯", en: "AP core", text: "every front multiplier improves one class: a Heavy's front takes ×0.5 instead of bouncing", desc: "正面伤害各提升一级：重坦正面受 ×0.5，不再跳弹", more: "every front multiplier improves one more class", moreDesc: "正面伤害再提升一级" }),
  Object.freeze({ id: "he-shells", family: "firepower", shells: true, name: "高爆弹", en: "HE shells", text: "2 m splash; a masonry chunk breaks in one hit", desc: "2 米溅射；一发击碎一块砖石", more: "the splash grows by 0.6 m", moreDesc: "溅射范围再大 0.6 米" }),
  Object.freeze({ id: "double-tap", family: "firepower", shells: true, name: "双发装填", en: "Double tap", text: "two-round burst; reload +25 %", desc: "两发连射；装填 +25%", more: "three rounds a burst; reload +75 % in all", moreDesc: "改为三发连射；装填共 +75%" }),
  Object.freeze({ id: "bank-shot", family: "firepower", shells: true, name: "跳弹大师", en: "Bank shot", text: "one more bounce; a bounced shell deals ×1.5", desc: "多弹跳一次；跳弹伤害 ×1.5", more: "one more bounce; the bounce pays another ×0.25", moreDesc: "再多弹一次；跳弹伤害再 +25%" }),
  Object.freeze({ id: "tuned-engine", family: "mobility", name: "强化引擎", en: "Tuned engine", text: "+15 % speed; the back-step runs at full speed", desc: "速度 +15%；倒车也全速", more: "another 8 % speed", moreDesc: "速度再 +8%" }),
  Object.freeze({ id: "wide-tracks", family: "mobility", name: "稳定履带", en: "Wide tracks", text: "ignores grip and slope penalties", desc: "无视抓地与坡度减速" }),
  Object.freeze({ id: "fast-traverse", family: "mobility", name: "快速炮塔", en: "Fast traverse", text: "+50 % turret speed; reload −15 %", desc: "炮塔转速 +50%；装填 −15%", more: "another 25 % turret speed; reload shorter again", moreDesc: "炮塔转速再 +25%；装填再缩短" }),
  Object.freeze({ id: "side-skirts", family: "protection", name: "侧裙装甲", en: "Side skirts", text: "side hits count as frontal", desc: "侧面受击按正面计算" }),
  Object.freeze({ id: "repair-drone", family: "protection", name: "维修无人机", en: "Repair drone", text: "1 SP back every 6 s after 4 s without a hit", desc: "4 秒未受击后，每 6 秒回复 1 点耐久", more: "repairs come 1 s sooner", moreDesc: "回复间隔再缩短 1 秒" }),
  Object.freeze({ id: "reactive-plate", family: "protection", name: "应急护盾", en: "Reactive plate", text: "absorbs the first hit after 10 s unhit", desc: "10 秒未受击后，挡下下一次命中", more: "recharges 1.5 s sooner", moreDesc: "充能再缩短 1.5 秒" }),
  Object.freeze({ id: "mines", family: "battlefield", name: "地雷", en: "Mines", text: "the ability button also drops a mine; three charges", desc: "技能键同时布雷；共三枚", more: "three more mines a stage", moreDesc: "每关再多三枚" }),
  Object.freeze({ id: "demolition", family: "battlefield", name: "爆破专家", en: "Demolition", text: "barrels and dumps the player sets off reach 40 % further and do not hurt the player", desc: "自己引爆的油桶与弹药堆范围 +40%，且不伤自己", more: "another 40 % reach", moreDesc: "引爆范围再 +40%" }),
  Object.freeze({ id: "tower-watch", family: "battlefield", name: "值守发射", en: "Tower watch", text: "the launch tower fires three missiles by itself every 16 s while enemies are about", desc: "有敌人时，发射塔每 16 秒自动打三枚导弹", more: "one more missile a time and 3 s sooner", moreDesc: "每次多一枚，间隔再短 3 秒" }),
  Object.freeze({ id: "turret-kit", family: "battlefield", support: "turret", name: "炮台强化", en: "Turret kit", text: "turrets reload 15 % faster and carry 4 more SP", desc: "炮台射速提高、耐久 +4", more: "faster and sturdier again; level 3 allows a third turret", moreDesc: "射速与耐久再提高；3 级可同时放三座" }),
]);

const CARD_INDEX = new Map(CARDS.map((card, i) => [card.id, i]));

export function cardMax(id) {
  return UPGRADES.levels[id] ?? 1;
}

export function cardLevel(picked, id) {
  let n = 0;
  for (const card of picked) if (card === id) n += 1;
  return n;
}

export function normalizeBuild(value) {
  const out = [];
  if (!Array.isArray(value)) return out;
  for (const id of value) if (CARD_INDEX.has(id) && cardLevel(out, id) < cardMax(id)) out.push(id);
  return out;
}

function random(state) {
  let t = (state.rng + 0x6d2b79f5) >>> 0;
  state.rng = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createUpgrades({ compiled, ballistics = null, isActive = null }) {
  return { compiled, ballistics, isActive };
}

export function createUpgradeState(ctx, { seed = 1, drops = 1, kills = [], support = null } = {}) {
  const state = {
    step: 0,
    rng: seed >>> 0,
    deck: CARDS.flatMap((card, i) => (card.support === undefined || card.support === support ? [i] : [])),
    dropsLeft: drops,
    due: 0,
    kills: [...kills],
    nextDrop: 1,
    nextMine: 1,
    drop: null,
    picked: [],
    mines: [],
    mineCharges: 0,
    drone: { on: false, lastHit: 0, next: UPGRADES.repairDrone.wait + UPGRADES.repairDrone.rate[0] },
    plate: { on: false, lastHit: 0 },
    burstLeft: 0,
    burstPending: 0,
    burstNext: 0,
    abilityWas: false,
    momentum: createMomentum(),
  };
  for (let i = state.deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random(state) * (i + 1));
    const t = state.deck[i];
    state.deck[i] = state.deck[j];
    state.deck[j] = t;
  }
  return state;
}

export function cardFits(card, gun) {
  return card.shells !== true || firesShells(gun);
}

export function landSupply(ctx, state, events, at = null, gun = null, spot = null) {
  if (state.dropsLeft <= 0 || state.drop !== null || !state.deck.some((i) => cardFits(CARDS[i], gun))) return false;
  const points = ctx.compiled.markers?.supply ?? [];
  if (spot === null && points.length === 0) return false;
  const [x, y] = spot ?? points[Math.floor(random(state) * points.length) % points.length];
  state.drop = { id: state.nextDrop, x, y, phase: "ground", cards: null };
  state.nextDrop += 1;
  state.dropsLeft -= 1;
  events.push({ type: "supply-landed", at: at ?? state.step * SIM.dt, drop: state.drop.id, x, y });
  return true;
}

export function oweSupply(ctx, state, events, at, gun, spot = null) {
  if (!landSupply(ctx, state, events, at, gun, spot)) state.due += 1;
}

export function killSupply(ctx, state, events, at, gun, count, spot) {
  if (state.kills.length === 0 || count < state.kills[0]) return;
  state.kills.shift();
  oweSupply(ctx, state, events, at, gun, spot);
}

export function settleSupply(ctx, state, events, at, gun) {
  if (state.due > 0 && landSupply(ctx, state, events, at, gun)) state.due -= 1;
}

function modsOf(tank) {
  if (!tank.mods) {
    tank.mods = {
      speed: 1,
      reverse: null,
      grip: false,
      slope: false,
      turret: 1,
      reload: 1,
      reloadCard: 1,
      burst: 1,
      frontShift: 0,
      splash: 0,
      he: false,
      bounces: 0,
      bounceDamage: 1,
      sideAsFront: false,
      demolition: 0,
    };
  }
  return tank.mods;
}

function atLevel(table, level) {
  return table[Math.min(level, table.length) - 1];
}

function deriveMods(player, picked) {
  const m = modsOf(player);
  const level = (id) => cardLevel(picked, id);
  const U = UPGRADES;
  m.frontShift = level("ap-core") * U.apCore.frontShift;
  m.he = level("he-shells") > 0;
  m.splash = m.he ? atLevel(U.heShells.splash, level("he-shells")) : 0;
  const tap = level("double-tap");
  m.burst = tap > 0 ? atLevel(U.doubleTap.burst, tap) : 1;
  const bank = level("bank-shot");
  m.bounces = bank * U.bankShot.bounces;
  m.bounceDamage = bank > 0 ? atLevel(U.bankShot.damage, bank) : 1;
  const engine = level("tuned-engine");
  m.speed = (engine > 0 ? atLevel(U.tunedEngine.speed, engine) : 1) * (player.perks?.speed ?? 1);
  m.reverse = engine > 0 ? U.tunedEngine.reverse : null;
  m.grip = level("wide-tracks") > 0;
  m.slope = m.grip;
  const traverse = level("fast-traverse");
  m.turret = traverse > 0 ? atLevel(U.fastTraverse.turret, traverse) : 1;
  m.reloadCard = (traverse > 0 ? atLevel(U.fastTraverse.reload, traverse) : 1) * (tap > 0 ? atLevel(U.doubleTap.reload, tap) : 1) * (player.perks?.reload ?? 1);
  m.sideAsFront = level("side-skirts") > 0;
  m.demolition = level("demolition");
}

function repairRate(state) {
  return atLevel(UPGRADES.repairDrone.rate, Math.max(1, cardLevel(state.picked, "repair-drone")));
}

function plateCharge(state) {
  return atLevel(UPGRADES.reactivePlate.charge, Math.max(1, cardLevel(state.picked, "reactive-plate")));
}

function takeCard(player, cardId, state) {
  state.picked.push(cardId);
  deriveMods(player, state.picked);
  if (cardId === "repair-drone") {
    const at = state.step * SIM.dt;
    state.drone.on = true;
    state.drone.next = Math.max(at + repairRate(state), state.drone.lastHit + UPGRADES.repairDrone.wait + repairRate(state));
  } else if (cardId === "reactive-plate") {
    state.plate.on = true;
  } else if (cardId === "mines") {
    state.mineCharges += UPGRADES.mines.charges;
  }
}

export function applyBuild(state, player, build) {
  deriveMods(player, state.picked);
  for (const id of normalizeBuild(build)) takeCard(player, id, state);
  state.deck = state.deck.filter((i) => cardLevel(state.picked, CARDS[i].id) < cardMax(CARDS[i].id));
  return state;
}

function dropMine(state, player, events, at) {
  const mine = { id: state.nextMine, x: player.x, y: player.y, t: 0 };
  state.nextMine += 1;
  state.mines.push(mine);
  state.mineCharges -= 1;
  events.push({ type: "mine-dropped", at, mine: mine.id, x: mine.x, y: mine.y, owner: player.id });
}

function stepMines(ctx, state, tanks, player, events, at) {
  const table = UPGRADES.mines;
  let kept = 0;
  for (const mine of state.mines) {
    mine.t += SIM.dt;
    if (mine.t < table.arm - EPS) {
      state.mines[kept] = mine;
      kept += 1;
      continue;
    }
    let hot = null;
    for (const tank of tanks) {
      if (!(tank.sp > 0) || tank.id === player?.id || tank.faction === (player?.faction ?? "player")) continue;
      const d2 = (tank.x - mine.x) * (tank.x - mine.x) + (tank.y - mine.y) * (tank.y - mine.y);
      if (d2 <= table.trigger * table.trigger) {
        hot = tank;
        break;
      }
    }
    if (hot === null) {
      state.mines[kept] = mine;
      kept += 1;
      continue;
    }
    events.push({ type: "mine-detonated", at, mine: mine.id, x: mine.x, y: mine.y, owner: player?.id ?? null });
    if (ctx.ballistics) {
      splash(ctx.ballistics, tanks, mine.x, mine.y, table.blast, table.damage, events, {
        at,
        source: "mine",
        owner: player?.id ?? null,
        exclude: player?.id ?? null,
        active: ctx.isActive,
      });
    }
  }
  state.mines.length = kept;
}

function scanEvents(ctx, state, tanks, player, events, at) {
  const hits = new Map();
  for (let k = 0; k < events.length; k += 1) {
    const e = events[k];
    if (e.type === "tank-hit") {
      if (player && e.target === player.id) {
        state.drone.lastHit = at;
        state.drone.next = at + UPGRADES.repairDrone.wait + repairRate(state);
        state.plate.lastHit = at;
        if (e.damage > 0 || e.absorbed === true) momentumHit(state.momentum, at, events);
      } else {
        hits.set(e.target, e);
      }
      continue;
    }
    if (e.type === "tank-destroyed") {
      if (!player || (e.owner !== player.id && e.by !== player.id)) continue;
      const target = tanks.find((t) => t.id === e.target);
      const kind = classifyKill(hits.get(e.target), target?.tier ?? null);
      momentumKill(state.momentum, at, kind, events, { target: e.target, x: e.x, y: e.y });
      continue;
    }
    if (e.type === "shot-fired" && player && e.owner === player.id && e.lob !== true && e.beam !== true) {
      if (state.burstPending > 0) {
        state.burstPending -= 1;
        continue;
      }
      const burst = player.mods?.burst ?? 1;
      if (burst > 1) {
        state.burstLeft = burst - 1;
        state.burstPending = burst - 1;
        state.burstNext = at + UPGRADES.doubleTap.gap;
      }
    }
  }
}

function drawCard(state, pool) {
  const weight = (i) => 1 + UPGRADES.familyPull * Math.min(UPGRADES.familyCap, state.picked.filter((id) => cardOf(id).family === CARDS[i].family).length);
  let left = random(state) * pool.reduce((sum, i) => sum + weight(i), 0);
  for (const i of pool) {
    left -= weight(i);
    if (left < 0) return i;
  }
  return pool.at(-1);
}

function openOffer(state, gun, events, at) {
  const drop = state.drop;
  const pool = state.deck.filter((i) => cardFits(CARDS[i], gun));
  const cards = [];
  while (cards.length < UPGRADES.offer && pool.length > 0) {
    const card = drawCard(state, pool);
    pool.splice(pool.indexOf(card), 1);
    cards.push(card);
  }
  state.deck = state.deck.filter((i) => !cards.includes(i));
  drop.cards = cards;
  drop.phase = "offer";
  events.push({ type: "upgrade-offered", at, drop: drop.id, cards: cards.map((i) => CARDS[i].id) });
}

function closeOffer(state, player, pick, events, at) {
  const drop = state.drop;
  const card = CARDS[drop.cards[pick]];
  takeCard(player, card.id, state);
  const level = cardLevel(state.picked, card.id);
  for (let k = 0; k < drop.cards.length; k += 1) if (k !== pick || level < cardMax(card.id)) state.deck.push(drop.cards[k]);
  events.push({ type: "upgrade-picked", at, drop: drop.id, pick, card: card.id, level });
  state.drop = null;
}

export function stepUpgrades(ctx, state, tanks, shells, events, { action = null, player = null } = {}) {
  const at = state.step * SIM.dt;
  player = player ?? tanks.find((t) => t.faction === "player" && t.convoy !== true && t.troop !== true && t.strongpoint !== true) ?? null;
  const drop = state.drop;

  if (drop && drop.phase === "offer") {
    if (player && action && drop.cards[action.pick] !== undefined) {
      closeOffer(state, player, action.pick, events, at);
    }
    if (player) {
      const mods = modsOf(player);
      mods.reload = mods.reloadCard * (state.momentum.overdrive.active ? MOMENTUM.overdrive.reload : 1);
    }
    return state;
  }

  scanEvents(ctx, state, tanks, player, events, at);

  if (drop && drop.phase === "ground" && player && player.sp > 0) {
    const dx = player.x - drop.x;
    const dy = player.y - drop.y;
    if (dx * dx + dy * dy <= UPGRADES.supplyTake * UPGRADES.supplyTake) openOffer(state, player.gun, events, at);
  }

  if (!player || player.sp <= 0) {
    state.burstLeft = 0;
    state.burstPending = 0;
  } else if (state.burstLeft > 0 && at >= state.burstNext - EPS) {
    fireShell(shells, player, events, { at });
    state.burstLeft -= 1;
    state.burstNext += UPGRADES.doubleTap.gap;
  }

  if (player && player.sp > 0 && action?.ability === true && !state.abilityWas && state.mineCharges > 0) {
    dropMine(state, player, events, at);
  }
  state.abilityWas = action?.ability === true;
  stepMines(ctx, state, tanks, player, events, at);

  const drone = state.drone;
  if (drone.on && player && player.sp > 0 && player.sp < player.spMax && at - drone.lastHit >= UPGRADES.repairDrone.wait - EPS && at >= drone.next - EPS) {
    player.sp = Math.min(player.spMax, player.sp + UPGRADES.repairDrone.sp);
    drone.next += repairRate(state);
  }

  if (state.plate.on && player && player.absorb !== true && at - state.plate.lastHit >= plateCharge(state) - EPS) {
    player.absorb = true;
  }

  stepMomentum(state.momentum, at, events);
  if (player) {
    const mods = modsOf(player);
    mods.reload = mods.reloadCard * (state.momentum.overdrive.active ? MOMENTUM.overdrive.reload : 1);
  }

  state.step += 1;
  return state;
}

export function cardOf(id) {
  const i = CARD_INDEX.get(id);
  return i === undefined ? null : CARDS[i];
}
