import { CAST } from "./cast.mjs";
import { CAST_COLOURS } from "./portraits.mjs";

export const RADIO = Object.freeze({
  waiting: 2,
  hold: Object.freeze({ base: 1.6, perChar: Object.freeze({ zh: 0.16, en: 0.06 }), min: 3, max: 6 }),
  tail: 0.4,
  gap: 0.8,
  calm: 1.2,
  fresh: Object.freeze({ clock: 35, event: 8 }),
  heard: 0.6,
  lowBeacon: 0.35,
});

export const RADIO_LABELS = Object.freeze({ title: "电台" });

const event = (match) => Object.freeze({ kind: "event", match });
const status = (match) => Object.freeze({ kind: "status", match });
const clock = (phase) => Object.freeze({ kind: "clock", phase });

function halfDone(objective) {
  if (objective === null || objective === undefined) return false;
  if (objective.kind === "breach") return objective.destroyed >= Math.max(1, Math.floor(objective.total / 2));
  return objective.progress >= 0.5;
}

function isDown(base, side) {
  return base.type === "base-destroyed" && base.side === side && base.form === "barracks";
}

export const RADIO_CUES = Object.freeze({
  start: clock(0),
  "phase-2": clock(1),
  "phase-3": clock(2),
  half: status((state) => state.phase === 0 && halfDone(state.objective)),
  "half-2": status((state) => state.phase === 1 && halfDone(state.objective)),
  boss: event((e) => e.type === "boss-incoming"),
  "boss-half": event((e) => e.type === "boss-phase-changed"),
  weak: event((e) => e.type === "duel-weak-window-opened" || (e.type === "boss-phase-changed" && e.encounter === "crown")),
  "captive-freed": event((e) => e.type === "captive-freed"),
  "command-destroyed": event((e) => e.type === "command-destroyed"),
  "outpost-won": event((e) => e.type === "outpost-changed" && e.owner === "own"),
  "barracks-won": event((e) => isDown(e, "foe")),
  "barracks-lost": event((e) => isDown(e, "own")),
  "car-destroyed": event((e) => e.type === "car-destroyed"),
  "truck-escaped": event((e) => e.type === "truck-escaped"),
  transport: event((e) => e.type === "transport-opening"),
  storm: event((e) => e.type === "storm-front"),
  stunned: event((e) => e.type === "warden-charge-ended" && e.stunned === true),
  copter: event((e) => e.type === "enemy-spawned" && e.unit === "copter"),
  sluice: event((e) => e.type === "prop-triggered" && e.kind === "sluice" && e.state === "draining"),
  ghost: event((e) => e.type === "ghost-revealed"),
  swarm: event((e) => e.type === "duel-commitment-started" && e.kind === "swarm"),
  train: event((e) => e.type === "prop-triggered" && e.kind === "freight" && e.state === "warning"),
  "ally-destroyed": event((e) => e.type === "ally-destroyed" && e.unit !== "turret"),
  "missile-wall": event((e) => e.type === "missile-wall-impact"),
  gunboat: event((e, state) => e.type === "tank-hit" && e.damage > 0 && e.sp > 0 && state.gunboat != null && e.target === state.gunboat.id),
  beacon: event((e) => e.type === "beacon-threatened"),
  "life-lost": event((e) => e.type === "player-destroyed" && e.lives > 1),
  "last-life": event((e) => e.type === "player-destroyed" && e.lives === 1),
  "beacon-low": status((state) => state.beacon != null && state.beacon.sp > 0 && state.beacon.sp <= state.beacon.spMax * RADIO.lowBeacon),
  "man-down": event((e) => e.type === "companion-down" && e.who === "sparrow"),
  "man-back": event((e) => e.type === "companion-joined" && e.at > 0 && e.who === "sparrow"),
  "wei-down": event((e) => e.type === "companion-down" && e.who === "wrench"),
  "wei-back": event((e) => e.type === "companion-joined" && e.at > 0 && e.who === "wrench"),
  "batu-down": event((e) => e.type === "companion-down" && e.who === "anvil"),
  "batu-back": event((e) => e.type === "companion-joined" && e.at > 0 && e.who === "anvil"),
  "yan-down": event((e) => e.type === "companion-down" && e.who === "swift"),
  "yan-back": event((e) => e.type === "companion-joined" && e.at > 0 && e.who === "swift"),
});

export function readCue(cue) {
  const [, name, delay] = /^(.+?)(?:\+(\d+))?$/.exec(cue) ?? [];
  const source = Object.hasOwn(RADIO_CUES, name) ? RADIO_CUES[name] : null;
  if (source === null || (delay !== undefined && source.kind !== "clock")) return null;
  return { name, source, delay: Number(delay ?? 0) };
}

export function radioHold(text, language = "zh") {
  const { base, perChar, min, max } = RADIO.hold;
  return Math.min(max, Math.max(min, base + perChar[language] * [...text].length));
}

export function createRadioQueue({ lines = [], hold = (line) => radioHold(line.text), onShow = () => {}, onClear = () => {} } = {}) {
  const script = lines.map((line) => ({ line, cue: readCue(line.cue) })).filter(({ cue }) => cue !== null);
  const told = new Set();
  const waiting = [];
  const clocks = [0, 0, 0];
  let current = null;
  let gap = 0;
  let calm = 0;

  function due({ source, delay }, state, events) {
    if (source.kind === "clock") return state.phase === source.phase && clocks[source.phase] >= delay;
    if (source.kind === "status") return source.match(state);
    return events.some((e) => source.match(e, state));
  }

  function hush() {
    if (current === null) return;
    current = null;
    gap = RADIO.gap;
    onClear();
  }

  function drop() {
    if (current !== null && current.age < hold(current.line) * RADIO.heard) waiting.unshift({ line: current.line, left: RADIO.fresh.event });
    if (waiting.length > RADIO.waiting) waiting.length = RADIO.waiting;
    hush();
  }

  function age(dt, voice) {
    current.age += dt;
    current.quiet = voice === "done" ? current.quiet + dt : 0;
    if (voice === "on") return;
    if (voice === "done" ? current.quiet >= RADIO.tail : current.age >= hold(current.line)) hush();
  }

  return {
    reset(state) {
      hush();
      told.clear();
      waiting.length = 0;
      clocks.fill(0);
      gap = 0;
      calm = 0;
      if (!(state.time > 0)) return;
      for (const { line, cue } of script) {
        const past = cue.source.kind === "clock" ? cue.source.phase <= state.phase : cue.source.kind === "status" && cue.source.match(state);
        if (past) told.add(line.id);
      }
    },
    update(dt, { state, events = [], busy = false, voice = "none" }) {
      clocks[state.phase] += dt;
      for (const { line, cue } of script) {
        if (told.has(line.id) || !due(cue, state, events)) continue;
        told.add(line.id);
        waiting.push({ line, left: RADIO.fresh[cue.source.kind] ?? RADIO.fresh.event });
        if (waiting.length > RADIO.waiting) waiting.shift();
      }
      for (const item of waiting) item.left -= dt;
      for (let k = waiting.length - 1; k >= 0; k -= 1) if (waiting[k].left <= 0) waiting.splice(k, 1);
      gap = Math.max(0, gap - dt);
      calm = busy ? 0 : calm + dt;
      if (current !== null) age(dt, voice);
      if (current !== null || waiting.length === 0 || gap > 0 || calm < RADIO.calm) return;
      const { line } = waiting.shift();
      current = { line, age: 0, quiet: 0 };
      onShow(line);
    },
    drop,
    hush,
    snapshot: () => ({ line: current?.line.id ?? null, waiting: waiting.map(({ line }) => line.id), told: [...told] }),
  };
}

export function createRadioPanel(document, root, portraits) {
  const panel = document.createElement("div");
  panel.className = "radio";
  panel.hidden = true;
  panel.setAttribute("role", "status");
  panel.setAttribute("aria-label", RADIO_LABELS.title);
  const face = document.createElement("div");
  face.className = "radio-face";
  const words = document.createElement("div");
  words.className = "radio-words";
  const name = document.createElement("p");
  name.className = "radio-name";
  const text = document.createElement("p");
  text.className = "radio-text";
  words.append(name, text);
  panel.append(face, words);
  root.append(panel);

  return {
    show(line) {
      const person = CAST[line.who];
      panel.dataset.side = person.side;
      panel.style.setProperty("--who", CAST_COLOURS[line.who]);
      face.replaceChildren(portraits.element(line.who, line.face));
      words.lang = line.lang;
      name.textContent = `${line.name} · ${line.call}`;
      text.textContent = line.text;
      panel.hidden = false;
    },
    hide() {
      panel.hidden = true;
    },
    element: panel,
  };
}
