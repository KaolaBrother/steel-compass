import { MeshBasicMaterial, Object3D } from "@vrpai/sdk";
import { CARDS } from "../../slice/upgrades.mjs";
import { createFadeBatch, createFxBatch, linearRgb } from "../fx-batch.mjs";
import { BARS } from "./bars.mjs";
import { companionPlusGeometry, companionRingGeometry } from "./companion-view.mjs";
import { unitBulk } from "./explosions.mjs";
import { SIDE_LOOK } from "./sides.mjs";
import { rallySignGeometry } from "./specialist-fx.mjs";

export const CARD_FX = Object.freeze({
  from: Math.min(...CARDS.flatMap((card) => card.after ?? [])),
  fires: 2,
  frosts: 6,
  ring: Object.freeze({ cap: 10, lift: 0.14, levels: Object.freeze([0.14, 0.34, 0.62, 0.9]), most: 14 }),
  rings: Object.freeze({
    "chain-blast": Object.freeze({ life: 0.42, from: 0.5, color: 0xff9a2a, glow: 2.2 }),
    "shock-wave": Object.freeze({ life: 0.6, from: 1.2, color: 0x7fd8ff, glow: 2.6 }),
    "salvage-repaired": Object.freeze({ life: 0.9, from: 0.9, to: 2.5, color: 0x1fe070, glow: 1.5 }),
    "pickup-pulled": Object.freeze({ life: 0.45, from: 1.6, to: 0.5, color: 0xffe23a, glow: 1.6 }),
    flank: Object.freeze({ life: 0.45, from: 0.5, to: 2.2, color: 0xffb400, glow: 2.4, lift: 1.5 }),
  }),
  stand: Object.freeze({ radius: 1.85, beat: 7, swing: 0.1, color: 0xff4a1e, glow: 2.2, opacity: 0.62, every: 0.05, back: 1.45, side: 0.5, lift: 0.7, scale: 1.05 }),
  burn: Object.freeze({ every: 0.08, lift: 1.25, scale: 1.5, spread: 0.65, turn: 2.4, fume: 5 }),
  plus: Object.freeze({ cap: 9, count: 3, seconds: 1.1, spread: 1.25, rise: 1.8, size: 0.95, lift: 1.7, color: 0x2dff7a, glow: 2 }),
  morale: Object.freeze({ cap: 14, lift: 1.6, side: 1.75, scale: 1.15, tilt: BARS.tilt, bob: 0.12, rate: 5 }),
});

export function cardsAhead({ upgrades }) {
  return upgrades.picked.length + upgrades.dropsLeft + (upgrades.drop === null ? 0 : 1) >= CARD_FX.from;
}

export function createCardFx(scene, { explosions, height = () => 0 }) {
  const F = CARD_FX;
  const flat = (opacity) => new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false });
  const ringBatch = createFadeBatch(scene, { name: "fx:card:ring", geometry: companionRingGeometry(), levels: F.ring.levels, material: flat, cap: F.ring.cap, renderOrder: 5 });
  const plusBatch = createFxBatch(scene, { name: "fx:card:plus", geometry: companionPlusGeometry(), material: flat(0.96), cap: F.plus.cap, renderOrder: 6 });
  const signBatch = createFxBatch(scene, { name: "fx:card:morale", geometry: rallySignGeometry(), material: new MeshBasicMaterial({ color: SIDE_LOOK.own.color, vertexColors: true }), cap: F.morale.cap, renderOrder: 5 });
  const node = new Object3D();
  const sign = new Object3D();
  sign.rotation.x = F.morale.tilt;
  const rings = [];
  const mends = [];
  const clocks = new Map();
  const stats = { rings: 0, mends: 0, puffs: 0 };

  function drawRing(x, y, lift, radius, color, glow, opacity) {
    node.position.set(x, height(x, y) + lift, y);
    node.scale.set(radius, 1, radius);
    ringBatch.add(node, opacity, linearRgb(color, glow));
  }

  function note(event) {
    const key = event.type === "armour-hit" && event.flank === true ? "flank" : event.type;
    const look = F.rings[key];
    if (look === undefined || !Number.isFinite(event.x)) return;
    if (rings.length >= F.ring.most) rings.shift();
    rings.push({ x: event.x, y: event.y, age: 0, look, to: look.to ?? event.radius ?? event.blast });
    stats.rings += 1;
    if (key !== "salvage-repaired") return;
    if (mends.length >= F.plus.cap / F.plus.count) mends.shift();
    mends.push({ x: event.x, y: event.y, age: 0, turn: stats.mends * 1.7 });
    stats.mends += 1;
  }

  function drawRings(dt) {
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const ring = rings[i];
      ring.age += dt;
      const { life, from, color, glow, lift = F.ring.lift } = ring.look;
      if (ring.age >= life) {
        rings.splice(i, 1);
        continue;
      }
      const k = ring.age / life;
      drawRing(ring.x, ring.y, lift, from + (ring.to - from) * (1 - (1 - k) * (1 - k)), color, glow, 0.9 * (1 - k * k));
    }
  }

  function drawMends(player, dt) {
    const M = F.plus;
    for (let i = mends.length - 1; i >= 0; i -= 1) {
      const mend = mends[i];
      mend.age += dt;
      if (mend.age >= M.seconds) {
        mends.splice(i, 1);
        continue;
      }
      const { x, y } = player ?? mend;
      for (let j = 0; j < M.count; j += 1) {
        const own = Math.min(1, Math.max(0, (mend.age / M.seconds) * 1.5 - j * 0.22));
        if (own <= 0 || own >= 1) continue;
        const a = mend.turn + (j / M.count) * 2 * Math.PI;
        const size = M.size * Math.sin(Math.PI * Math.min(1, 0.15 + own * 0.85));
        sign.position.set(x + Math.cos(a) * M.spread, height(x, y) + M.lift + M.rise * own, y + Math.sin(a) * M.spread);
        sign.scale.set(size, 1, size);
        plusBatch.add(sign, linearRgb(M.color, M.glow));
      }
    }
  }

  function due(id, every, time) {
    if (time < (clocks.get(id) ?? -Infinity) + every && time >= (clocks.get(id) ?? -Infinity)) return false;
    clocks.set(id, time);
    stats.puffs += 1;
    return true;
  }

  function drawBurns(enemies, at, time) {
    const B = F.burn;
    for (const tank of enemies) {
      const p = tank.burn === undefined || tank.hidden === true ? undefined : at.get(tank.id);
      if (!p || !due(tank.id, B.every, time)) continue;
      const size = unitBulk(tank.unit);
      const turn = stats.puffs * B.turn;
      const [x, y] = [p.x + Math.cos(turn) * B.spread * size, p.y + Math.sin(turn) * B.spread * size];
      explosions.flame(x, p.h + B.lift, y, B.scale * size);
      if (stats.puffs % B.fume === 0) explosions.fume(p.x, p.h + B.lift + 0.5, p.y, B.scale * size);
    }
  }

  function drawStand(player, time) {
    const S = F.stand;
    drawRing(player.x, player.y, F.ring.lift, S.radius * (1 + S.swing * Math.sin(time * S.beat)), S.color, S.glow, S.opacity);
    if (!due("stand", S.every, time)) return;
    const side = stats.puffs % 2 === 0 ? S.side : -S.side;
    const [fx, fy] = [Math.cos(player.a ?? 0), Math.sin(player.a ?? 0)];
    explosions.flame(player.x - fx * S.back - fy * side, player.h + S.lift, player.y - fy * S.back + fx * side, S.scale);
  }

  function drawMorale(allies, morale, at, time) {
    const M = F.morale;
    for (const tank of allies) {
      if (!(tank.sp > 0) || Math.hypot(tank.x - morale.x, tank.y - morale.y) > morale.reach) continue;
      const p = at.get(tank.id) ?? { x: tank.x, y: tank.y, h: height(tank.x, tank.y) };
      sign.position.set(p.x + M.side, p.h + M.lift + M.bob * Math.sin(time * M.rate + tank.id), p.y);
      sign.scale.set(M.scale, 1, M.scale);
      signBatch.add(sign);
    }
  }

  function flush() {
    ringBatch.flush();
    plusBatch.flush();
    signBatch.flush();
  }

  return {
    frame({ dt = 0, state, poses = [], events = [], morale = null }) {
      const at = new Map(poses.map((p) => [p.id, p]));
      for (const event of events) note(event);
      const player = state.alive ? at.get(state.player.id) : undefined;
      drawRings(dt);
      drawMends(player, dt);
      if (dt > 0) {
        drawBurns(state.enemies, at, state.time);
        for (const id of clocks.keys()) if (id !== "stand" && !at.has(id)) clocks.delete(id);
      }
      if (player && state.player.stand === true) drawStand({ ...player, a: Math.atan2(state.player.fy, state.player.fx) }, state.time);
      if (morale !== null) drawMorale(state.allies ?? [], morale, at, state.time);
      flush();
    },
    clear() {
      rings.length = 0;
      mends.length = 0;
      clocks.clear();
      flush();
    },
    snapshot() {
      return { ring: ringBatch.live, plus: plusBatch.live, morale: signBatch.live, ...stats };
    },
  };
}
