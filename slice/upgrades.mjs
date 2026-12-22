import { firesShells, lobs } from "./arsenal.mjs";
import { applyDamage, fireShell, splash } from "./ballistics.mjs";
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
  Object.freeze({ id: "chain-blast", family: "firepower", after: 6, name: "连锁爆炸", en: "Chain blast", text: "a tank the player destroys explodes and hurts the enemies close by, which may explode in turn", desc: "击毁的坦克会爆炸，伤到近旁的敌人", more: "the blast is wider and harder", moreDesc: "爆炸更大，也更狠" }),
  Object.freeze({ id: "magnet", family: "mobility", after: 6, name: "磁力回收", en: "Magnet", text: "pickups and supply crates within 4 m come to the player", desc: "4 米内的道具和补给会自己飞过来" }),
  Object.freeze({ id: "last-stand", family: "protection", after: 6, name: "背水一战", en: "Last stand", text: "at a third of the SP or less the guns load 15 % faster and the tank drives 12 % faster", desc: "耐久只剩三分之一时，装填和行驶都加快", more: "faster again on both", moreDesc: "危急时装填和行驶再快一截" }),
  Object.freeze({ id: "ignite", family: "firepower", after: 12, name: "点燃", en: "Ignite", text: "a drone hit sets the target alight for 3 s", desc: "被无人机打中的敌人会起火，持续受伤", more: "a burning tank leaves a patch of fire where it dies; the fire spares friends", moreDesc: "着火的敌人倒下后留下一片火，不伤自己人" }),
  Object.freeze({ id: "flank", family: "firepower", after: 12, direct: true, name: "侧袭", en: "Flank", text: "side and rear hits of the big gun deal 40 % more", desc: "大炮打侧面和背面，伤害 +40%", more: "80 % more in all", moreDesc: "侧面和背面的伤害共 +80%" }),
  Object.freeze({ id: "spare-rack", family: "firepower", after: 12, name: "备用弹舱", en: "Spare rack", text: "the big gun holds one more shot", desc: "大炮多存一发", more: "one more shot", moreDesc: "再多存一发" }),
  Object.freeze({ id: "side-by-side", family: "battlefield", after: 12, companion: true, name: "并肩作战", en: "Side by side", text: "the companion comes back sooner and does their special better", desc: "伙伴归队更快，各自的本领也更强", more: "sooner and better again", moreDesc: "归队再快些，本领再强些" }),
  Object.freeze({ id: "salvage", family: "protection", after: 18, name: "战地回收", en: "Salvage", text: "every fifth kill within 8 m of the player gives back 1 SP", desc: "8 米内每击毁五个敌人，回复 1 点耐久", more: "every fourth kill", moreDesc: "改为每击毁四个就回复" }),
  Object.freeze({ id: "shock-call", family: "battlefield", after: 18, name: "震荡信号", en: "Shock call", text: "calling a support stuns the enemies within 8 m for 2 s", desc: "呼叫支援时，震住身边 8 米内的敌人", more: "11 m and 3 s", moreDesc: "震得更远，也更久" }),
  Object.freeze({ id: "morale", family: "battlefield", after: 18, friends: true, name: "士气", en: "Morale", text: "allied tanks, the companion and turrets within 10 m of the player load 15 % faster", desc: "身边的伙伴、友军和炮台开火更快", more: "faster again", moreDesc: "他们开火再快一截" }),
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

function suits(card, { support = null, companion = null, friends = false }) {
  if (card.support !== undefined && card.support !== support) return false;
  if (card.companion === true && companion === null) return false;
  return card.friends !== true || friends;
}

export function createUpgrades({ compiled, ballistics = null, isActive = null }) {
  return { compiled, ballistics, isActive };
}

export function createUpgradeState(ctx, { seed = 1, drops = 1, kills = [], support = null } = {}) {
  const state = {
    step: 0,
    rng: seed >>> 0,
    deck: CARDS.flatMap((card, i) => (card.after === undefined && suits(card, { support }) ? [i] : [])),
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
  if (card.direct === true && lobs(gun)) return false;
  return card.shells !== true || firesShells(gun);
}

function joinDeck(state, kit) {
  CARDS.forEach((card, i) => {
    if (card.after === undefined || state.picked.length < card.after || state.deck.includes(i)) return;
    if (suits(card, kit) && cardLevel(state.picked, card.id) < cardMax(card.id)) state.deck.push(i);
  });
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
  const stand = player.stand === true ? level("last-stand") : 0;
  m.speed = (engine > 0 ? atLevel(U.tunedEngine.speed, engine) : 1) * (player.perks?.speed ?? 1) * (stand > 0 ? atLevel(U.lastStand.speed, stand) : 1);
  m.reverse = engine > 0 ? U.tunedEngine.reverse : null;
  m.grip = level("wide-tracks") > 0;
  m.slope = m.grip;
  const traverse = level("fast-traverse");
  m.turret = traverse > 0 ? atLevel(U.fastTraverse.turret, traverse) : 1;
  m.reloadCard = (traverse > 0 ? atLevel(U.fastTraverse.reload, traverse) : 1) * (tap > 0 ? atLevel(U.doubleTap.reload, tap) : 1) * (player.perks?.reload ?? 1) * (stand > 0 ? atLevel(U.lastStand.reload, stand) : 1);
  m.sideAsFront = level("side-skirts") > 0;
  m.demolition = level("demolition");
  if (level("ignite") > 0) m.ignite = true;
  if (level("flank") > 0) m.flank = atLevel(U.flank.damage, level("flank"));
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

export function applyBuild(state, player, build, kit = {}) {
  deriveMods(player, state.picked);
  for (const id of normalizeBuild(build)) takeCard(player, id, state);
  state.deck = state.deck.filter((i) => cardLevel(state.picked, CARDS[i].id) < cardMax(CARDS[i].id));
  joinDeck(state, kit);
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

function closeOffer(state, player, pick, kit, events, at) {
  const drop = state.drop;
  const card = CARDS[drop.cards[pick]];
  takeCard(player, card.id, state);
  const level = cardLevel(state.picked, card.id);
  for (let k = 0; k < drop.cards.length; k += 1) if (k !== pick || level < cardMax(card.id)) state.deck.push(drop.cards[k]);
  joinDeck(state, kit);
  events.push({ type: "upgrade-picked", at, drop: drop.id, pick, card: card.id, level });
  state.drop = null;
}

export function stepUpgrades(ctx, state, tanks, shells, events, { action = null, player = null, kit = {} } = {}) {
  const at = state.step * SIM.dt;
  player = player ?? tanks.find((t) => t.faction === "player" && t.convoy !== true && t.troop !== true && t.strongpoint !== true) ?? null;
  const drop = state.drop;

  if (drop && drop.phase === "offer") {
    if (player && action && drop.cards[action.pick] !== undefined) {
      closeOffer(state, player, action.pick, kit, events, at);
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

function strikeBlasts(ctx, state, tanks, owner, events, at) {
  const due = state.blasts.filter((b) => at >= b.at - EPS);
  if (due.length === 0) return;
  state.blasts = state.blasts.filter((b) => !due.includes(b));
  const level = cardLevel(state.picked, "chain-blast");
  const blast = atLevel(UPGRADES.chainBlast.radius, level);
  const damage = atLevel(UPGRADES.chainBlast.damage, level);
  for (const { x, y } of due) {
    events.push({ type: "chain-blast", at, x, y, blast, damage, owner });
    splash(ctx.ballistics, tanks, x, y, blast, damage, events, { at, source: "chain", owner, spare: "player", active: ctx.isActive });
  }
}

function stepBurns(tanks, owner, events, at) {
  const { interval, damage } = UPGRADES.ignite;
  for (const tank of tanks) {
    const { burn } = tank;
    if (burn === undefined || !(tank.sp > 0)) continue;
    if (at >= burn.tick - EPS) {
      burn.tick += interval;
      if (!(tank.invincible > 0) && tank.absorb !== true) applyDamage(tank, damage, events, { at, x: tank.x, y: tank.y, cause: "burn", zone: null, shell: null, source: "burn", owner });
    }
    if (at >= burn.until - EPS && tank.sp > 0) delete tank.burn;
  }
}

function pullPickups(items, player, events, at) {
  const { reach, speed } = UPGRADES.magnet;
  for (const item of items) {
    const dx = player.x - item.x;
    const dy = player.y - item.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > reach || d < EPS) continue;
    const step = Math.min(1, (speed * SIM.dt) / d);
    item.x += dx * step;
    item.y += dy * step;
    if (item.pulled === true) continue;
    item.pulled = true;
    events.push({ type: "pickup-pulled", at, x: item.x, y: item.y });
  }
}

function stepStand(state, player, events, at) {
  const stand = player.sp > 0 && player.sp <= player.spMax * UPGRADES.lastStand.share + EPS;
  if (stand === (player.stand === true)) return;
  player.stand = stand;
  deriveMods(player, state.picked);
  if (stand) events.push({ type: "last-stand-started", at, x: player.x, y: player.y });
  else events.push({ type: "last-stand-ended", at, x: player.x, y: player.y });
}

export function stepCards(ctx, state, { tanks, pickups, player, owner, at }, events) {
  if (state.blasts !== undefined) strikeBlasts(ctx, state, tanks, owner, events, at);
  if (cardLevel(state.picked, "ignite") > 0) stepBurns(tanks, owner, events, at);
  if (player === null) return;
  if (cardLevel(state.picked, "magnet") > 0) pullPickups(state.drop?.phase === "ground" ? [...pickups, state.drop] : pickups, player, events, at);
  if (cardLevel(state.picked, "last-stand") > 0) stepStand(state, player, events, at);
}

function setAlight(tank, events, at) {
  const { seconds, interval } = UPGRADES.ignite;
  if (tank.burn !== undefined) {
    tank.burn.until = at + seconds;
    return;
  }
  tank.burn = { until: at + seconds, tick: at + interval };
  events.push({ type: "tank-ignited", at, enemy: tank.id, x: tank.x, y: tank.y });
}

function leaveSlick(world, tank, owner, events, at) {
  const { radius, seconds, most } = UPGRADES.ignite.slick;
  if (world.fires.filter((fire) => fire.spare !== undefined).length >= most) return;
  const fire = { id: world.nextFire, x: tank.x, y: tank.y, radius, until: at + seconds, tick: at, spare: "player", owner };
  world.nextFire += 1;
  world.fires.push(fire);
  events.push({ type: "fire-started", at, fire: fire.id, prop: null, x: fire.x, y: fire.y, radius, until: fire.until });
}

function salvageKill(state, tank, player, events, at) {
  const { every, reach, sp } = UPGRADES.salvage;
  if (player === null || Math.hypot(tank.x - player.x, tank.y - player.y) > reach) return;
  const need = atLevel(every, cardLevel(state.picked, "salvage"));
  state.salvage = Math.min(need, (state.salvage ?? 0) + 1);
  if (state.salvage < need || player.sp >= player.spMax) return;
  const amount = Math.min(sp, player.spMax - player.sp);
  player.sp += amount;
  state.salvage = 0;
  events.push({ type: "salvage-repaired", at, target: player.id, amount, sp: player.sp, x: player.x, y: player.y });
}

export function countCards(state, { tanks, world, player, owner, from, at }, events) {
  const level = (id) => cardLevel(state.picked, id);
  const chain = level("chain-blast") > 0;
  const ignite = level("ignite");
  const salvage = level("salvage") > 0;
  if (!chain && ignite === 0 && !salvage) return;
  const end = events.length;
  for (let k = from; k < end; k += 1) {
    const e = events[k];
    const hit = e.type === "tank-hit" && e.ignite === true && e.damage > 0;
    const kill = e.type === "tank-destroyed" && (e.owner === owner || e.by === owner);
    if (!hit && !kill) continue;
    const tank = tanks.find((t) => t.id === e.target);
    if (!tank || tank.faction === "player" || tank.strongpoint === true) continue;
    if (hit) setAlight(tank, events, at);
    if (!kill || tank.unit === "wasp") continue;
    if (chain) (state.blasts ??= []).push({ x: tank.x, y: tank.y, at: at + UPGRADES.chainBlast.delay });
    if (ignite > 1 && tank.burn !== undefined) leaveSlick(world, tank, owner, events, at);
    if (salvage) salvageKill(state, tank, player, events, at);
  }
}

export function cardOf(id) {
  const i = CARD_INDEX.get(id);
  return i === undefined ? null : CARDS[i];
}
