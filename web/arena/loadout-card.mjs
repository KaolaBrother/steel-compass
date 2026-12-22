import { arsenalLevel } from "../../slice/arsenal.mjs";
import { LOADOUT_CHOICES, LOADOUT_SLOTS, loadoutUnlocks, normalizeLoadout } from "../../slice/loadout.mjs";
import { MUTATOR_CHOICES, mutatorUnlocks, normalizeMutators } from "../../slice/mutators.mjs";
import { perkText } from "../../slice/service.mjs";
import { COMPANIONS, UNLOCKS } from "../../slice/tuning.mjs";
import { iconSvg } from "../icons.mjs";
import { createFace } from "./companion-face.mjs";
import { PAINTS, paintCss, paintNeed, turretOf } from "./paints.mjs";

export const LOADOUT_LABELS = Object.freeze({
  title: "出战配置",
  slots: Object.freeze({ hull: "车体", gun: "大炮", drone: "无人机", support: "支援", companion: "伙伴", paint: "涂装", mutators: "变异" }),
  level: (n) => `${n}级`,
  next: (n) => `★${n} 升级`,
  maxed: "满级",
  xp: ({ xp, from, to }) => (to === null ? "经验已满" : `经验 ${xp - from}/${to - from}`),
  gives: (number, name) => (number === null ? `以后由${name}交给你` : `第 ${number} 关后由${name}交给你`),
  givesShort: (number) => (number === null ? "以后" : `第 ${number} 关后`),
  joins: (number) => (number === null ? "以后加入" : `第 ${number} 关后加入`),
  lockedPaint: (name, need) => `${name}（${need}）`,
  start: "出击",
  stars: (n) => `★ ${n}`,
  price: (n) => `★${n}`,
  multiplier: (m) => `得分 ×${m}`,
  locked: (name, n) => `${name}（需要 ${n} 颗星）`,
  lockedMedal: (name, n) => `${name}（需要 ${n} 枚勋章）`,
  hintKeys: "←→ 换装 · ↑↓ 换栏 · 回车出击",
  hintTouch: "点选配置，再点「出击」",
});

const PAD_DEADZONE = 0.5;
const PAD_BUTTONS = Object.freeze({ 12: "up", 13: "down", 14: "left", 15: "right" });

const SLOT_LINES = Object.freeze({ gun: "big", drone: "drone" });

export function loadoutCardModel({ loadout, stars, medals = null, mutators = [], service = null, companions = null, paint = null, paints = [], table = UNLOCKS }) {
  const unlocks = loadoutUnlocks(stars, table, companions?.gifts ?? companions?.open ?? null);
  const pick = normalizeLoadout(loadout);
  const rows = LOADOUT_SLOTS.map((slot) => ({
    slot,
    label: LOADOUT_LABELS.slots[slot],
    ...(SLOT_LINES[slot] ? { level: arsenalLevel(SLOT_LINES[slot], stars) } : {}),
    choices: LOADOUT_CHOICES[slot].map((choice) => {
      const { price, by, unlocked } = unlocks[slot][choice.id];
      const gate = by === null ? null : companions?.gates?.[by] ?? null;
      return {
        id: choice.id,
        icon: choice.icon,
        name: choice.name,
        en: choice.en,
        desc: choice.desc,
        price: by === null ? price : LOADOUT_LABELS.givesShort(gate),
        ...(by === null ? {} : { need: LOADOUT_LABELS.gives(gate, COMPANIONS.crew[by].name) }),
        locked: !unlocked,
        selected: pick[slot] === choice.id,
        ...(slot === "hull" && service !== null ? { service: service(choice.id) } : {}),
      };
    }),
  }));
  if (companions !== null) {
    const { open, gates, out = [] } = companions;
    const who = open.includes(pick.companion) && !out.includes(pick.companion) ? pick.companion : "none";
    rows.push({
      slot: "companion",
      label: LOADOUT_LABELS.slots.companion,
      choices: LOADOUT_CHOICES.companion.filter((choice) => !out.includes(choice.id)).map((choice) => {
        const locked = choice.id !== "none" && !open.includes(choice.id);
        const need = locked ? LOADOUT_LABELS.joins(gates[choice.id] ?? null) : null;
        return { id: choice.id, icon: choice.icon, name: choice.name, en: choice.en, desc: choice.desc, vehicle: choice.vehicle, price: null, need, locked, selected: choice.id === who };
      }),
    });
  }
  if (paint !== null) {
    rows.push({
      slot: "paint",
      label: LOADOUT_LABELS.slots.paint,
      choices: PAINTS.map((choice) => {
        const need = paintNeed(choice);
        const locked = !paints.includes(choice.id);
        return {
          id: choice.id,
          name: choice.name,
          desc: choice.name,
          swatch: { hull: paintCss(choice.hull), turret: paintCss(turretOf(choice)), accent: paintCss(choice.accent) },
          price: need?.short ?? null,
          need: need?.long ?? null,
          locked,
          selected: choice.id === paint,
        };
      }),
    });
  }
  if (medals !== null && medals !== undefined) {
    const unlocksMut = mutatorUnlocks(medals, table);
    const picked = normalizeMutators(mutators, { medals, table });
    rows.push({
      slot: "mutators",
      label: LOADOUT_LABELS.slots.mutators,
      multiple: true,
      choices: MUTATOR_CHOICES.map((choice) => ({
        id: choice.id,
        icon: choice.icon,
        name: choice.name,
        en: choice.en,
        desc: choice.desc,
        multiplier: choice.multiplier,
        price: unlocksMut[choice.id].price,
        locked: !unlocksMut[choice.id].unlocked,
        selected: picked.includes(choice.id),
      })),
    });
  }
  return {
    stars: Number.isFinite(stars) ? stars : null,
    medals: Number.isFinite(medals) ? medals : null,
    rows,
  };
}

function padDirections(pad) {
  const held = { up: false, down: false, left: false, right: false };
  if (!pad) return held;
  for (const [index, direction] of Object.entries(PAD_BUTTONS)) {
    if (pad.buttons?.[index]?.pressed === true) held[direction] = true;
  }
  const [axisX = 0, axisY = 0] = pad.axes ?? [];
  if (axisX < -PAD_DEADZONE) held.left = true;
  if (axisX > PAD_DEADZONE) held.right = true;
  if (axisY < -PAD_DEADZONE) held.up = true;
  if (axisY > PAD_DEADZONE) held.down = true;
  return held;
}

function firstPad() {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  for (const pad of navigator.getGamepads()) {
    if (pad && pad.connected) return pad;
  }
  return null;
}

export function createLoadoutCard({ doc = globalThis.document, onChange = () => {}, onStart = () => {} } = {}) {
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const root = el("div", "aload");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", LOADOUT_LABELS.title);
  const head = el("div", "aload-head");
  head.append(el("span", "aload-title", LOADOUT_LABELS.title));
  const starLine = el("span", "aload-stars", "");
  head.append(starLine);
  root.append(head);
  const rowsHost = el("div", "aload-rows");
  root.append(rowsHost);
  const startButton = el("button", "button button-primary aload-start", LOADOUT_LABELS.start);
  startButton.type = "button";
  startButton.addEventListener("click", (event) => {
    event?.stopPropagation?.();
    start();
  });
  root.append(startButton);

  let model = null;
  let rows = [];
  let focus = 0;
  let open = false;
  const held = { up: false, down: false, left: false, right: false, start: false, a: false };

  function loadout() {
    const out = {};
    for (const row of model?.rows ?? []) {
      out[row.slot] = row.multiple === true ? row.choices.filter((c) => c.selected).map((c) => c.id) : row.choices.find((c) => c.selected)?.id ?? null;
    }
    return out;
  }

  function describe(choice) {
    const parts = [choice.desc];
    if (choice.multiplier !== undefined) parts.push(LOADOUT_LABELS.multiplier(choice.multiplier));
    if (choice.service) {
      const perks = perkText(choice.service.rank);
      if (perks !== "") parts.push(perks);
      parts.push(LOADOUT_LABELS.xp(choice.service));
    }
    return parts.join(" · ");
  }

  function paint() {
    rows.forEach((row, k) => {
      const data = model.rows[k];
      row.element.classList.toggle("is-focus", k === focus);
      data.choices.forEach((choice, j) => {
        const button = row.buttons[j];
        button.classList.toggle("is-selected", choice.selected);
        button.classList.toggle("is-cursor", k === focus && data.multiple === true && j === (data.cursor ?? 0));
        button.setAttribute("aria-pressed", choice.selected ? "true" : "false");
      });
      const shown = data.multiple === true ? data.choices[data.cursor ?? 0] : data.choices.find((c) => c.selected);
      row.desc.textContent = shown ? describe(shown) : "";
      if (shown?.service) {
        row.rank.textContent = LOADOUT_LABELS.level(shown.service.rank);
        row.xp.style.setProperty("--share", String(shown.service.share));
      }
    });
    startButton.classList.toggle("is-focus", focus === rows.length);
  }

  function render(next) {
    model = { ...next, rows: next.rows.map((row) => ({ ...row, choices: row.choices.map((c) => ({ ...c })) })) };
    starLine.textContent = model.stars === null ? "" : LOADOUT_LABELS.stars(model.stars);
    rowsHost.textContent = "";
    rows = model.rows.map((data) => {
      const element = el("div", "aload-row");
      element.dataset.slot = data.slot;
      const slotLabel = el("span", "aload-slot", data.label);
      if (data.level) {
        slotLabel.append(el("span", "aload-level", LOADOUT_LABELS.level(data.level.level)));
        slotLabel.append(el("span", "aload-next", data.level.next === null ? LOADOUT_LABELS.maxed : LOADOUT_LABELS.next(data.level.next)));
      }
      const ranked = data.choices.some((choice) => choice.service);
      const rank = ranked ? el("span", "aload-level", "") : null;
      if (ranked) slotLabel.append(rank);
      element.append(slotLabel);
      const list = el("div", "aload-choices");
      const buttons = data.choices.map((choice) => {
        const button = el("button", "ui-button aload-choice");
        button.type = "button";
        button.dataset.choice = choice.id;
        button.dataset.locked = choice.locked ? "true" : "false";
        const face = choice.vehicle ? createFace(doc, "aload-icon aload-face") : null;
        const glyph = face?.element ?? el("span", choice.swatch ? "aload-swatch" : "aload-icon");
        glyph.setAttribute("aria-hidden", "true");
        if (choice.swatch) {
          for (const [part, color] of Object.entries(choice.swatch)) glyph.style.setProperty(`--${part}`, color);
          button.setAttribute("aria-label", choice.name);
          button.title = choice.name;
        } else if (face) {
          face.show(choice.id, choice.icon);
          button.title = `${choice.name} · ${choice.vehicle} · ${choice.desc}`;
        } else glyph.innerHTML = iconSvg(choice.icon, 22);
        button.append(glyph);
        if (!choice.swatch) button.append(el("span", "aload-choice-name", choice.name));
        if (choice.vehicle) button.append(el("span", "aload-vehicle", choice.need ?? choice.vehicle));
        if (choice.multiplier !== undefined) button.append(el("span", "aload-mult", `×${choice.multiplier}`));
        if (choice.locked && choice.vehicle) {
          button.setAttribute("aria-disabled", "true");
          button.setAttribute("aria-label", LOADOUT_LABELS.lockedPaint(choice.name, choice.need));
        } else if (choice.locked) {
          const priceEl = el("span", "aload-price");
          if (data.multiple === true) {
            const coin = el("span", "aload-price-icon");
            coin.setAttribute("aria-hidden", "true");
            coin.innerHTML = iconSvg("medal", 14);
            priceEl.append(coin);
            priceEl.append(el("span", "aload-price-num", String(choice.price)));
          } else priceEl.textContent = choice.need ? choice.price : LOADOUT_LABELS.price(choice.price);
          button.append(priceEl);
          button.setAttribute("aria-disabled", "true");
          button.setAttribute("aria-label", choice.need ? LOADOUT_LABELS.lockedPaint(choice.name, choice.need) : data.multiple === true ? LOADOUT_LABELS.lockedMedal(choice.name, choice.price) : LOADOUT_LABELS.locked(choice.name, choice.price));
        }
        button.addEventListener("click", (event) => {
          event?.stopPropagation?.();
          select(data.slot, choice.id);
        });
        list.append(button);
        return button;
      });
      element.append(list);
      const xp = ranked ? el("span", "aload-xp") : null;
      if (ranked) {
        xp.setAttribute("aria-hidden", "true");
        element.append(xp);
      }
      const desc = el("p", "aload-desc", "");
      element.append(desc);
      rowsHost.append(element);
      return { element, buttons, desc, rank, xp };
    });
    focus = Math.min(focus, rows.length);
    open = true;
    paint();
    return root;
  }

  function select(slot, id) {
    const row = model?.rows.find((r) => r.slot === slot);
    const choice = row?.choices.find((c) => c.id === id);
    if (!choice || choice.locked) return false;
    focus = model.rows.indexOf(row);
    if (row.multiple === true) {
      choice.selected = !choice.selected;
      paint();
      onChange(loadout());
      return true;
    }
    if (choice.selected) {
      paint();
      return true;
    }
    for (const c of row.choices) c.selected = c === choice;
    paint();
    onChange(loadout());
    return true;
  }

  function cycle(step) {
    if (!model || focus >= rows.length) return false;
    const row = model.rows[focus];
    if (row.multiple === true) {
      const count = row.choices.length;
      if (count === 0) return false;
      row.cursor = ((row.cursor ?? 0) + step + count) % count;
      paint();
      return true;
    }
    const free = row.choices.filter((c) => !c.locked);
    if (free.length < 2) return false;
    const at = free.findIndex((c) => c.selected);
    const next = free[(at + step + free.length) % free.length];
    return select(row.slot, next.id);
  }

  function move(step) {
    if (!model) return false;
    focus = (focus + step + rows.length + 1) % (rows.length + 1);
    paint();
    return true;
  }

  function start() {
    if (!open) return false;
    onStart(loadout());
    return true;
  }

  function navigate(direction) {
    if (!open) return false;
    if (direction === "up") return move(-1);
    if (direction === "down") return move(1);
    if (direction === "left") return cycle(-1);
    if (direction === "right") return cycle(1);
    return false;
  }

  function key(event) {
    if (!open) return false;
    const name = event.key ?? "";
    const code = event.code ?? "";
    const direction = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right" }[name.startsWith("Arrow") ? name : code];
    if (direction) {
      navigate(direction);
      return true;
    }
    if (name === "Enter" || name === " " || code === "Enter" || code === "Space" || code === "NumpadEnter") {
      const row = model?.rows?.[focus];
      if (row?.multiple === true && row.choices.length > 0) return select(row.slot, row.choices[row.cursor ?? 0].id);
      return start();
    }
    return false;
  }

  function poll(pad = firstPad()) {
    if (!open) {
      for (const k of Object.keys(held)) held[k] = false;
      return;
    }
    const directions = padDirections(pad);
    for (const direction of Object.values(PAD_BUTTONS)) {
      if (directions[direction] && !held[direction]) navigate(direction);
      held[direction] = directions[direction];
    }
    const row = model?.rows?.[focus];
    const aHeld = pad?.buttons?.[0]?.pressed === true;
    if (aHeld && !held.a) {
      if (row?.multiple === true && row.choices.length > 0) select(row.slot, row.choices[row.cursor ?? 0].id);
      else start();
    }
    held.a = aHeld;
    const startHeld = pad?.buttons?.[9]?.pressed === true;
    if (startHeld && !held.start) start();
    held.start = startHeld;
  }

  function close() {
    open = false;
  }

  return {
    root,
    startButton,
    render,
    select,
    navigate,
    key,
    poll,
    start,
    close,
    loadout,
    state: () => ({ open, focus, loadout: loadout(), rows: (model?.rows ?? []).map((r) => ({ slot: r.slot, locked: r.choices.filter((c) => c.locked).map((c) => c.id) })) }),
  };
}
