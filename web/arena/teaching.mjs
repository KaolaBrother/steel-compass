import { pictogram } from "../teaching.mjs";

export const ARENA_HINT_TIMING = Object.freeze({
  seconds: 3.6,
  driveDelay: 0.6,
  driveMeters: 4,
  backstepNear: 9,
  backstepFallback: 25,
  armourFallback: 9,
});

export const ARENA_HINTS = Object.freeze({
  drive: Object.freeze({ art: "move", touch: "左侧拖动 · 驾驶", fine: "WASD · 驾驶" }),
  aim: Object.freeze({ art: "fire", touch: "右侧点按 · 自动瞄准开火", fine: "鼠标瞄准 · 左键开火" }),
  backstep: Object.freeze({ art: "rail", touch: "反向拖动 · 倒车，正面朝敌", fine: "反向按键 · 倒车，正面朝敌" }),
  armour: Object.freeze({ art: "bulwark", touch: "正面跳弹 · 绕到侧后或推倒钟楼", fine: "正面跳弹 · 绕到侧后或推倒钟楼" }),
});

export const ARENA_HINT_IDS = Object.freeze(Object.keys(ARENA_HINTS));

export function hintText(id, device) {
  const hint = ARENA_HINTS[id];
  return device === "touch" ? hint.touch : hint.fine;
}

export function createArenaTeaching({ timing = ARENA_HINT_TIMING } = {}) {
  const seen = new Set();
  const active = new Map();
  let origin = null;
  let travelled = 0;
  let last = null;
  let playTime = 0;
  let markedAt = null;
  let markedId = null;

  function open(id, anchor, out) {
    if (seen.has(id)) return;
    seen.add(id);
    active.set(id, { id, anchor, left: timing.seconds });
    out.show.push({ id, anchor });
  }

  function close(id, out) {
    if (!active.has(id)) return;
    active.delete(id);
    out.hide.push(id);
  }

  function reset() {
    active.clear();
    origin = null;
    travelled = 0;
    last = null;
    playTime = 0;
    markedAt = null;
    markedId = null;
  }

  function update(dt, { state, events = [] }) {
    const out = { show: [], hide: [] };
    const step = dt > 0 ? dt : 0;
    playTime += step;
    const p = state.player;
    if (state.alive) {
      if (origin === null) origin = { x: p.x, y: p.y };
      if (last !== null) travelled += Math.hypot(p.x - last.x, p.y - last.y);
      last = { x: p.x, y: p.y };
    } else {
      last = null;
    }
    for (const [id, entry] of active) {
      entry.left -= step;
      if (entry.left <= 0) close(id, out);
    }
    if (playTime >= timing.driveDelay && state.alive) open("drive", { kind: "tank", id: p.id }, out);
    if (travelled >= timing.driveMeters) close("drive", out);

    for (const e of events) {
      if (e.type === "shot-fired" && e.owner === p.id) close("aim", out);
      if (e.type === "armour-hit" && e.target !== p.id && e.owner === p.id && (e.ricochet === true || e.multiplier === 0)) {
        open("armour", { kind: "tank", id: e.target }, out);
      }
      if ((e.type === "tank-hit" || e.type === "armour-hit") && e.target === p.id) open("backstep", { kind: "tank", id: p.id }, out);
      if (e.type === "enemy-spawned" && e.marked === true) {
        markedAt = playTime;
        markedId = e.enemy;
      }
    }
    if (state.alive && state.playerFc.target !== null && state.playerFc.target !== undefined) {
      open("aim", { kind: "tank", id: state.playerFc.target }, out);
    }
    if (state.alive && !seen.has("backstep")) {
      const fx = p.fx;
      const fy = p.fy;
      const near = state.enemies.some((t) => {
        const dx = t.x - p.x;
        const dy = t.y - p.y;
        const d = Math.hypot(dx, dy);
        return d < timing.backstepNear && dx * fx + dy * fy > d * 0.5;
      });
      if (near || playTime >= timing.backstepFallback) open("backstep", { kind: "tank", id: p.id }, out);
    }
    if (markedAt !== null && playTime - markedAt >= timing.armourFallback && state.enemies.some((t) => t.id === markedId)) {
      open("armour", { kind: "tank", id: markedId }, out);
    }
    return out;
  }

  return {
    update,
    reset,
    seen: () => [...seen],
    active: () => [...active.values()].map((entry) => ({ ...entry })),
  };
}

export function createHintLayer(root, { doc = globalThis.document } = {}) {
  const chips = new Map();

  function chip(id, device) {
    let entry = chips.get(id);
    if (!entry) {
      const element = doc.createElement("div");
      element.className = "teaching-hint teaching-chip";
      element.dataset.hint = id;
      element.setAttribute("role", "status");
      const art = doc.createElement("span");
      art.className = "teaching-art";
      art.innerHTML = pictogram(ARENA_HINTS[id].art);
      const label = doc.createElement("span");
      label.className = "teaching-text";
      element.append(art, label);
      element.hidden = true;
      root.append(element);
      entry = { element, label, device: null, anchor: null };
      chips.set(id, entry);
    }
    if (entry.device !== device) {
      entry.device = device;
      entry.label.textContent = hintText(id, device);
    }
    return entry;
  }

  return {
    show(id, anchor, device) {
      const entry = chip(id, device);
      entry.anchor = anchor;
      entry.element.hidden = false;
    },
    hide(id) {
      const entry = chips.get(id);
      if (!entry) return;
      entry.anchor = null;
      entry.element.hidden = true;
    },
    clear() {
      for (const id of chips.keys()) this.hide(id);
    },
    place(resolve, bounds) {
      const stacked = new Map();
      for (const entry of chips.values()) {
        if (entry.anchor === null) continue;
        const point = resolve(entry.anchor);
        if (point === null) continue;
        const key = `${entry.anchor.kind}:${entry.anchor.id}`;
        const level = stacked.get(key) ?? 0;
        stacked.set(key, level + 1);
        const w = entry.element.offsetWidth || 200;
        const h = entry.element.offsetHeight || 44;
        const x = Math.min(bounds.x + bounds.w - w / 2, Math.max(bounds.x + w / 2, point.x));
        const y = Math.min(bounds.y + bounds.h, Math.max(bounds.y, point.y - 64 - level * (h + 8)));
        entry.element.style.left = `${Math.round(x)}px`;
        entry.element.style.top = `${Math.round(y)}px`;
      }
    },
    visible: () => [...chips].filter(([, entry]) => !entry.element.hidden).map(([id, entry]) => ({ id, text: entry.label.textContent })),
  };
}
